import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Bell,
  Clock,
  Trash2,
  Edit2,
  X,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Ban,
  ExternalLink,
  Filter,
  CalendarDays,
} from 'lucide-react';
import { useReminderStore } from '../stores/reminder.store';
import { useTaskStore } from '../stores/task.store';
import {
  isLiveReminder,
  type ReminderItem,
  type ReminderStatus,
} from '../types/reminder.types';
import {
  formatOffsetMinutes,
  localDateString,
  localWallClockToUtcIso,
} from '../utils/reminderTime';
import {
  getTaskReminderEligibility,
  isTaskReminderEligible,
} from '../utils/reminderEligibility';

const OFFSET_UNIT_MINUTES = {
  minutes: 1,
  hours: 60,
  days: 1440,
} as const;

type OffsetUnit = keyof typeof OFFSET_UNIT_MINUTES;

type ReminderTab = 'today' | 'upcoming' | 'cancelled' | 'all';
interface ParsedQuickReminder { title: string; date: string; time: string; certain: boolean; }

function parseQuickReminder(text: string): ParsedQuickReminder | null {
  const now = new Date();
  let due = new Date(now);
  let certain = false;
  let remainder = text.trim().replace(/^remind me to\s+/i, '');
  const inMatch = remainder.match(/\bin\s+(\d+)\s*(hour|hours|hr|hrs|minute|minutes|min|mins)\b/i);
  if (inMatch) {
    const amount = Number(inMatch[1]);
    due = new Date(now.getTime() + amount * (/^(h|hr|hour)/i.test(inMatch[2]) ? 3600000 : 60000));
    remainder = remainder.replace(inMatch[0], '').trim();
    certain = true;
  } else {
    const dayMatch = remainder.match(/\b(today|tomorrow)\b/i);
    if (dayMatch) {
      due.setDate(now.getDate() + (/tomorrow/i.test(dayMatch[1]) ? 1 : 0));
      remainder = remainder.replace(dayMatch[0], '').trim();
      certain = true;
    }
    const timeMatch = remainder.match(/\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
    if (timeMatch) {
      let hour = Number(timeMatch[1]);
      const minute = Number(timeMatch[2] || 0);
      if (timeMatch[3]) { hour %= 12; if (timeMatch[3].toLowerCase() === 'pm') hour += 12; }
      due.setHours(hour, minute, 0, 0);
      remainder = remainder.replace(timeMatch[0], '').trim();
      certain = true;
    }
  }
  if (!certain) return null;
  const title = remainder.replace(/\b(on|at)\s*$/i, '').replace(/[,.]+$/, '').trim();
  if (!title) return null;
  return { title, date: localDateString(due), time: `${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')}`, certain: Boolean(inMatch) || Boolean(text.match(/\b(today|tomorrow)\b/i) && text.match(/\bat\s+\d/i)) };
}

const STATUS_STYLES: Record<ReminderStatus, string> = {
  pending: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  processing: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  delivered: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  cancelled: 'border-slate-600/40 bg-slate-700/30 text-slate-400',
  suppressed: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  failed: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
};

const STATUS_LABELS: Record<ReminderStatus, string> = {
  pending: 'Pending',
  processing: 'Processing',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  suppressed: 'Suppressed',
  failed: 'Failed',
};

export const Reminders: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const reminders = useReminderStore((s) => s.reminders);
  const isLoading = useReminderStore((s) => s.isLoading);
  const isCreating = useReminderStore((s) => s.isCreating);
  const mutatingIds = useReminderStore((s) => s.mutatingIds);
  const error = useReminderStore((s) => s.error);
  const fetchReminders = useReminderStore((s) => s.fetchReminders);
  const createReminder = useReminderStore((s) => s.createReminder);
  const rescheduleReminder = useReminderStore((s) => s.rescheduleReminder);
  const cancelReminder = useReminderStore((s) => s.cancelReminder);
  const deleteReminder = useReminderStore((s) => s.deleteReminder);

  const tasks = useTaskStore((s) => s.tasks);

  const requestedTab = searchParams.get('tab');
  const activeTab: ReminderTab = ['today', 'upcoming', 'cancelled', 'all'].includes(requestedTab || '') ? requestedTab as ReminderTab : 'today';
  const [modalOpen, setModalOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState<ReminderItem | null>(null);

  const [todayStr] = useState(localDateString);

  // Create form state. Titles and descriptions come from the selected task.
  const [formTaskId, setFormTaskId] = useState('');
  const [scheduleMode, setScheduleMode] = useState<'absolute' | 'offset'>('absolute');
  const [formDate, setFormDate] = useState(localDateString);
  const [formTime, setFormTime] = useState('18:00');
  const [offsetValue, setOffsetValue] = useState('30');
  const [offsetUnit, setOffsetUnit] = useState<OffsetUnit>('minutes');

  // Reschedule form state.
  const [rescheduleDate, setRescheduleDate] = useState(localDateString);
  const [rescheduleTime, setRescheduleTime] = useState('18:00');

  const [formError, setFormError] = useState<string | null>(null);
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);
  const [quickText, setQuickText] = useState('');
  const [quickPreview, setQuickPreview] = useState<{ parsed: ParsedQuickReminder; taskId?: number } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [permissionBannerDismissed, setPermissionBannerDismissed] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [linkedTaskFilter, setLinkedTaskFilter] = useState('all');
  const [frequencyFilter, setFrequencyFilter] = useState('all');
  const [calendarView, setCalendarView] = useState(false);
  const [calendarDate, setCalendarDate] = useState('');
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('asta.reminder.dismissedSuggestions') || '[]') as string[]; } catch { return []; }
  });
  const [undoNotice, setUndoNotice] = useState<{ reminder: ReminderItem; action: 'cancel' | 'delete' } | null>(null);
  const tabButtonsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const undoTimerRef = useRef<number | null>(null);
  const modalTriggerRef = useRef<HTMLElement | null>(null);

  const selectTab = (tab: ReminderTab) => {
    const params = new URLSearchParams(searchParams);
    if (tab === 'today') params.delete('tab'); else params.set('tab', tab);
    setSearchParams(params);
  };

  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }
    setNotificationPermission(Notification.permission);
  }, []);

  useEffect(() => () => { if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current); }, []);

  useEffect(() => {
    localStorage.setItem('asta.reminder.dismissedSuggestions', JSON.stringify(dismissedSuggestionIds));
  }, [dismissedSuggestionIds]);

  useEffect(() => {
    const dialogOpen = modalOpen || taskPickerOpen;
    if (!dialogOpen) return;
    const dialog = document.querySelector<HTMLElement>('[data-reminder-dialog]');
    const getFocusable = () => Array.from(dialog?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]') ?? []).filter((item) => item.getClientRects().length > 0);
    requestAnimationFrame(() => getFocusable()[0]?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (modalOpen) { if (!isCreating) { setModalOpen(false); setEditingReminder(null); setFormError(null); window.setTimeout(() => modalTriggerRef.current?.focus(), 0); } }
        else { setTaskPickerOpen(false); window.setTimeout(() => modalTriggerRef.current?.focus(), 0); }
        return;
      }
      if (event.key !== 'Tab') return;
      const items = getFocusable(); if (!items.length) return;
      if (event.shiftKey && document.activeElement === items[0]) { event.preventDefault(); items[items.length - 1].focus(); }
      else if (!event.shiftKey && document.activeElement === items[items.length - 1]) { event.preventDefault(); items[0].focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [modalOpen, taskPickerOpen, isCreating]);

  // The store and the UI share one eligibility rule based on the last
  // backend-confirmed task status.
  const confirmedTasks = tasks.filter((t) => t.backendId !== undefined);
  const reminderTasks = confirmedTasks.filter(isTaskReminderEligible);

  // Resolve from all confirmed tasks so a task that became ineligible while
  // the form was open can be explained instead of silently disappearing.
  const selectedTask = confirmedTasks.find(
    (t) => String(t.backendId) === formTaskId
  );
  const selectedEligibility = getTaskReminderEligibility(selectedTask);

  const editingLinkedTask =
    editingReminder?.taskId === undefined
      ? undefined
      : confirmedTasks.find((t) => t.backendId === editingReminder.taskId);
  const editingEligibility = getTaskReminderEligibility(editingLinkedTask);

  const openCreateModal = () => {
    const firstTask = reminderTasks[0];

    setEditingReminder(null);
    setFormTaskId(firstTask?.backendId !== undefined ? String(firstTask.backendId) : '');
    setScheduleMode('absolute');
    setFormDate(localDateString());
    setFormTime('18:00');
    setOffsetValue('30');
    setOffsetUnit('minutes');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (r: ReminderItem) => {
    if (r.status !== 'pending') return;

    setEditingReminder(r);
    setRescheduleDate(r.date);
    setRescheduleTime(r.time);
    setFormError(null);
    setModalOpen(true);
  };

  const closeModal = () => {
    if (isCreating) return;
    setModalOpen(false);
    setEditingReminder(null);
    setFormError(null);
    window.setTimeout(() => modalTriggerRef.current?.focus(), 0);
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const taskId = Number(formTaskId);

    if (!Number.isInteger(taskId) || taskId <= 0) {
      setFormError('Choose a saved task to attach this reminder to.');
      return;
    }

    // Re-check freshly confirmed state at submit time. A task may have been
    // completed or cancelled after the form was opened.
    const currentTask = useTaskStore
      .getState()
      .tasks.find((t) => t.backendId === taskId);
    const currentEligibility = getTaskReminderEligibility(currentTask);

    if (!currentEligibility.eligible) {
      setFormError(
        currentEligibility.message ||
          'Reminders can only be scheduled for pending or in-progress tasks.'
      );
      return;
    }

    if (scheduleMode === 'offset' && !selectedTask?.dueDate) {
      setFormError('The selected task has no deadline. Choose a specific time instead.');
      return;
    }

    try {
      let created = false;

      if (scheduleMode === 'offset') {
        const value = Number(offsetValue);

        if (!Number.isFinite(value) || value < 0) {
          setFormError('Offset must be zero or greater.');
          return;
        }

        const offsetMinutes = Math.round(value * OFFSET_UNIT_MINUTES[offsetUnit]);

        if (offsetMinutes > 525600) {
          setFormError('Offset cannot exceed 365 days.');
          return;
        }

        created = await createReminder({ taskId, offsetMinutes });
      } else {
        // Converts local wall-clock input to a genuine UTC instant.
        const remindAt = localWallClockToUtcIso(formDate, formTime);
        created = await createReminder({ taskId, remindAt });
      }

      if (created) {
        setModalOpen(false);
        setAnnouncement('Reminder created.');
        window.setTimeout(() => modalTriggerRef.current?.focus(), 0);
      } else {
        setFormError(
          useReminderStore.getState().error ||
            'Reminder could not be created. No changes were saved.'
        );
      }
    } catch (err: unknown) {
      setFormError(
        err instanceof Error && err.message
          ? err.message
          : 'Select a valid reminder date and time.'
      );
    }
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReminder) return;

    setFormError(null);

    const linkedTask = useTaskStore
      .getState()
      .tasks.find(
        (t) =>
          editingReminder.taskId !== undefined &&
          (t.backendId === editingReminder.taskId ||
            t.id === String(editingReminder.taskId))
      );
    const eligibility = getTaskReminderEligibility(linkedTask);

    if (!eligibility.eligible) {
      setFormError(
        `This reminder cannot be rescheduled. ${eligibility.message || ''}`.trim()
      );
      return;
    }

    try {
      const remindAt = localWallClockToUtcIso(rescheduleDate, rescheduleTime);
      const updated = await rescheduleReminder(editingReminder.id, { remindAt });

      if (updated) {
        setModalOpen(false);
        setEditingReminder(null);
        setAnnouncement('Reminder rescheduled.');
        window.setTimeout(() => modalTriggerRef.current?.focus(), 0);
      } else {
        setFormError(
          useReminderStore.getState().error ||
            'Reminder could not be rescheduled. Previous values were restored.'
        );
      }
    } catch (err: unknown) {
      setFormError(
        err instanceof Error && err.message
          ? err.message
          : 'Select a valid reminder date and time.'
      );
    }
  };

  const filteredReminders = reminders
    .map((r) => {
      // Keep titles live with their linked task, even if the task was renamed
      // after the reminder list was last fetched.
      if (r.taskId === undefined) return r;
      const task = tasks.find(
        (t) => t.backendId === r.taskId || t.id === String(r.taskId)
      );
      return task
        ? { ...r, title: task.title, description: task.description }
        : r;
    })
    .filter((r) => {
      if (activeTab === 'today') {
        return r.date === todayStr && isLiveReminder(r.status);
      }
      if (activeTab === 'upcoming') {
        return r.date > todayStr && isLiveReminder(r.status);
      }
      if (activeTab === 'cancelled') {
        return r.status === 'cancelled';
      }
      return true;
    })
    .filter((reminder) => {
      if (calendarDate && reminder.date !== calendarDate) return false;
      if (linkedTaskFilter !== 'all' && String(reminder.taskId) !== linkedTaskFilter) return false;
      if (frequencyFilter === 'once' && reminder.frequency !== 'once') return false;
      if (frequencyFilter === 'recurring' && reminder.frequency === 'once') return false;
      if (priorityFilter !== 'all') {
        const linkedTask = tasks.find((task) => task.backendId === reminder.taskId);
        if (linkedTask?.priority !== priorityFilter) return false;
      }
      return true;
    })
    .sort((a, b) => Date.parse(a.remindAt) - Date.parse(b.remindAt));

  const tabCounts: Record<ReminderTab, number> = {
    today: reminders.filter((reminder) => reminder.date === todayStr && isLiveReminder(reminder.status)).length,
    upcoming: reminders.filter((reminder) => reminder.date > todayStr && isLiveReminder(reminder.status)).length,
    cancelled: reminders.filter((reminder) => reminder.status === 'cancelled').length,
    all: reminders.length,
  };

  const reminderGroups = (() => {
    const now = Date.now();
    const groups = new Map<string, ReminderItem[]>();
    filteredReminders.forEach((reminder) => {
      let label = 'Upcoming';
      if (activeTab === 'cancelled') label = 'Cancelled';
      else if (new Date(reminder.remindAt).getTime() < now && isLiveReminder(reminder.status)) label = 'Overdue';
      else if (reminder.date === todayStr) {
        label = new Date(reminder.remindAt).getTime() <= now + 2 * 60 * 60 * 1000 ? 'Today' : 'Later today';
      }
      groups.set(label, [...(groups.get(label) || []), reminder]);
    });
    const order = ['Overdue', 'Today', 'Later today', 'Upcoming', 'Cancelled'];
    return order.filter((label) => groups.has(label)).map((label) => [label, (groups.get(label) || []).sort((a, b) => Date.parse(a.remindAt) - Date.parse(b.remindAt))] as const);
  })();

  const linkedTaskIds = new Set(reminders.filter((reminder) => isLiveReminder(reminder.status)).map((reminder) => reminder.taskId).filter((id): id is number => id !== undefined));
  const suggestedTasks = reminderTasks
    .filter((task) => task.dueDate && !linkedTaskIds.has(task.backendId!))
    .filter((task) => !dismissedSuggestionIds.includes(String(task.backendId)))
    .slice(0, 3);

  const handleQuickSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = parseQuickReminder(quickText);
    const normalizedTitle = parsed?.title.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
    const matchedTask = normalizedTitle
      ? reminderTasks.find((task) => {
          const tokens = (value: string) => value.split(/\s+/).filter((word) => word.length > 2 && !['the', 'and', 'for'].includes(word));
          const title = task.title.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
          const taskTokens = tokens(title);
          const phraseTokens = tokens(normalizedTitle);
          const overlap = phraseTokens.filter((word) => taskTokens.includes(word)).length;
          return title.includes(normalizedTitle) || normalizedTitle.includes(title) || (taskTokens.length > 0 && overlap / taskTokens.length >= 0.75);
        })
      : undefined;
    if (parsed?.certain && matchedTask?.backendId) {
      setQuickPreview({ parsed, taskId: matchedTask.backendId });
      return;
    }
    // No parser endpoint exists yet. Use the local parser when possible and
    // open the existing task-linked form for ambiguous or unmatched requests.
    const selected = matchedTask || reminderTasks[0];
    if (selected?.backendId) setFormTaskId(String(selected.backendId));
    if (parsed) { setFormDate(parsed.date); setFormTime(parsed.time); }
    setEditingReminder(null);
    setScheduleMode('absolute');
    setFormError(null);
    setModalOpen(true);
  };

  const confirmQuickReminder = async () => {
    if (!quickPreview?.taskId) return;
    const created = await createReminder({
      taskId: quickPreview.taskId,
      remindAt: localWallClockToUtcIso(quickPreview.parsed.date, quickPreview.parsed.time),
    });
    if (created) {
      setQuickPreview(null); setQuickText(''); setAnnouncement('Reminder created.');
    }
  };

  const snoozeReminder = async (reminder: ReminderItem, minutes: number) => {
    const next = new Date(Date.now() + minutes * 60000);
    const updated = await rescheduleReminder(reminder.id, { remindAt: next.toISOString() });
    if (updated) setAnnouncement(`Reminder snoozed for ${minutes === 1440 ? 'tomorrow' : `${minutes} minutes`}.`);
  };

  const queueUndoableAction = (reminder: ReminderItem, action: 'cancel' | 'delete') => {
    if (undoNotice) return;
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    setUndoNotice({ reminder, action });
    setAnnouncement(`Reminder ${action === 'cancel' ? 'cancellation' : 'deletion'} queued. Undo is available for 6 seconds.`);
    undoTimerRef.current = window.setTimeout(() => {
      void (async () => {
        const succeeded = action === 'cancel'
          ? await cancelReminder(reminder.id)
          : await deleteReminder(reminder.id);
        setUndoNotice(null);
        setAnnouncement(succeeded
          ? (action === 'cancel' ? 'Reminder cancelled.' : 'Reminder deleted.')
          : 'The reminder change failed. See the service error for details.');
        undoTimerRef.current = null;
      })();
    }, 6000);
  };

  const undoQueuedAction = () => {
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = null;
    setUndoNotice(null);
    setAnnouncement('Reminder change undone.');
  };

  const enableNotifications = async () => {
    if (!('Notification' in window)) { setNotificationPermission('unsupported'); return; }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
  };

  const tabs: ReminderTab[] = ['today', 'upcoming', 'cancelled', 'all'];

  const isSaving = editingReminder
    ? mutatingIds.includes(editingReminder.id)
    : isCreating;
  const formEligibilityBlocked = editingReminder
    ? !editingEligibility.eligible
    : !selectedEligibility.eligible;

  return (
    <div className="flex min-h-full flex-col gap-5 pb-8">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Reminders & Schedules
          </h1>
          <p className="text-sm text-slate-300">
            Never miss a deadline.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => navigate('/recurrences')} className="inline-flex items-center gap-1 text-sm font-medium text-amber-300 hover:text-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">
            Manage recurrences <ExternalLink className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={(event) => { modalTriggerRef.current = event.currentTarget; openCreateModal(); }}
            disabled={reminderTasks.length === 0}
            title={reminderTasks.length === 0 ? 'Create a pending task before scheduling a reminder' : undefined}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-400 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>New Reminder</span>
          </button>
        </div>
      </div>

      <div className="sr-only" aria-live="polite">{announcement}</div>

      {notificationPermission === 'default' && !permissionBannerDismissed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-slate-100">
          <span>Enable notifications so reminders can alert you</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void enableNotifications()} className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-bold text-slate-950 hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200">Enable</button>
            <button type="button" onClick={() => setPermissionBannerDismissed(true)} aria-label="Dismiss notification prompt" className="rounded-lg p-1.5 text-slate-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"><X className="h-4 w-4" /></button>
          </div>
        </div>
      )}
      {notificationPermission === 'denied' && (
        <div role="status" className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-slate-100">
          Notifications are blocked. Re-enable them in ASTA’s site or app notification settings.
        </div>
      )}

      <form onSubmit={handleQuickSubmit} className="flex gap-2">
        <input value={quickText} onChange={(event) => setQuickText(event.target.value)} placeholder="Remind me to submit the lab record tomorrow at 9 AM" aria-label="Quick add reminder" className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-100 placeholder-slate-400 focus:border-amber-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300" />
        <button type="submit" disabled={!quickText.trim() || reminderTasks.length === 0} className="rounded-xl border border-amber-500/50 bg-amber-500/15 px-4 py-2 text-sm font-semibold text-amber-200 hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-50">Add</button>
      </form>

      {quickPreview && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3" role="status">
          <p className="text-sm font-medium text-slate-100">{quickPreview.parsed.title} · {new Date(`${quickPreview.parsed.date}T${quickPreview.parsed.time}`).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })} · Once</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => { setFormTaskId(String(quickPreview.taskId)); setFormDate(quickPreview.parsed.date); setFormTime(quickPreview.parsed.time); setModalOpen(true); setQuickPreview(null); }} className="rounded-lg border border-slate-600 px-3 py-1.5 text-sm text-slate-100 hover:bg-slate-800">Edit</button>
            <button type="button" onClick={() => { setQuickPreview(null); setQuickText(''); }} className="rounded-lg px-3 py-1.5 text-sm text-slate-300 hover:bg-slate-800">Cancel</button>
            <button type="button" onClick={() => void confirmQuickReminder()} className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-bold text-slate-950 hover:bg-amber-400">Confirm</button>
          </div>
        </div>
      )}

      {/* Data reliability banner: never replace confirmed data with mock data */}
      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              <p className="text-xs font-semibold text-rose-200">Reminder service error</p>
              <p className="mt-0.5 text-[13px] text-rose-100">{error}</p>
              <p className="mt-1 text-[13px] text-rose-100">
                Last confirmed reminder data is preserved until a refresh succeeds.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void fetchReminders();
            }}
            disabled={isLoading}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {suggestedTasks.length > 0 && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/40 p-4" aria-labelledby="suggested-reminders-title">
          <h2 id="suggested-reminders-title" className="text-sm font-semibold text-slate-100">Suggested</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {suggestedTasks.map((task) => <div key={task.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 px-3 py-2">
              <div className="min-w-0"><p className="truncate text-sm text-slate-100">{task.title}</p><p className="text-sm text-slate-300">Due {task.dueDate}{task.dueTime ? ` · ${task.dueTime}` : ''}</p></div>
              <button type="button" onClick={(event) => { modalTriggerRef.current = event.currentTarget; openCreateModal(); if (task.backendId) setFormTaskId(String(task.backendId)); }} className="shrink-0 text-sm font-semibold text-amber-300 hover:text-amber-200">Add reminder</button>
              <button type="button" aria-label={`Dismiss suggestion for ${task.title}`} onClick={() => setDismissedSuggestionIds((ids) => [...ids, String(task.backendId)])} className="rounded p-1 text-slate-300 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"><X className="h-4 w-4" /></button>
            </div>)}
          </div>
        </section>
      )}

      {/* Tabs */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
      <div className="flex max-w-full items-center gap-2 overflow-x-auto" role="tablist" aria-label="Reminder filters" onKeyDown={(event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const index = tabs.indexOf(activeTab);
        const next = (index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
        selectTab(tabs[next]); tabButtonsRef.current[next]?.focus();
      }}>
        {tabs.map((tab, index) => (
          <button
            key={tab}
            type="button"
            ref={(element) => { tabButtonsRef.current[index] = element; }}
            role="tab"
            id={`reminder-tab-${tab}`}
            aria-controls="reminder-tabpanel"
            aria-selected={activeTab === tab}
            tabIndex={activeTab === tab ? 0 : -1}
            onClick={() => selectTab(tab)}
            className={`shrink-0 rounded-xl border-b-2 px-4 py-2 text-sm font-semibold capitalize transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
              activeTab === tab
                ? 'border-amber-400 bg-amber-500/15 font-bold text-amber-200'
                : 'border-transparent text-slate-300 hover:bg-slate-900 hover:text-white'
            }`}
          >
            {tab} <span className="ml-1 rounded-full bg-slate-800 px-2 py-0.5 text-xs text-slate-100">{tabCounts[tab]}</span>
          </button>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <details className="relative">
          <summary className="flex cursor-pointer list-none items-center gap-1 rounded-lg border border-slate-700 px-3 py-2 text-sm text-slate-200 hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"><Filter className="h-4 w-4" /> Filter</summary>
          <div className="absolute right-0 top-full z-20 mt-2 grid w-64 gap-3 rounded-xl border border-slate-700 bg-slate-950 p-3 shadow-2xl">
            <label className="grid gap-1 text-sm text-slate-200">Linked task<select value={linkedTaskFilter} onChange={(event) => setLinkedTaskFilter(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white"><option value="all">All tasks</option>{reminderTasks.map((task) => <option key={task.id} value={String(task.backendId)}>{task.title}</option>)}</select></label>
            <label className="grid gap-1 text-sm text-slate-200">Priority<select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white"><option value="all">All priorities</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Urgent</option></select></label>
            <label className="grid gap-1 text-sm text-slate-200">Schedule<select value={frequencyFilter} onChange={(event) => setFrequencyFilter(event.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-2 text-sm text-white"><option value="all">All schedules</option><option value="once">One-time</option><option value="recurring">Recurring</option></select></label>
          </div>
        </details>
        <button type="button" onClick={() => { setCalendarView((value) => !value); if (!calendarView) setCalendarDate(''); }} aria-label={calendarView ? 'Switch to list view' : 'Switch to calendar view'} className="rounded-lg border border-slate-700 p-2 text-slate-200 hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"><CalendarDays className="h-4 w-4" /></button>
      </div>
      </div>

      {calendarView && <div className="flex gap-2 overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/40 p-3" aria-label="Reminder calendar week">
        {Array.from({ length: 7 }, (_, index) => { const day = new Date(); day.setDate(day.getDate() + index); const date = localDateString(day); const count = reminders.filter((reminder) => reminder.date === date && isLiveReminder(reminder.status)).length; return <button key={date} type="button" onClick={() => { setCalendarDate(date); selectTab('all'); }} aria-pressed={calendarDate === date} className={`min-w-20 rounded-lg px-3 py-2 text-center text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${calendarDate === date ? 'bg-amber-500 text-slate-950' : 'bg-slate-950 text-slate-200 hover:bg-slate-800'}`}><span className="block font-semibold">{day.toLocaleDateString([], { weekday: 'short' })}</span><span>{day.getDate()} · {count}</span></button>; })}
        {calendarDate && <button type="button" onClick={() => setCalendarDate('')} className="rounded-lg px-3 text-sm text-slate-200 underline">Clear day</button>}
      </div>}

      {/* Reminders List */}
      <div id="reminder-tabpanel" role="tabpanel" aria-labelledby={`reminder-tab-${activeTab}`} tabIndex={0} className="flex min-h-0 flex-1 flex-col" aria-busy={isLoading}>
        {isLoading && reminders.length === 0 ? (
          <div role="status" aria-live="polite" aria-label="Loading reminders" className="grid min-h-[40vh] content-center gap-3 sm:grid-cols-2">
            {Array.from({ length: 2 }, (_, index) => <div key={index} className="animate-pulse rounded-2xl border border-slate-800 bg-slate-900/40 p-5">
              <div className="h-4 w-2/3 rounded bg-slate-700" /><div className="mt-4 h-3 w-full rounded bg-slate-800" /><div className="mt-2 h-3 w-1/2 rounded bg-slate-800" />
            </div>)}
          </div>
        ) : filteredReminders.length === 0 ? (
          error ? null : (
            <div className="flex min-h-[40vh] flex-col items-center justify-center rounded-2xl border border-slate-800/80 bg-slate-900/30 p-10 text-center">
              <Bell className="mx-auto h-12 w-12 text-slate-600" />
              <p className="mt-3 text-base font-semibold text-slate-100">
                {activeTab === 'today' ? 'Nothing due today' : activeTab === 'upcoming' ? 'No upcoming reminders' : activeTab === 'cancelled' ? 'No cancelled reminders' : reminders.length === 0 ? 'No reminders yet' : 'No reminders match these filters'}
              </p>
              <p className="mt-1 text-sm text-slate-300">
                {activeTab === 'all' ? 'Add a reminder or create one from a pending task.' : activeTab === 'cancelled' ? 'Cancelled reminders will appear here.' : 'You’re all caught up.'}
              </p>
              {activeTab !== 'cancelled' && <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button type="button" onClick={(event) => { modalTriggerRef.current = event.currentTarget; openCreateModal(); }} disabled={!reminderTasks.length} className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 disabled:opacity-50">New Reminder</button>
                {activeTab === 'all' && <button type="button" onClick={(event) => { modalTriggerRef.current = event.currentTarget; setTaskPickerOpen(true); }} disabled={!reminderTasks.length} className="rounded-xl border border-amber-500/40 px-4 py-2 text-sm font-semibold text-amber-200 hover:bg-amber-500/10 disabled:opacity-50">Create from a task</button>}
              </div>}
            </div>
          )
        ) : (
          <div className="space-y-5">
          {reminderGroups.map(([groupTitle, groupReminders]) => <section key={groupTitle} aria-label={groupTitle}>
          <h2 className={`mb-2 text-sm font-bold uppercase tracking-wide ${groupTitle === 'Overdue' ? 'text-rose-300' : 'text-slate-200'}`}>{groupTitle}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {groupReminders.map((r) => {
            const isMutating = mutatingIds.includes(r.id);
            const isTerminal = r.status !== 'pending' && r.status !== 'processing';
            const linkedTask =
              r.taskId === undefined
                ? undefined
                : tasks.find(
                    (t) =>
                      t.backendId === r.taskId || t.id === String(r.taskId)
                  );
            const linkedEligibility = getTaskReminderEligibility(linkedTask);
            const canReschedule =
              r.status === 'pending' && linkedEligibility.eligible;

            return (
              <div
                key={r.id}
                className={`flex flex-col justify-between rounded-2xl border p-4.5 transition ${
                  isTerminal
                    ? 'border-slate-800/60 bg-slate-950/40 opacity-70'
                    : 'border-slate-800/90 bg-slate-900/40 hover:border-amber-500/40 hover:bg-slate-900/70 shadow-lg'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Bell className="h-4 w-4 shrink-0 text-amber-400" />
                      <h3 className="truncate text-sm font-bold text-slate-100">
                        {r.title}
                      </h3>
                    </div>

                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[13px] font-semibold ${STATUS_STYLES[r.status]}`}
                    >
                      {STATUS_LABELS[r.status]}
                    </span>
                  </div>

                  {r.description && (
                    <p className="mt-2 text-sm text-slate-300 leading-relaxed pl-6.5">
                      {r.description}
                    </p>
                  )}
                </div>

                {/* Card Meta & Controls */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800/60 pt-3 text-sm text-slate-300">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1 font-mono text-amber-200 font-semibold">
                      <Clock className="h-3.5 w-3.5" />
                      {r.date === todayStr ? `Today, ${new Date(r.remindAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : `${new Date(r.remindAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${new Date(r.remindAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}
                    </span>
                    <span>{new Date(r.remindAt).getTime() > Date.now() ? `in ${Math.max(1, Math.round((new Date(r.remindAt).getTime() - Date.now()) / 60000))} min` : 'due'}</span>
                    {linkedTask && <button type="button" onClick={() => navigate('/tasks')} className="rounded bg-slate-800 px-2 py-1 text-sm text-slate-100 underline decoration-slate-500 underline-offset-2 hover:text-amber-200">{linkedTask.title}</button>}
                    <span className="rounded bg-slate-800 px-2 py-1 text-sm text-slate-100">
                      {r.frequency !== 'once' ? 'Repeats' : typeof r.offsetMinutes === 'number'
                        ? formatOffsetMinutes(r.offsetMinutes)
                        : 'At set time'}
                    </span>
                  </div>

                  <div className="hidden shrink-0 items-center gap-1 sm:flex">
                    {canReschedule && (
                      <button
                        type="button"
                        onClick={(event) => { modalTriggerRef.current = event.currentTarget; openEditModal(r); }}
                        disabled={isMutating}
                        className="rounded p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
                        title="Reschedule"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {r.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => queueUndoableAction(r, 'cancel')}
                        disabled={isMutating}
                        className="rounded p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-50"
                      title="Cancel reminder"
                      aria-label={`Cancel reminder ${r.title}`}
                      >
                        <Ban className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => queueUndoableAction(r, 'delete')}
                      disabled={isMutating}
                      className="rounded p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-rose-400 disabled:cursor-not-allowed disabled:opacity-50"
                      title="Delete reminder"
                      aria-label={`Delete reminder ${r.title}`}
                    >
                      {isMutating ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                  <details className="relative sm:hidden">
                    <summary aria-label={`More actions for ${r.title}`} className="list-none cursor-pointer rounded-lg border border-slate-700 px-3 py-1 text-base text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">···</summary>
                    <div className="absolute right-0 top-full z-20 mt-1 grid min-w-36 gap-1 rounded-xl border border-slate-700 bg-slate-950 p-2 shadow-xl">
                      {canReschedule && <button type="button" onClick={() => openEditModal(r)} className="rounded-lg px-3 py-2 text-left text-sm text-slate-100 hover:bg-slate-800">Edit</button>}
                      {r.status === 'pending' && <button type="button" onClick={() => queueUndoableAction(r, 'cancel')} className="rounded-lg px-3 py-2 text-left text-sm text-slate-100 hover:bg-slate-800">Cancel</button>}
                      <button type="button" onClick={() => queueUndoableAction(r, 'delete')} className="rounded-lg px-3 py-2 text-left text-sm text-rose-200 hover:bg-slate-800">Delete</button>
                    </div>
                  </details>
                </div>

                {r.status === 'pending' && <details className="mt-2 text-sm text-slate-200">
                  <summary className="w-fit cursor-pointer rounded px-2 py-1 text-slate-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">Snooze</summary>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {[['10 min', 10], ['1 hour', 60], ['Tomorrow', 1440]].map(([label, minutes]) => <button key={label} type="button" onClick={() => void snoozeReminder(r, Number(minutes))} className="rounded-lg border border-slate-700 px-2 py-1 text-sm hover:border-amber-400 hover:text-amber-200">{label}</button>)}
                  </div>
                </details>}

                {r.status === 'cancelled' && (
                  <p className="mt-2 text-[13px] text-slate-300">
                    Cancelled reminders cannot be reactivated. Create a new reminder instead.
                  </p>
                )}
                {r.status === 'pending' && !linkedEligibility.eligible && (
                  <p className="mt-2 text-[13px] text-amber-200">
                    This reminder cannot be rescheduled. {linkedEligibility.message}
                  </p>
                )}
              </div>
            );
          })}
          </div></section>)}
          </div>
        )}
      </div>

      {undoNotice && <div className="fixed bottom-12 right-6 z-40 flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-white shadow-xl" role="status">
        <span>Reminder {undoNotice.action === 'cancel' ? 'cancellation' : 'deletion'} queued</span>
        <button type="button" onClick={undoQueuedAction} className="font-bold text-amber-300 hover:text-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300">Undo</button>
      </div>}

      {taskPickerOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="task-picker-title" data-reminder-dialog>
        <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-950 p-5 shadow-2xl">
          <div className="mb-4 flex items-center justify-between"><h2 id="task-picker-title" className="text-base font-bold text-white">Create reminder from a task</h2><button type="button" onClick={() => { setTaskPickerOpen(false); window.setTimeout(() => modalTriggerRef.current?.focus(), 0); }} aria-label="Close task picker" className="rounded-lg p-2 text-slate-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"><X className="h-4 w-4" /></button></div>
          {reminderTasks.length ? <ul className="max-h-[60vh] space-y-2 overflow-y-auto">{reminderTasks.map((task) => <li key={task.id}><button type="button" onClick={() => { openCreateModal(); if (task.backendId) setFormTaskId(String(task.backendId)); setTaskPickerOpen(false); }} className="flex w-full items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900 px-3 py-3 text-left hover:border-amber-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"><span className="truncate text-sm font-medium text-slate-100">{task.title}</span><span className="shrink-0 text-sm text-slate-300">{task.dueDate ? `Due ${task.dueDate}` : 'No due date'}</span></button></li>)}</ul> : <p className="text-sm text-slate-300">No pending tasks are available for reminders.</p>}
        </div>
      </div>}

      {/* Create / Reschedule Reminder Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reminder-form-title"
          data-reminder-dialog
        >
          <div className="relative w-full max-w-lg rounded-3xl border border-slate-800 bg-slate-950 p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <h2 id="reminder-form-title" className="text-base font-bold text-white">
                {editingReminder ? 'Reschedule Reminder' : 'New Reminder'}
              </h2>
              <button
                type="button"
                onClick={closeModal}
                disabled={isSaving}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 disabled:opacity-50"
                aria-label="Close reminder form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={
                editingReminder ? handleReschedule : handleCreateReminder
              }
              className="mt-4 space-y-4"
            >
              {editingReminder ? (
                <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                  <p className="text-[13px] font-semibold uppercase tracking-wider text-slate-300">
                    Linked task
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-100">
                    {editingReminder.title}
                  </p>
                  {editingReminder.offsetMinutes !== null &&
                    editingReminder.offsetMinutes !== undefined && (
                      <p className="mt-1 text-[13px] text-slate-300">
                        Currently {formatOffsetMinutes(editingReminder.offsetMinutes)}
                      </p>
                    )}
                  {!editingEligibility.eligible && (
                    <p
                      role="alert"
                      className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-[13px] text-amber-100"
                    >
                      This reminder cannot be rescheduled.{' '}
                      {editingEligibility.message}
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="reminder-form-task" className="block text-xs font-medium text-slate-300">
                      Task *
                    </label>
                    <select
                      id="reminder-form-task"
                      required
                      value={formTaskId}
                      onChange={(e) => {
                        setFormTaskId(e.target.value);
                        setFormError(null);
                      }}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 text-xs text-slate-200 focus:border-amber-500/60 focus:outline-none"
                    >
                      <option value="">Select a saved task</option>
                      {reminderTasks.map((task) => (
                        <option key={task.backendId} value={task.backendId}>
                          {task.title}
                        </option>
                      ))}
                      {selectedTask && !selectedEligibility.eligible && (
                        <option value={formTaskId} disabled>
                          {selectedTask.title} (no longer eligible)
                        </option>
                      )}
                    </select>
                    {reminderTasks.length === 0 && (
                      <p className="mt-1 text-[13px] text-amber-200">
                        Create a pending or in-progress task before scheduling a
                        reminder.
                      </p>
                    )}
                    {selectedTask && !selectedEligibility.eligible && (
                      <p
                        role="alert"
                        className="mt-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-[13px] text-amber-100"
                      >
                        {selectedEligibility.message} Choose another pending or
                        in-progress task.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300">
                      Schedule
                    </label>
                    <div className="mt-1 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setScheduleMode('absolute')}
                        className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          scheduleMode === 'absolute'
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Specific time
                      </button>
                      <button
                        type="button"
                        onClick={() => setScheduleMode('offset')}
                        disabled={!selectedTask?.dueDate}
                        title={
                          !selectedTask?.dueDate
                            ? 'The selected task has no deadline'
                            : undefined
                        }
                        className={`flex-1 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                          scheduleMode === 'offset'
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                            : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Before deadline
                      </button>
                    </div>
                  </div>
                </>
              )}

              {(!editingReminder && scheduleMode === 'offset') ? (
                <div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-300">
                        Offset
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        step={1}
                        value={offsetValue}
                        onChange={(e) => setOffsetValue(e.target.value)}
                        className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs text-white focus:border-amber-500/60 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-300">
                        Unit
                      </label>
                      <select
                        value={offsetUnit}
                        onChange={(e) => setOffsetUnit(e.target.value as OffsetUnit)}
                        className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 text-xs text-slate-200 focus:outline-none"
                      >
                        <option value="minutes">Minutes</option>
                        <option value="hours">Hours</option>
                        <option value="days">Days</option>
                      </select>
                    </div>
                  </div>
                  <p className="mt-1 text-[13px] text-slate-300">
                    Reminder is resolved from the task deadline
                    {selectedTask?.dueDate ? ` (${selectedTask.dueDate})` : ''} in
                    its own timezone.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reminder-form-date" className="block text-xs font-medium text-slate-300">
                      Date
                    </label>
                    <input
                      id="reminder-form-date"
                      type="date"
                      required
                      value={editingReminder ? rescheduleDate : formDate}
                      onChange={(e) =>
                        editingReminder
                          ? setRescheduleDate(e.target.value)
                          : setFormDate(e.target.value)
                      }
                      className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="reminder-form-time" className="block text-xs font-medium text-slate-300">
                      Time
                    </label>
                    <input
                      id="reminder-form-time"
                      type="time"
                      required
                      value={editingReminder ? rescheduleTime : formTime}
                      onChange={(e) =>
                        editingReminder
                          ? setRescheduleTime(e.target.value)
                          : setFormTime(e.target.value)
                      }
                      className="mt-1 h-10 w-full rounded-xl border border-slate-800 bg-slate-900 px-2.5 text-xs text-white focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {formError && (
                <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[13px] text-rose-100">
                  {formError}
                </p>
              )}

              <div className="mt-6 flex justify-end gap-2.5 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSaving}
                  className="rounded-xl border border-slate-800 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || formEligibilityBlocked}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-500 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingReminder
                    ? isSaving
                      ? 'Saving…'
                      : 'Save Time'
                    : isSaving
                      ? 'Creating…'
                      : 'Create Reminder'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Reminders;
