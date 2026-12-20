import { NativeModules } from 'react-native';
import { getSetting, putSetting } from '../database/localPlanner';
import { LocalTask } from '../types/task';

export interface PlannerNotifications {
  enabled: boolean; deadlines: boolean; morning: boolean; evening: boolean;
  leadMinutes: number; morningTime: string; eveningTime: string; exact: boolean;
}
export const notificationDefaults: PlannerNotifications = {
  enabled: false, deadlines: true, morning: true, evening: true, leadMinutes: 60,
  morningTime: '08:00', eveningTime: '20:30', exact: false,
};
export const getPlannerSettings = () => getSetting('plannerNotifications', notificationDefaults);
export const savePlannerSettings = (settings: PlannerNotifications) => putSetting('plannerNotifications', settings);
type PlannerNative = {
  setPlannerAlarms(json: string): Promise<boolean>;
  exactAlarmsAvailable(): Promise<boolean>;
  testPlannerNotification(): Promise<boolean>;
};
function getNative(): PlannerNative {
  const module = NativeModules.AstaMobile as PlannerNative | undefined;
  if (!module) throw new Error('Install the latest ASTA APK to use planning notifications.');
  return module;
}
export const exactAlarmsAvailable = () => getNative().exactAlarmsAvailable();
export const testPlannerNotification = () => getNative().testPlannerNotification();
let pending = Promise.resolve();
export function syncPlannerNotifications(tasks: LocalTask[]) {
  const run = async () => {
    const settings = await getPlannerSettings();
    const alarms: { id: string; kind: string; title: string; body: string; time: number; exact: boolean; daily?: string; url: string }[] = [];
    if (settings.enabled) {
      if (settings.deadlines) for (const task of tasks) {
        if (!task.due_date || task.is_completed || task.status === 'cancelled') continue;
        const dueTime = task.due_time || '09:00';
        const time = new Date(task.due_date + 'T' + dueTime + ':00').getTime() - settings.leadMinutes * 60000;
        if (!Number.isFinite(time) || time <= Date.now()) continue;
        alarms.push({ id: 'deadline-' + task.local_id, kind: 'deadline', title: 'Deadline approaching',
          body: task.title + ' is due at ' + dueTime, time, exact: settings.exact, url: 'asta://task/' + encodeURIComponent(task.local_id) });
      }
      for (const [kind, enabled, time, title, body] of [
        ['morning', settings.morning, settings.morningTime, 'Your morning plan', 'Open your daily plan.'],
        ['evening', settings.evening, settings.eveningTime, 'Plan tomorrow', 'Review your tasks for tomorrow.'],
      ] as const) {
        if (!enabled) continue;
        const [hour, minute] = time.split(':').map(Number);
        const next = new Date(); next.setHours(hour, minute, 0, 0);
        if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
        alarms.push({ id: kind, kind, title, body, time: next.getTime(), exact: settings.exact, daily: time, url: 'asta://tasks' });
      }
    }
    await getNative().setPlannerAlarms(JSON.stringify(alarms));
  };
  pending = pending.catch(() => {}).then(run);
  return pending;
}

