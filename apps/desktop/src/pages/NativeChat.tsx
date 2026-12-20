import { memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Inbox,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  Upload,
  UsersRound,
  X,
} from 'lucide-react';
import { MessageCard } from '../components/MessageCard';
import type { NotificationNavigation } from '../components/DesktopNotification';
import { BackfillRecovery } from './BackfillRecovery';
import {
  conversationName,
  isSelf,
  messageSummary,
  observationDirection,
  verifiedGroupAuthor,
  verifiedMention,
  visibleRows,
  type NativeRow as Row,
} from '../lib/native-receive';
import { Workspace } from '../lib/workspace';
import { isEmoticon } from '../lib/emoticon';
import { ReceivedEmoticon } from './ReceivedEmoticon';
import { desktopAvailable } from '../lib/desktop';
import type { Workbench } from '../hooks/useWorkbench';
import { useNativeMessages } from '../hooks/useNativeMessages';
import { ReceivedImage } from './ReceivedImage';
import { ReceivedVoice } from './ReceivedVoice';
import { ReceivedFile } from './ReceivedFile';
import { ReceivedVideo } from './ReceivedVideo';
import { HelpTip } from '../components/HelpTip';
import { MessagePreservation } from './MessagePreservation';

const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
function displayTime(value: string, short = false) {
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return '时间未知';
  return (short ? timeFormat : dateFormat).format(date);
}

const NativeMessage = memo(function NativeMessage({
  row,
  accountId,
  connected,
  mixed,
  highlight,
}: {
  row: Row;
  accountId: string;
  connected: boolean;
  mixed: boolean;
  highlight: boolean;
}) {
  const { payload, position } = row;
  const { message, target_id: target } = payload;
  const group = target.endsWith('@chatroom'),
    self = isSelf(row),
    author = verifiedGroupAuthor(row);
  const type = message.message_type ?? 1;
  const emoticon = isEmoticon(type, message.metadata);
  const mediaProps = { accountId, position, connected };
  const mentioned = verifiedMention(row);
  return (
    <li data-self={self} data-position={position} data-focused={highlight}>
      <div className="stream-meta">
        {mixed && <strong dir="auto">{conversationName(target)}</strong>}
        {group ? (
          <bdi>{author ? (self ? '我' : author) : '作者未知'}</bdi>
        ) : (
          !mixed && <strong>{observationDirection(row)}</strong>
        )}
        {mentioned && <b>{mentioned === 'all' ? '@所有人' : '@我'}</b>}
        <time
          dateTime={payload.observed_at}
          title={'本机记录时间 ' + new Date(payload.observed_at).toLocaleString('zh-CN')}
        >
          {displayTime(payload.observed_at)}
        </time>
        <HelpTip label="消息会话说明">
          会话标识 {target}
          <br />
          {group ? (author ? '微信记录已核验作者 ' + author : '暂无可核验的群成员记录') : observationDirection(row)}
          <br />
          位置 {position} · 时间为本机记录时间
        </HelpTip>
      </div>
      <div className="stream-bubble">
        {row.card ? (
          <MessageCard card={row.card} />
        ) : (
          <span className="message-body" dir="auto">
            {messageSummary(row)}
          </span>
        )}
        {emoticon && <ReceivedEmoticon {...mediaProps} />}
        {type === 43 && <ReceivedVideo {...mediaProps} />}
        {type === 3 && <ReceivedImage {...mediaProps} />}
        {type === 49 && !row.card && !emoticon && <ReceivedFile {...mediaProps} />}
        {type === 34 && <ReceivedVoice accountId={accountId} position={position} />}
      </div>
    </li>
  );
});

function conversationIndex(rows: Row[]) {
  const index = new Map<string, { last: Row; count: number }>();
  for (const row of rows) {
    const target = row.payload.target_id;
    index.set(target, { last: row, count: (index.get(target)?.count ?? 0) + 1 });
  }
  return [...index].sort((a, b) => b[1].last.position - a[1].last.position);
}

type Props = Workbench & { accountId: string; focus?: NotificationNavigation | null; active?: boolean };
export function NativeChat({ accountId, focus, active = true, data }: Props) {
  const { navigate } = useContext(Workspace);
  const [target, setTarget] = useState('');
  const [query, setQuery] = useState('');
  const [detail, setDetail] = useState(false);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [tools, setTools] = useState(false);
  const [preserving, setPreserving] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const timeline = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const previous = useRef(0);
  const source = useRef<HTMLButtonElement | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const { rows, gaps, status, error, loading, refresh } = useNativeMessages(accountId, active, anchor);
  const connected = Boolean(status?.connected && status.account_id === accountId);
  const visible = useMemo(() => visibleRows(rows, target, query), [rows, target, query]);
  const conversations = useMemo(() => conversationIndex(visibleRows(rows, '', query)), [rows, query]);
  function choose(value: string) {
    setTarget(value);
    setDetail(true);
    setNewCount(0);
    follow.current = true;
    if (anchor !== null) setAnchor(null);
  }
  useEffect(() => {
    if (focus?.page !== 'history' || focus.account !== accountId) return;
    previous.current = 0;
    setTarget(focus.conversation);
    setQuery('');
    setDetail(true);
    setAnchor(focus.position > 0 ? focus.position : null);
  }, [focus, accountId]);
  useLayoutEffect(() => {
    follow.current = true;
    previous.current = 0;
    setNewCount(0);
  }, [target, anchor, query]);
  useLayoutEffect(() => {
    const element = timeline.current;
    if (!element || !active || !visible.length) return;
    const last = visible[visible.length - 1].position;
    if (anchor !== null) {
      if (previous.current === 0)
        element.querySelector<HTMLElement>('[data-focused=true]')?.scrollIntoView({ block: 'nearest' });
    } else if (follow.current) {
      element.scrollTop = element.scrollHeight;
    } else if (last > previous.current) {
      const count = visible.filter((row) => row.position > previous.current).length;
      setNewCount((n) => n + count);
    }
    previous.current = last;
  }, [visible, active, anchor, detail]);
  function back() {
    setDetail(false);
    requestAnimationFrame(() => {
      (source.current?.isConnected ? source.current : search.current)?.focus({ preventScroll: true });
    });
  }
  function toLatest() {
    setAnchor(null);
    follow.current = true;
    setNewCount(0);
    if (timeline.current) timeline.current.scrollTop = timeline.current.scrollHeight;
  }
  const errorCode = status?.error_code;
  return (
    <section aria-label="原生实时接收" className="native-chat">
      <div className="stream-frame" data-detail={detail}>
        <aside className="stream-index" aria-label="接收会话筛选">
          <div className="stream-search">
            <Search size={19} />
            <input
              ref={search}
              aria-label="搜索最近消息"
              type="search"
              placeholder="搜索最近 100 条"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter' && !e.repeat) choose('');
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setQuery('');
                }
              }}
            />
            {query && (
              <button
                className="icon-button"
                aria-label="清空搜索"
                onClick={() => {
                  setQuery('');
                  search.current?.focus();
                }}
              >
                <X size={18} />
              </button>
            )}
          </div>
          <div className="stream-rooms">
            <button
              className="room all-rooms"
              aria-label="全部最近会话"
              aria-description={conversations.length + ' 个会话'}
              aria-pressed={!target}
              onClick={(e) => {
                source.current = e.currentTarget;
                choose('');
              }}
            >
              <Inbox size={21} />
              <strong>全部最近会话</strong>
              <span>{conversations.length}</span>
            </button>
            {conversations.map(([id, { last }]) => {
              const Icon = id === 'filehelper' ? Upload : id.endsWith('@chatroom') ? UsersRound : MessageCircle;
              return (
                <button
                  className="room"
                  key={id}
                  aria-pressed={id === target}
                  title={id}
                  onClick={(e) => {
                    source.current = e.currentTarget;
                    choose(id);
                  }}
                >
                  <span className="room-icon">
                    <Icon size={22} />
                  </span>
                  <span className="room-excerpt">
                    <strong dir="auto">{conversationName(id)}</strong>
                    <span dir="auto">{messageSummary(last)}</span>
                  </span>
                  <time dateTime={last.payload.observed_at}>{displayTime(last.payload.observed_at, true)}</time>
                </button>
              );
            })}
            {!conversations.length && (
              <p className="empty-inline">{loading ? '正在读取…' : query ? '没有匹配的会话' : '暂无记录'}</p>
            )}
          </div>
        </aside>
        <div className="stream-body">
          <header>
            <button className="icon-button stream-back" aria-label="返回会话列表" onClick={back}>
              <ArrowLeft size={20} />
            </button>
            <div>
              <h2 title={target}>{target ? conversationName(target) : '实时接收'}</h2>
              <span className={'state-tag' + (connected ? ' ready' : '')}>
                {loading ? '正在读取' : connected ? '接收已连接' : '接收未连接'}
              </span>
              <span className="field">
                {' '}
                · {visible.length} 条{query ? '匹配' : ''}
              </span>
            </div>
            <HelpTip label="接收记录说明">
              显示本机最近保存的 100
              条接收记录，可按会话、正文和已核验群作者查找。时间为本机保存时间。完整历史请打开微信会话。
            </HelpTip>
            <button
              className="icon-button"
              disabled={!desktopAvailable || loading}
              aria-label="刷新接收记录"
              title="刷新接收记录"
              onClick={refresh}
            >
              <RefreshCw size={18} />
            </button>
          </header>
          {anchor !== null && (
            <div className="stream-anchor">
              <span>
                {loading
                  ? '正在定位…'
                  : visible.some((row) => row.position === anchor)
                    ? '已定位通知消息'
                    : '未找到通知消息'}
              </span>
              <button className="button" onClick={toLatest}>
                返回最新
              </button>
            </div>
          )}
          <div
            className="stream-scroll"
            ref={timeline}
            tabIndex={0}
            aria-label="原生接收记录"
            onScroll={(e) => {
              const box = e.currentTarget;
              follow.current = box.scrollHeight - box.clientHeight - box.scrollTop < 48;
              if (follow.current) setNewCount(0);
            }}
          >
            <ol className="stream-list">
              {visible.map((row) => (
                <NativeMessage
                  key={row.position}
                  row={row}
                  connected={connected}
                  accountId={accountId}
                  mixed={!target}
                  highlight={anchor === row.position}
                />
              ))}
            </ol>
            {!visible.length && (
              <div className="stream-empty">
                <Inbox size={36} />
                <p>
                  {loading
                    ? '正在读取…'
                    : query
                      ? '最近的记录中没有匹配的消息。'
                      : target
                        ? '最近 100 条中没有此会话的消息。'
                        : '连接当前微信后，新消息会保存在这里。'}
                </p>
                {(target || query) && (
                  <button
                    className="button"
                    onClick={() => {
                      setQuery('');
                      choose('');
                    }}
                  >
                    查看全部
                  </button>
                )}
                {!connected && !loading && !target && (
                  <button className="button" onClick={() => navigate('connect')}>
                    查看连接
                  </button>
                )}
              </div>
            )}
          </div>
          {newCount > 0 && anchor === null && (
            <button className="jump-latest" onClick={toLatest}>
              <ArrowDown size={17} />
              {newCount} 条新消息
            </button>
          )}
          <footer>
            <button className="stream-tools-toggle" aria-expanded={tools} onClick={() => setTools((v) => !v)}>
              {gaps > 0 ? gaps + ' 个区间待补齐' : '补读与留存'}
              <span>{tools ? '−' : '+'}</span>
            </button>
            {accountId === data.current_connection.account_id && (
              <button
                className="button"
                onClick={() =>
                  navigate({
                    page: 'outbox',
                    view: 'compose',
                    recipient: target ? { accountId, targetId: target } : undefined,
                  })
                }
              >
                <Send size={18} />
                新建消息
              </button>
            )}
          </footer>
        </div>
      </div>
      {error && (
        <p className="error-notice" role="alert">
          {error}
        </p>
      )}
      {errorCode && (
        <div className="error-notice" role="alert">
          {connected ? '接收保存暂时受阻，正在重试。' : '请检查当前微信的连接与版本支持。'} <code>{errorCode}</code>
          <button className="button" onClick={() => navigate('connect')}>
            查看连接
          </button>
        </div>
      )}
      {tools && (
        <div className="stream-tools">
          <BackfillRecovery key={accountId} accountId={accountId} active={active} />
          <details onToggle={(e) => setPreserving(e.currentTarget.open)}>
            <summary>本机撤回留存</summary>
            {preserving && (
              <MessagePreservation key={accountId + target} accountId={accountId} conversation={target} />
            )}
          </details>
        </div>
      )}
    </section>
  );
}
