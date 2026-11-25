export type CompletionGroupKey = 'today' | 'yesterday' | 'thisWeek' | 'older';

export interface CompletionTimestampSource {
  completedAt?: string;
  updatedAt: string;
}

export type CompletionGroups<T> = Record<CompletionGroupKey, T[]>;

export function localDateKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function localStartOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function getMonday(date: Date): Date {
  const monday = localStartOfDay(date);
  const daysSinceMonday = (monday.getDay() + 6) % 7;
  monday.setDate(monday.getDate() - daysSinceMonday);
  return monday;
}

export function completionTimestamp(task: CompletionTimestampSource): Date | null {
  const value = task.completedAt || task.updatedAt;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function groupCompletedTasks<T extends CompletionTimestampSource>(
  tasks: T[],
  now = new Date(),
): CompletionGroups<T> {
  const today = localDateKey(now);
  const yesterdayDate = localStartOfDay(now);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = localDateKey(yesterdayDate);
  const weekStart = getMonday(now);
  const groups: CompletionGroups<T> = { today: [], yesterday: [], thisWeek: [], older: [] };

  for (const task of tasks) {
    const timestamp = completionTimestamp(task);
    if (!timestamp) {
      groups.older.push(task);
      continue;
    }
    const key = localDateKey(timestamp);
    if (key === today) groups.today.push(task);
    else if (key === yesterday) groups.yesterday.push(task);
    else if (timestamp >= weekStart && timestamp < localStartOfDay(yesterdayDate)) groups.thisWeek.push(task);
    else groups.older.push(task);
  }

  for (const group of Object.values(groups)) {
    group.sort((a, b) => (completionTimestamp(b)?.getTime() ?? 0) - (completionTimestamp(a)?.getTime() ?? 0));
  }
  return groups;
}

export function pageOlderTasks<T>(tasks: T[], visibleCount: number, pageSize = 10): T[] {
  return tasks.slice(0, Math.max(pageSize, visibleCount));
}
