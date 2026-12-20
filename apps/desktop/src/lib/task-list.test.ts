import { describe, expect, it } from 'vitest';
import { editDraft, latestTask, mergeTasks, taskGroup, type ComposerDraft } from './task-list';
import type { SendStatus, SendState } from './outbox';

function task(state: SendState, updated_at = 4, id = 'task'): SendStatus {
  return {
    state,
    updated_at,
    approval_expires_at: null,
    attempt_id: null,
    evidence: null,
    metadata: {
      account_id: 'one',
      id,
      creator_id: 'desktop',
      request_digest: 'request',
      context_digest: 'context',
      connection_revision: 1,
      created_at: 1,
      expires_at: 100,
    },
  };
}
describe('single-attempt send queue', () => {
  it('keeps independent unsaved text and idempotency keys per recipient', () => {
    const empty = new Map<string, ComposerDraft>();
    const first = editDraft(empty, 'a', 'first');
    const second = editDraft(first, 'b', 'second');
    expect(first.get('b')).toBeUndefined();
    expect(second.get('a')).toBe(first.get('a'));
    const revised = editDraft(second, 'a', 'edited');
    expect(revised.get('a')?.key).not.toBe(first.get('a')?.key);
    const cleared = editDraft(revised, 'a', '');
    expect(cleared.size).toBe(1);
    expect(cleared.get('b')?.text).toBe('second');
  });

  it('distinguishes pending approval, submission, reconciliation and final records', () => {
    expect(taskGroup(task('awaiting_approval'))).toBe('review');
    expect(taskGroup(task('queued'))).toBe('running');
    expect(taskGroup(task('submitting'))).toBe('running');
    expect(taskGroup(task('unknown'))).toBe('check');
    expect(taskGroup(task('server_accepted'))).toBe('check');
    for (const state of ['rejected', 'expired', 'recipient_confirmed', 'canceled'] as const) {
      expect(taskGroup(task(state))).toBe('finished');
    }
  });

  it('ignores stale tasks and out-of-order responses even in the same second', () => {
    const previous = task('server_accepted');
    expect(latestTask(previous, task('submitting'))).toBe(previous);
    expect(latestTask(previous, task('unknown', 5))).toBe(previous);
    expect(latestTask(previous, task('rejected', 6))).toBe(previous);
    expect(latestTask(previous, task('recipient_confirmed', 3))).toBe(previous);
    const confirmed = latestTask(previous, task('recipient_confirmed'));
    expect(confirmed.state).toBe('recipient_confirmed');
    expect(latestTask(confirmed, task('queued', 5))).toBe(confirmed);
    expect(latestTask(task('queued'), task('awaiting_approval')).state).toBe('queued');
    expect(latestTask(task('unknown'), task('server_accepted')).state).toBe('server_accepted');
    expect(latestTask(task('unknown'), task('rejected')).state).toBe('rejected');
  });

  it('discards cross-account or changed request data', () => {
    const previous = task('awaiting_approval');
    const incoming = task('queued');
    incoming.metadata.account_id = 'another';
    expect(latestTask(previous, incoming)).toBe(previous);
    incoming.metadata.account_id = 'one';
    incoming.metadata.request_digest = 'other';
    expect(latestTask(previous, incoming)).toBe(previous);
    expect(latestTask(previous, task('queued', 5, 'other'))).toBe(previous);
  });

  it('merges pages in reverse update order without dropping unresolved tasks', () => {
    const old = [task('unknown', 3, 'a'), task('queued', 5, 'b')];
    const next = mergeTasks(old, [task('expired', 1, 'c'), task('server_accepted', 6, 'b')]);
    expect(next.map((t) => t.metadata.id)).toEqual(['b', 'a', 'c']);
    expect(next[0].state).toBe('server_accepted');
    expect(old[1].state).toBe('queued');
  });
});
