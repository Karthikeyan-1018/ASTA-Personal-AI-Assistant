import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Brain,
  CheckSquare,
  Circle,
  Clock,
  Layers,
  MessageSquare,
  Plus,
  Send,
  Shield,
  Wrench,
} from 'lucide-react';
import type { NavSectionId } from '../components/layout/Sidebar';
import { useChatStore } from '../stores/chat.store';
import { useTaskStore } from '../stores/task.store';
import { useReminderStore } from '../stores/reminder.store';
import { isLiveReminder } from '../types/reminder.types';
import { useMemoryStore } from '../stores/memory.store';
import { useSystemStore } from '../stores/system.store';
import { useSettingsStore } from '../stores/settings.store';
import { useBackgroundTaskStore } from '../stores/backgroundTask.store';
import { formatDate } from '../utils/formatDate';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function priorityRank(priority: string): number {
  return ({ critical: 4, high: 3, medium: 2, low: 1 } as Record<string, number>)[priority] ?? 0;
}

export interface HomeProps {
  onNavigate: (section: NavSectionId) => void;
}

export const Home: React.FC<HomeProps> = ({ onNavigate }) => {
  const conversations = useChatStore((s) => s.conversations);
  const conversationsStatus = useChatStore((s) => s.conversationsStatus);
  const conversationsError = useChatStore((s) => s.conversationsError);
  const loadConversations = useChatStore((s) => s.loadConversations);
  const loadMessages = useChatStore((s) => s.loadMessages);
  const sendNewConversationMessage = useChatStore((s) => s.startNewConversationWithMessage);
  const setActiveConversationId = useChatStore((s) => s.setActiveConversationId);
  const isSending = useChatStore((s) => s.isSending);
  const isStreaming = useChatStore((s) => s.isStreaming);

  const tasks = useTaskStore((s) => s.tasks);
  const tasksLoading = useTaskStore((s) => s.isLoading);
  const tasksError = useTaskStore((s) => s.error);
  const fetchTasks = useTaskStore((s) => s.fetchTasks);
  const mutatingIds = useTaskStore((s) => s.mutatingIds);
  const toggleTaskCompleted = useTaskStore((s) => s.toggleTaskCompleted);
  const addTask = useTaskStore((s) => s.addTask);

  const reminders = useReminderStore((s) => s.reminders);
  const remindersLoading = useReminderStore((s) => s.isLoading);
  const remindersError = useReminderStore((s) => s.error);
  const fetchReminders = useReminderStore((s) => s.fetchReminders);

  const memories = useMemoryStore((s) => s.memories);
  const memoriesLoading = useMemoryStore((s) => s.isLoading);
  const memoriesError = useMemoryStore((s) => s.error);
  const fetchMemories = useMemoryStore((s) => s.fetchMemories);
  const settings = useSettingsStore((s) => s.settings);
  const systemSnapshot = useSystemStore((s) => s.snapshot);
  const backgroundTaskCount = useBackgroundTaskStore((s) => s.total);
  const memoryLoad = systemSnapshot?.memory.available && systemSnapshot.memory.usagePercent !== null
    ? systemSnapshot.memory.usagePercent
    : null;

  const [quickPrompt, setQuickPrompt] = useState('');
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [showQuickTaskInput, setShowQuickTaskInput] = useState(false);
  const quickPromptRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (conversationsStatus === 'idle') void loadConversations();
  }, [conversationsStatus, loadConversations]);

  useEffect(() => {
    if (conversationsStatus !== 'ready') return;
    conversations.slice(0, 3).forEach((conversation) => {
      if (!conversation.messagesLoaded && !conversation.messagesLoading && !conversation.messagesUnavailable) {
        void loadMessages(conversation.id);
      }
    });
  }, [conversations, conversationsStatus, loadMessages]);

  const today = todayKey();
  const pendingTasks = tasks.filter((task) =>
    !task.completed && task.status !== 'completed' && (task.status === 'pending' || task.status === 'in_progress')
  );
  const completedTasksCount = tasks.filter((task) => task.completed || task.status === 'completed').length;
  const upcomingTasks = useMemo(() => pendingTasks.slice().sort((a, b) => {
    const aDate = a.dueDate || '9999-12-31';
    const bDate = b.dueDate || '9999-12-31';
    return aDate.localeCompare(bDate) || priorityRank(b.priority) - priorityRank(a.priority);
  }).slice(0, 4), [pendingTasks]);
  const todayReminders = reminders.filter((reminder) =>
    isLiveReminder(reminder.status) && reminder.date === today
  );
  const dueTodayCount = pendingTasks.filter((task) => task.dueDate === today).length;

  const handleQuickPromptSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = quickPrompt.trim();
    if (!trimmed || isSending || isStreaming) return;
    setQuickPrompt('');
    onNavigate('chat');
    const result = await sendNewConversationMessage(trimmed);
    if (!result.ok && result.conversationId === null) setQuickPrompt(trimmed);
  };

  const handleCreateQuickTask = async (event: React.FormEvent) => {
    event.preventDefault();
    const title = quickTaskTitle.trim();
    if (!title) return;
    await addTask({ title, category: 'General', priority: 'medium', status: 'pending' });
    setQuickTaskTitle('');
    setShowQuickTaskInput(false);
  };

  const handleOpenConversation = (conversationId: string) => {
    setActiveConversationId(conversationId);
    onNavigate('chat');
  };

  return (
    <div className="home-dashboard space-y-5 pb-6">
      <section className="relative overflow-hidden rounded-3xl border border-slate-800/80 bg-gradient-to-br from-slate-900 via-slate-950 to-indigo-950/40 p-5 shadow-2xl sm:p-6">
        <div className="absolute right-0 top-0 -mr-16 -mt-16 h-56 w-56 rounded-full bg-indigo-600/10 blur-3xl" />
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-xs font-medium text-slate-300">
                <Clock className="h-3 w-3" aria-hidden="true" /> {formatDate()}
              </span>
            </div>
            <h2 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{greeting()}.</h2>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">Here&apos;s your day at a glance.</p>
            <p className="mt-2 text-sm font-medium text-slate-200" aria-live="polite">
              You have {dueTodayCount} task{dueTodayCount === 1 ? '' : 's'} due and {todayReminders.length} reminder{todayReminders.length === 1 ? '' : 's'} today.
            </p>
          </div>
        </div>
        <div className="relative z-10 mt-4 border-t border-slate-800/80 pt-4">
          <form onSubmit={handleQuickPromptSubmit} className="relative flex items-center">
            <input
              ref={quickPromptRef}
              type="text"
              value={quickPrompt}
              onChange={(event) => setQuickPrompt(event.target.value)}
              placeholder="Ask ASTA anything, inspect local state, or issue a project command..."
              aria-label="Ask ASTA"
              className="h-12 w-full rounded-2xl border border-slate-800 bg-slate-950/80 pl-4 pr-28 text-sm text-white placeholder-slate-400 shadow-inner focus:border-indigo-500/60 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <button type="submit" disabled={!quickPrompt.trim() || isSending || isStreaming} className="absolute right-1.5 flex h-9 items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-40">
              <span>{isSending ? 'Creating...' : 'Ask ASTA'}</span><Send className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        </div>
      </section>

      <section aria-label="Productivity overview" className="dashboard-stats grid grid-cols-2 gap-3 sm:gap-4">
        <button type="button" onClick={() => onNavigate('tasks')} className="group rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-left transition hover:border-indigo-500/40 hover:bg-slate-900/70">
          <div className="flex items-center justify-between"><span className="text-xs font-medium text-slate-300">Tasks Queue</span><span className="rounded-lg bg-indigo-500/10 p-2 text-indigo-400"><CheckSquare className="h-4 w-4" aria-hidden="true" /></span></div>
          <div className="mt-3 flex items-baseline gap-2"><span className="text-2xl font-bold text-white">{tasksLoading ? '…' : pendingTasks.length}</span><span className="text-xs text-slate-300">pending ({completedTasksCount} done)</span></div>
          <div className="mt-2 flex items-center gap-1 text-xs font-medium text-indigo-400"><span>Manage tasks</span><ArrowRight className="h-3 w-3" aria-hidden="true" /></div>
        </button>
        <button type="button" onClick={() => onNavigate('reminders')} className="group rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-left transition hover:border-amber-500/40 hover:bg-slate-900/70">
          <div className="flex items-center justify-between"><span className="text-xs font-medium text-slate-300">Today&apos;s Reminders</span><span className="rounded-lg bg-amber-500/10 p-2 text-amber-400"><Bell className="h-4 w-4" aria-hidden="true" /></span></div>
          {remindersLoading ? <p className="mt-3 text-sm text-slate-300">Loading reminders…</p> : remindersError ? <p className="mt-3 line-clamp-2 text-xs text-rose-300">Reminders unavailable. Retry in Reminders.</p> : todayReminders.length ? <div className="mt-3 flex items-baseline gap-2"><span className="text-2xl font-bold text-white">{todayReminders.length}</span><span className="text-xs text-slate-300">active today</span></div> : <p className="mt-3 text-sm text-slate-200">No reminders today <span className="text-amber-300">· Add reminder</span></p>}
          <div className="mt-2 flex items-center gap-1 text-xs font-medium text-amber-400"><span>{todayReminders.length ? 'View timeline' : 'Add reminder'}</span><ArrowRight className="h-3 w-3" aria-hidden="true" /></div>
        </button>
        <div className="group rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-left transition hover:border-violet-500/40 hover:bg-slate-900/70">
          <div className="flex items-center justify-between"><span className="text-xs font-medium text-slate-300">Semantic Memory</span><span className="rounded-lg bg-violet-500/10 p-2 text-violet-400"><Brain className="h-4 w-4" aria-hidden="true" /></span></div>
          {memoriesLoading ? <p className="mt-3 text-sm text-slate-300">Loading memories…</p> : memoriesError ? <div className="mt-3 flex items-center justify-between gap-2"><p className="line-clamp-2 text-xs text-rose-300">Memory unavailable.</p><button type="button" onClick={(event) => { event.stopPropagation(); void fetchMemories(); }} className="text-xs text-violet-300 underline">Retry</button></div> : memories.length ? <div className="mt-3 flex items-baseline gap-2"><span className="text-2xl font-bold text-white">{memories.length}</span><span className="text-xs text-slate-300">facts &amp; rules</span></div> : <p className="mt-3 text-sm text-slate-200">No memories yet <span className="text-violet-300">· Add memory</span></p>}
          <button type="button" onClick={() => onNavigate('memory')} className="mt-2 flex items-center gap-1 text-xs font-medium text-violet-400"><span>{memories.length ? 'Inspect context' : 'Add memory'}</span><ArrowRight className="h-3 w-3" aria-hidden="true" /></button>
        </div>
        <button type="button" onClick={() => onNavigate('system-monitor')} className="group rounded-2xl border border-slate-800/80 bg-slate-900/40 p-4 text-left transition hover:border-emerald-500/40 hover:bg-slate-900/70">
          <div className="flex items-center justify-between"><span className="text-xs font-medium text-slate-300">System Load</span><span className={`rounded-lg p-2 ${memoryLoad === null ? 'bg-amber-500/10 text-amber-400' : 'bg-emerald-500/10 text-emerald-400'}`}><Activity className="h-4 w-4" aria-hidden="true" /></span></div>
          <div className="mt-3 flex items-baseline gap-2"><span className="text-2xl font-bold text-white">{memoryLoad === null ? backgroundTaskCount : `${memoryLoad}%`}</span><span className="text-xs text-slate-300">{memoryLoad === null ? 'pending background tasks' : 'RAM used'}</span></div>
          <div className="mt-2 flex items-center gap-1 text-xs font-medium text-emerald-400"><span>{memoryLoad === null ? 'Connect monitor' : 'Diagnostics'}</span><ArrowRight className="h-3 w-3" aria-hidden="true" /></div>
        </button>
      </section>

      <section className="dashboard-lower grid grid-cols-1 gap-5">
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-800/80 bg-slate-900/30 p-5 shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
              <div className="flex items-center gap-2"><CheckSquare className="h-4 w-4 text-emerald-400" aria-hidden="true" /><h3 className="text-sm font-bold uppercase tracking-wider text-white">Upcoming Tasks</h3></div>
              <div className="flex items-center gap-3">
                <button type="button" onClick={() => setShowQuickTaskInput((previous) => !previous)} className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/10 px-2 py-1 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20"><Plus className="h-3 w-3" aria-hidden="true" /><span>Quick Add</span></button>
                <button type="button" onClick={() => onNavigate('tasks')} className="text-xs font-medium text-indigo-400 hover:text-indigo-300">Manage →</button>
              </div>
            </div>
            {showQuickTaskInput && <form onSubmit={handleCreateQuickTask} className="mt-3 flex gap-2"><input value={quickTaskTitle} onChange={(event) => setQuickTaskTitle(event.target.value)} placeholder="Type a task and press Enter…" aria-label="Quick task title" autoFocus className="h-10 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 text-sm text-slate-100 placeholder-slate-400 focus:border-indigo-500/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400" /><button type="submit" disabled={!quickTaskTitle.trim()} className="h-10 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50">Save</button></form>}
            <div className="mt-3 space-y-2">
              {tasksLoading && tasks.length === 0 && <p className="py-5 text-center text-sm text-slate-300">Loading tasks…</p>}
              {tasksError && <div className="flex items-center justify-between gap-3 rounded-xl bg-rose-500/5 p-3 text-sm text-rose-200"><span>Tasks could not be refreshed.</span><button type="button" onClick={() => void fetchTasks()} className="text-rose-300 underline underline-offset-2">Retry</button></div>}
              {!tasksLoading && !tasksError && upcomingTasks.length === 0 && <div className="py-5 text-center"><p className="text-sm text-slate-200">Nothing due. You&apos;re all caught up.</p><button type="button" onClick={() => setShowQuickTaskInput(true)} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-indigo-300 hover:text-indigo-200"><Plus className="h-4 w-4" aria-hidden="true" /> Quick Add</button></div>}
              {upcomingTasks.map((task) => <div key={task.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/60 bg-slate-900/50 p-3 transition hover:border-slate-700">
                <div className="flex min-w-0 items-center gap-3">
                  <button type="button" aria-label={`Complete task: ${task.title}`} disabled={mutatingIds.includes(task.id)} onClick={() => void toggleTaskCompleted(task.id)} className="shrink-0 rounded-full text-slate-300 transition-colors hover:text-emerald-400 disabled:opacity-50"><Circle className="h-5 w-5" aria-hidden="true" /></button>
                  <div className="min-w-0"><p className="truncate text-sm font-medium text-slate-100">{task.title}</p><p className="mt-1 text-xs text-slate-300">{task.dueDate ? formatDate(`${task.dueDate}T00:00:00`) : 'No due date'}{task.dueTime ? ` · ${task.dueTime.slice(0, 5)}` : ''}</p></div>
                </div>
                <span className={`shrink-0 rounded border px-2 py-1 text-xs font-semibold capitalize ${task.priority === 'critical' ? 'border-rose-500/30 bg-rose-500/15 text-rose-200' : task.priority === 'high' ? 'border-amber-500/30 bg-amber-500/10 text-amber-200' : 'border-slate-700 bg-slate-800 text-slate-200'}`}>{task.priority === 'critical' ? 'Urgent' : task.priority}</span>
              </div>)}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-800/80 bg-slate-900/30 p-5 shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-800/80 pb-4"><div className="flex items-center gap-2"><MessageSquare className="h-4 w-4 text-indigo-400" aria-hidden="true" /><h3 className="text-sm font-bold uppercase tracking-wider text-white">Recent Conversations</h3></div><button type="button" onClick={() => onNavigate('chat')} className="text-xs font-medium text-indigo-400 hover:text-indigo-300">All chats →</button></div>
            <div className="mt-3 divide-y divide-slate-800/60">
              {conversationsStatus === 'loading' && conversations.length === 0 && [0, 1, 2].map((item) => <div key={item} className="animate-pulse space-y-2 py-4" aria-label="Loading conversations"><div className="h-4 w-2/5 rounded bg-slate-700" /><div className="h-3 w-4/5 rounded bg-slate-800" /></div>)}
              {conversationsStatus === 'error' && conversations.length === 0 && <div className="py-6 text-center"><p className="text-sm text-slate-300">{conversationsError || 'Conversations couldn\'t load.'}</p><button type="button" onClick={() => void loadConversations()} className="mt-2 text-sm font-medium text-indigo-300 hover:text-indigo-200">Retry</button></div>}
              {conversationsStatus === 'ready' && conversations.length === 0 && <p className="py-6 text-center text-sm text-slate-300">No conversations yet. Ask ASTA something to begin.</p>}
              {conversations.slice(0, 3).map((conversation) => <div key={conversation.id} className="flex items-start justify-between gap-3 rounded-xl px-2 py-3 transition hover:bg-slate-900/50">
                <button type="button" onClick={() => handleOpenConversation(conversation.id)} className="group min-w-0 flex-1 text-left"><span className="block truncate text-sm font-semibold text-slate-100 group-hover:text-indigo-200">{conversation.title}</span>{conversation.messagesLoading ? <span className="mt-2 block h-3 w-3/4 animate-pulse rounded bg-slate-700" aria-label="Loading conversation preview" /> : conversation.messagesUnavailable ? <span className="mt-1 block text-xs text-slate-400">Preview unavailable</span> : <span className="mt-1 block truncate text-xs text-slate-300">{conversation.previewSnippet || 'No messages yet'}</span>}</button>
                <div className="flex shrink-0 flex-col items-end gap-1">{conversation.messagesUnavailable ? <button type="button" onClick={() => void loadMessages(conversation.id, true)} className="text-xs text-indigo-300 hover:text-indigo-200">Retry</button> : <span className="text-xs font-mono text-slate-300">{conversation.messagesLoading ? '…' : `${conversation.messageCount ?? conversation.messages.length} msgs`}</span>}<ArrowRight className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" /></div>
              </div>)}
              {conversationsStatus === 'error' && conversations.length > 0 && <button type="button" onClick={() => void loadConversations()} className="py-2 text-xs font-medium text-indigo-300 hover:text-indigo-200">Conversation list may be out of date · Retry</button>}
            </div>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="rounded-2xl border border-slate-800/80 bg-slate-900/30 p-5 shadow-lg"><h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-white">Quick Shortcuts</h3><div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => onNavigate('tasks')} className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-left transition hover:border-indigo-500/40 hover:bg-slate-900"><CheckSquare className="h-4 w-4 text-emerald-400" aria-hidden="true" /><span className="text-sm font-semibold text-slate-100">Create Task</span><span className="text-xs text-slate-300">Queue objective</span></button>
            <button type="button" onClick={() => onNavigate('tools')} className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-left transition hover:border-indigo-500/40 hover:bg-slate-900"><Wrench className="h-4 w-4 text-cyan-400" aria-hidden="true" /><span className="text-sm font-semibold text-slate-100">Run Tool</span><span className="text-xs text-slate-300">Server executed</span></button>
            <button type="button" onClick={() => onNavigate('memory')} className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-left transition hover:border-indigo-500/40 hover:bg-slate-900"><Brain className="h-4 w-4 text-violet-400" aria-hidden="true" /><span className="text-sm font-semibold text-slate-100">Add Memory</span><span className="text-xs text-slate-300">Semantic recall</span></button>
            <button type="button" onClick={() => onNavigate('system-monitor')} className="flex flex-col items-start gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-left transition hover:border-indigo-500/40 hover:bg-slate-900"><Activity className="h-4 w-4 text-amber-300" aria-hidden="true" /><span className="text-sm font-semibold text-slate-100">Diagnostics</span><span className="text-xs text-slate-300">System monitor</span></button>
          </div></section>

          <section className="rounded-2xl border border-slate-800/80 bg-slate-900/30 p-5 shadow-lg"><div className="flex items-center justify-between border-b border-slate-800/80 pb-3"><div className="flex items-center gap-2"><Bell className="h-4 w-4 text-amber-400" aria-hidden="true" /><h3 className="text-sm font-bold uppercase tracking-wider text-white">Reminders</h3></div><button type="button" onClick={() => onNavigate('reminders')} className="text-xs font-medium text-amber-300 hover:text-amber-200">All ({reminders.length}) →</button></div>
            {remindersLoading && <p className="mt-3 text-sm text-slate-300">Loading reminders…</p>}
            {remindersError && <div className="mt-3 flex items-center justify-between gap-2 text-sm text-rose-200"><span>Reminders couldn&apos;t load.</span><button type="button" onClick={() => void fetchReminders()} className="text-rose-300 underline">Retry</button></div>}
            {!remindersLoading && !remindersError && todayReminders.length === 0 && <div className="mt-3"><p className="text-sm text-slate-300">No reminders scheduled for today.</p><button type="button" onClick={() => onNavigate('reminders')} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-amber-300 hover:text-amber-200"><Plus className="h-4 w-4" aria-hidden="true" /> Add reminder</button></div>}
            <div className="mt-3 space-y-2">{todayReminders.slice(0, 3).map((reminder) => <div key={reminder.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/60 bg-slate-900/50 p-2.5"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-100">{reminder.title}</p><span className="text-xs text-amber-200">{reminder.time} · {reminder.category}</span></div><span className="shrink-0 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-1 text-xs font-semibold capitalize text-amber-200">{reminder.status}</span></div>)}</div>
          </section>

          <section className="rounded-2xl border border-slate-800/80 bg-slate-900/30 p-5 shadow-lg"><h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-white">Runtime Configuration</h3><div className="space-y-2 text-sm">
            <div className="flex items-center justify-between rounded-lg bg-slate-950 p-3"><span className="flex items-center gap-2 text-slate-300"><Shield className="h-4 w-4 text-indigo-400" aria-hidden="true" />Tool execution</span><span className="font-mono text-xs font-semibold text-emerald-300">Backend controlled</span></div>
            <div className="flex items-center justify-between rounded-lg bg-slate-950 p-3"><span className="flex items-center gap-2 text-slate-300"><Layers className="h-4 w-4 text-cyan-400" aria-hidden="true" />Selected model</span><span className="font-mono text-xs text-slate-100">{settings.defaultModel || 'Not configured'}</span></div>
            <div className="flex items-center justify-between rounded-lg bg-slate-950 p-3"><span className="flex items-center gap-2 text-slate-300"><Brain className="h-4 w-4 text-violet-400" aria-hidden="true" />Memory store</span><span className="font-mono text-xs text-slate-100">Managed in Memory</span></div>
          </div></section>
        </aside>
      </section>
    </div>
  );
};

export default Home;
