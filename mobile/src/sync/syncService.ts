import { secureStorage } from '../services/secureStorage';
import { getDatabase } from '../database/db';
import {
  apiClient,
  ApiError,
  ServerTask,
  TaskPayload,
  TOKEN_STORAGE_KEY,
  URL_STORAGE_KEY,
  USER_STORAGE_KEY,
} from '../api/apiClient';
import {
  getPendingSyncQueue,
  markSyncItemFailed,
  markSyncItemProcessing,
  markSyncItemSuccess,
  getPendingSyncCounts,
} from './syncQueue';
import { MockSyncAdapter } from './mockSyncAdapter';
import { SyncMode, SyncStatusInfo } from '../types/sync';
import { ConflictResolver } from './conflictResolver';
import { TaskCategory } from '../types/task';

type SyncListener = (status: SyncStatusInfo) => void;

// Mobile has more specific labels than the laptop API's category enum.
function toBackendCategory(category: string | null | undefined): string {
  switch (category) {
    case 'assignments':
    case 'exams':
    case 'college':
      return 'college';
    case 'projects':
    case 'project':
      return 'project';
    case 'meetings':
    case 'learning':
    case 'career':
      return 'career';
    case 'personal':
    case 'fitness':
      return 'personal';
    default:
      return 'other';
  }
}

function toMobileCategory(category: string | null | undefined): TaskCategory {
  switch (category) {
    case 'college': return 'college';
    case 'career': return 'learning';
    case 'fitness':
    case 'personal': return 'personal';
    case 'project': return 'projects';
    default: return 'other';
  }
}

function normalizeBackendTime(value: string | null | undefined): string | null | undefined {
  if (value == null || value.trim() === '') return value;
  const trimmed = value.trim();
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (!match) {
    const twelveHour = /^(1[0-2]|[1-9]):([0-5]\d)(?::([0-5]\d))?\s*(AM|PM)$/i.exec(trimmed);
    if (!twelveHour) return trimmed;
    const hour = Number(twelveHour[1]) % 12 + (/PM/i.test(twelveHour[4]) ? 12 : 0);
    return `${String(hour).padStart(2, '0')}:${twelveHour[2]}${twelveHour[3] == null ? '' : `:${twelveHour[3]}`}`;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] == null ? null : Number(match[3]);
  if (hour > 23 || minute > 59 || (second != null && second > 59)) return trimmed;
  return `${String(hour).padStart(2, '0')}:${match[2]}${match[3] == null ? '' : `:${match[3]}`}`;
}

const backendStatuses = new Set(['pending', 'in_progress', 'completed', 'cancelled']);
const backendPriorities = new Set(['low', 'medium', 'high', 'urgent']);

function normalizeQueuedTask(payload: Record<string, any>): TaskPayload {
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  if (!title) throw new ApiError('A queued task has no title. Edit it on the phone before syncing.');

  let dueDate: string | null = null;
  if (typeof payload.due_date === 'string' && payload.due_date.trim()) {
    const rawDate = payload.due_date.trim();
    const dateOnly = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(rawDate)?.[1];
    const parts = dateOnly?.split('-').map(Number);
    const parsedDate = parts ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])) : null;
    if (!dateOnly || !parts || !parsedDate || parsedDate.toISOString().slice(0, 10) !== dateOnly) {
      throw new ApiError(`The due date “${rawDate}” is invalid. Edit the task date on the phone and retry.`);
    }
    dueDate = dateOnly;
  }

  const time = dueDate ? normalizeBackendTime(typeof payload.due_time === 'string' ? payload.due_time : null) : null;
  const normalizedTime = time && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time) ? time : null;
  const status = typeof payload.status === 'string' && backendStatuses.has(payload.status)
    ? payload.status
    : 'pending';
  const priority = typeof payload.priority === 'string' && backendPriorities.has(payload.priority)
    ? payload.priority
    : 'medium';
  let timezone: string | null = null;
  if (dueDate && typeof payload.timezone === 'string' && payload.timezone.trim()) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: payload.timezone.trim() }).format(0);
      timezone = payload.timezone.trim();
    } catch {
      // Drop a stale/unsupported phone timezone rather than rejecting the task.
    }
  }

  return {
    title,
    description: typeof payload.description === 'string' ? payload.description.trim() || null : null,
    category: toBackendCategory(payload.category),
    priority,
    status,
    due_date: dueDate,
    due_time: normalizedTime,
    // The backend requires deadline metadata to be absent when the due date is cleared.
    timezone,
  };
}

class SyncService {
  private listeners: Set<SyncListener> = new Set();
  private isSyncing = false;
  private isOnline = false;
  private lastSyncTimestamp: string | null = null;
  private pendingCount = 0;
  private failedCount = 0;
  private syncMode: SyncMode = 'live';
  private serverUrl = '';
  private token: string | null = null;
  private username: string | null = null;
  private statusMessage = 'Ready. Offline storage active.';

  constructor() {
    this.initCredentials();
  }

  async initCredentials() {
    try {
      const [url, tok, user] = await Promise.all([
        secureStorage.getItemAsync(URL_STORAGE_KEY),
        secureStorage.getItemAsync(TOKEN_STORAGE_KEY),
        secureStorage.getItemAsync(USER_STORAGE_KEY),
      ]);
      this.serverUrl = url || '';
      this.token = tok || null;
      this.username = user || null;
      this.notify();
    } catch {
      // ignore
    }
  }

  setSyncMode(mode: SyncMode) {
    this.syncMode = mode;
    this.statusMessage = mode === 'mock' ? 'Mock sync mode enabled' : 'Live sync mode enabled';
    this.notify();
  }

  subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatusInfoSync());
    return () => this.listeners.delete(listener);
  }

  private notify() {
    const info = this.getStatusInfoSync();
    this.listeners.forEach((l) => l(info));
  }

  getStatusInfoSync(): SyncStatusInfo {
    return {
      isOnline: this.isOnline,
      isSyncing: this.isSyncing,
      lastSyncTimestamp: this.lastSyncTimestamp,
      pendingCount: this.pendingCount,
      failedCount: this.failedCount,
      syncMode: this.syncMode,
      statusMessage: this.statusMessage,
      serverUrl: this.serverUrl,
      isAuthenticated: Boolean(this.token),
      username: this.username,
    };
  }

  async getStatusInfo(): Promise<SyncStatusInfo> {
    const queueCounts = await getPendingSyncCounts();
    this.pendingCount = queueCounts.pendingCount;
    this.failedCount = queueCounts.failedCount;
    return {
      isOnline: this.isOnline,
      isSyncing: this.isSyncing,
      lastSyncTimestamp: this.lastSyncTimestamp,
      pendingCount: this.pendingCount,
      failedCount: this.failedCount,
      syncMode: this.syncMode,
      statusMessage: this.statusMessage,
      serverUrl: this.serverUrl,
      isAuthenticated: Boolean(this.token),
      username: this.username,
    };
  }

  async setServerCredentials(url: string, token: string | null, username: string | null) {
    this.serverUrl = url;
    this.token = token;
    this.username = username;
    if (url) await secureStorage.setItemAsync(URL_STORAGE_KEY, url);
    if (token) await secureStorage.setItemAsync(TOKEN_STORAGE_KEY, token);
    else await secureStorage.deleteItemAsync(TOKEN_STORAGE_KEY);
    if (username) await secureStorage.setItemAsync(USER_STORAGE_KEY, username);
    this.notify();
  }

  async checkReachability(): Promise<boolean> {
    if (!this.serverUrl) {
      this.isOnline = false;
      this.notify();
      return false;
    }
    const reachable = await apiClient.checkReachability(this.serverUrl);
    this.isOnline = reachable;
    this.notify();
    return reachable;
  }

  async triggerSync(): Promise<{ success: boolean; message: string }> {
    if (this.isSyncing) {
      return { success: false, message: 'Sync already in progress' };
    }

    this.isSyncing = true;
    this.statusMessage = 'Synchronizing tasks…';
    this.notify();

    try {
      // 1. If in mock mode, execute mock adapter
      if (this.syncMode === 'mock') {
        const mockRes = await MockSyncAdapter.executeMockSync();
        this.lastSyncTimestamp = mockRes.timestamp;
        this.statusMessage = mockRes.message;
        this.isOnline = true;
        this.isSyncing = false;
        this.notify();
        return { success: true, message: mockRes.message };
      }

      // 2. Live mode: require server URL and auth token
      if (!this.serverUrl) {
        throw new Error('Configure laptop server URL in Settings before syncing.');
      }
      if (!this.token) {
        throw new Error('Sign in to ASTA on your laptop to enable cloud sync.');
      }

      // Check reachability
      const isReachable = await apiClient.checkReachability(this.serverUrl);
      this.isOnline = isReachable;
      if (!isReachable) {
        throw new ApiError('Cannot reach ' + this.serverUrl + '. Use the laptop LAN HTTPS address, bind the backend to 0.0.0.0, allow its port on the trusted private network, and install a trusted certificate.');
      }

      const db = await getDatabase();
      const queue = await getPendingSyncQueue();

      // Process pending local queue mutations
      const failedOperations: string[] = [];
      for (const item of queue) {
        await markSyncItemProcessing(item.id);
        try {
          if (item.entity_type !== 'task') {
            throw new ApiError('ASTA backend sync for ' + item.entity_type + ' items is not available yet. This change remains on this phone.');
          }
          if (item.entity_type === 'task') {
            const payload = JSON.parse(item.payload_json);
            if (item.operation === 'CREATE') {
              const res = await apiClient.createTask(this.serverUrl, this.token, normalizeQueuedTask(payload));
              await db.runAsync(
                "UPDATE mobile_tasks SET server_id = ?, sync_state = 'synced', sync_error = NULL WHERE local_id = ?",
                res.id,
                item.entity_id
              );
            } else if (item.operation === 'UPDATE') {
              const localRow = await db.getFirstAsync<{ server_id: number | null }>(
                'SELECT server_id FROM mobile_tasks WHERE local_id = ?',
                [item.entity_id]
              );
              if (!localRow?.server_id) {
                throw new ApiError('Task update is waiting for its create operation to sync.');
              }
              if (localRow?.server_id) {
                await apiClient.updateTask(this.serverUrl, this.token, localRow.server_id, normalizeQueuedTask(payload));
              }
              await db.runAsync(
                "UPDATE mobile_tasks SET sync_state = 'synced', sync_error = NULL WHERE local_id = ?",
                item.entity_id
              );
            } else if (item.operation === 'DELETE') {
              if (payload.server_id) {
                try {
                  await apiClient.deleteTask(this.serverUrl, this.token, payload.server_id);
                } catch (delErr: any) {
                  // If 404, it was already deleted on server
                  if (delErr?.status !== 404) throw delErr;
                }
              }
            }
          }
          await markSyncItemSuccess(item.id);
        } catch (itemErr: any) {
          const errorMessage = itemErr?.message || 'Operation failed';
          failedOperations.push(errorMessage);
          await markSyncItemFailed(item.id, errorMessage);
          await db.runAsync(
            "UPDATE mobile_tasks SET sync_state = 'sync_failed', sync_error = ? WHERE local_id = ?",
            itemErr?.message || 'Sync failed',
            item.entity_id
          );
        }
      }

      // Download latest tasks from ASTA backend
      const remoteTasks: ServerTask[] = [];
      let offset = 0;
      while (true) {
        const page = await apiClient.listTasks(this.serverUrl, this.token, offset);
        remoteTasks.push(...page.tasks);
        if (page.tasks.length === 0 || (page.total != null && remoteTasks.length >= page.total)) break;
        offset += page.tasks.length;
        if (page.tasks.length < 100) break;
      }

      const remoteIds = new Set(remoteTasks.map((task) => task.id));
      for (const rTask of remoteTasks) {
        const existing = await db.getFirstAsync<{ local_id: string; sync_state: string }>(
          'SELECT local_id, sync_state FROM mobile_tasks WHERE server_id = ? OR local_id = ? LIMIT 1',
          [rTask.id, `server-${rTask.id}`]
        );
        const taskStatus = rTask.status || (rTask.is_completed ? 'completed' : 'pending');
        const isCompleted = taskStatus === 'completed' || Boolean(rTask.is_completed);
        const completedAt = rTask.completed_at || (isCompleted ? rTask.updated_at || rTask.created_at : null);
        const remoteValues = [
          rTask.id,
          rTask.title,
          rTask.description,
          toMobileCategory(rTask.category),
          rTask.priority || 'medium',
          taskStatus,
          isCompleted ? 1 : 0,
          rTask.due_date,
          normalizeBackendTime(rTask.due_time) || null,
          rTask.timezone || null,
          rTask.updated_at || rTask.created_at,
          completedAt,
        ];

        if (existing) {
          // Laptop edits refresh clean rows; queued phone edits stay local until their
          // own outbound changes have reached the laptop.
          if (existing.sync_state === 'synced') {
            await db.runAsync(
              `UPDATE mobile_tasks SET server_id = ?, title = ?, description = ?, category = ?,
                priority = ?, status = ?, is_completed = ?, due_date = ?, due_time = ?, timezone = ?,
                updated_at = ?, completed_at = ?, sync_error = NULL WHERE local_id = ? AND sync_state = 'synced'`,
              ...remoteValues,
              existing.local_id
            );
          }
          continue;
        }

        await db.runAsync(
          `INSERT INTO mobile_tasks (
            local_id, server_id, title, description, category, priority, status,
            is_completed, due_date, due_time, timezone, tags_json, subtasks_json,
            notes, created_at, updated_at, completed_at, sync_state, sync_error
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '[]', NULL, ?, ?, ?, 'synced', NULL)`,
          `server-${rTask.id}`,
          ...remoteValues.slice(0, 10),
          rTask.created_at,
          remoteValues[10],
          remoteValues[11]
        );
      }

      // Remove laptop tasks that were deleted remotely, but never discard local-only
      // rows or phone edits that have not synced yet.
      const syncedRows = await db.getAllAsync<{ local_id: string; server_id: number }>(
        "SELECT local_id, server_id FROM mobile_tasks WHERE server_id IS NOT NULL AND sync_state = 'synced'"
      );
      for (const row of syncedRows) {
        if (!remoteIds.has(row.server_id)) {
          await db.runAsync('DELETE FROM mobile_tasks WHERE local_id = ? AND sync_state = \'synced\'', row.local_id);
        }
      }

      this.lastSyncTimestamp = new Date().toISOString();
      const queueCounts = await getPendingSyncCounts();
      this.pendingCount = queueCounts.pendingCount;
      this.failedCount = queueCounts.failedCount;
      this.statusMessage = this.failedCount > 0
        ? `${this.failedCount} change(s) failed to sync. ${failedOperations[0] || 'Tap to retry.'}`
        : this.pendingCount > 0
          ? `${this.pendingCount} change(s) are waiting to sync.`
          : 'Successfully synced with ASTA laptop.';
      this.isOnline = true;
      this.isSyncing = false;
      this.notify();
      return { success: this.pendingCount === 0 && this.failedCount === 0, message: this.statusMessage };
    } catch (err: any) {
      this.isSyncing = false;
      const msg = err instanceof ApiError ? err.message : err?.message || 'Sync failed';
      this.statusMessage = msg;
      this.notify();
      return { success: false, message: msg };
    }
  }
}

export const syncService = new SyncService();
