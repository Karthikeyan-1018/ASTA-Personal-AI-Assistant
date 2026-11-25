import assert from 'node:assert/strict';
import test from 'node:test';
import { groupCompletedTasks, pageOlderTasks } from './completedTaskGroups.ts';

const task = (id, completedAt, updatedAt = '2026-11-01T12:00:00Z') => ({ id, completedAt, updatedAt });

test('groups today, yesterday, this week, and older using local calendar dates', () => {
  const groups = groupCompletedTasks([
    task(1, new Date(2026, 10, 25, 10).toISOString()),
    task(2, new Date(2026, 10, 24, 10).toISOString()),
    task(3, new Date(2026, 10, 23, 10).toISOString()),
    task(4, new Date(2026, 10, 20, 10).toISOString()),
  ], new Date(2026, 10, 25, 12));

  assert.deepEqual(groups.today.map((item) => item.id), [1]);
  assert.deepEqual(groups.yesterday.map((item) => item.id), [2]);
  assert.deepEqual(groups.thisWeek.map((item) => item.id), [3]);
  assert.deepEqual(groups.older.map((item) => item.id), [4]);
});

test('handles timestamps across local midnight', () => {
  const groups = groupCompletedTasks([
    task(1, new Date(2026, 10, 25, 0, 1).toISOString()),
    task(2, new Date(2026, 10, 24, 23, 59).toISOString()),
  ], new Date(2026, 10, 25, 0, 5));

  assert.deepEqual(groups.today.map((item) => item.id), [1]);
  assert.deepEqual(groups.yesterday.map((item) => item.id), [2]);
});

test('uses updatedAt when a task has no completedAt timestamp', () => {
  const groups = groupCompletedTasks([task(1, undefined, new Date(2026, 10, 25, 10).toISOString())], new Date(2026, 10, 25, 12));
  assert.deepEqual(groups.today.map((item) => item.id), [1]);
});

test('older pagination reveals ten more and can collapse to the first page', () => {
  const older = Array.from({ length: 27 }, (_, index) => index);
  assert.equal(pageOlderTasks(older, 10).length, 10);
  assert.equal(pageOlderTasks(older, 20).length, 20);
  assert.equal(pageOlderTasks(older, 10).length, 10);
});
