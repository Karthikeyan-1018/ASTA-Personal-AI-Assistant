import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { TaskItem } from '../../types/task.types';
import { groupCompletedTasks, pageOlderTasks, type CompletionGroupKey } from '../../utils/completedTaskGroups';

const STORAGE_KEY = 'asta-task-completion-groups-v1';
const groupTitles: Record<CompletionGroupKey, string> = {
  today: 'Completed today',
  yesterday: 'Yesterday',
  thisWeek: 'Earlier this week',
  older: 'Older',
};
const completionGroupKeys: CompletionGroupKey[] = ['today', 'yesterday', 'thisWeek', 'older'];

type Props = {
  status: string;
  tasks: TaskItem[];
  activeTasks: TaskItem[];
  cancelledTasks: TaskItem[];
  remainingCompleted: number;
  loadingMoreOlder: boolean;
  onLoadMoreOlder: () => Promise<void>;
  filtersActive: boolean;
  onNewTask: () => void;
  renderTask: (task: TaskItem) => React.ReactNode;
};

function initialCollapsedState(): Record<CompletionGroupKey, boolean> {
  const defaults = { today: false, yesterday: true, thisWeek: true, older: true };
  if (typeof window === 'undefined') return defaults;
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null');
    return { ...defaults, ...(stored || {}) };
  } catch {
    return defaults;
  }
}

export const TaskGroups: React.FC<Props> = ({ status, tasks, activeTasks, cancelledTasks, remainingCompleted, loadingMoreOlder, onLoadMoreOlder, filtersActive, onNewTask, renderTask }) => {
  const [collapsed, setCollapsed] = useState(initialCollapsedState);
  const [olderVisibleCount, setOlderVisibleCount] = useState(10);
  const [announcement, setAnnouncement] = useState('');
  const showMoreRef = useRef<HTMLButtonElement>(null);
  const groups = useMemo(() => groupCompletedTasks(tasks), [tasks]);
  const completedView = status === 'completed' || status === 'archived';
  const allView = status === 'all';

  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(collapsed)); } catch { /* storage may be disabled */ }
  }, [collapsed]);

  if (!completedView && !allView) {
    if (status === 'pending' || status === 'in_progress') {
      return activeTasks.length ? <div className="space-y-3">{activeTasks.map(renderTask)}</div> : (
        <div className="rounded-2xl border border-slate-800/80 bg-slate-900/30 px-4 py-3 text-sm text-slate-200">
          <span>{status === 'pending' ? 'Nothing pending. Nice work.' : 'Nothing in progress.'}</span>
          <button type="button" onClick={onNewTask} className="ml-2 font-semibold text-indigo-300 underline underline-offset-2">New Task</button>
        </div>
      );
    }
    return cancelledTasks.length ? <div className="space-y-3">{cancelledTasks.map(renderTask)}</div> : null;
  }

  const toggleGroup = (key: CompletionGroupKey) => {
    setCollapsed((current) => ({ ...current, [key]: !current[key] }));
  };
  const renderGroup = (key: CompletionGroupKey, tasksInGroup: TaskItem[], total = tasksInGroup.length) => {
    if (!tasksInGroup.length) return null;
    const expanded = filtersActive && tasksInGroup.length > 0 ? true : !collapsed[key];
    const paged = key === 'older' && !filtersActive ? pageOlderTasks(tasksInGroup, olderVisibleCount) : tasksInGroup;
    const canShowMore = key === 'older' && !filtersActive && paged.length < total;
    const canShowLess = key === 'older' && !filtersActive && olderVisibleCount > 10;
    const id = `completed-group-${key}`;
    return <section key={key} className="space-y-2">
      <button type="button" aria-expanded={expanded} aria-controls={id} onClick={() => toggleGroup(key)} className="sticky top-0 z-10 flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/95 px-3 text-left text-sm font-semibold text-slate-200 shadow-sm backdrop-blur focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
        {expanded ? <ChevronDown className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />}
        <span>{groupTitles[key]} ({tasksInGroup.length})</span>
      </button>
      {expanded && <div id={id} className="space-y-3">{paged.map(renderTask)}
        {canShowMore && <button ref={showMoreRef} type="button" disabled={loadingMoreOlder} onClick={async () => {
          if (olderVisibleCount < tasksInGroup.length) setOlderVisibleCount((count) => Math.min(count + 10, tasksInGroup.length));
          else {
            await onLoadMoreOlder();
            setOlderVisibleCount((count) => count + 10);
          }
          requestAnimationFrame(() => showMoreRef.current?.focus());
        }} className="min-h-11 w-full rounded-xl border border-slate-800 bg-slate-900/60 px-4 text-sm font-semibold text-indigo-300 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-60">{loadingMoreOlder ? 'Loading…' : 'Show 10 more'}</button>}
        {canShowLess && <button type="button" onClick={() => setOlderVisibleCount(10)} className="min-h-11 w-full rounded-xl px-4 text-sm font-semibold text-slate-300 hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">Show less</button>}
      </div>}
    </section>;
  };

  return <div className="space-y-5">
    {allView && (activeTasks.length > 0
      ? <section aria-label="Active tasks" className="space-y-3">{activeTasks.map(renderTask)}</section>
      : <div className="rounded-xl border border-slate-800/80 bg-slate-900/30 px-4 py-3 text-sm text-slate-200">All caught up. <button type="button" onClick={onNewTask} className="font-semibold text-indigo-300 underline underline-offset-2">New Task</button></div>)}
    {completionGroupKeys.map((key) => renderGroup(key, groups[key]))}
    {remainingCompleted > 0 && status !== 'archived' && !filtersActive && <button type="button" disabled={loadingMoreOlder} onClick={async () => { await onLoadMoreOlder(); setAnnouncement(`${Math.min(10, remainingCompleted)} more completed tasks loaded`); }} className="min-h-11 w-full rounded-xl border border-slate-800 bg-slate-900/60 px-4 text-sm font-semibold text-indigo-300 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-60">{loadingMoreOlder ? 'Loading…' : `Show 10 more completed (${remainingCompleted} remaining)`}</button>}
    {allView && cancelledTasks.length > 0 && <details className="rounded-xl border border-slate-800/80 bg-slate-900/30">
      <summary className="cursor-pointer px-3 py-3 text-sm font-semibold text-slate-300">Cancelled ({cancelledTasks.length})</summary>
      <div className="space-y-3 px-3 pb-3">{cancelledTasks.map(renderTask)}</div>
    </details>}
    <div className="sr-only" aria-live="polite">{announcement}</div>
  </div>;
};
