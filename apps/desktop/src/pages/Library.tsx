import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Copy, FilePenLine, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useDestination, type LibraryView } from '../lib/workspace';
import { command, desktopAvailable } from '../lib/desktop';
import {
  categories,
  inLibrary,
  recordsChanged,
  type Category,
  type Entry,
  type LibraryItem,
  type LibraryPage,
} from '../lib/library';
import type { Workbench } from '../hooks/useWorkbench';
import { HelpTip } from '../components/HelpTip';
import { Dialog } from '../components/Dialog';
import { MomentPreservation } from './MomentPreservation';
import { Articles } from './Articles';
import { CapturePanel } from './CapturePanel';
import { LibraryBackup } from './LibraryBackup';
import { ExportPlans } from './ExportPlans';
import { CaptureChangeHistory } from './CaptureEdits';
import { RecordEditor } from './RecordEditor';

const tools = [
  ['records', '资料与转写稿'],
  ['archives', '聊天归档'],
  ['plans', '导出计划'],
  ['moments', '朋友圈保留'],
  ['articles', '公众号文章'],
] as const;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Library({ data }: Workbench) {
  const [accountId, setAccountId] = useState(data.current_connection.account_id ?? '');
  const [workspace, setWorkspace] = useState<LibraryView>('records');
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const { active } = useDestination('library', setWorkspace);
  const account = data.accounts.find((a) => a.id === accountId);
  useEffect(() => {
    if (account) return;
    setEditing(false);
    setAccountId(data.current_connection.account_id ?? (data.accounts.length === 1 ? data.accounts[0].id : ''));
  }, [account, data.current_connection.account_id, data.accounts]);
  return (
    <div className="tool-page">
      <div className="tool-header">
        <nav className="history-tabs" aria-label="资料工具工作区">
          {tools.map(([id, label]) => (
            <button key={id} className="button" aria-pressed={workspace === id} onClick={() => setWorkspace(id)}>
              {label}
              {id === 'records' && editing && ' · 未保存'}
            </button>
          ))}
        </nav>
        <select
          aria-label="资料所属账号"
          disabled={editing}
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
        >
          {!account && <option value="">选择账号</option>}
          {data.accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
      </div>
      {account ? (
        <div key={accountId}>
          <div hidden={workspace !== 'records'}>
            <Records
              accountId={accountId}
              revision={revision}
              active={active && workspace === 'records'}
              editing={editing}
              setEditing={setEditing}
            />
          </div>
          {workspace === 'archives' && (
            <>
              <CapturePanel initiallyOpen key={revision} accountId={accountId} />
              <LibraryBackup accountId={accountId} onRestored={() => setRevision((n) => n + 1)} />
              <CaptureChangeHistory accountId={accountId} />
            </>
          )}
          {workspace === 'articles' && <Articles accountId={accountId} />}
          {workspace === 'moments' && <MomentPreservation accountId={accountId} />}
          {workspace === 'plans' && <ExportPlans initiallyOpen accountId={accountId} />}
        </div>
      ) : (
        <p className="empty-inline">选择资料所属账号后即可查看。</p>
      )}
    </div>
  );
}

function Records({
  accountId,
  revision,
  active,
  editing,
  setEditing,
}: {
  accountId: string;
  revision: number;
  active: boolean;
  editing: boolean;
  setEditing: (editing: boolean) => void;
}) {
  const [category, setCategory] = useState<Category>('favorite');
  const [items, setItems] = useState<LibraryItem[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [selection, select] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const running = useRef(false);
  const loaded = useRef('');
  const generation = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const shown = useMemo(() => inLibrary(items, filter), [items, filter]);
  const selected = items.find((i) => i.header.id === selection);
  const current = editing ? selected : (shown.find((i) => i.header.id === selection) ?? shown[0]);

  useEffect(() => {
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<{ accountId: string; category: Category }>).detail;
      if (detail?.accountId === accountId && detail.category === category) setReload((n) => n + 1);
    };
    window.addEventListener(recordsChanged, changed);
    return () => window.removeEventListener(recordsChanged, changed);
  }, [accountId, category]);

  useEffect(() => {
    const scope = [accountId, category, revision, reload].join('/');
    if (!active || editing || loaded.current === scope || !desktopAvailable) return;
    const ticket = ++generation.current;
    setBusy(true);
    setError('');
    setNotice('');
    void command<LibraryPage>('library_page', { accountId, category, before: null })
      .then(
        (page) => {
          if (generation.current !== ticket) return;
          loaded.current = scope;
          setItems(page.data);
          setNext(page.next_cursor);
        },
        (e) => {
          if (generation.current === ticket) setError(message(e));
        },
      )
      .finally(() => {
        if (generation.current === ticket) setBusy(false);
      });
    return () => {
      generation.current++;
    };
  }, [active, editing, accountId, category, revision, reload]);

  function switchCategory(value: Category) {
    if (editing || value === category) return;
    loaded.current = '';
    setItems([]);
    setNext(null);
    select('');
    setFilter('');
    setCategory(value);
  }
  async function act(action: () => Promise<void>) {
    if (running.current || busy) return;
    running.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  function more() {
    void act(async () => {
      const page = await command<LibraryPage>('library_page', { accountId, category, before: next });
      setItems((old) => {
        const ids = new Set(old.map((i) => i.header.id));
        return [...old, ...page.data.filter((i) => !ids.has(i.header.id))];
      });
      setNext(page.next_cursor);
    });
  }
  function edit(item?: LibraryItem) {
    select(item?.header.id ?? '');
    setError('');
    setNotice('');
    setEditing(true);
  }
  function save(entry: Entry) {
    void act(async () => {
      const item = await command<LibraryItem>('library_save', {
        accountId,
        category,
        id: selected?.header.id ?? null,
        revision: selected?.header.revision ?? 0,
        entry,
      });
      setItems((old) => [item, ...old.filter((i) => i.header.id !== item.header.id)]);
      select(item.header.id);
      setEditing(false);
      setFilter('');
      setNotice('已加密保存到本机资料库。');
    });
  }
  function remove(item: LibraryItem) {
    void act(async () => {
      await command('library_delete', { accountId, category, id: item.header.id, revision: item.header.revision });
      setItems((old) => old.filter((i) => i.header.id !== item.header.id));
      select('');
      setDeleting(false);
      setNotice('已删除本机副本。');
    });
  }
  function copy(item: LibraryItem) {
    void act(async () => {
      try {
        await navigator.clipboard.writeText(item.entry.text);
        setNotice('正文已复制。');
      } catch {
        throw new Error('剪贴板不可用，请选中正文后手动复制。');
      }
    });
  }
  function exportText(item: LibraryItem, format: string) {
    void act(async () => {
      const path = 'WeRC-转写-' + Date.now() + '.' + format;
      await command('export_transcript', { accountId, id: item.header.id, format, path });
      setNotice('已保存到系统下载目录 · ' + path);
    });
  }

  return (
    <section aria-label="资料与转写稿" className="records">
      <div className="record-categories" role="group" aria-label="资料分类">
        {(Object.keys(categories) as Category[]).map((id) => (
          <button
            className="button"
            key={id}
            disabled={editing || running.current}
            aria-pressed={category === id}
            onClick={() => switchCategory(id)}
          >
            {categories[id]}
          </button>
        ))}
        <HelpTip label="资料库说明">
          资料按账号加密保存在本机。编辑和删除只影响 WeRC 副本。可从会话的消息操作中收藏文字。
        </HelpTip>
      </div>
      {!editing && (
        <div className="record-toolbar">
          <input
            type="search"
            aria-label="筛选已加载资料"
            placeholder="搜索已加载的标题、正文、标签或来源"
            ref={search}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <button
            className="icon-button"
            title="刷新资料"
            aria-label="刷新资料"
            disabled={busy || !desktopAvailable}
            onClick={() => setReload((n) => n + 1)}
          >
            <RefreshCw size={19} />
          </button>
          <button className="button primary" disabled={busy || !desktopAvailable} onClick={() => edit()}>
            <Plus size={18} />
            新建
          </button>
        </div>
      )}
      {!deleting && error && (
        <p className="error-notice" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="local-feedback" data-tone="ok" role="status">
          {notice}
        </p>
      )}
      {editing ? (
        <RecordEditor
          initial={selected?.entry}
          category={category}
          busy={busy}
          cancel={() => {
            setEditing(false);
            setError('');
          }}
          save={save}
        />
      ) : (
        <div className="record-browser">
          <section className="record-stack" aria-label="资料列表">
            <div className="field" role="status">
              {busy && !items.length
                ? '正在读取…'
                : filter.trim()
                  ? '找到 ' + shown.length + ' 条 · 已加载 ' + items.length + ' 条'
                  : '已加载 ' + items.length + ' 条'}
            </div>
            <ul>
              {shown.map((item) => (
                <li key={item.header.id}>
                  <button
                    disabled={busy}
                    aria-pressed={current === item}
                    onClick={() => {
                      select(item.header.id);
                      setError('');
                      setNotice('');
                      heading.current?.focus();
                    }}
                  >
                    <strong dir="auto">{item.entry.title}</strong>
                    <span dir="auto">{item.entry.text.slice(0, 96) || '暂无正文'}</span>
                  </button>
                </li>
              ))}
            </ul>
            {next !== null && (
              <button className="button" disabled={busy} onClick={more}>
                加载更多资料
              </button>
            )}
          </section>
          {current ? (
            <article className="record-detail">
              <h2 dir="auto" tabIndex={-1} ref={heading}>
                {current.entry.title}
              </h2>
              {current.entry.tags.length > 0 && (
                <div className="record-tags">
                  {current.entry.tags.map((tag, i) => (
                    <button key={i} onClick={() => setFilter(tag)}>
                      {tag}
                    </button>
                  ))}
                </div>
              )}
              <div className="actions">
                <button className="button" disabled={busy} onClick={() => edit(current)}>
                  <FilePenLine size={18} />
                  编辑副本
                </button>
                <button className="button" disabled={busy || !current.entry.text} onClick={() => copy(current)}>
                  <Copy size={17} />
                  复制正文
                </button>
                <button
                  className="icon-button"
                  aria-label="删除资料"
                  title="删除资料"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setDeleting(true);
                  }}
                >
                  <Trash2 size={18} />
                </button>
              </div>
              <div className="record-body" dir="auto">
                {current.entry.text || '暂无正文'}
              </div>
              {current.entry.source && (
                <details>
                  <summary>来源</summary>
                  <p>{current.entry.source}</p>
                </details>
              )}
              {current.header.kind === 'transcript' && (
                <div className="actions">
                  {['txt', 'srt', 'json'].map((format) => (
                    <button
                      key={format}
                      className="button"
                      disabled={busy || (format !== 'txt' && !current.entry.transcript)}
                      onClick={() => exportText(current, format)}
                    >
                      导出 {format.toUpperCase()}
                    </button>
                  ))}
                </div>
              )}
              {deleting && active && (
                <Dialog
                  titleId="record-delete-title"
                  busy={busy}
                  onDismiss={() => {
                    setDeleting(false);
                    setError('');
                  }}
                >
                  <h2 id="record-delete-title">删除本机资料？</h2>
                  <p>将永久删除「{current.entry.title}」的 WeRC 副本。微信中的原始内容会保留。</p>
                  {error && (
                    <p className="error-notice" role="alert">
                      {error}
                    </p>
                  )}
                  <div className="actions">
                    <button
                      className="button"
                      data-initial-focus
                      disabled={busy}
                      onClick={() => {
                        setDeleting(false);
                        setError('');
                      }}
                    >
                      保留
                    </button>
                    <button className="button danger" disabled={busy} onClick={() => remove(current)}>
                      确认删除
                    </button>
                  </div>
                </Dialog>
              )}
            </article>
          ) : (
            !busy &&
            !error && (
              <div className="empty-state">
                <BookOpen strokeWidth={1.4} />
                <h3>{filter.trim() ? '没有匹配的资料' : '还没有' + categories[category]}</h3>
                {filter.trim() ? (
                  <button
                    className="button"
                    onClick={() => {
                      setFilter('');
                      search.current?.focus();
                    }}
                  >
                    清空筛选
                  </button>
                ) : (
                  <p>用「新建」创建一份本机副本。</p>
                )}
              </div>
            )
          )}
        </div>
      )}
    </section>
  );
}
