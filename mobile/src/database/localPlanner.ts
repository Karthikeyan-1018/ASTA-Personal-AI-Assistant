import { getDatabase } from './db';
import { LocalTask } from '../types/task';

export interface CalendarEvent {
  id: string;
  external_id: string | null;
  title: string;
  start_at: string;
  end_at: string;
  calendar_name: string | null;
}
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM mobile_settings WHERE key = ?', key);
  try { return row ? JSON.parse(row.value) as T : fallback; } catch { return fallback; }
}
export async function putSetting(key: string, value: unknown) {
  const db = await getDatabase();
  await db.runAsync('INSERT OR REPLACE INTO mobile_settings (key, value) VALUES (?, ?)', key, JSON.stringify(value));
}
export async function getCalendarEvents(): Promise<CalendarEvent[]> {
  return (await getDatabase()).getAllAsync<CalendarEvent>('SELECT * FROM local_calendar_events ORDER BY start_at');
}
export async function saveSlot(taskId: string, start: string, end: string) {
  const db = await getDatabase();
  await db.runAsync('INSERT OR IGNORE INTO task_local_details (task_id) VALUES (?)', taskId);
  await db.runAsync('UPDATE task_local_details SET scheduled_start = ?, scheduled_end = ? WHERE task_id = ?', start, end, taskId);
}
export interface WorkHours { start: string; end: string }
export const defaultWorkHours: WorkHours = { start: '09:00', end: '21:00' };
export interface Slot { start: string; end: string }
export interface SlotSource {
  suggest(task: LocalTask, tasks: LocalTask[], events: CalendarEvent[], hours: WorkHours): Slot[];
}
function atTime(day: Date, time: string) {
  const [h, m] = time.split(':').map(Number);
  const result = new Date(day);
  result.setHours(h, m, 0, 0);
  return result;
}
function findSlots(task: LocalTask, busy: number[][], hours: WorkHours): Slot[] {
    if (!task.due_date) return [];
    const deadline = new Date(task.due_date + 'T' + (task.due_time || '23:59') + ':00').getTime();
    if (!Number.isFinite(deadline) || deadline <= Date.now()) return [];
    const slots: Slot[] = [];
    const day = new Date();
    day.setHours(0, 0, 0, 0);
    for (let i = 0; i < 90 && day.getTime() <= deadline && slots.length < 3; i++, day.setDate(day.getDate() + 1)) {
      const start = Math.ceil(Math.max(Date.now(), atTime(day, hours.start).getTime()) / 900000) * 900000;
      const end = Math.min(deadline, atTime(day, hours.end).getTime());
      for (let t = start; t + 1800000 <= end && slots.length < 3; t += 900000) {
        if (!busy.some(([a, b]) => t < b && t + 1800000 > a)) {
          slots.push({ start: new Date(t).toISOString(), end: new Date(t + 1800000).toISOString() });
          t += 900000;
        }
      }
    }
    return slots;
}
export const localSlotSource: SlotSource = {
  suggest(task, tasks, events, hours) {
    const busy = [
      ...events.map((e) => [Date.parse(e.start_at), Date.parse(e.end_at)]),
      ...tasks.filter((t) => t.local_id !== task.local_id && !t.is_completed && t.status !== 'cancelled' && t.scheduled_start && t.scheduled_end)
        .map((t) => [Date.parse(t.scheduled_start!), Date.parse(t.scheduled_end!)])
    ];
    const weight = { urgent: 4, high: 3, medium: 2, low: 1 };
    const compare = (a: LocalTask, b: LocalTask) =>
      weight[b.priority] - weight[a.priority] || (a.due_date || '').localeCompare(b.due_date || '') ||
      (a.due_time || '').localeCompare(b.due_time || '');
    const ahead = tasks.filter((t) => t.local_id !== task.local_id && t.due_date && !t.is_completed &&
      t.status !== 'cancelled' && !t.scheduled_start && compare(t, task) < 0).sort(compare);
    for (const other of ahead) {
      const first = findSlots(other, busy, hours)[0];
      if (first) busy.push([Date.parse(first.start), Date.parse(first.end)]);
    }
    return findSlots(task, busy, hours);
  }
};
