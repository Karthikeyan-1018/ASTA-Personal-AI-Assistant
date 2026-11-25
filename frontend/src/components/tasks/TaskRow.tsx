import React from 'react';
import { ArchiveRestore, Ban, Calendar, CheckCircle2, Circle, Edit2, MoreHorizontal, Trash2 } from 'lucide-react';
import type { TaskItem } from '../../types/task.types';
import { TASK_STATUS_LABELS, confirmedTaskStatus, isTaskCancellable } from '../../utils/taskStatus';

type Props = {
  task: TaskItem;
  isArchived: boolean;
  isDuplicate: boolean;
  isMutating: boolean;
  onToggle: (task: TaskItem) => void;
  onEdit: (task: TaskItem) => void;
  onCancel: (task: TaskItem) => void;
  onDelete: (task: TaskItem) => void;
  onRestore: (task: TaskItem) => void;
};

function dueLabel(task: TaskItem): { text: string; overdue: boolean } {
  if (!task.dueDate) return { text: '', overdue: false };
  const [year, month, day] = task.dueDate.split('-').map(Number);
  const due = new Date(year, month - 1, day);
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const dueKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const dayDelta = Math.round((Date.UTC(year, month - 1, day) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86_400_000);
  const time = task.dueTime ? `, ${new Date(2000, 0, 1, Number(task.dueTime.slice(0, 2)), Number(task.dueTime.slice(3, 5))).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '';
  if (dayDelta < 0) return { text: `Overdue by ${Math.abs(dayDelta)} day${Math.abs(dayDelta) === 1 ? '' : 's'}${time}`, overdue: true };
  if (dueKey === todayKey) return { text: `Due today${time}`, overdue: false };
  if (dayDelta === 1) return { text: `Due tomorrow${time}`, overdue: false };
  return { text: `Due ${due.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}${time}`, overdue: false };
}

function completedLabel(task: TaskItem): { text: string; title: string } {
  const value = task.completedAt || task.updatedAt;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { text: 'Completed', title: value };
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const dayLabel = localKey(date) === localKey(today)
    ? 'today'
    : localKey(date) === localKey(yesterday)
      ? 'yesterday'
      : date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return { text: `Completed ${dayLabel}, ${time}`, title: value };
}

export const TaskRow: React.FC<Props> = ({ task, isArchived, isDuplicate, isMutating, onToggle, onEdit, onCancel, onDelete, onRestore }) => {
  const completed = task.completed || task.status === 'completed';
  const status = confirmedTaskStatus(task);
  const due = dueLabel(task);
  const completedAt = completed ? completedLabel(task) : null;

  return <article className={`group flex min-w-0 flex-col justify-between gap-3 rounded-2xl border p-4 transition-all duration-200 sm:flex-row sm:items-center ${completed ? 'border-emerald-900/50 bg-slate-950/45' : 'border-slate-800/90 bg-slate-900/50 hover:border-indigo-500/40 hover:bg-slate-900/80 shadow-md'}`}>
    <div className="flex min-w-0 flex-1 items-start gap-3.5">
      <button type="button" onClick={() => onToggle(task)} disabled={status === 'cancelled' || status === 'unknown' || isMutating || isArchived} aria-label={`${completed ? 'Reopen' : 'Complete'} task: ${task.title}`} title={completed ? 'Mark incomplete' : 'Mark complete'} className="mt-0.5 shrink-0 rounded-md text-slate-300 transition hover:text-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:cursor-not-allowed disabled:opacity-50">
        {completed ? <CheckCircle2 className="h-5 w-5 text-emerald-400" /> : <Circle className="h-5 w-5" />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className={`min-w-0 max-w-full text-sm font-semibold break-words [overflow-wrap:anywhere] ${completed ? 'text-slate-300 line-through decoration-1' : status === 'cancelled' ? 'text-slate-300' : 'text-slate-100'}`}>
            {task.title}
          </span>
          {isDuplicate && <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">Duplicate?</span>}
          <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${task.priority === 'critical' ? 'border border-rose-500/40 bg-rose-500/15 text-rose-200' : task.priority === 'high' ? 'border border-amber-500/40 bg-amber-500/15 text-amber-200' : task.priority === 'medium' ? 'border border-indigo-500/30 bg-indigo-500/10 text-indigo-200' : 'border border-slate-700 bg-slate-800 text-slate-300'}`}>{task.priority}</span>
          <span className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${task.status === 'in_progress' ? 'border border-cyan-500/30 bg-cyan-500/15 text-cyan-200' : completed ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-200' : task.status === 'cancelled' ? 'border border-rose-500/30 bg-rose-500/10 text-rose-200' : 'border border-slate-700 bg-slate-800 text-slate-300'}`}>{TASK_STATUS_LABELS[task.status]}</span>
        </div>
        {task.description && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-300">{task.description}</p>}
        <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-slate-300">
          <span className="rounded bg-slate-800/80 px-2 py-0.5 font-medium text-slate-200">{task.category}</span>
          {completedAt ? <time title={completedAt.title} className="flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />{completedAt.text}</time> : task.dueDate ? <span className={`flex items-center gap-1 ${due.overdue ? 'font-semibold text-amber-200' : 'text-slate-300'}`}><Calendar className={`h-3.5 w-3.5 ${due.overdue ? 'text-rose-300' : 'text-slate-300'}`} aria-hidden="true" />{due.text}</span> : <span>No due date</span>}
          {task.tags?.map((tag) => <span key={tag} className="text-slate-300">#{tag}</span>)}
        </div>
      </div>
    </div>
    <div className="flex shrink-0 items-center justify-end gap-1 border-t border-slate-800/70 pt-2 sm:border-t-0 sm:pt-0">
      {!isArchived && <button type="button" onClick={() => onEdit(task)} disabled={isMutating} aria-label={`Edit task ${task.title}`} title="Edit task" className="hidden rounded-xl p-2 text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-50 sm:inline-flex"><Edit2 className="h-4 w-4" /></button>}
      {!isArchived && isTaskCancellable(task) && <button type="button" onClick={() => onCancel(task)} disabled={isMutating} aria-label={`Cancel task ${task.title}`} title="Cancel task" className="hidden rounded-xl p-2 text-slate-300 hover:bg-slate-800 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-50 sm:inline-flex"><Ban className="h-4 w-4" /></button>}
      {!isArchived && <button type="button" onClick={() => onDelete(task)} disabled={isMutating} aria-label={`Delete task ${task.title}`} title="Delete task" className="hidden rounded-xl p-2 text-slate-300 hover:bg-slate-800 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-50 sm:inline-flex"><Trash2 className="h-4 w-4" /></button>}
      {isArchived && <button type="button" onClick={() => onRestore(task)} aria-label={`Restore ${task.title} from archive`} title="Restore from archive" className="hidden rounded-xl p-2 text-indigo-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:inline-flex"><ArchiveRestore className="h-4 w-4" /></button>}
      <details className="relative">
        <summary aria-label={`More actions for ${task.title}`} className="list-none cursor-pointer rounded-xl p-2 text-slate-300 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"><MoreHorizontal className="h-4 w-4" aria-hidden="true" /></summary>
        <div className="absolute right-0 top-full z-20 mt-1 min-w-44 rounded-xl border border-slate-700 bg-slate-900 p-1 shadow-xl">
          {isArchived ? <button type="button" onClick={() => onRestore(task)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-indigo-100 hover:bg-slate-800"><ArchiveRestore className="h-3.5 w-3.5" /> Restore</button> : <>
            <button type="button" onClick={() => onEdit(task)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-200 hover:bg-slate-800"><Edit2 className="h-3.5 w-3.5" /> Edit</button>
            {isTaskCancellable(task) && <button type="button" onClick={() => onCancel(task)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-200 hover:bg-slate-800"><Ban className="h-3.5 w-3.5" /> Cancel</button>}
            <button type="button" onClick={() => onDelete(task)} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-200 hover:bg-rose-500/10"><Trash2 className="h-3.5 w-3.5" /> Delete</button>
            {isDuplicate && <button type="button" onClick={() => onDelete(task)} className="w-full rounded-lg px-3 py-2 text-left text-xs font-semibold text-amber-200 hover:bg-amber-500/10">Delete duplicate</button>}
          </>}
        </div>
      </details>
    </div>
  </article>;
};
