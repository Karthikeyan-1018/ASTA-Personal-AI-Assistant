import { LocalTask } from '../types/task';
import { formatLocalDate, parseLocalDate } from './dateUtils';

export function rankBriefTasks(tasks: LocalTask[]): LocalTask[] {
  const priority = { urgent: 3, high: 2, medium: 1, low: 0 };
  return [...tasks].sort((a, b) => priority[b.priority] - priority[a.priority] ||
    (a.due_date || '9999').localeCompare(b.due_date || '9999') ||
    (a.due_time || '').localeCompare(b.due_time || ''));
}
export function getMorningBrief(tasks: LocalTask[], now = new Date()): string {
  const today = formatLocalDate(now);
  const active = tasks.filter((t) => !t.is_completed && t.status !== 'cancelled' && t.due_date === today);
  return rankBriefTasks(active).map((t) => t.title + (t.due_time ? ' at ' + t.due_time : '')).join('; ') ||
    'No tasks or deadlines today.';
}

// Local source for the brief. A future chat source can provide the same text.
export function getDailyBrief(tasks: LocalTask[], now = new Date()): string {
  const active = tasks.filter((task) => !task.is_completed && task.status !== 'completed' && task.status !== 'cancelled');
  if (!active.length) return 'No active tasks yet. Create a task to get started.';
  const today = formatLocalDate(now);
  const weekEnd = new Date(now);
  weekEnd.setDate(weekEnd.getDate() + (7 - (weekEnd.getDay() || 7)));
  const end = formatLocalDate(weekEnd);
  const deadlines = active.filter((task) => task.due_date && task.due_date >= today && task.due_date <= end);
  const focus = rankBriefTasks(active)[0];
  const count = deadlines.length;
  return `${count} ${count === 1 ? 'deadline' : 'deadlines'} this week. Suggested focus: ${focus.title}.`;
}

export function getNextTask(tasks: LocalTask[], now = new Date()): LocalTask | null {
  const today = formatLocalDate(now);
  return tasks
    .filter((task) => !task.is_completed && task.status !== 'completed' && task.status !== 'cancelled' &&
      task.due_date && task.due_date > today)
    .sort((a, b) => `${a.due_date}T${a.due_time || '00:00'}`.localeCompare(
      `${b.due_date}T${b.due_time || '00:00'}`
    ))[0] || null;
}

export function formatNextDue(task: LocalTask, now = new Date()): string {
  if (!task.due_date) return '';
  const due = parseLocalDate(task.due_date);
  const [hours, minutes] = (task.due_time || '00:00').split(':').map(Number);
  due.setHours(hours, minutes, 0, 0);
  const hoursLeft = Math.max(1, Math.ceil((due.getTime() - now.getTime()) / 3_600_000));
  if (hoursLeft < 24) return `Due in ${hoursLeft} ${hoursLeft === 1 ? 'hour' : 'hours'}`;
  const days = Math.ceil(hoursLeft / 24);
  return `Due in ${days} ${days === 1 ? 'day' : 'days'}`;
}

export function getCompletionStreak(tasks: LocalTask[], now = new Date()): number {
  const days = new Set<string>();
  for (const task of tasks) {
    if ((!task.is_completed && task.status !== 'completed') || !task.completed_at) continue;
    const completed = new Date(task.completed_at);
    if (!Number.isNaN(completed.getTime())) days.add(formatLocalDate(completed));
  }
  const cursor = new Date(now);
  cursor.setHours(12, 0, 0, 0);
  if (!days.has(formatLocalDate(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(formatLocalDate(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}
