import { Alert, NativeModules, PermissionsAndroid } from 'react-native';
import { getDatabase } from '../database/db';
import { LocalTask } from '../types/task';

export interface DeviceCalendar { id: string; name: string; account: string; writable: boolean }
interface DeviceEvent { eventId: string; title: string; start: number; end: number; instance: string }
const native = NativeModules.AstaMobile as {
  calendarList(): Promise<string>;
  calendarEvents(id: string): Promise<string>;
  calendarExport(id: string, previous: string | null, taskId: string, title: string, start: number, end: number): Promise<string>;
};
export async function requestCalendarAccess(write: boolean): Promise<boolean> {
  const accepted = await new Promise<boolean>((resolve) => Alert.alert('Calendar access',
    write ? 'Allow calendar access to export task titles and times to your selected calendar.' :
      'Allow calendar access to import events from your device calendar.',
    [{ text: 'Cancel', style: 'cancel', onPress: () => resolve(false) }, { text: 'Continue', onPress: () => resolve(true) }],
    { cancelable: true, onDismiss: () => resolve(false) }));
  if (!accepted) return false;
  const permissions: Array<typeof PermissionsAndroid.PERMISSIONS.READ_CALENDAR | typeof PermissionsAndroid.PERMISSIONS.WRITE_CALENDAR> =
    [PermissionsAndroid.PERMISSIONS.READ_CALENDAR];
  if (write) permissions.push(PermissionsAndroid.PERMISSIONS.WRITE_CALENDAR);
  const result = await PermissionsAndroid.requestMultiple(permissions);
  return permissions.every((p) => result[p] === PermissionsAndroid.RESULTS.GRANTED);
}
export async function listDeviceCalendars(): Promise<DeviceCalendar[]> { return JSON.parse(await native.calendarList()); }
export async function importCalendar(calendar: DeviceCalendar): Promise<number> {
  const events = JSON.parse(await native.calendarEvents(calendar.id)) as DeviceEvent[];
  const db = await getDatabase();
  const exports = await db.getAllAsync<{ event_id: string }>('SELECT event_id FROM calendar_exports WHERE calendar_id = ?', calendar.id);
  const own = new Set(exports.map((e) => e.event_id));
  let count = 0;
  for (const event of events) {
    if (own.has(event.eventId)) continue;
    const external = [calendar.id, event.eventId, event.instance].join(':');
    await db.runAsync('INSERT OR REPLACE INTO local_calendar_events (id, external_id, title, start_at, end_at, calendar_name) VALUES (?, ?, ?, ?, ?, ?)',
      'device-' + external, external, event.title, new Date(event.start).toISOString(), new Date(event.end).toISOString(), calendar.name);
    count++;
  }
  return count;
}
export async function exportTasks(calendar: DeviceCalendar, tasks: LocalTask[]): Promise<number> {
  const db = await getDatabase();
  let count = 0;
  for (const task of tasks) {
    if (!task.due_date || !task.due_time || task.status === 'cancelled') continue;
    const start = task.scheduled_start ? Date.parse(task.scheduled_start) : new Date(task.due_date + 'T' + task.due_time + ':00').getTime();
    const end = task.scheduled_end ? Date.parse(task.scheduled_end) : start + 1800000;
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const old = await db.getFirstAsync<{ event_id: string }>(
      'SELECT event_id FROM calendar_exports WHERE task_id = ? AND calendar_id = ?', task.local_id, calendar.id);
    const id = await native.calendarExport(calendar.id, old?.event_id || null, task.local_id, task.title, start, end);
    await db.runAsync('INSERT OR REPLACE INTO calendar_exports (task_id, calendar_id, event_id) VALUES (?, ?, ?)', task.local_id, calendar.id, id);
    await db.runAsync('INSERT OR IGNORE INTO task_local_details (task_id) VALUES (?)', task.local_id);
    await db.runAsync('UPDATE task_local_details SET external_event_id = ? WHERE task_id = ?', calendar.id + ':' + id, task.local_id);
    count++;
  }
  return count;
}
