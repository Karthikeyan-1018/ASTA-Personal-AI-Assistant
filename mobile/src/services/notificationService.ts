import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { LocalTask } from '../types/task';
import { formatLocalDate } from '../utils/dateUtils';

const VIBRATION_SETTING_KEY = 'asta_notification_vibration_enabled';
const CHANNEL_ID = 'asta-reminders';
const ACCENT = '#818CF8';
const MANAGED_KINDS = new Set(['task-reminder', 'priority-alert', 'daily-briefing']);
type NotificationsModule = typeof import('expo-notifications');

let handlerInstalled = false;

async function loadNotifications(): Promise<NotificationsModule> {
  const notifications = await import('expo-notifications');
  if (!handlerInstalled) {
    notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    handlerInstalled = true;
  }
  return notifications;
}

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
  if (
    due.getFullYear() !== year ||
    due.getMonth() !== month - 1 ||
    due.getDate() !== day
  ) return null;
  return due;
}

function getDuePhrase(due: Date): string {
  const time = due.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (formatLocalDate(due) === formatLocalDate()) return `today at ${time}`;
  return `on ${due.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} at ${time}`;
}

class NotificationService {
  async getVibrationEnabled(): Promise<boolean> {
    const stored = await SecureStore.getItemAsync(VIBRATION_SETTING_KEY);
    return stored !== 'false';
  }

  async setVibrationEnabled(enabled: boolean): Promise<void> {
    await SecureStore.setItemAsync(VIBRATION_SETTING_KEY, String(enabled));
    const Notifications = await loadNotifications();
    await this.ensureChannel(Notifications, enabled);
  }

  private async channelId(): Promise<string> {
    return (await this.getVibrationEnabled()) ? CHANNEL_ID : `${CHANNEL_ID}-silent`;
  }

  private async ensureChannel(Notifications: NotificationsModule, vibration?: boolean): Promise<void> {
    if (Platform.OS !== 'android') return;
    const vibrate = vibration ?? await this.getVibrationEnabled();
    const channelId = vibrate ? CHANNEL_ID : `${CHANNEL_ID}-silent`;
    await Notifications.setNotificationChannelAsync(channelId, {
      name: 'ASTA reminders',
      description: 'Gentle task deadline and focus reminders from ASTA.',
      importance: Notifications.AndroidImportance.HIGH,
      ...(vibrate ? { vibrationPattern: [0, 140, 90, 180] } : {}),
      lightColor: ACCENT,
      sound: 'default',
      enableVibrate: vibrate,
      enableLights: true,
    });
  }

  async hasPermission(): Promise<boolean> {
    const Notifications = await loadNotifications();
    const permission = await Notifications.getPermissionsAsync();
    return permission.granted;
  }

  async requestPermission(): Promise<boolean> {
    const Notifications = await loadNotifications();
    await this.ensureChannel(Notifications);
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  }

  async sendTestNotification(): Promise<string> {
    if (!(await this.requestPermission())) {
      throw new Error('Allow notifications for ASTA Mobile in Android Settings, then try again.');
    }

    const Notifications = await loadNotifications();
    await this.ensureChannel(Notifications);
    const channelId = await this.channelId();
    return Notifications.scheduleNotificationAsync({
      content: {
        title: 'A little momentum goes a long way',
        subtitle: 'ASTA · YOUR FOCUS COMPANION',
        body: 'Your next step is waiting. Open ASTA and give one task your full attention.',
        sound: 'default',
        color: ACCENT,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: { kind: 'test' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 1,
        repeats: false,
        channelId,
      },
    });
  }

  async syncTaskReminders(tasks: LocalTask[]): Promise<void> {
    const Notifications = await loadNotifications();
    if (!(await this.hasPermission())) return;
    await this.ensureChannel(Notifications);
    const channelId = await this.channelId();
    await this.cancelByKind('task-reminder');

    const futureTasks = tasks
      .filter((task) =>
        task.due_date &&
        !task.is_completed &&
        task.status !== 'completed' &&
        task.status !== 'cancelled'
      )
      .map((task) => ({ task, due: getTaskDueDate(task) }))
      .filter((entry): entry is { task: LocalTask; due: Date } => Boolean(entry.due && entry.due > new Date()))
      .sort((a, b) => a.due.getTime() - b.due.getTime())
      .slice(0, 50);

    for (const { task, due } of futureTasks) {
      const duePhrase = getDuePhrase(due);
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Your next task is coming up',
          subtitle: 'ASTA · TASK REMINDER',
          body: `“${task.title}” is due ${duePhrase}. Take one small step now.`,
          sound: 'default',
          color: ACCENT,
          priority: Notifications.AndroidNotificationPriority.HIGH,
          data: {
            kind: 'task-reminder',
            taskId: task.local_id,
            taskTitle: task.title,
            scheduledTime: due.toISOString(),
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: due,
          channelId,
        },
      });
    }
  }

  async setDailyBriefing(enabled: boolean): Promise<void> {
    const Notifications = await loadNotifications();
    await this.cancelByKind('daily-briefing');
    if (!enabled || !(await this.hasPermission())) return;
    await this.ensureChannel(Notifications);
    const channelId = await this.channelId();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Good morning. Your day is ready.',
        subtitle: 'ASTA · DAILY BRIEFING',
        body: 'Take a look at today’s plan and choose one clear first step.',
        sound: 'default',
        color: ACCENT,
        priority: Notifications.AndroidNotificationPriority.DEFAULT,
        data: { kind: 'daily-briefing' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: 8,
        minute: 30,
        channelId,
      },
    });
  }

  async syncPriorityAlerts(tasks: LocalTask[], enabled: boolean): Promise<void> {
    const Notifications = await loadNotifications();
    await this.cancelByKind('priority-alert');
    if (!enabled || !(await this.hasPermission())) return;
    await this.ensureChannel(Notifications);
    const channelId = await this.channelId();

    const now = Date.now();
    const priorityTasks = tasks
      .filter((task) =>
        (task.priority === 'high' || task.priority === 'urgent') &&
        task.due_date &&
        !task.is_completed &&
        task.status !== 'completed' &&
        task.status !== 'cancelled'
      )
      .map((task) => ({ task, due: getTaskDueDate(task) }))
      .filter((entry): entry is { task: LocalTask; due: Date } =>
        Boolean(entry.due && entry.due.getTime() - 60 * 60 * 1000 > now)
      )
      .sort((a, b) => a.due.getTime() - b.due.getTime())
      .slice(0, 30);

    for (const { task, due } of priorityTasks) {
      const alertTime = new Date(due.getTime() - 60 * 60 * 1000);
      const dueTime = due.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Priority deadline in one hour',
          subtitle: 'ASTA · PRIORITY ALERT',
          body: `“${task.title}” is due at ${dueTime}. A short focus block can still help.`,
          sound: 'default',
          color: ACCENT,
          priority: Notifications.AndroidNotificationPriority.HIGH,
          data: {
            kind: 'priority-alert',
            taskId: task.local_id,
            taskTitle: task.title,
            scheduledTime: alertTime.toISOString(),
          },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: alertTime,
          channelId,
        },
      });
    }
  }

  async getScheduledReminders(): Promise<ScheduledReminder[]> {
    const Notifications = await loadNotifications();
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    return scheduled
      .flatMap((request) => {
        const data = request.content.data as {
          kind?: string;
          taskId?: string;
          taskTitle?: string;
          scheduledTime?: string;
        };
        if (
          (data.kind !== 'task-reminder' && data.kind !== 'priority-alert') ||
          !data.scheduledTime
        ) return [];
        return [{
          id: request.identifier,
          taskId: data.taskId || '',
          title: data.taskTitle || request.content.title || 'ASTA reminder',
          scheduledTime: data.scheduledTime,
          delivered: false,
          kind: data.kind as ScheduledReminder['kind'],
        }];
      })
      .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
  }

  async cancelReminder(id: string): Promise<void> {
    const Notifications = await loadNotifications();
    await Notifications.cancelScheduledNotificationAsync(id);
  }

  async cancelManagedReminders(): Promise<void> {
    await this.cancelByKind(...MANAGED_KINDS);
  }

  private async cancelByKind(...kinds: string[]): Promise<void> {
    const Notifications = await loadNotifications();
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const identifiers = scheduled
      .filter((request) => kinds.includes(String((request.content.data as { kind?: string }).kind)))
      .map((request) => request.identifier);
    await Promise.all(identifiers.map((id) => Notifications.cancelScheduledNotificationAsync(id)));
  }
}

export const notificationService = new NotificationService();
