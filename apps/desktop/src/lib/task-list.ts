import type { SendStatus } from './outbox';

export type TaskGroup = 'review' | 'running' | 'check' | 'finished';
export function taskGroup(item: SendStatus): TaskGroup {
  switch (item.state) {
    case 'awaiting_approval':
      return 'review';
    case 'queued':
    case 'submitting':
      return 'running';
    case 'server_accepted':
    case 'unknown':
      return 'check';
    case 'recipient_confirmed':
    case 'rejected':
    case 'expired':
    case 'canceled':
      return 'finished';
  }
}
// Updates can arrive in the same second from the poller, a preview and an approval.
// Later reads may enrich the same state, but can never reopen a submitted task.
const order: Record<SendStatus['state'], number> = {
  awaiting_approval: 0,
  queued: 1,
  submitting: 2,
  unknown: 3,
  server_accepted: 4,
  recipient_confirmed: 5,
  rejected: 5,
  expired: 5,
  canceled: 5,
};
export function latestTask(old: SendStatus, incoming: SendStatus): SendStatus {
  if (
    old.metadata.account_id !== incoming.metadata.account_id ||
    old.metadata.id !== incoming.metadata.id ||
    old.metadata.request_digest !== incoming.metadata.request_digest ||
    incoming.updated_at < old.updated_at
  )
    return old;
  if (old.state === incoming.state) return incoming;
  if (taskGroup(old) === 'finished' || order[incoming.state] < order[old.state]) return old;
  if (old.state === 'server_accepted' && incoming.state !== 'recipient_confirmed') return old;
  if (
    (old.state === 'unknown' || old.state === 'submitting') &&
    (incoming.state === 'expired' || incoming.state === 'canceled')
  )
    return old;
  return incoming;
}

export function mergeTasks(previous: SendStatus[], next: SendStatus[]) {
  const table = new Map(previous.map((item) => [item.metadata.id, item]));
  for (const item of next) {
    const old = table.get(item.metadata.id);
    table.set(item.metadata.id, old ? latestTask(old, item) : item);
  }
  return [...table.values()].sort(
    (a, b) => b.updated_at - a.updated_at || b.metadata.id.localeCompare(a.metadata.id),
  );
}

export type ComposerDraft = { text: string; key: string };
export function editDraft(previous: ReadonlyMap<string, ComposerDraft>, target: string, text: string) {
  const drafts = new Map(previous);
  if (text) drafts.set(target, { text, key: crypto.randomUUID() });
  else drafts.delete(target);
  return drafts;
}
