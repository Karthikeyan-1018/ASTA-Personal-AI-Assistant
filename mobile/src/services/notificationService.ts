import notifee, {
  AndroidImportance,
  AuthorizationStatus,
  RepeatFrequency,
  TriggerType,
} from '@notifee/react-native';
import { PermissionsAndroid, Platform } from 'react-native';
import { secureStorage } from './secureStorage';
import { LocalTask } from '../types/task';
import { formatLocalDate } from '../utils/dateUtils';

const VIBRATION_SETTING_KEY = 'asta_notification_vibration_enabled';
const CHANNEL_ID = 'asta-reminders';
const ACCENT = '#818CF8';
const MANAGED_KINDS = new Set(['task-reminder', 'priority-alert', 'daily-briefing']);

export interface ScheduledReminder {
  id: string;
  taskId: string;
  title: string;
  scheduledTime: string;
  delivered: boolean;
  kind: 'task-reminder' | 'priority-alert';
}

function getTaskDueDate(task: LocalTask): Date | null {
  if (!task.due_date) return null;
  const [year, month, day] = task.due_date.split('-').map(Number);
  const timeInput = task.due_time || '09:00';
  const match = /^(\d{1,2}):(\d{2})/.exec(timeInput);
  if (task.due_time && !match) return null;
  const hour = match ? Number(match[1]) : 9;
  const minute = match ? Number(match[2]) : 0;
  if (!year || month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59) return null;

  const due = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (due.getFullYear() !== year || due.getMonth() !== month - 1 || due.getDate() !== day) return null;
  return due;
}

function getDuePhrase(due: Date): string {
  const time = due.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (formatLocalDate(due) === formatLocalDate()) return `today at ${time}`;
  return `on ${due.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} at ${time}`;
}

class NotificationService {
  async getVibrationEnabled(): Promise<boolean> {
    return (await secureStorage.getItemAsync(VIBRATION_SETTING_KEY)) !== 'false';
  }

  async setVibrationEnabled(enabled: boolean): Promise<void> {
    await secureStorage.setItemAsync(VIBRATION_SETTING_KEY, String(enabled));
    await this.ensureChannel(enabled);
  }

  private async channelId(): Promise<string> {
    return (await this.getVibrationEnabled()) ? CHANNEL_ID : `${CHANNEL_ID}-silent`;
  }

  private async ensureChannel(vibration?: boolean): Promise<void> {
    if (Platform.OS !== 'android') return;
    const vibrate = vibration ?? await this.getVibrationEnabled();
    await notifee.createChannel({
      id: vibrate ? CHANNEL_ID : `${CHANNEL_ID}-silent`,
      name: 'ASTA reminders',
      description: 'Gentle task deadline and focus reminders from ASTA.',
      importance: AndroidImportance.HIGH,
      vibration: vibrate,
      ...(vibrate ? { vibrationPattern: [1, 140, 90, 180] } : {}),
      lights: true,
      lightColor: ACCENT,
      sound: 'default',
    });
  }

  async hasPermission(): Promise<boolean> {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      return PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    }
    const settings = await notifee.getNotificationSettings();
    return settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
      settings.authorizationStatus === AuthorizationStatus.PROVISIONAL;
  }

  async requestPermission(): Promise<boolean> {
    if (Platform.OS === 'android') {
      if (Number(Platform.Version) >= 33) {
        const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
        const granted = await PermissionsAndroid.check(permission);
        if (!granted && await PermissionsAndroid.request(permission) !== PermissionsAndroid.RESULTS.GRANTED) return false;
      }
      return this.hasPermission();
    }
    await this.ensureChannel();
    const settings = await notifee.requestPermission();
    return settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
      settings.authorizationStatus === AuthorizationStatus.PROVISIONAL;
  }

  private async trigger(title: string, body: string, data: Record<string, string>, timestamp: number, repeatFrequency?: RepeatFrequency): Promise<string> {
    const channelId = await this.channelId();
    return notifee.createTriggerNotification({
      title,
      body,
      data,
      android: {
        channelId,
        color: ACCENT,
        pressAction: { id: 'default' },
      },
    }, {
      type: TriggerType.TIMESTAMP,
      timestamp,
      ...(repeatFrequency ? { repeatFrequency } : {}),
    });
  }

  async sendTestNotification(): Promise<string> {
    if (!(await this.requestPermission())) {
      throw new Error('Allow notifications for ASTA Mobile in Android Settings, then try again.');
    }
    await this.ensureChannel();
    return notifee.displayNotification({
      title: 'A little momentum goes a long way',
      body: 'Your next step is waiting. Open ASTA and give one task your full attention.',
      data: { kind: 'test' },
      android: {
        channelId: await this.channelId(),
        color: ACCENT,
        pressAction: { id: 'default' },
      },
    });
  }

  async syncTaskReminders(tasks: LocalTask[]): Promise<void> {
    if (!(await this.hasPermission())) return;
    await this.ensureChannel();
    await this.cancelByKind('task-reminder');

    const futureTasks = tasks
      .filter((task) => task.due_date && !task.is_completed && task.status !== 'completed' && task.status !== 'cancelled')
      .map((task) => ({ task, due: getTaskDueDate(task) }))
      .filter((entry): entry is { task: LocalTask; due: Date } => Boolean(entry.due && entry.due > new Date()))
      .sort((a, b) => a.due.getTime() - b.due.getTime())
      .slice(0, 50);

    for (const { task, due } of futureTasks) {
      await this.trigger(
        'Your next task is coming up',
        `“${task.title}” is due ${getDuePhrase(due)}. Take one small step now.`,
        { kind: 'task-reminder', taskId: task.local_id, taskTitle: task.title, scheduledTime: due.toISOString() },
        due.getTime(),
      );
    }
  }

  async setDailyBriefing(enabled: boolean): Promise<void> {
    await this.cancelByKind('daily-briefing');
    if (!enabled || !(await this.hasPermission())) return;
    await this.ensureChannel();
    const nextBriefing = new Date();
    nextBriefing.setHours(8, 30, 0, 0);
    if (nextBriefing.getTime() <= Date.now()) nextBriefing.setDate(nextBriefing.getDate() + 1);
    await this.trigger(
      'Good morning. Your day is ready.',
      'Take a look at today’s plan and choose one clear first step.',
      { kind: 'daily-briefing' },
      nextBriefing.getTime(),
      RepeatFrequency.DAILY,
    );
  }

  async syncPriorityAlerts(tasks: LocalTask[], enabled: boolean): Promise<void> {
    await this.cancelByKind('priority-alert');
    if (!enabled || !(await this.hasPermission())) return;
    await this.ensureChannel();

    const now = Date.now();
    const priorityTasks = tasks
      .filter((task) => (task.priority === 'high' || task.priority === 'urgent') && task.due_date && !task.is_completed && task.status !== 'completed' && task.status !== 'cancelled')
      .map((task) => ({ task, due: getTaskDueDate(task) }))
      .filter((entry): entry is { task: LocalTask; due: Date } => Boolean(entry.due && entry.due.getTime() - 60 * 60 * 1000 > now))
      .sort((a, b) => a.due.getTime() - b.due.getTime())
      .slice(0, 30);

    for (const { task, due } of priorityTasks) {
      const alertTime = new Date(due.getTime() - 60 * 60 * 1000);
      const dueTime = due.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      await this.trigger(
        'Priority deadline in one hour',
        `“${task.title}” is due at ${dueTime}. A short focus block can still help.`,
        { kind: 'priority-alert', taskId: task.local_id, taskTitle: task.title, scheduledTime: alertTime.toISOString() },
        alertTime.getTime(),
      );
    }
  }

  async getScheduledReminders(): Promise<ScheduledReminder[]> {
    const scheduled = await notifee.getTriggerNotifications();
    return scheduled.flatMap(({ notification }) => {
      const data = notification.data as Record<string, string | undefined> | undefined;
      if (!data || (data.kind !== 'task-reminder' && data.kind !== 'priority-alert') || !data.scheduledTime) return [];
      return [{
        id: notification.id || '',
        taskId: data.taskId || '',
        title: data.taskTitle || notification.title || 'ASTA reminder',
        scheduledTime: data.scheduledTime,
        delivered: false,
        kind: data.kind as ScheduledReminder['kind'],
      }];
    }).sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
  }

  async cancelReminder(id: string): Promise<void> {
    await notifee.cancelTriggerNotification(id);
  }

  async cancelManagedReminders(): Promise<void> {
    await this.cancelByKind(...MANAGED_KINDS);
  }

  private async cancelByKind(...kinds: string[]): Promise<void> {
    const scheduled = await notifee.getTriggerNotifications();
    await Promise.all(scheduled
      .filter(({ notification }) => kinds.includes(String(notification.data?.kind)))
      .map(({ notification }) => notification.id ? notifee.cancelTriggerNotification(notification.id) : Promise.resolve()));
  }
}

export const notificationService = new NotificationService();
