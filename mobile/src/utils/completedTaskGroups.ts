import { LocalTask } from '../types/task';

export type MobileCompletionGroupKey = 'today' | 'yesterday' | 'thisWeek' | 'older';
export type MobileCompletionGroups = Record<MobileCompletionGroupKey, LocalTask[]>;

export function groupMobileCompletedTasks(tasks: LocalTask[], now = new Date()): MobileCompletionGroups {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const monday = new Date(today);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const groups: MobileCompletionGroups = { today: [], yesterday: [], thisWeek: [], older: [] };
  for (const task of tasks) {
    const raw = task.completed_at || task.updated_at;
    const stamp = new Date(raw);
    const completedDay = Number.isNaN(stamp.getTime()) ? null : new Date(stamp.getFullYear(), stamp.getMonth(), stamp.getDate());
    if (!completedDay) groups.older.push(task);
    else if (completedDay.getTime() === today.getTime()) groups.today.push(task);
    else if (completedDay.getTime() === yesterday.getTime()) groups.yesterday.push(task);
    else if (completedDay >= monday) groups.thisWeek.push(task);
    else groups.older.push(task);
  }
  for (const group of Object.values(groups)) group.sort((a, b) => new Date(b.completed_at || b.updated_at).getTime() - new Date(a.completed_at || a.updated_at).getTime());
  return groups;
}

export function pageMobileOlderTasks(tasks: LocalTask[], visible = 10): LocalTask[] {
  return tasks.slice(0, Math.max(10, visible));
}
