import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  Send,
  Square,
  Copy,
  Check,
  Plus,
  Trash2,
  Edit2,
  Sparkles,
  Bot,
  User,
  Cpu,
  Search,
  MessageSquare,
  Wrench,
  ArrowDown,
  Shield,
  AlertTriangle,
  Loader2,
  Mic,
  Volume2,
  X,
  Pin,
  PanelLeftOpen,
} from 'lucide-react';
import { useChatStore } from '../stores/chat.store';
import { useUIStore } from '../stores/ui.store';
import { useSettingsStore } from '../stores/settings.store';
import { useTTSStore } from '../stores/tts.store';
import { useSTTStore } from '../stores/stt.store';
import { useVADStore, type VADStatus } from '../stores/vad.store';
import { useVoiceConversationStore } from '../stores/voiceConversation.store';
import MarkdownRenderer from '../components/chat/MarkdownRenderer';

interface StarterPrompt {
  title: string;
  description: string;
  prompt: string;
  category: string;
}

const STARTER_PROMPTS: StarterPrompt[] = [
  {
    title: 'Daily Workspace Briefing',
    description: 'Summarize today’s tasks, scheduled alerts, and system health.',
    prompt: 'Give me a concise briefing of my tasks, reminders, and workspace priorities for today.',
    category: 'Workspace',
  },
  {
    title: 'Review System Architecture',
    description: 'Inspect how backend-connected chat, tools, and stores fit together.',
    prompt: 'Explain how ASTA organizes backend-connected chat, tool execution, and Zustand stores.',
    category: 'Engineering',
  },
  {
    title: 'Inspect Safe Local File',
    description: 'Read frontend configuration from disk with the safe file reader tool.',
    prompt: 'Run the safe file reader tool to inspect frontend/package.json.',
    category: 'Tool Calling',
  },
  {
    title: 'Recall Semantic Memory',
    description: 'Query indexed user rules and coding conventions.',
    prompt: 'What key project conventions and preferences are currently stored in my memory?',
    category: 'Memory',
  },
];

const InlineError: React.FC<{
  title: string;
  message?: string | null;
  onRetry?: () => void;
  onDismiss?: () => void;
  retryDisabled?: boolean;
}> = ({ title, message, onRetry, onDismiss, retryDisabled }) => (
  <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-200">
    <div className="flex items-start gap-2">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-300" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-rose-100">{title}</p>
        {message && <p className="mt-1 break-words text-[11px] text-rose-200/90">{message}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            disabled={retryDisabled}
            className="rounded-lg border border-rose-400/30 bg-rose-500/15 px-2 py-1 text-[11px] font-semibold text-rose-100 transition hover:bg-rose-500/25 disabled:opacity-40"
          >
            Retry
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-lg px-2 py-1 text-[11px] text-rose-200/80 transition hover:bg-rose-500/15 hover:text-rose-100"
          >
            Dismiss
          </button>
        )}
      </div>
    </div>
  </div>
);

function formatRecordingDuration(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  return `${String(minutes).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

function formatMessageTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const time = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (sameDay(date, today)) return time;
  if (sameDay(date, yesterday)) return `Yesterday, ${time}`;
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) + `, ${time}`;
}

function formatRelativeTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? 'Yesterday' : `${days}d ago`;
}

function readPinnedConversations(): string[] {
  try { return JSON.parse(localStorage.getItem('asta.chat.pinned') || '[]') as string[]; }
  catch { return []; }
}

function vadStatusLabel(status: VADStatus, error: string | null): string {
  if (error) return 'VAD unavailable';

  switch (status) {
    case 'speech':
      return 'Speech detected';
    case 'silence':
      return 'Silence detected';
    case 'completed':
      return 'Speech segment completed';
    case 'starting':
      return 'VAD starting';
    case 'listening':
      return 'Listening for speech';
    case 'unavailable':
      return 'VAD unavailable';
    case 'idle':
    default:
      return 'VAD idle';
  }
}

function vadDotClass(status: VADStatus, error: string | null): string {
  if (error || status === 'unavailable') return 'bg-rose-400';
  if (status === 'speech') return 'bg-emerald-400';
  if (status === 'completed') return 'bg-indigo-400';
  if (status === 'silence') return 'bg-amber-300';
  return 'bg-slate-400';
}

function voiceStateLabel(
  state: string,
  micActive: boolean,
  audioPlaying: boolean,
): string {
  switch (state) {
    case 'listening':
      return micActive ? 'listening · mic active' : 'listening · mic unavailable';
    case 'speech_detected':
      return 'speech detected';
    case 'transcribing':
    case 'processing':
      return `${state} · mic ${micActive ? 'active' : 'unavailable'}`;
    case 'speaking':
      return audioPlaying
        ? `speaking · audio playing · mic ${micActive ? 'active' : 'unavailable'}`
        : `speaking · preparing audio · mic ${micActive ? 'active' : 'unavailable'}`;
    case 'interrupted':
      return micActive ? 'interrupted · listening' : 'interrupted · mic unavailable';
    case 'follow_up_listening':
      return micActive
        ? 'follow-up listening · mic active'
        : 'follow-up listening · mic unavailable';
    case 'stopping':
      return 'stopping';
    case 'error':
      return 'error';
    default:
      return state;
  }
}

function voiceStateDotClass(
  state: string,
  micActive: boolean,
  audioPlaying: boolean,
): string {
  if (state === 'error') return 'bg-rose-400';
  if (state === 'speaking') return audioPlaying ? 'bg-indigo-400' : 'bg-slate-400';
  if (
    state === 'listening' ||
    state === 'follow_up_listening' ||
    state === 'interrupted'
  ) {
    return micActive ? 'bg-emerald-400' : 'bg-slate-400';
  }
  return 'bg-amber-300';
}

export const Chat: React.FC = () => {
  const conversations = useChatStore((s) => s.conversations);
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const conversationsStatus = useChatStore((s) => s.conversationsStatus);
  const conversationsError = useChatStore((s) => s.conversationsError);
  const conversationsLoaded = useChatStore((s) => s.conversationsLoaded);
  const isStreaming = useChatStore((s) => s.isStreaming);
  const isSending = useChatStore((s) => s.isSending);
  const streamingMessageId = useChatStore((s) => s.streamingMessageId);
  const activeModel = useChatStore((s) => s.activeModel);
  const streamError = useChatStore((s) => s.streamError);
  const creatingConversation = useChatStore((s) => s.creatingConversation);
  const pendingConversationIds = useChatStore((s) => s.pendingConversationIds);
  const setActiveConversationId = useChatStore((s) => s.setActiveConversationId);
  const createNewConversation = useChatStore((s) => s.createNewConversation);
  const deleteConversation = useChatStore((s) => s.deleteConversation);
  const renameConversation = useChatStore((s) => s.renameConversation);
  const sendMessage = useChatStore((s) => s.sendMessage);
  const stopGeneration = useChatStore((s) => s.stopGeneration);
  const loadConversations = useChatStore((s) => s.loadConversations);
  const loadMessages = useChatStore((s) => s.loadMessages);
  const retryActiveConversation = useChatStore((s) => s.retryActiveConversation);
  const clearConversationsError = useChatStore((s) => s.clearConversationsError);
  const clearStreamError = useChatStore((s) => s.clearStreamError);

  const ttsEnabled = useSettingsStore((s) => s.settings.ttsEnabled);
  const ttsBackendAvailable = useTTSStore((s) => s.backendAvailable);
  const ttsSpeakingId = useTTSStore((s) => s.speakingId);
  const ttsLoadingId = useTTSStore((s) => s.loadingId);
  const ttsErrorId = useTTSStore((s) => s.errorId);
  const ttsErrorMessage = useTTSStore((s) => s.errorMessage);
  const ttsRefreshStatus = useTTSStore((s) => s.refreshStatus);
  const ttsSpeak = useTTSStore((s) => s.speak);
  const ttsStop = useTTSStore((s) => s.stop);
  const ttsClearError = useTTSStore((s) => s.clearError);

  const sttBackendAvailable = useSTTStore((s) => s.backendAvailable);
  const sttRequestingPermission = useSTTStore((s) => s.isRequestingPermission);
  const sttRecording = useSTTStore((s) => s.isRecording);
  const sttTranscribing = useSTTStore((s) => s.isTranscribing);
  const sttRecordingSeconds = useSTTStore((s) => s.recordingSeconds);
  const sttError = useSTTStore((s) => s.error);
  const sttTranscript = useSTTStore((s) => s.lastTranscript);
  const sttRefreshStatus = useSTTStore((s) => s.refreshStatus);
  const sttStartRecording = useSTTStore((s) => s.startRecording);
  const sttStopRecording = useSTTStore((s) => s.stopRecording);
  const sttCancelRecording = useSTTStore((s) => s.cancelRecording);
  const sttClearError = useSTTStore((s) => s.clearError);
  const sttClearTranscript = useSTTStore((s) => s.clearTranscript);

  const vadActive = useVADStore((s) => s.active);
  const vadStatus = useVADStore((s) => s.state);
  const vadError = useVADStore((s) => s.error);

  const voiceEnabled = useVoiceConversationStore((s) => s.enabled);
  const voiceAvailable = useVoiceConversationStore((s) => s.available);
  const voiceSessionId = useVoiceConversationStore((s) => s.sessionId);
  const voiceState = useVoiceConversationStore((s) => s.state);
  const voiceConversationId = useVoiceConversationStore((s) => s.conversationId);
  const voiceRemaining = useVoiceConversationStore(
    (s) => s.followUpRemainingSeconds,
  );
  const voiceBusy = useVoiceConversationStore((s) => s.busy);
  const voiceMicActive = useVoiceConversationStore((s) => s.micActive);
  const voiceAudioPlaying = useVoiceConversationStore((s) => s.audioPlaying);
  const voiceError = useVoiceConversationStore((s) => s.error);
  const voiceTurnSequence = useVoiceConversationStore((s) => s.turnSequence);
  const voiceRefreshStatus = useVoiceConversationStore((s) => s.refreshStatus);
  const voiceStart = useVoiceConversationStore((s) => s.start);
  const voiceStop = useVoiceConversationStore((s) => s.stop);
  const voiceClearError = useVoiceConversationStore((s) => s.clearError);

  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [searchConvQuery, setSearchConvQuery] = useState('');
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [pinnedIds, setPinnedIds] = useState<string[]>(readPinnedConversations);
  const [threadPanelOpen, setThreadPanelOpen] = useState(() => {
    const collapsed = localStorage.getItem('asta.chat.threadPanelCollapsed');
    return collapsed === null ? window.innerWidth >= 1100 : collapsed !== 'true';
  });
  const [threadWidth, setThreadWidth] = useState(() => {
    const saved = Number(localStorage.getItem('asta.chat.threadWidth'));
    return Number.isFinite(saved) && saved >= 220 && saved <= 420 ? saved : 288;
  });
  const [focusedThreadIndex, setFocusedThreadIndex] = useState(0);
  const [inputFocused, setInputFocused] = useState(false);
  const [slashIndex, setSlashIndex] = useState(0);
  const headerSearch = useUIStore((s) => s.searchQuery);
  const [searchResultSnippets, setSearchResultSnippets] = useState<Record<string, string>>({});

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const threadListRef = useRef<HTMLDivElement>(null);
  const threadPanelRef = useRef<HTMLDivElement>(null);
  const threadToggleRef = useRef<HTMLButtonElement>(null);

  const currentConversation = activeConversationId
    ? conversations.find((c) => c.id === activeConversationId) ?? null
    : null;

  const messages = useMemo(
    () => currentConversation?.messages ?? [],
    [currentConversation?.messages]
  );

  const messagesLoaded = currentConversation?.messagesLoaded ?? false;
  const messagesUnavailable = currentConversation?.messagesUnavailable ?? false;
  const messagesLoading = currentConversation?.messagesLoading ?? false;
  const isBusy = isStreaming || isSending;
  const hasConversations = conversations.length > 0;
  const listFailed = conversationsStatus === 'error';
  const listLoading =
    conversationsStatus === 'loading' ||
    (conversationsStatus === 'idle' && !conversationsLoaded);
  const initialListFailure = listFailed && !conversationsLoaded && !hasConversations;
  const ttsAvailable = ttsEnabled && ttsBackendAvailable !== false;
  const voiceActive = Boolean(voiceSessionId) || voiceBusy;
  const voiceStartDisabled =
    voiceEnabled === false ||
    voiceAvailable === false ||
    voiceActive ||
    sttRequestingPermission ||
    sttRecording ||
    sttTranscribing ||
    isBusy;

  // AppShell loads conversations on authentication. If Chat mounts first, start
  // the same request here; the store serialises it so only one request runs.
  useEffect(() => {
    if (conversationsStatus === 'idle') {
      void loadConversations();
    }
  }, [conversationsStatus, loadConversations]);

  // Local TTS capability is checked once. This never generates or plays audio.
  useEffect(() => {
    void ttsRefreshStatus();
  }, [ttsRefreshStatus]);

  // Local STT capability is checked once. This never opens the microphone.
  useEffect(() => {
    void sttRefreshStatus();
  }, [sttRefreshStatus]);

  // Local voice conversation capability is checked once. This never starts a
  // conversation or opens the microphone.
  useEffect(() => {
    void voiceRefreshStatus();
  }, [voiceRefreshStatus]);

  // Released on every Chat exit path; VAD never records in the background.
  useEffect(() => () => useVADStore.getState().cancel(), []);

  // Stage 4 owns its own explicit stop and playback cleanup on Chat exit.
  useEffect(() => () => void useVoiceConversationStore.getState().stop(), []);

  // Explicit per-message playback and an active voice conversation never
  // compete for the same audio output.
  useEffect(() => {
    if (voiceSessionId) ttsStop();
  }, [voiceSessionId, ttsStop]);

  // Voice turns use the existing chat service and conversation store. Refresh
  // the visible thread from the backend after each real turn; never fabricate
  // a local transcript message.
  useEffect(() => {
    if (!voiceConversationId || voiceTurnSequence === 0) return;
    const id = String(voiceConversationId);
    void (async () => {
      await useChatStore.getState().loadConversations();
      const state = useChatStore.getState();
      if (!state.conversations.some((conversation) => conversation.id === id)) {
        return;
      }
      state.setActiveConversationId(id);
      await useChatStore.getState().loadMessages(id, true);
    })();
  }, [voiceConversationId, voiceTurnSequence]);

  // Explicitly stop speech when it is disabled or the viewed thread changes.
  useEffect(() => {
    if (!ttsEnabled) ttsStop();
  }, [ttsEnabled, ttsStop]);

  useEffect(() => {
    ttsStop();
  }, [activeConversationId, ttsStop]);

  // Fetch message history lazily for the active conversation only.
  useEffect(() => {
    if (!activeConversationId) return;
    if (messagesLoaded) return;
    if (messagesLoading) return;
    if (messagesUnavailable) return;
    void loadMessages(activeConversationId);
  }, [
    activeConversationId,
    messagesLoaded,
    messagesLoading,
    messagesUnavailable,
    loadMessages,
  ]);

  // Auto-scroll on new messages or streaming chunk
  useEffect(() => {
    if (!showScrollBottom) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, showScrollBottom]);

  // Track scroll position to show "scroll to bottom" button
  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    setShowScrollBottom(!isAtBottom);
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    setShowScrollBottom(false);
  };

  // Auto-resize textarea
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
  }, [input]);

  useEffect(() => { localStorage.setItem('asta.chat.pinned', JSON.stringify(pinnedIds)); }, [pinnedIds]);
  useEffect(() => { localStorage.setItem('asta.chat.threadWidth', String(threadWidth)); }, [threadWidth]);
  useEffect(() => { localStorage.setItem('asta.chat.threadPanelCollapsed', String(!threadPanelOpen)); }, [threadPanelOpen]);
  useEffect(() => {
    if (!threadPanelOpen || window.innerWidth >= 1100) return;
    const panel = threadPanelRef.current;
    const focusable = () => Array.from(panel?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]') ?? []).filter((element) => element.offsetParent !== null);
    focusable()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setThreadPanelOpen(false); threadToggleRef.current?.focus(); return; }
      if (event.key !== 'Tab') return;
      const items = focusable();
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (!panel?.contains(document.activeElement)) { event.preventDefault(); first.focus(); }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [threadPanelOpen]);
  useEffect(() => {
    const focusChat = () => textareaRef.current?.focus();
    window.addEventListener('asta:focus-chat-input', focusChat);
    return () => window.removeEventListener('asta:focus-chat-input', focusChat);
  }, []);

  useEffect(() => {
    const query = headerSearch.trim().toLowerCase();
    if (!query) { setSearchResultSnippets({}); return; }
    let cancelled = false;
    const searchMessages = async () => {
      const snippets: Record<string, string> = {};
      await Promise.all(conversations.map(async (conversation) => {
        let messagesForSearch = conversation.messages;
        if (!conversation.messagesLoaded && !conversation.messagesUnavailable) {
          await useChatStore.getState().loadMessages(conversation.id);
          messagesForSearch = useChatStore.getState().conversations.find((item) => item.id === conversation.id)?.messages ?? [];
        }
        const match = messagesForSearch.find((message) => message.content.toLowerCase().includes(query));
        if (match) {
          const index = match.content.toLowerCase().indexOf(query);
          snippets[conversation.id] = `…${match.content.slice(Math.max(0, index - 45), index + query.length + 75)}…`;
        }
      }));
      if (!cancelled) setSearchResultSnippets(snippets);
    };
    void searchMessages();
    return () => { cancelled = true; };
  }, [headerSearch, conversations]);

  // A completed transcription only populates the editable draft. Sending
  // remains an explicit separate user action through handleSend.
  useEffect(() => {
    const cleaned = sttTranscript?.trim();
    if (!cleaned) return;

    setInput((previous) => {
      const base = previous.replace(/\s+$/, '');
      return base ? `${base} ${cleaned}` : cleaned;
    });
    sttClearTranscript();
  }, [sttTranscript, sttClearTranscript]);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isBusy || voiceActive) return;

    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }

    const result = await sendMessage(trimmed);

    // If no backend conversation could be created, restore the draft. A failed
    // stream keeps the user message in the thread and does not re-send it.
    if (!result.ok && result.conversationId === null) {
      setInput(trimmed);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const commands = ['/task ', '/remind ', '/tool ', '/memory '];
    if (input.startsWith('/') && ['ArrowDown', 'ArrowUp'].includes(e.key)) {
      e.preventDefault(); setSlashIndex((current) => (current + (e.key === 'ArrowDown' ? 1 : commands.length - 1)) % commands.length); return;
    }
    if (input.startsWith('/') && e.key === 'Enter' && input.trim().split(/\s/)[0].length === 1) {
      e.preventDefault(); setInput(commands[slashIndex]); return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore
    }
  };

  const handleStartRename = (id: string, currentTitle: string) => {
    setEditingConvId(id);
    setEditingTitle(currentTitle);
  };

  const handleSaveRename = async (id: string) => {
    if (editingConvId !== id) return;
    setEditingConvId(null);
    await renameConversation(id, editingTitle);
  };

  const togglePinned = (id: string) => setPinnedIds((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [id, ...current]
  );
  const handleThreadKeys = (event: React.KeyboardEvent<HTMLDivElement>, index: number, id: string) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = Math.max(0, Math.min(filteredConversations.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)));
      setFocusedThreadIndex(next);
      threadListRef.current?.querySelectorAll<HTMLButtonElement>('[data-thread]')[next]?.focus();
    } else if (event.key === 'Enter') {
      event.preventDefault(); setActiveConversationId(id);
    } else if (event.key === 'F2') {
      event.preventDefault(); const item = conversations.find((conversation) => conversation.id === id);
      if (item) handleStartRename(id, item.title);
    } else if (event.key === 'Delete') {
      event.preventDefault(); const item = conversations.find((conversation) => conversation.id === id);
      if (item && window.confirm(`Delete “${item.title}”? This cannot be undone.`)) void deleteConversation(id);
    }
  };

  const filteredConversations = conversations
    .filter((c) => c.messages.length > 0 || (c.messageCount ?? 0) > 0 || c.messagesLoading || !/^new conversation$/i.test(c.title.trim()))
    .filter((c) => c.title.toLowerCase().includes(searchConvQuery.toLowerCase()))
    .filter((c) => !headerSearch.trim() || c.title.toLowerCase().includes(headerSearch.trim().toLowerCase()) || Boolean(searchResultSnippets[c.id]))
    .sort((a, b) => Number(pinnedIds.includes(b.id)) - Number(pinnedIds.includes(a.id)) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  const threadGroups = useMemo(() => {
    const now = new Date();
    const today = now.toDateString();
    const yesterdayDate = new Date(now); yesterdayDate.setDate(now.getDate() - 1);
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const groups: Array<[string, typeof filteredConversations]> = [];
    const pinned = filteredConversations.filter((item) => pinnedIds.includes(item.id));
    const unpinned = filteredConversations.filter((item) => !pinnedIds.includes(item.id));
    if (pinned.length) groups.push(['Pinned', pinned]);
    const sections: Record<string, typeof filteredConversations> = { Today: [], Yesterday: [], 'Previous 7 days': [], Older: [] };
    unpinned.forEach((item) => {
      const date = new Date(item.updatedAt);
      const name = date.toDateString() === today ? 'Today' : date.toDateString() === yesterdayDate.toDateString() ? 'Yesterday' : date.getTime() >= sevenDaysAgo ? 'Previous 7 days' : 'Older';
      sections[name].push(item);
    });
    Object.entries(sections).forEach(([name, items]) => { if (items.length) groups.push([name, items]); });
    return groups;
  }, [filteredConversations, pinnedIds]);

  const messageCount = currentConversation?.messageCount ?? messages.length;

  const threadSummary = !currentConversation
    ? 'No active conversation'
    : messagesUnavailable && !messagesLoaded
    ? 'Message history unavailable'
    : !messagesLoaded
    ? 'Loading message history...'
    : `${messageCount} message${messageCount === 1 ? '' : 's'}`;

  const renderThreadContent = () => {
    if (initialListFailure) {
      return (
        <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center py-10 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-white">Conversations could not be loaded</h2>
          <p className="mt-2 text-xs text-slate-400">
            {conversationsError || 'The backend conversation list is unavailable.'}
          </p>
          <button
            type="button"
            onClick={() => void loadConversations()}
            disabled={listLoading}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-40"
          >
            {listLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Retry</span>
          </button>
        </div>
      );
    }

    if (listLoading && !hasConversations) {
      return (
        <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center py-10 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
          <p className="mt-3 text-xs text-slate-400">Loading conversations...</p>
        </div>
      );
    }

    if (!hasConversations) {
      return (
        <div className="mx-auto flex h-full max-w-lg flex-col items-center justify-center py-10 text-center">
          <div className="relative mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-600 to-cyan-500 shadow-xl shadow-indigo-500/20">
            <MessageSquare className="h-8 w-8 text-white" />
          </div>
          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            No conversations yet
          </h2>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-400 sm:text-sm">
            Create your first conversation to start chatting with ASTA. Conversations,
            messages and history are stored by the backend — nothing is fabricated locally.
          </p>
          <button
            type="button"
            onClick={() => void createNewConversation()}
            disabled={creatingConversation}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:from-indigo-500 hover:to-violet-500 disabled:opacity-50"
          >
            {creatingConversation ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
            <span>{creatingConversation ? 'Creating...' : 'New Conversation'}</span>
          </button>
          {conversationsError && (
            <p className="mt-3 text-[11px] text-rose-300">{conversationsError}</p>
          )}
        </div>
      );
    }

    if (!currentConversation) {
      return (
        <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center py-10 text-center">
          <MessageSquare className="h-7 w-7 text-slate-500" />
          <p className="mt-3 text-xs text-slate-400">
            Select a conversation from the list to view its messages.
          </p>
        </div>
      );
    }

    if (messagesUnavailable && !messagesLoaded && messages.length === 0 && !messagesLoading) {
      return (
        <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center py-10 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/30 bg-rose-500/10 text-rose-300">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-white">Messages could not be loaded</h2>
          <p className="mt-2 text-xs text-slate-400">
            {currentConversation.messagesError ||
              'The backend did not return this conversation’s message history.'}
          </p>
          <button
            type="button"
            onClick={() => void loadMessages(currentConversation.id, true)}
            disabled={messagesLoading || isBusy}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-40"
          >
            {messagesLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            <span>Retry</span>
          </button>
        </div>
      );
    }

    if (!messagesLoaded && messages.length === 0) {
      return (
        <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center py-10 text-center">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-400" />
          <p className="mt-3 text-xs text-slate-400">Loading messages...</p>
        </div>
      );
    }

    if (messages.length === 0) {
      return (
        <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center py-6 text-center">
          <div className="relative mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 via-violet-600 to-cyan-500 shadow-xl shadow-indigo-500/20">
            <Sparkles className="h-8 w-8 text-white" />
          </div>

          <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
            Start this conversation
          </h2>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-slate-400 sm:text-sm">
            This backend conversation has no messages yet. Send a prompt or choose a starter
            below.
          </p>

          {/* Starter Prompt Cards */}
          <div className="mt-6 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2">
            {STARTER_PROMPTS.map((item) => (
              <button
                key={item.title}
                type="button"
                onClick={() => void sendMessage(item.prompt)}
                disabled={isBusy}
                className="group flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/40 p-4 transition hover:border-indigo-500/40 hover:bg-slate-900/80 hover:shadow-lg hover:shadow-indigo-500/5 disabled:opacity-50"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-200 group-hover:text-indigo-300">
                      {item.title}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-mono text-slate-400">
                      {item.category}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-500">
                    {item.description}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    return messages.map((msg) => {
      const isUser = msg.role === 'user';
      const isCurrentlyStreaming = isStreaming && streamingMessageId === msg.id;
      const isFailed = msg.status === 'failed';
      const isIncomplete = msg.status === 'incomplete';

      return (
        <div
          key={msg.id}
          className={`flex items-start gap-3.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
        >
          {/* Avatar */}
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
              isUser
                ? 'border-indigo-400/40 bg-indigo-600 text-white'
                : 'border-slate-800 bg-slate-900 text-indigo-400 ring-1 ring-indigo-500/20'
            }`}
          >
            {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
          </div>

          {/* Message Bubble */}
          <div
            className={`group flex max-w-[75%] flex-col sm:max-w-[75%] ${
              isUser ? 'items-end' : 'items-start'
            }`}
          >
            <div
            className={`rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                isUser
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'
                  : 'border border-slate-700 bg-slate-900/90 text-slate-100 backdrop-blur-md'
              }`}
            >
              {/* If assistant is starting and content is still empty */}
              {!isUser && !msg.content && isCurrentlyStreaming ? (
                <div className="flex items-center gap-2 py-1 text-xs text-slate-400">
                  <span className="flex items-center gap-1">
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400 [animation-delay:-0.3s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400 [animation-delay:-0.15s]" />
                    <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-400" />
                  </span>
                  <span>ASTA is thinking...</span>
                </div>
              ) : !isUser && isFailed && !msg.content ? (
                <p className="py-1 text-xs text-rose-300">
                  No response content was received.
                </p>
              ) : isUser ? (
                <p className="whitespace-pre-wrap break-words">{msg.content}</p>
              ) : (
                <div>
                  <MarkdownRenderer content={msg.content} />
                  {isCurrentlyStreaming && (
                    <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse bg-indigo-400 align-middle" />
                  )}
                </div>
              )}

              {/* Tool Executions Preview if attached to message */}
              {msg.toolExecutions && msg.toolExecutions.length > 0 && (
                <div className="mt-3 space-y-2 border-t border-slate-800/80 pt-2.5">
                  {msg.toolExecutions.map((tool, tIdx) => {
                    const toolStatus = tool.success
                      ? { label: 'EXECUTED', tone: 'text-emerald-400' }
                      : tool.confirmation_required
                        ? { label: 'PENDING CONFIRMATION', tone: 'text-amber-300' }
                        : { label: 'FAILED', tone: 'text-rose-300' };

                    return (
                      <div
                        key={tIdx}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-1.5 text-xs font-mono text-slate-300"
                      >
                        <div className="flex items-center gap-2">
                          <Wrench className="h-3.5 w-3.5 text-cyan-400" />
                          <span className="font-semibold">{tool.tool}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-500">
                          <span className={toolStatus.tone}>{toolStatus.label}</span>
                          <span>·</span>
                          <span>
                            {typeof tool.duration_ms === 'number'
                              ? `${tool.duration_ms}ms`
                              : 'duration unavailable'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Metadata & Hover Controls */}
            <div
              className={`mt-1.5 flex items-center gap-2 px-1 text-[11px] text-slate-500 ${
                isUser ? 'flex-row-reverse' : 'flex-row'
              }`}
            >
              <time dateTime={msg.timestamp} title={formatMessageTime(msg.timestamp)} className="text-xs text-slate-300">
                {formatMessageTime(msg.timestamp)}
              </time>

              {!isUser && isIncomplete && (
                <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                  Incomplete
                </span>
              )}

              {!isUser && isFailed && (
                <span className="rounded bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
                  Failed
                </span>
              )}

              {!isUser && !isCurrentlyStreaming && msg.content && (
                <div className="flex items-center gap-1 opacity-80 transition-opacity hover:opacity-100 sm:opacity-75 sm:group-hover:opacity-100">
                  {ttsAvailable &&
                    !voiceActive &&
                    (ttsSpeakingId === msg.id || ttsLoadingId === msg.id ? (
                      <button
                        type="button"
                        onClick={ttsStop}
                        className="inline-flex items-center gap-1 rounded p-1 font-medium text-indigo-300 hover:bg-slate-800 hover:text-indigo-200"
                        title={ttsLoadingId === msg.id ? 'Generating speech - click to stop' : 'Stop playback'}
                        aria-label={ttsLoadingId === msg.id ? 'Stop speech generation' : 'Stop speech playback'}
                      >
                        {ttsLoadingId === msg.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Square className="h-3 w-3 fill-current" />
                        )}
                        <span className="hidden text-[10px] sm:inline">
                          {ttsLoadingId === msg.id ? 'Loading' : 'Speaking'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void ttsSpeak(msg.id, msg.content)}
                        className="inline-flex items-center gap-1 rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-indigo-200"
                        title="Speak this response"
                        aria-label="Speak this response"
                      >
                        <Volume2 className="h-3.5 w-3.5" />
                        <span className="hidden text-[10px] sm:inline">Speak</span>
                      </button>
                    ))}

                  <button
                    type="button"
                    onClick={() => void handleCopyMessage(msg.id, msg.content)}
                    className="rounded p-1 text-slate-300 hover:bg-slate-800 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                    title="Copy message"
                    aria-label="Copy assistant message"
                  >
                    {copiedId === msg.id ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              )}

              {!isUser && ttsErrorId === msg.id && ttsErrorMessage && (
                <div className="mt-1 flex max-w-full items-start gap-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1.5 text-[10px] text-rose-200">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                  <span className="min-w-0 flex-1 break-words">{ttsErrorMessage}</span>
                  <button
                    type="button"
                    onClick={ttsClearError}
                    className="shrink-0 text-rose-300 hover:text-rose-100"
                    title="Dismiss speech error"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    });
  };

  return (
    <div style={{ '--threads-w': `${threadPanelOpen ? threadWidth : 0}px` } as React.CSSProperties} className="relative flex h-full min-h-0 w-full overflow-hidden bg-slate-950/75 min-[1100px]:grid min-[1100px]:grid-cols-[var(--threads-w)_minmax(0,1fr)] min-[1100px]:transition-[grid-template-columns] min-[1100px]:duration-300">
      {/* Left Column: Conversation History Sidebar */}
      {window.innerWidth < 1100 && threadPanelOpen && <button type="button" aria-label="Close conversation panel" onClick={() => setThreadPanelOpen(false)} className="absolute inset-0 z-10 cursor-default bg-black/70 min-[1100px]:hidden" />}
      <div ref={threadPanelRef} style={{ '--threads-w': `${threadPanelOpen ? threadWidth : 0}px` } as React.CSSProperties} className={`${threadPanelOpen ? 'flex' : 'hidden'} absolute inset-y-0 left-0 z-20 w-[min(85vw,360px)] min-w-0 flex-col overflow-hidden border-r border-slate-800 bg-slate-950 shadow-2xl min-[1100px]:relative min-[1100px]:inset-auto min-[1100px]:z-auto min-[1100px]:flex min-[1100px]:w-[var(--threads-w)] min-[1100px]:bg-slate-950 min-[1100px]:shadow-none min-[1100px]:transition-[width] min-[1100px]:duration-300 min-[1100px]:ease-in-out`}>
        {/* New Chat & Search Header */}
        <div className="p-3 space-y-2 border-b border-slate-800/80">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void createNewConversation()}
              disabled={creatingConversation}
              className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-600/20 px-3 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-600/30 disabled:opacity-50"
            >
              {creatingConversation ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              <span>{creatingConversation ? 'Creating...' : 'New Conversation'}</span>
            </button>
            <button type="button" onClick={() => setThreadPanelOpen(false)} aria-label={window.innerWidth < 1100 ? 'Close conversation panel' : 'Collapse conversation panel'} title={window.innerWidth < 1100 ? 'Close panel' : 'Collapse panel'} className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-100 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"><PanelLeftOpen className="h-4 w-4" /></button>
          </div>

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchConvQuery}
              onChange={(e) => setSearchConvQuery(e.target.value)}
              placeholder="Filter threads..."
              className="h-8 w-full rounded-lg border border-slate-800 bg-slate-900/90 pl-8 pr-3 text-xs text-slate-200 placeholder-slate-500 focus:border-indigo-500/50 focus:outline-none"
            />
          </div>
        </div>

        {conversationsError && (
          <div className="p-2">
            <InlineError
              title={listFailed ? 'Conversations could not be loaded.' : 'Conversation action failed.'}
              message={conversationsError}
              onRetry={listFailed ? () => void loadConversations() : undefined}
              onDismiss={clearConversationsError}
              retryDisabled={listLoading}
            />
          </div>
        )}

        {/* Conversation list */}
        <div ref={threadListRef} className="flex-1 overflow-y-auto p-2 space-y-3" role="listbox" aria-label="Conversations">
          {filteredConversations.length === 0 ? (
            <p className="px-3 py-6 text-center text-[11px] text-slate-500">
              {conversations.length === 0
                ? 'No conversations yet.'
                : 'No conversations match this filter.'}
            </p>
          ) : (
            threadGroups.map(([groupName, groupItems]) => <section key={groupName} aria-label={groupName}>
              <h3 className="px-2 pb-1 pt-1 text-xs font-semibold uppercase tracking-wide text-slate-300">{groupName}</h3>
              {groupItems.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const isEditing = editingConvId === conv.id;
              const isPending = pendingConversationIds.includes(conv.id);
              const threadIndex = filteredConversations.findIndex((item) => item.id === conv.id);

              return (
                <div
                  key={conv.id}
                  role="option"
                  aria-selected={isActive}
                  data-thread
                  tabIndex={threadIndex === focusedThreadIndex ? 0 : -1}
                  onKeyDown={(event) => handleThreadKeys(event, threadIndex, conv.id)}
                  onClick={() => { if (!isEditing) { setActiveConversationId(conv.id); if (window.innerWidth < 1100) setThreadPanelOpen(false); } }}
                  className={`group relative mb-1 flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                    isActive
                      ? 'border border-indigo-500/30 bg-indigo-500/15 text-white font-medium shadow-sm'
                      : 'text-slate-400 hover:border hover:border-slate-800/80 hover:bg-slate-900/60 hover:text-slate-200'
                  } ${isPending ? 'opacity-70' : ''}`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleSaveRename(conv.id);
                      }}
                      className="flex w-full items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        autoFocus
                        disabled={isPending}
                        aria-label={`Rename conversation ${conv.title}`}
                        className="h-6 w-full rounded bg-slate-900 px-1.5 text-xs text-white border border-indigo-500/50 focus:outline-none disabled:opacity-50"
                      />
                    </form>
                  ) : (
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-center gap-2 min-w-0">
                        <MessageSquare className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-indigo-400' : 'text-slate-500'}`} />
                        <span className="truncate">{conv.title}</span>
                        <span className="ml-auto shrink-0 text-xs text-slate-300">{formatRelativeTime(conv.updatedAt)}</span>
                        {isPending && <Loader2 className="h-3 w-3 shrink-0 animate-spin text-slate-400" />}
                      </div>
                      {searchResultSnippets[conv.id] && <span className="mt-1 block truncate pl-6 text-xs text-slate-300">{searchResultSnippets[conv.id]}</span>}
                    </div>
                  )}

                  {/* Edit & Delete Actions */}
                  {!isEditing && (
                    <div className="hidden group-hover:flex group-focus-within:flex items-center gap-1 shrink-0 ml-1">
                      <button type="button" onClick={(e) => { e.stopPropagation(); togglePinned(conv.id); }} className="rounded p-1 text-slate-300 hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-cyan-300" title={pinnedIds.includes(conv.id) ? 'Unpin conversation' : 'Pin conversation'} aria-label={pinnedIds.includes(conv.id) ? 'Unpin conversation' : 'Pin conversation'}><Pin className={`h-3 w-3 ${pinnedIds.includes(conv.id) ? 'text-indigo-300' : ''}`} /></button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleStartRename(conv.id, conv.title);
                        }}
                        disabled={isPending}
                        className="rounded p-1 text-slate-400 hover:text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                        title="Rename"
                        aria-label={`Rename conversation ${conv.title}`}
                      >
                        <Edit2 className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (window.confirm(`Delete “${conv.title}”? This cannot be undone.`)) void deleteConversation(conv.id);
                        }}
                        disabled={isPending}
                        className="rounded p-1 text-slate-400 hover:text-rose-400 hover:bg-slate-800 disabled:opacity-40"
                        title="Delete"
                        aria-label={`Delete conversation ${conv.title}`}
                      >
                        {isPending ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Trash2 className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}</section>)
          )}
        </div>
        <button type="button" aria-label="Resize conversation panel" title="Drag to resize" onMouseDown={(event) => {
        const startX = event.clientX; const startWidth = threadWidth;
        const move = (moveEvent: MouseEvent) => setThreadWidth(Math.max(220, Math.min(420, startWidth + moveEvent.clientX - startX)));
        const up = () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up); };
        window.addEventListener('mousemove', move); window.addEventListener('mouseup', up);
      }} className="absolute right-0 top-0 z-10 hidden h-full w-1 cursor-col-resize bg-slate-800/50 hover:bg-indigo-500/70 min-[1100px]:block" />
      </div>

      {/* Right Column: Active Conversation Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Chat Thread Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800/80 bg-slate-950/90 px-4 py-2.5 sm:px-6">
          {(!threadPanelOpen || window.innerWidth < 1100) && <button ref={threadToggleRef} type="button" onClick={() => setThreadPanelOpen((open) => !open)} aria-label={threadPanelOpen ? 'Close conversation panel' : 'Open conversation panel'} title={threadPanelOpen ? 'Close conversations' : 'Open conversations'} className="mr-2 rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-100 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"><PanelLeftOpen className="h-4 w-4" /></button>}
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-500/30 shrink-0">
              <Cpu className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="truncate text-xs sm:text-sm font-bold text-white">
                  {currentConversation?.title || 'No active conversation'}
                </span>
                {activeModel && (
                  <span className="rounded bg-indigo-500/10 px-2 py-0.5 font-mono text-[10px] text-indigo-300 hidden sm:inline">
                    {activeModel}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-300">
                {threadSummary}{currentConversation ? ` · Last active ${formatRelativeTime(currentConversation.updatedAt)}` : ''} · <span title={isStreaming ? 'Reply is streaming' : 'Connected'} className={`inline-block h-2 w-2 rounded-full align-middle ${isStreaming ? 'bg-amber-400' : 'bg-emerald-400'}`} aria-label={isStreaming ? 'Reply is streaming' : 'Connected'} />
              </p>
            </div>
          </div>
        </div>

        {/* Message Thread Scroll Area */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          aria-live="polite"
          style={{ maskImage: 'linear-gradient(to bottom, transparent 0, black 24px)', WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, black 24px)' }}
          className="relative flex-1 overflow-y-auto px-4 pb-6 pt-10 sm:px-6 space-y-6"
        >
          {conversationsError && !initialListFailure && (
            <div className="md:hidden">
              <InlineError
                title={listFailed ? 'Conversations could not be loaded.' : 'Conversation action failed.'}
                message={conversationsError}
                onRetry={listFailed ? () => void loadConversations() : undefined}
                onDismiss={clearConversationsError}
                retryDisabled={listLoading}
              />
            </div>
          )}

          {streamError && (
            <InlineError
              title="The response could not be completed."
              message={streamError}
              onRetry={() => void retryActiveConversation()}
              onDismiss={clearStreamError}
              retryDisabled={isBusy}
            />
          )}

          {messagesUnavailable && (messages.length > 0 || messagesLoaded) && (
            <InlineError
              title="Messages could not be loaded."
              message={currentConversation?.messagesError}
              onRetry={() => void loadMessages(activeConversationId, true)}
              retryDisabled={isBusy || messagesLoading}
            />
          )}

          {renderThreadContent()}
          <div ref={messagesEndRef} />
        </div>

        {/* Scroll To Bottom Button */}
        {showScrollBottom && (
          <button
            type="button"
            onClick={scrollToBottom}
            className="absolute bottom-24 right-8 flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-slate-200 shadow-xl transition hover:bg-slate-700"
            title="Scroll to bottom"
          >
            <ArrowDown className="h-4 w-4" />
          </button>
        )}

        {/* Input Composer Area */}
        <div className="shrink-0 border-t border-slate-800/80 bg-slate-950 p-3 sm:p-4">
          <form onSubmit={handleSend} className="relative flex flex-col gap-2">
            {input.startsWith('/') && input.trim().split(/\s/)[0].length === 1 && (
              <div role="listbox" aria-label="Slash commands" className="absolute bottom-full left-3 z-20 mb-2 w-56 rounded-xl border border-slate-700 bg-slate-900 p-1.5 shadow-xl">
                {[
                  ['/task ', 'Create a task'], ['/remind ', 'Create a reminder'],
                  ['/tool ', 'Run a tool'], ['/memory ', 'Search memory'],
                ].map(([command, label], index) => (
                  <button key={command} type="button" role="option" aria-selected={slashIndex === index}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => { setInput(command); textareaRef.current?.focus(); }}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${slashIndex === index ? 'bg-indigo-500/20 text-white' : 'text-slate-200 hover:bg-slate-800'}`}>
                    <span className="font-mono text-indigo-200">{command.trim()}</span><span>{label}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="relative flex items-end rounded-2xl border border-slate-800 bg-slate-900/90 shadow-inner focus-within:border-indigo-500/60 focus-within:ring-2 focus-within:ring-indigo-500/20">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onFocus={() => setInputFocused(true)}
                onBlur={() => setInputFocused(false)}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder="Ask ASTA anything, formulate a plan, or trigger a tool..."
                className="max-h-44 min-h-[46px] w-full resize-none bg-transparent px-4 py-3 text-xs sm:text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
              />

              <div className="flex items-center gap-1.5 p-2 shrink-0">
                {voiceSessionId ? (
                  <button
                    type="button"
                    onClick={() => void voiceStop()}
                    className="flex h-8 items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-[11px] font-medium text-white shadow-md shadow-rose-600/30 transition hover:bg-rose-500 animate-pulse"
                    title="Stop voice conversation"
                    aria-label="Stop voice conversation"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>Stop Voice</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void voiceStart()}
                    disabled={voiceStartDisabled}
                    className="flex h-8 items-center gap-1.5 rounded-xl border border-indigo-500/40 bg-indigo-500/10 px-3 text-[11px] font-medium text-indigo-200 transition hover:border-indigo-400 hover:bg-indigo-500/20 hover:text-white disabled:opacity-40"
                    title={
                      voiceEnabled === false || voiceAvailable === false
                        ? 'Local voice conversation is unavailable'
                        : 'Start live voice conversation with ASTA'
                    }
                    aria-label="Start voice conversation"
                  >
                    {voiceBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Volume2 className="h-3.5 w-3.5 text-indigo-300" />
                    )}
                    <span className="hidden sm:inline">
                      {voiceBusy ? 'Starting...' : 'Voice Chat'}
                    </span>
                  </button>
                )}

                {sttRequestingPermission ? (
                  <div className="flex items-center gap-1.5">
                    <span className="flex items-center gap-1 text-[10px] text-indigo-300">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Allow microphone
                    </span>
                    <button
                      type="button"
                      onClick={sttCancelRecording}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 transition hover:bg-slate-700 hover:text-white"
                      title="Cancel microphone request"
                      aria-label="Cancel microphone request"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : sttRecording ? (
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-lg bg-rose-500/15 px-2 py-1 font-mono text-[11px] tabular-nums text-rose-200">
                      {formatRecordingDuration(sttRecordingSeconds)}
                    </span>
                    <button
                      type="button"
                      onClick={sttStopRecording}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-600 text-white shadow-md shadow-rose-600/30 transition hover:bg-rose-500"
                      title="Stop recording"
                      aria-label="Stop recording"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" />
                    </button>
                    <button
                      type="button"
                      onClick={sttCancelRecording}
                      className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 transition hover:bg-slate-700 hover:text-white"
                      title="Cancel recording"
                      aria-label="Cancel recording"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : sttTranscribing ? (
                  <span className="flex items-center gap-1 rounded-lg bg-indigo-500/10 px-2 py-1 text-[10px] text-indigo-300">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Transcribing...
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void sttStartRecording()}
                    disabled={sttBackendAvailable === false || isBusy || voiceActive}
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 transition hover:border-indigo-500/50 hover:bg-indigo-500/15 hover:text-indigo-200 disabled:opacity-40"
                    title={
                      voiceActive
                        ? 'Stop the voice conversation to use the manual microphone'
                        : sttBackendAvailable === false
                          ? 'Local speech-to-text is unavailable'
                          : 'Record a message'
                    }
                    aria-label="Record a message"
                  >
                    <Mic className="h-3.5 w-3.5" />
                  </button>
                )}

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={stopGeneration}
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-600 text-white shadow-md shadow-rose-600/30 transition hover:bg-rose-500"
                    title="Stop generation"
                    aria-label="Stop generation"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim() || isSending || voiceActive}
                    className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:opacity-40"
                    aria-label="Send message"
                    title={
                      voiceActive
                        ? 'Stop the voice conversation to send a text message'
                        : isSending
                          ? 'Creating conversation...'
                          : 'Send message (Enter)'
                    }
                  >
                    {isSending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Hint & Status Footer */}
            <div className="flex items-center justify-between px-1 text-xs text-slate-300">
              <span className={`hidden sm:inline ${inputFocused ? '' : 'invisible'}`}>
                Press <kbd className="rounded border border-slate-700 bg-slate-800 px-1 py-0.2 text-[10px] text-slate-300">Enter</kbd> to send, <kbd className="rounded border border-slate-700 bg-slate-800 px-1 py-0.2 text-[10px] text-slate-300">Shift + Enter</kbd> for newline
              </span>
              <div className="flex items-center gap-2 ml-auto">
                {voiceSessionId && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-1 text-[10px] text-slate-300"
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${voiceStateDotClass(voiceState, voiceMicActive, voiceAudioPlaying)}`}
                    />
                    Voice · {voiceStateLabel(voiceState, voiceMicActive, voiceAudioPlaying)}
                    {voiceRemaining !== null && ` · ${voiceRemaining}s`}
                  </span>
                )}
                {sttRecording && (vadActive || vadError) && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="flex items-center gap-1 text-[10px] text-slate-300"
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${vadDotClass(vadStatus, vadError)}`}
                    />
                    {vadStatusLabel(vadStatus, vadError)}
                  </span>
                )}
                <span className="flex items-center gap-1 text-[10px] text-indigo-400">
                  <Shield className="h-3 w-3" />
                  Authenticated session
                </span>
              </div>
            </div>

            {sttError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
                <span className="min-w-0 flex-1 break-words">{sttError}</span>
                <button
                  type="button"
                  onClick={sttClearError}
                  className="shrink-0 text-rose-300 hover:text-rose-100"
                  title="Dismiss speech-to-text error"
                >
                  Dismiss
                </button>
              </div>
            )}

            {voiceError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
                <span className="min-w-0 flex-1 break-words">{voiceError}</span>
                <button
                  type="button"
                  onClick={voiceClearError}
                  className="shrink-0 text-rose-300 hover:text-rose-100"
                  title="Dismiss voice conversation error"
                >
                  Dismiss
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};

export default Chat;
