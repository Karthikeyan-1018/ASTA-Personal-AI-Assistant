import { NativeModules } from 'react-native';
import { getDatabase } from '../database/db';
import { secureStorage } from './secureStorage';
import { FocusSessionType } from '../types/focus';
import { getSetting, putSetting } from '../database/localPlanner';
import { getFocusStats } from '../database/focusRepository';

export interface TimerState {
  id: string;
  taskId: string | null;
  title: string | null;
  type: FocusSessionType;
  duration: number;
  start: number;
  end: number;
  remaining: number;
}
type FocusNative = {
  focusState(): Promise<{ state: string | null; pending: string }>;
  focusStart(json: string): Promise<boolean>;
  focusStop(json: string | null): Promise<boolean>;
  focusAck(id: string): void;
};
function getNative(): FocusNative {
  const module = NativeModules.AstaMobile as FocusNative | undefined;
  if (!module) throw new Error('The Android timer component is missing. Install the latest ASTA APK.');
  return module;
}
export interface FocusSettings { focus: number; short: number; long: number }
const defaults: FocusSettings = { focus: 25, short: 5, long: 15 };
export async function getFocusSettings(): Promise<FocusSettings> {
  try {
    const value = JSON.parse(await secureStorage.getItemAsync('asta_focus_settings') || '{}');
    return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) =>
      [key, Number.isInteger(value[key]) && value[key] > 0 && value[key] <= 180 ? value[key] : fallback])) as unknown as FocusSettings;
  } catch { return defaults; }
}
export async function saveFocusSettings(settings: FocusSettings) {
  await secureStorage.setItemAsync('asta_focus_settings', JSON.stringify(settings));
}
export async function readTimer(): Promise<TimerState | null> {
  const native = getNative();
  const result = await native.focusState();
  const pending = JSON.parse(result.pending) as TimerState[];
  if (!pending.length) return result.state ? JSON.parse(result.state) as TimerState : null;
  const db = await getDatabase();
  for (const item of pending) {
    if (item.type !== 'break') {
      await db.runAsync(
        'INSERT OR IGNORE INTO focus_sessions (id, task_id, task_title, duration_minutes, completed_at, session_type, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        item.id, item.taskId, item.title, Math.round(item.duration / 60),
        new Date(item.end).toISOString(), item.type, new Date(item.start).toISOString());
      const stats = await getFocusStats();
      await putSetting('focusNext', stats.totalSessions % 4 === 0 ? 'long' : 'short');
    } else {
      await putSetting('focusNext', 'focus');
    }
    native.focusAck(item.id);
  }
  return result.state ? JSON.parse(result.state) as TimerState : null;
}
export const getNextFocusPhase = () => getSetting<'focus' | 'short' | 'long'>('focusNext', 'focus');
export async function startTimer(state: TimerState) {
  await getNative().focusStart(JSON.stringify(state));
}
export async function stopTimer(state: TimerState | null) {
  await getNative().focusStop(state ? JSON.stringify(state) : null);
}
