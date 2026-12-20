import { useContext, useEffect, useRef, useState } from 'react';
import type { ContactPage } from '../pages/LiveContacts';
import { command } from '../lib/desktop';
import { PageActive } from '../lib/workspace';

type Contact = ContactPage['rows'][number];

/** Session rows can open before the local directory finishes loading. */
export function useSessionContacts(accountId: string, viewId: string, visible: boolean, revision: number) {
  const active = useContext(PageActive);
  const [contacts, setContacts] = useState<ReadonlyMap<string, Contact>>(() => new Map());
  const [notice, setNotice] = useState('');
  const index = useRef({ rows: new Map<string, Contact>(), cursor: null as string | null, complete: false });
  useEffect(() => {
    index.current = { rows: new Map(), cursor: null, complete: false };
    setContacts(new Map());
    setNotice('');
  }, [accountId, viewId]);

  useEffect(() => {
    const current = index.current;
    if (!active || !visible || current.complete) return;
    let canceled = false;
    let requestId: string | null = null;
    const seen = new Set<string | null>();
    async function fillNames() {
      setNotice('');
      try {
        do {
          if (seen.has(current.cursor) || seen.size >= 500) throw new Error('资料页重复或超出本次读取范围。');
          seen.add(current.cursor);
          requestId = crypto.randomUUID();
          const page: ContactPage = await command('native_live_contacts', {
            accountId,
            viewId,
            cursor: current.cursor,
            searchQuery: null,
            requestId,
          });
          requestId = null;
          if (canceled) return;
          for (const row of page.rows) current.rows.set(row.anchor.username, row);
          current.cursor = page.next;
          current.complete = !page.next;
          if (seen.size === 1 || seen.size % 10 === 0 || current.complete) setContacts(new Map(current.rows));
          if (current.rows.size > 50000) throw new Error('名称目录超过当前读取范围。');
        } while (!current.complete);
      } catch {
        if (!canceled) setNotice('部分联系人名称暂时不可用。仍可按账号打开会话，刷新后重试。');
      }
    }
    void fillNames();
    return () => {
      canceled = true;
      if (requestId) void command('cancel_browse', { requestId }).catch(() => {});
    };
  }, [accountId, viewId, active, visible, revision]);
  return { contacts, namesNotice: notice };
}
