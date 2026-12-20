import { useEffect, useRef, useState } from 'react';
import { command, desktopAvailable } from '../lib/desktop';
import { mergeWindow, type NativeRow } from '../lib/native-receive';
import type { NativeStatus } from '../pages/NativeConnection';

type Page = { data: NativeRow[]; cursor: { gaps: number } | null };
type Latest = { rows: NativeRow[]; gaps: number; status: NativeStatus | null };
const empty: Latest = { rows: [], gaps: 0, status: null };

export function useNativeMessages(accountId: string, active: boolean, anchor: number | null) {
  const [latest, setLatest] = useState(empty);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(desktopAvailable);
  const [revision, setRevision] = useState(0);
  const cache = useRef({ accountId, anchor, rows: [] as NativeRow[] });

  useEffect(() => {
    if (!desktopAvailable || !active) return;
    if (cache.current.accountId !== accountId || cache.current.anchor !== anchor) {
      cache.current = { accountId, anchor, rows: [] };
      setLatest(empty);
      setError('');
    }
    let alive = true,
      pending = false,
      readAll = true;
    let checkedAt = 0;
    setLoading(true);
    async function read() {
      if (pending || document.hidden || !alive) return;
      pending = true;
      const rows = cache.current.rows;
      // A database match can arrive after the original observation. Revisit the same
      // positions periodically, without advancing or replaying a message.
      // Keep an older notification pinned. An incremental read could evict its first row.
      const full = anchor !== null || readAll || Date.now() - checkedAt > 30000 || !rows.length;
      const after = full ? (anchor === null ? -1 : anchor - 1) : rows.at(-1)!.position;
      try {
        const [page, status] = await Promise.all([
          command<Page>('native_messages', { accountId, after, limit: 100 }),
          command<NativeStatus>('native_status'),
        ]);
        if (!alive) return;
        if (full) {
          readAll = false;
          checkedAt = Date.now();
        }
        const merged = full ? (!rows.length && !page.data.length ? rows : page.data) : mergeWindow(rows, page.data);
        cache.current.rows = merged;
        setLatest((previous) =>
          previous.rows === merged &&
          previous.gaps === (page.cursor?.gaps ?? 0) &&
          previous.status?.connected === status.connected &&
          previous.status?.account_id === status.account_id &&
          previous.status?.error_code === status.error_code
            ? previous
            : { rows: merged, status, gaps: page.cursor?.gaps ?? 0 },
        );
        setError('');
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      } finally {
        pending = false;
        if (alive) setLoading(false);
      }
    }
    const resume = () => {
      if (!document.hidden) {
        readAll = true;
        void read();
      }
    };
    void read();
    const timer = window.setInterval(() => void read(), anchor === null ? 1500 : 15000);
    document.addEventListener('visibilitychange', resume);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [accountId, active, anchor, revision]);
  const same = cache.current.accountId === accountId && cache.current.anchor === anchor;
  return {
    ...(same ? latest : empty),
    error: same ? error : '',
    loading: !same || loading,
    refresh: () => setRevision((r) => r + 1),
  };
}
