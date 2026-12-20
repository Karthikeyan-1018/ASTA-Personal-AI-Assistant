import { getDatabase } from './db';
import { createTask, getAllTasks, getTaskById, updateTask, deleteTask } from './taskRepository';
import { CreateTaskInput, LocalTask, UpdateTaskInput } from '../types/task';
import { formatLocalDate, parseLocalDate } from '../utils/dateUtils';

export type RepeatRule = { kind: 'none' | 'daily' | 'weekly' | 'monthly'; weekdays: number[]; monthDay?: number };
export const noRepeat: RepeatRule = { kind: 'none', weekdays: [] };
export function parseRepeat(value?: string | null): RepeatRule {
  try {
    const rule = JSON.parse(value || 'null') as RepeatRule | null;
    return rule && ['none', 'daily', 'weekly', 'monthly'].includes(rule.kind)
      ? { ...rule, weekdays: Array.isArray(rule.weekdays) ? rule.weekdays.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6) : [] }
      : noRepeat;
  } catch { return noRepeat; }
}
export async function saveRepeat(task: LocalTask, rule: RepeatRule) {
  const db = await getDatabase();
  const series = task.series_id || (rule.kind !== 'none' ? task.local_id : null);
  const normalized = { ...rule, monthDay: rule.monthDay || (task.due_date ? parseLocalDate(task.due_date).getDate() : new Date().getDate()) };
  await db.runAsync('INSERT OR IGNORE INTO task_local_details (task_id) VALUES (?)', task.local_id);
  await db.runAsync('UPDATE task_local_details SET repeat_json = ?, series_id = ? WHERE task_id = ?',
    JSON.stringify(normalized), series, task.local_id);
}
export function nextOccurrenceDate(task: LocalTask, rule: RepeatRule): string | null {
  if (rule.kind === 'none') return null;
  const date = task.due_date ? parseLocalDate(task.due_date) : new Date();
  if (rule.kind === 'daily') date.setDate(date.getDate() + 1);
  if (rule.kind === 'weekly') {
    const days = rule.weekdays.length ? rule.weekdays : [date.getDay()];
    do { date.setDate(date.getDate() + 1); } while (!days.includes(date.getDay()));
  }
  if (rule.kind === 'monthly') {
    const day = rule.monthDay || date.getDate();
    date.setDate(1); date.setMonth(date.getMonth() + 1);
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, last));
  }
  return formatLocalDate(date);
}
const generating = new Set<string>();
export async function generateNext(task: LocalTask) {
  const rule = parseRepeat(task.repeat_json);
  const date = nextOccurrenceDate(task, rule);
  if (!date || generating.has(task.local_id)) return;
  generating.add(task.local_id);
  try {
    const db = await getDatabase();
    const parent = await db.getFirstAsync<{ next_generated: number }>(
      'SELECT next_generated FROM task_local_details WHERE task_id = ?', task.local_id);
    if (parent?.next_generated) return;
    if (await db.getFirstAsync('SELECT task_id FROM task_local_details WHERE generated_from = ?', task.local_id)) {
      await db.runAsync('UPDATE task_local_details SET next_generated = 1 WHERE task_id = ?', task.local_id);
      return;
    }
    const nextId = 'repeat-' + task.local_id;
    const next = await getTaskById(nextId) || await createTask({
      title: task.title, description: task.description, category: task.category, priority: task.priority,
      due_date: date, due_time: task.due_time, timezone: task.timezone, tags: task.tags,
      subtasks: task.subtasks.map((s) => ({ ...s, is_completed: false })), notes: task.notes,
    }, nextId);
    await db.runAsync('INSERT OR IGNORE INTO task_local_details (task_id, repeat_json, series_id, generated_from) VALUES (?, ?, ?, ?)',
      next.local_id, JSON.stringify(rule), task.series_id || task.local_id, task.local_id);
    await db.runAsync('UPDATE task_local_details SET next_generated = 1 WHERE task_id = ?', task.local_id);
  } finally { generating.delete(task.local_id); }
}
export async function updateSeries(series: string, updates: UpdateTaskInput, rule: RepeatRule) {
  const tasks = (await getAllTasks()).filter((t) => t.series_id === series || t.local_id === series);
  const { due_date: _date, ...shared } = updates;
  for (const task of tasks) {
    if (!task.is_completed) await updateTask(task.local_id, shared);
    await saveRepeat(task, rule);
  }
}
export async function deleteSeries(series: string) {
  const tasks = (await getAllTasks()).filter((t) => t.series_id === series || t.local_id === series);
  for (const task of tasks) await deleteTask(task.local_id);
}

export type TaskTemplate = Pick<CreateTaskInput, 'title' | 'priority' | 'tags' | 'subtasks'> & { id: string };
const builtins: TaskTemplate[] = [
  { id: 'builtin-lab', title: 'Weekly lab record', priority: 'medium', tags: ['lab'], subtasks: [] },
  { id: 'builtin-code', title: 'Daily LeetCode practice', priority: 'medium', tags: ['coding'], subtasks: [] },
];
export async function getTemplates(): Promise<TaskTemplate[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ payload_json: string }>('SELECT payload_json FROM task_templates');
  return [...builtins, ...rows.map((r) => JSON.parse(r.payload_json) as TaskTemplate)];
}
export async function saveTemplate(task: LocalTask) {
  const db = await getDatabase();
  const id = 'template-' + Date.now();
  const template: TaskTemplate = { id, title: task.title, priority: task.priority, tags: task.tags,
    subtasks: task.subtasks.map((s) => ({ ...s, is_completed: false })) };
  await db.runAsync('INSERT INTO task_templates (id, payload_json) VALUES (?, ?)', id, JSON.stringify(template));
}
