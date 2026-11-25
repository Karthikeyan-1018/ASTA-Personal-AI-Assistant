import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  X,
  CheckSquare,
  BarChart3,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Ban,
  Clock3,
  AlertCircle,
  Archive,
  Filter,
} from 'lucide-react';
import { useTaskStore } from '../stores/task.store';
import type { TaskItem, TaskPriority, TaskCategory, TaskStatus } from '../types/task.types';
import {
  TASK_STATUS_LABELS,
  confirmedTaskStatus,
} from '../utils/taskStatus';
import { TaskGroups } from '../components/tasks/TaskGroups';
import { TaskRow } from '../components/tasks/TaskRow';
import { localDateKey } from '../utils/completedTaskGroups';

type TimePeriod = 'AM' | 'PM' | '';

function parseClockTime(value?: string): {
  hour: string;
  minute: string;
  period: TimePeriod;
} {
  if (!value) return { hour: '', minute: '', period: '' };
  const [rawHour, minute = '00'] = value.split(':');
  const hour24 = Number(rawHour);
  if (!Number.isInteger(hour24) || hour24 < 0 || hour24 > 23) {
    return { hour: '', minute: '', period: '' };
  }
  return {
    hour: String(hour24 % 12 || 12),
    minute: minute.slice(0, 2).padStart(2, '0'),
    period: hour24 >= 12 ? 'PM' : 'AM',
  };
}

function formatClockTime(hour: string, minute: string, period: TimePeriod): string | null {
  if (!hour && !minute && !period) return null;
  if (!/^(?:[1-9]|1[0-2])$/.test(hour)) return null;
  if (!/^\d{1,2}$/.test(minute) || Number(minute) > 59 || !period) return null;
  const hour12 = Number(hour) % 12;
  const hour24 = hour12 + (period === 'PM' ? 12 : 0);
  return `${String(hour24).padStart(2, '0')}:${String(Number(minute)).padStart(2, '0')}`;
}

export const Tasks: React.FC = () => {
  const tasks = useTaskStore((s) => s.tasks);
  const archivedTaskIds = useTaskStore((s) => s.archivedTaskIds);
  const isLoading = useTaskStore((s) => s.isLoading);
  const error = useTaskStore((s) => s.error);
  const fetchTasks = useTaskStore((s) => s.fetchTasks);
  const completedTotal = useTaskStore((s) => s.completedTotal);
  const isLoadingMoreCompleted = useTaskStore((s) => s.isLoadingMoreCompleted);
  const loadMoreCompleted = useTaskStore((s) => s.loadMoreCompleted);
  const filter = useTaskStore((s) => s.filter);
  const setFilter = useTaskStore((s) => s.setFilter);
  const resetFilter = useTaskStore((s) => s.resetFilter);
  const addTask = useTaskStore((s) => s.addTask);
  const updateTask = useTaskStore((s) => s.updateTask);
  const deleteTask = useTaskStore((s) => s.deleteTask);
  const toggleTaskCompleted = useTaskStore((s) => s.toggleTaskCompleted);
  const cancelTask = useTaskStore((s) => s.cancelTask);
  const mutatingIds = useTaskStore((s) => s.mutatingIds);
  const archiveCompleted = useTaskStore((s) => s.archiveCompleted);
  const restoreArchived = useTaskStore((s) => s.restoreArchived);
  const clearTaskError = useTaskStore((s) => s.clearError);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [cancelTarget, setCancelTarget] = useState<TaskItem | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSaving, setFormSaving] = useState(false);
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [filtersSheetOpen, setFiltersSheetOpen] = useState(false);
  const [archiveToast, setArchiveToast] = useState<string[]>([]);
  const [completionUndo, setCompletionUndo] = useState<TaskItem | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const toastTimerRef = useRef<number | null>(null);
  const completionTimerRef = useRef<number | null>(null);
  const [draftPriority, setDraftPriority] = useState(filter.priority);
  const [draftCategory, setDraftCategory] = useState(filter.category);

  useEffect(() => () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    if (completionTimerRef.current !== null) window.clearTimeout(completionTimerRef.current);
  }, []);

  const handleArchiveCompleted = async () => {
    setIsArchiving(true);
    setArchiveError(null);
    let loadedCount = useTaskStore.getState().tasks.filter((task) => task.completed || task.status === 'completed').length;
    const total = useTaskStore.getState().completedTotal;
    while (loadedCount < total) {
      await loadMoreCompleted();
      const nextCount = useTaskStore.getState().tasks.filter((task) => task.completed || task.status === 'completed').length;
      if (nextCount <= loadedCount) {
        setArchiveError('Could not load all completed tasks. Retry before archiving.');
        setIsArchiving(false);
        return;
      }
      loadedCount = nextCount;
    }
    const ids = useTaskStore.getState().tasks
      .filter((task) => !useTaskStore.getState().archivedTaskIds.includes(task.id) && (task.completed || task.status === 'completed'))
      .map((task) => task.id);
    if (!ids.length) { setIsArchiving(false); setArchiveConfirmOpen(false); return; }
    const archived = archiveCompleted(ids);
    setArchiveConfirmOpen(false);
    setIsArchiving(false);
    setArchiveToast(archived);
    setFilter({ status: 'all' });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setArchiveToast([]), 8000);
  };

  const handleUndoArchive = () => {
    restoreArchived(archiveToast);
    setAnnouncement(`${archiveToast.length} completed task${archiveToast.length === 1 ? '' : 's'} restored.`);
    setArchiveToast([]);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
  };

  // Form state
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formCategory, setFormCategory] = useState<TaskCategory>('General');
  const [formPriority, setFormPriority] = useState<TaskPriority>('medium');
  const [formStatus, setFormStatus] = useState<TaskStatus>('pending');
  const [formDueDate, setFormDueDate] = useState('');
  const [formDueHour, setFormDueHour] = useState('');
  const [formDueMinute, setFormDueMinute] = useState('');
  const [formDuePeriod, setFormDuePeriod] = useState<TimePeriod>('');
  const formScrollRef = useRef<HTMLFormElement>(null);
  const [visualViewportRect, setVisualViewportRect] = useState<{
    top: number;
    height: number;
  } | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const viewport = window.visualViewport;
    const updateViewport = () => {
      setVisualViewportRect(
        viewport
          ? { top: viewport.offsetTop, height: viewport.height }
          : { top: 0, height: window.innerHeight },
      );
    };
    updateViewport();
    viewport?.addEventListener('resize', updateViewport);
    viewport?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    return () => {
      viewport?.removeEventListener('resize', updateViewport);
      viewport?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
      setVisualViewportRect(null);
    };
  }, [modalOpen]);

  const openCreateModal = () => {
    setEditingTask(null);
    setFormTitle('');
    setFormDesc('');
    setFormCategory('General');
    setFormPriority('medium');
    setFormStatus('pending');
    setFormDueDate('');
    setFormDueHour('');
    setFormDueMinute('');
    setFormDuePeriod('');
    setFormError(null);
    clearTaskError();
    setModalOpen(true);
  };

  const openEditModal = (task: TaskItem) => {
    setEditingTask(task);
    setFormTitle(task.title);
    setFormDesc(task.description || '');
    setFormCategory(task.category);
    setFormPriority(task.priority);
    setFormStatus(task.status);
    setFormDueDate(task.dueDate || '');
    const time = parseClockTime(task.dueTime?.slice(0, 5));
    setFormDueHour(time.hour);
    setFormDueMinute(time.minute);
    setFormDuePeriod(time.period);
    setFormError(null);
    clearTaskError();
    setModalOpen(true);
  };

  const openCancelDialog = (task: TaskItem) => {
    setCancelTarget(task);
    setCancelError(null);
  };

  const closeCancelDialog = () => {
    if (cancelTarget && mutatingIds.includes(cancelTarget.id)) return;
    setCancelTarget(null);
    setCancelError(null);
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;

    const targetId = cancelTarget.id;
    const confirmed = await cancelTask(targetId);

    if (confirmed) {
      setCancelTarget(null);
      setCancelError(null);
      return;
    }

    // Keep the dialog open with the actual backend error and allow Retry.
    setCancelError(
      useTaskStore.getState().error ||
        'Task could not be cancelled. Previous status was preserved.'
    );
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formSaving) return;
    if (!formTitle.trim()) {
      setFormError('Add a task title before saving.');
      document.getElementById('task-form-title-input')?.focus();
      return;
    }
    const timeStarted = Boolean(formDueHour || formDueMinute || formDuePeriod);
    if (timeStarted && !formDueDate) {
      setFormError('Choose a due date before setting a due time.');
      document.getElementById('task-form-due-date')?.focus();
      return;
    }
    const dueTime = formatClockTime(formDueHour, formDueMinute, formDuePeriod);
    if (formDueDate && timeStarted && !dueTime) {
      setFormError('Enter an hour from 1–12, minutes from 00–59, and choose AM or PM.');
      const missingField = !formDueHour
        ? document.getElementById('task-form-due-hour')
        : !formDueMinute
          ? document.getElementById('task-form-due-minute')
          : document.querySelector<HTMLButtonElement>('#task-form-due-period button');
      missingField?.focus();
      return;
    }

    setFormSaving(true);
    setFormError(null);
    clearTaskError();

    try {
      const data = {
        title: formTitle.trim(),
        description: formDesc.trim() || undefined,
        category: formCategory,
        priority: formPriority,
        status: formStatus,
        dueDate: formDueDate || undefined,
        dueTime: formDueDate ? dueTime || undefined : undefined,
      };
      if (editingTask) {
        await updateTask(editingTask.id, {
          ...data,
          dueDate: formDueDate || null,
          dueTime: formDueDate ? dueTime : null,
        });
      } else {
        await addTask(data);
      }

      const saveError = useTaskStore.getState().error;
      if (saveError) {
        setFormError(saveError);
        return;
      }

      setModalOpen(false);
    } finally {
      setFormSaving(false);
    }
  };

  const keepFocusedFieldVisible = (event: React.FocusEvent<HTMLFormElement>) => {
    const field = event.target;
    if (!(field instanceof HTMLElement) || !formScrollRef.current) return;
    window.requestAnimationFrame(() => {
      const container = formScrollRef.current;
      if (!container) return;
      const fieldRect = field.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      if (fieldRect.bottom > containerRect.bottom - 16) {
        container.scrollTo({
          top: container.scrollTop + fieldRect.bottom - containerRect.bottom + 24,
          behavior: 'smooth',
        });
      } else if (fieldRect.top < containerRect.top + 16) {
        container.scrollTo({
          top: container.scrollTop - (containerRect.top - fieldRect.top) - 24,
          behavior: 'smooth',
        });
      }
    });
  };

  const editingStatus = editingTask ? confirmedTaskStatus(editingTask) : null;
  const statusLocked =
    editingStatus === 'cancelled' || editingStatus === 'unknown';

  // Filter logic
  const filteredTasks = tasks.filter((t) => {
    const isArchived = archivedTaskIds.includes(t.id);
    if (filter.status === 'archived' ? !isArchived : isArchived) return false;
    if (filter.status === 'completed') { if (!(t.completed || t.status === 'completed')) return false; }
    else if (filter.status !== 'all' && filter.status !== 'archived' && t.status !== filter.status) return false;
    if (filter.priority !== 'all' && t.priority !== filter.priority) return false;
    if (filter.category !== 'all' && t.category !== filter.category) return false;
    if (filter.search.trim()) {
      const q = filter.search.toLowerCase();
      const matchTitle = t.title.toLowerCase().includes(q);
      const matchDesc = t.description?.toLowerCase().includes(q);
      const matchTag = t.tags?.some((tag) => tag.toLowerCase().includes(q));
      if (!matchTitle && !matchDesc && !matchTag) return false;
    }
    return true;
  });

  const isCompleted = (task: TaskItem) => task.completed || task.status === 'completed';
  const isActive = (task: TaskItem) => !isCompleted(task) && (task.status === 'pending' || task.status === 'in_progress');
  const priorityOrder: Record<TaskPriority, number> = { critical: 4, high: 3, medium: 2, low: 1 };
  const activeTasks = filteredTasks.filter(isActive).sort((a, b) =>
    (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31') || priorityOrder[b.priority] - priorityOrder[a.priority]
  );
  const completedTasks = filteredTasks.filter(isCompleted);
  const cancelledTasks = filteredTasks.filter((task) => task.status === 'cancelled' || task.status === 'unknown');
  const filtersActive = Boolean(filter.search.trim() || filter.priority !== 'all' || filter.category !== 'all');
  const archiveCandidates = tasks.filter((task) => !archivedTaskIds.includes(task.id) && isCompleted(task));

  useEffect(() => {
    if (!filtersActive) return;
    let cancelled = false;
    const loadMatchingHistory = async () => {
      while (!cancelled) {
        const before = useTaskStore.getState().tasks.filter((task) => task.completed || task.status === 'completed').length;
        const total = useTaskStore.getState().completedTotal;
        if (before >= total) break;
        await loadMoreCompleted();
        const after = useTaskStore.getState().tasks.filter((task) => task.completed || task.status === 'completed').length;
        if (after <= before) break;
      }
    };
    void loadMatchingHistory();
    return () => { cancelled = true; };
  }, [filtersActive, loadMoreCompleted]);

  // Task Statistics
  const visibleTasks = tasks.filter((task) => !archivedTaskIds.includes(task.id));
  const completedTodayCount = visibleTasks.filter((task) => isCompleted(task) && localDateKey(new Date(task.completedAt || task.updatedAt || task.createdAt)) === localDateKey(new Date())).length;
  const totalCount = visibleTasks.length;
  const pendingCount = visibleTasks.filter((t) => t.status === 'pending').length;
  const inProgressCount = visibleTasks.filter((t) => t.status === 'in_progress').length;
  const completedCount = visibleTasks.filter(isCompleted).length;
  const criticalCount = visibleTasks.filter((t) => t.priority === 'critical' && !isCompleted(t)).length;
  const completionRate = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  const duplicateIds = useMemo(() => {
    const signatures = new Map<string, string[]>();
    for (const task of tasks) {
      const key = `${task.title.trim().toLocaleLowerCase()}|${task.category}|${task.dueDate || ''}`;
      signatures.set(key, [...(signatures.get(key) || []), task.id]);
    }
    return new Set(Array.from(signatures.values()).filter((ids) => ids.length > 1).flat());
  }, [tasks]);

  const handleToggleTask = async (task: TaskItem) => {
    const wasCompleted = isCompleted(task);
    await toggleTaskCompleted(task.id);
    const current = useTaskStore.getState().tasks.find((item) => item.id === task.id);
    if (wasCompleted && current && !isCompleted(current)) {
      setCompletionUndo(task);
      if (completionTimerRef.current !== null) window.clearTimeout(completionTimerRef.current);
      completionTimerRef.current = window.setTimeout(() => setCompletionUndo(null), 8000);
    }
  };

  const renderTaskCard = (task: TaskItem) => <TaskRow
    key={task.id}
    task={task}
    isArchived={archivedTaskIds.includes(task.id)}
    isDuplicate={duplicateIds.has(task.id)}
    isMutating={mutatingIds.includes(task.id)}
    onToggle={(item) => { void handleToggleTask(item); }}
    onEdit={openEditModal}
    onCancel={openCancelDialog}
    onDelete={(item) => {
      if (duplicateIds.has(item.id) && !window.confirm(`Delete duplicate task “${item.title}”?`)) return;
      void deleteTask(item.id);
    }}
    onRestore={(item) => restoreArchived([item.id])}
  />;

  const undoReopen = async () => {
    if (!completionUndo) return;
    await toggleTaskCompleted(completionUndo.id);
    setCompletionUndo(null);
    if (completionTimerRef.current !== null) window.clearTimeout(completionTimerRef.current);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* Header with Title & Action */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Task Management
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Track, prioritize, and execute automated and assistant-directed tasks.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
              className="hidden items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 active:scale-[0.98] sm:inline-flex sm:text-sm"
        >
          <Plus className="h-4 w-4" />
          <span>New Task</span>
        </button>
      </div>

      {/* Data reliability banner: never replace confirmed data with mock data */}
      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              <p className="text-xs font-semibold text-rose-200">Task service error</p>
              <p className="mt-0.5 text-[11px] text-rose-200/80">{error}</p>
              <p className="mt-1 text-[10px] text-rose-200/60">
                Last confirmed task data is preserved until a refresh succeeds.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void fetchTasks();
            }}
            disabled={isLoading}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Task Statistics Bar */}
      <div className="flex gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-5 sm:overflow-visible sm:gap-4">
        <button type="button" onClick={() => setFilter({ status: 'completed' })} className="min-w-32 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-left transition hover:border-emerald-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
          <p className="text-xs font-medium text-emerald-300">Completed today</p>
          <p className="mt-2 text-2xl font-bold text-white">{completedTodayCount}</p>
        </button>

        <button type="button" onClick={() => setFilter({ status: 'pending' })} className="min-w-32 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-left transition hover:border-amber-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
          <p className="text-xs text-amber-400 font-medium">Pending</p>
          <p className="mt-2 text-2xl font-bold text-white">{pendingCount}</p>
        </button>

        <button type="button" onClick={() => setFilter({ status: 'in_progress' })} className="min-w-32 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-left transition hover:border-cyan-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
          <p className="text-xs text-cyan-400 font-medium">In Progress</p>
          <p className="mt-2 text-2xl font-bold text-white">{inProgressCount}</p>
        </button>

        <button type="button" onClick={() => setFilter({ status: 'completed' })} className="min-w-32 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-left transition hover:border-emerald-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
          <p className="text-xs text-emerald-400 font-medium">Completed</p>
          <p className="mt-2 text-2xl font-bold text-white">{completedCount}</p>
        </button>

        <button type="button" onClick={() => setFilter({ status: 'all' })} className="min-w-36 sm:min-w-0 sm:col-span-1 rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-left transition hover:border-indigo-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
          <div className="flex items-center justify-between">
            <p className="text-xs text-indigo-400 font-medium">Completion Rate</p>
            <BarChart3 className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-white">{completionRate}%</span>
            {criticalCount > 0 && (
              <span className="text-[10px] text-rose-400 font-semibold ml-1">
                ({criticalCount} critical)
              </span>
            )}
          </div>
        </button>
      </div>

      {/* Filters and Controls */}
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-800/80 bg-slate-900/30 p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Status Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-800/80 pb-3 lg:border-b-0 lg:pb-0">
          {(['all', 'pending', 'in_progress', 'completed', 'cancelled', 'archived'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter({ status: tab })}
              className={`shrink-0 rounded-xl px-3 py-2 text-xs font-semibold capitalize transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                filter.status === tab
                  ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`}
            >
              {tab.replace('_', ' ')}
            </button>
          ))}
        </div>

        {/* Search & Dropdown Filters */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Search */}
          <div className="relative flex-1 sm:w-48">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={filter.search}
              onChange={(e) => setFilter({ search: e.target.value })}
              placeholder="Search tasks..."
              className="h-10 w-full rounded-xl border border-slate-800 bg-slate-950/80 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-400 focus:border-indigo-500/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            />
          </div>

          <button type="button" onClick={() => { setDraftPriority(filter.priority); setDraftCategory(filter.category); setFiltersSheetOpen(true); }} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/80 px-3 text-xs font-semibold text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:hidden">
            <Filter className="h-4 w-4" aria-hidden="true" /> Filters
          </button>

          {/* Priority and category dropdowns */}
          <select
            aria-label="Filter by priority"
            value={filter.priority}
            onChange={(e) => setFilter({ priority: e.target.value as any })}
            className="hidden h-10 rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:block"
          >
            <option value="all">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>

          {/* Category dropdown */}
          <select
            aria-label="Filter by category"
            value={filter.category}
            onChange={(e) => setFilter({ category: e.target.value as any })}
            className="hidden h-10 rounded-xl border border-slate-800 bg-slate-950/80 px-2.5 text-xs text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:block"
          >
            <option value="all">All Categories</option>
            <option value="Security">Security</option>
            <option value="Memory">Memory</option>
            <option value="System">System</option>
            <option value="Development">Development</option>
            <option value="General">General</option>
          </select>

          {(filter.status !== 'all' ||
            filter.priority !== 'all' ||
            filter.category !== 'all' ||
            filter.search) && (
            <button
              type="button"
              onClick={resetFilter}
              className="rounded-xl border border-slate-800 p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              title="Reset filters"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          {archiveCandidates.length > 0 && filter.status !== 'archived' && (
            <button
              type="button"
              onClick={() => setArchiveConfirmOpen(true)}
              className="hidden rounded-xl border border-slate-800 bg-slate-900/60 px-2.5 py-2 text-xs font-semibold text-slate-200 hover:border-indigo-500/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 sm:inline-flex"
            >
              <Archive className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Archive completed
            </button>
          )}
        </div>
      </div>

      {/* Grouped task list */}
      <div className="space-y-3" aria-busy={isLoading}>
        {isLoading && tasks.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-800/80 bg-slate-900/30 p-12 text-sm text-slate-300" role="status">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" /> Loading tasks…
          </div>
        ) : filter.status !== 'all' && filter.status !== 'pending' && filter.status !== 'in_progress' && filteredTasks.length === 0 ? (
          <div className="rounded-2xl border border-slate-800/80 bg-slate-900/30 p-8 text-center" role="status">
            <CheckSquare className="mx-auto h-10 w-10 text-slate-400" />
            <p className="mt-3 text-sm font-semibold text-slate-200">{filter.status === 'archived' ? 'No archived tasks' : filter.search ? 'No tasks match this view' : 'Nothing completed yet'}</p>
            <p className="mt-1 text-xs text-slate-300">{filter.search ? 'Try another search or adjust your filters.' : 'Tasks remain available here when you complete them.'}</p>
          </div>
        ) : (
          <TaskGroups
            status={filter.status}
            tasks={completedTasks}
            activeTasks={activeTasks}
            cancelledTasks={cancelledTasks}
            remainingCompleted={Math.max(0, completedTotal - tasks.filter((task) => task.completed || task.status === 'completed').length)}
            loadingMoreOlder={isLoadingMoreCompleted}
            onLoadMoreOlder={loadMoreCompleted}
            filtersActive={filtersActive}
            onNewTask={openCreateModal}
            renderTask={renderTaskCard}
          />
        )}
      </div>
      <div className="sr-only" aria-live="polite">{announcement}</div>
      <button type="button" onClick={openCreateModal} aria-label="Create a new task" className="fixed bottom-24 right-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600 text-white shadow-xl shadow-indigo-950/50 transition hover:bg-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 sm:hidden">
        <Plus className="h-5 w-5" aria-hidden="true" />
      </button>

      {filtersSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/60 sm:hidden" role="dialog" aria-modal="true" aria-labelledby="task-filter-sheet-title" onMouseDown={(event) => { if (event.target === event.currentTarget) setFiltersSheetOpen(false); }}>
          <div className="w-full space-y-4 rounded-t-3xl border border-slate-700 bg-slate-950 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl">
            <div className="flex items-center justify-between"><h2 id="task-filter-sheet-title" className="text-base font-bold text-white">Task filters</h2><button type="button" onClick={() => setFiltersSheetOpen(false)} aria-label="Close filters" className="rounded-lg p-2 text-slate-300 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"><X className="h-4 w-4" /></button></div>
            <label className="block text-sm text-slate-200">Priority<select value={draftPriority} onChange={(event) => setDraftPriority(event.target.value as any)} className="mt-2 h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white"><option value="all">All priorities</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label>
            <label className="block text-sm text-slate-200">Category<select value={draftCategory} onChange={(event) => setDraftCategory(event.target.value as any)} className="mt-2 h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm text-white"><option value="all">All categories</option><option value="Security">Security</option><option value="Memory">Memory</option><option value="System">System</option><option value="Development">Development</option><option value="General">General</option></select></label>
            {archiveCandidates.length > 0 && <button type="button" onClick={() => { setFiltersSheetOpen(false); setArchiveConfirmOpen(true); }} className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-700 px-3 text-sm text-slate-200"><Archive className="h-4 w-4" /> Archive completed tasks</button>}
            <button type="button" onClick={() => { setFilter({ priority: draftPriority, category: draftCategory }); setFiltersSheetOpen(false); }} className="min-h-12 w-full rounded-xl bg-indigo-600 text-sm font-bold text-white">Apply filters</button>
          </div>
        </div>
      )}

      {archiveConfirmOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4" role="alertdialog" aria-modal="true" aria-labelledby="archive-confirm-title" aria-describedby="archive-confirm-copy">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-950 p-5 shadow-2xl">
            <h2 id="archive-confirm-title" className="text-base font-bold text-white">Archive completed tasks?</h2>
            <p id="archive-confirm-copy" className="mt-2 text-sm text-slate-300">Archive {Math.max(0, completedTotal - archivedTaskIds.length)} completed task{Math.max(0, completedTotal - archivedTaskIds.length) === 1 ? '' : 's'}? You can restore them from the Archived tab.</p>
            {archiveError && <p role="alert" className="mt-3 text-sm text-rose-300">{archiveError}</p>}
            <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={isArchiving} onClick={() => setArchiveConfirmOpen(false)} className="min-h-10 rounded-xl px-4 text-sm font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50">Cancel</button><button type="button" disabled={isArchiving} onClick={() => void handleArchiveCompleted()} className="min-h-10 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60">{isArchiving ? 'Loading tasks…' : 'Archive'}</button></div>
          </div>
        </div>
      )}
      {archiveToast.length > 0 && <div role="status" className="fixed bottom-20 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-4 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white shadow-xl"><span>{archiveToast.length} completed task{archiveToast.length === 1 ? '' : 's'} archived</span><button type="button" onClick={handleUndoArchive} className="font-bold text-indigo-300 underline underline-offset-2">Undo</button></div>}
      {completionUndo && <div role="status" className="fixed bottom-20 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-4 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white shadow-xl"><span>Task reopened</span><button type="button" onClick={() => void undoReopen()} className="font-bold text-indigo-300 underline underline-offset-2">Undo</button></div>}
      {/* Modal: Create / Edit Task */}
      {modalOpen && (
        <div
          className="fixed inset-x-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-2 backdrop-blur-sm sm:p-4"
          style={visualViewportRect ? {
            top: `${visualViewportRect.top}px`,
            height: `${visualViewportRect.height}px`,
          } : { top: 0, height: '100dvh' }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-form-title"
        >
          <div className="relative flex max-h-full w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 shadow-2xl">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-5 py-4 sm:px-6">
              <h2 id="task-form-title" className="text-base font-bold text-white">
                {editingTask ? 'Edit Task' : 'Create New Task'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                aria-label="Close task form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              ref={formScrollRef}
              onSubmit={(event) => void handleFormSubmit(event)}
              onFocusCapture={keepFocusedFieldVisible}
              className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6"
            >
              {formError && (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="flex items-start gap-3 rounded-2xl border border-rose-400/30 bg-gradient-to-r from-rose-500/15 to-orange-500/10 p-3.5 shadow-lg shadow-rose-950/20"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-300">
                    <AlertCircle className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-rose-100">Task couldn’t be saved</span>
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-rose-200/80">{formError}</span>
                  </span>
                  <button type="button" onClick={() => setFormError(null)} className="rounded-lg p-1 text-rose-200/70 hover:bg-rose-400/10 hover:text-white" aria-label="Dismiss task error">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}
              <div>
                <label htmlFor="task-form-title-input" className="block text-xs font-medium text-slate-300">Task Title *</label>
                <input
                  id="task-form-title-input"
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Audit filesystem sandbox boundaries"
                  className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500/60 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="task-form-description" className="block text-xs font-medium text-slate-300">Description</label>
                <textarea
                  id="task-form-description"
                  rows={3}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="Additional context or requirements..."
                  className="mt-1 w-full rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500/60 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="task-form-category" className="block text-xs font-medium text-slate-300">Category</label>
                  <select
                    id="task-form-category"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as TaskCategory)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="General">General</option>
                    <option value="Security">Security</option>
                    <option value="Memory">Memory</option>
                    <option value="System">System</option>
                    <option value="Development">Development</option>
                    <option value="Research">Research</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="task-form-priority" className="block text-xs font-medium text-slate-300">Priority</label>
                  <select
                    id="task-form-priority"
                    value={formPriority}
                    onChange={(e) => setFormPriority(e.target.value as TaskPriority)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 text-xs text-slate-200 focus:outline-none"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="task-form-status" className="block text-xs font-medium text-slate-300">Status</label>
                  <select
                    id="task-form-status"
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as TaskStatus)}
                    disabled={statusLocked}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 text-xs text-slate-200 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_progress">In Progress</option>
                    <option value="completed">Completed</option>
                    {statusLocked && editingStatus && (
                      <option value={editingStatus}>
                        {TASK_STATUS_LABELS[editingStatus]}
                      </option>
                    )}
                  </select>
                  {statusLocked && (
                    <p className="mt-1 text-[10px] text-slate-500">
                      Status is fixed by the backend for this task.
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="task-form-due-date" className="block text-xs font-medium text-slate-300">Due Date</label>
                  <input
                    id="task-form-due-date"
                    type="date"
                    value={formDueDate}
                    onChange={(e) => {
                      setFormDueDate(e.target.value);
                      if (!e.target.value) {
                        setFormDueHour('');
                        setFormDueMinute('');
                        setFormDuePeriod('');
                      }
                      setFormError(null);
                    }}
                    aria-invalid={Boolean(formError && formError.includes('due date'))}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 text-xs text-slate-200 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="task-form-due-hour" className="flex items-center gap-1 text-xs font-medium text-slate-300">
                    <Clock3 className="h-3.5 w-3.5 text-indigo-300" /> Due Time <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <div className={`mt-1 flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 p-2 ${!formDueDate ? 'opacity-45' : 'focus-within:border-indigo-500/60'}`}>
                    <input
                      id="task-form-due-hour"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={2}
                      placeholder="HH"
                      aria-label="Due time hour, 1 to 12"
                      disabled={!formDueDate}
                      value={formDueHour}
                      onChange={(event) => {
                        setFormDueHour(event.target.value.replace(/\D/g, '').slice(0, 2));
                        setFormError(null);
                      }}
                      className="h-11 min-w-0 flex-1 rounded-lg bg-slate-950 text-center font-mono text-xl font-semibold text-white placeholder:text-slate-600 focus:outline-none disabled:cursor-not-allowed"
                    />
                    <span aria-hidden="true" className="text-xl font-semibold text-slate-500">:</span>
                    <input
                      id="task-form-due-minute"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      maxLength={2}
                      placeholder="MM"
                      aria-label="Due time minute, 0 to 59"
                      disabled={!formDueDate}
                      value={formDueMinute}
                      onChange={(event) => {
                        setFormDueMinute(event.target.value.replace(/\D/g, '').slice(0, 2));
                        setFormError(null);
                      }}
                      className="h-11 min-w-0 flex-1 rounded-lg bg-slate-950 text-center font-mono text-xl font-semibold text-white placeholder:text-slate-600 focus:outline-none disabled:cursor-not-allowed"
                    />
                    <div id="task-form-due-period" role="group" aria-label="AM or PM" className="grid shrink-0 grid-cols-1 gap-1">
                      {(['AM', 'PM'] as const).map((period) => (
                        <button
                          key={period}
                          type="button"
                          disabled={!formDueDate}
                          aria-pressed={formDuePeriod === period}
                          onClick={() => {
                            setFormDuePeriod((current) => current === period ? '' : period);
                            setFormError(null);
                          }}
                          className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition ${formDuePeriod === period ? 'bg-indigo-500 text-white shadow-sm shadow-indigo-950/40' : 'bg-slate-800 text-slate-400 hover:text-white'} disabled:cursor-not-allowed`}
                        >
                          {period}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500">
                    {formDueDate ? 'Tap the hour or minutes for the number keypad, then choose AM or PM.' : 'Choose a due date first.'}
                  </p>
                </div>
                </div>
              </div>

              <div className="sticky bottom-0 -mx-5 mt-2 flex justify-end gap-2.5 border-t border-slate-800 bg-slate-950/95 px-5 py-3 backdrop-blur sm:-mx-6 sm:px-6">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={formSaving}
                  className="rounded-xl border border-slate-800 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaving}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:cursor-wait disabled:opacity-60"
                >
                  {formSaving ? 'Saving…' : editingTask ? 'Save Changes' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation dialog: cancellation never happens from the card alone */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-task-title"
        >
          <div className="relative w-full max-w-md rounded-3xl border border-slate-800 bg-slate-950 p-6 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2 text-rose-300">
                <Ban className="h-4 w-4" />
              </div>
              <div>
                <h2
                  id="cancel-task-title"
                  className="text-base font-bold text-white"
                >
                  Cancel task
                </h2>
                <p className="mt-1 text-xs text-slate-300">
                  Cancel <span className="font-semibold">{cancelTarget.title}</span>?
                </p>
              </div>
            </div>

            <p className="mt-4 text-[11px] leading-relaxed text-slate-400">
              The backend will record this task as cancelled. Existing reminders
              are refreshed from the backend, not deleted locally. Cancelled
              tasks cannot receive new reminders.
            </p>

            {cancelError && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200"
              >
                {cancelError}
              </p>
            )}

            <div className="mt-6 flex justify-end gap-2.5 border-t border-slate-800 pt-4">
              <button
                type="button"
                onClick={closeCancelDialog}
                disabled={mutatingIds.includes(cancelTarget.id)}
                className="rounded-xl border border-slate-800 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Keep task
              </button>
              <button
                type="button"
                onClick={() => {
                  void handleConfirmCancel();
                }}
                disabled={mutatingIds.includes(cancelTarget.id)}
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {mutatingIds.includes(cancelTarget.id) ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : null}
                {mutatingIds.includes(cancelTarget.id)
                  ? 'Cancelling…'
                  : 'Cancel task'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Tasks;
