import { useCallback, useContext, useEffect, useRef, useState, type FormEvent } from 'react';
import { FilePenLine, ListChecks, SquarePen, UsersRound } from 'lucide-react';
import { validSendText, textByteLength, MAX_TEXT_BYTES } from '../lib/send-text';
import { command, desktopAvailable } from '../lib/desktop';
import type { Workbench } from '../hooks/useWorkbench';
import { useDestination, Workspace, type QueueView } from '../lib/workspace';
import { usableVoice } from '../lib/audio';
import { editDraft, mergeTasks, latestTask, taskGroup, type ComposerDraft, type TaskGroup } from '../lib/task-list';
import { sendStates, type SendStatus, type SendPreview } from '../lib/outbox';
import { RecipientPicker } from '../components/RecipientPicker';
import { Dialog } from '../components/Dialog';
import { HelpTip } from '../components/HelpTip';
import { MomentComposer } from './MomentComposer';
import { ImageComposer } from './ImageComposer';
import { VideoComposer } from './VideoComposer';
import { EmoticonComposer } from './EmoticonComposer';
import { FileComposer } from './FileComposer';
import { SendReview } from './SendReview';
import './outbox.css';

export { sendStates } from '../lib/outbox';
export type { SendState, SendStatus, SendPreview, EmoticonSendAsset, VideoSendAsset } from '../lib/outbox';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const filters = [
  ['all', '全部'],
  ['review', '待批准'],
  ['running', '排队与提交'],
  ['check', '待核对'],
  ['finished', '已结束'],
] as const;

export function Outbox(props: Workbench) {
  const accountId = props.data.current_connection.account_id;
  return accountId ? (
    <Queue key={accountId + '/' + props.data.current_connection.revision} accountId={accountId} {...props} />
  ) : (
    <p className="empty-inline">配置当前连接后，在这里预览和批准发送任务。</p>
  );
}

function Queue({ accountId, data, refresh: refreshWorkbench }: Workbench & { accountId: string }) {
  const [items, setItems] = useState<SendStatus[]>([]);
  const [historyCursor, setHistoryCursor] = useState<number | null>(null);
  const [historyDone, setHistoryDone] = useState(false);
  const [filter, setFilter] = useState<TaskGroup | 'all'>('all');
  const [workspace, setWorkspace] = useState<QueueView>('compose');
  const [preview, setPreview] = useState<SendPreview | null>(null);
  const [canceling, setCanceling] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState('filehelper');
  const [targetReady, setTargetReady] = useState(false);
  const [assetId, setAssetId] = useState('');
  const [voiceKey, setVoiceKey] = useState(() => crypto.randomUUID());
  const [drafts, setDrafts] = useState<ReadonlyMap<string, ComposerDraft>>(() => new Map());
  const draft = drafts.get(target);
  const text = draft?.text ?? '';
  const alive = useRef(true);
  const running = useRef(false);
  const generation = useRef(0);
  const reading = useRef(false);
  const { route, navigate } = useContext(Workspace);
  function chooseTarget(value: string) {
    if (value === target) return;
    setPreview(null);
    setTargetReady(false);
    setTarget(value);
    setAssetId('');
    setVoiceKey(crypto.randomUUID());
    setError('');
    setNotice('');
  }
  const { active } = useDestination('outbox', (view) => {
    setWorkspace(view);
    const recipient = route.destination.page === 'outbox' ? route.destination.recipient : undefined;
    if (recipient?.accountId === accountId && view === 'compose') chooseTarget(recipient.targetId);
  });
  const isActive = useRef(active);
  isActive.current = active;
  const canMoment =
    desktopAvailable &&
    data.capabilities.some((c) => c.id === 'moments.publish' && ['ready', 'degraded'].includes(c.availability));
  const canSend =
    desktopAvailable && data.capabilities.some((c) => c.id === 'messages.send_text' && c.availability === 'ready');
  const canEmoticon =
    desktopAvailable &&
    data.capabilities.some((c) => c.id === 'messages.send_emoticon' && c.availability === 'ready');
  const canVideo =
    desktopAvailable && data.capabilities.some((c) => c.id === 'messages.send_video' && c.availability === 'ready');
  const canFile =
    desktopAvailable && data.capabilities.some((c) => c.id === 'messages.send_file' && c.availability === 'ready');
  const canImage =
    desktopAvailable && data.capabilities.some((c) => c.id === 'messages.send_image' && c.availability === 'ready');
  const canVoice =
    desktopAvailable && data.capabilities.some((c) => c.id === 'messages.send_voice' && c.availability === 'ready');
  const voiceAssets = data.audio_assets.filter((a) => a.account_id === accountId && usableVoice(a.audio));

  const saveStatus = useCallback(
    (status: SendStatus) => {
      if (status.metadata.account_id !== accountId) return;
      generation.current++;
      reading.current = false;
      setItems((old) => mergeTasks(old, [status]));
      setPreview((old) =>
        old?.status.metadata.id === status.metadata.id ? { ...old, status: latestTask(old.status, status) } : old,
      );
    },
    [accountId],
  );

  const refresh = useCallback(async () => {
    if (!desktopAvailable) return;
    const ticket = ++generation.current;
    reading.current = true;
    try {
      const next = await command<SendStatus[]>('list_sends', { accountId });
      if (!alive.current || ticket !== generation.current) return;
      setItems((old) =>
        mergeTasks(
          old,
          next.filter((task) => task.metadata.account_id === accountId),
        ),
      );
      setPreview((old) => {
        if (!old) return null;
        const status = next.find((row) => row.metadata.id === old.status.metadata.id);
        if (!status) return old;
        return { ...old, status: latestTask(old.status, status) };
      });
    } catch (e) {
      if (alive.current && ticket === generation.current) throw e;
    } finally {
      if (ticket === generation.current) reading.current = false;
    }
  }, [accountId]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      generation.current++;
    };
  }, []);
  useEffect(() => {
    if (!active) {
      setPreview(null);
      setCanceling(null);
      return;
    }
    void refresh().catch((e) => {
      if (alive.current) setError(message(e));
    });
  }, [active, workspace, refresh]);
  const watch =
    workspace === 'tasks' ||
    items.some((i) => taskGroup(i) === 'running') ||
    Boolean(preview && taskGroup(preview.status) === 'check');
  useEffect(() => {
    if (!active || !watch) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && !reading.current && !running.current)
        void refresh().catch((e) => {
          if (alive.current) setError(message(e));
        });
    }, 3000);
    return () => window.clearInterval(timer);
  }, [active, watch, refresh]);
  async function act(action?: () => Promise<unknown>) {
    if (running.current || !desktopAvailable) return;
    running.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (action) await action();
      if (alive.current) await refresh();
    } catch (e) {
      if (alive.current) setError(message(e));
    } finally {
      running.current = false;
      if (alive.current) setBusy(false);
    }
  }
  async function older() {
    await act(async () => {
      const page = await command<{ data: SendStatus[]; next_cursor: number | null }>('list_send_history', {
        accountId,
        before: historyCursor,
      });
      if (!alive.current) return;
      setItems((old) =>
        mergeTasks(
          old,
          page.data.filter((task) => task.metadata.account_id === accountId),
        ),
      );
      setHistoryCursor(page.next_cursor);
      setHistoryDone(page.next_cursor === null);
    });
  }
  async function readPreview(id: string) {
    const value = await command<SendPreview>('preview_send', { accountId, outboxId: id });
    if (!alive.current || value.status.metadata.account_id !== accountId || value.status.metadata.id !== id) return;
    const known = items.find((row) => row.metadata.id === id);
    const status = known ? latestTask(known, value.status) : value.status;
    if (status.metadata.request_digest !== value.status.metadata.request_digest)
      throw new Error('任务内容已变化，请刷新列表后重新打开。');
    saveStatus(status);
    if (isActive.current) setPreview({ ...value, status });
  }
  async function open(id: string) {
    await act(() => readPreview(id));
  }
  async function create(event: FormEvent, voice = false) {
    event.preventDefault();
    if (
      !targetReady ||
      !target.trim() ||
      (voice ? !canVoice || !assetId : !canSend || !draft || !validSendText(text))
    )
      return;
    await act(async () => {
      const value = voice
        ? await command<SendStatus>('create_voice_draft', {
            accountId,
            targetId: target,
            assetId,
            idempotencyKey: voiceKey,
          })
        : await command<SendStatus>('create_text_draft', {
            accountId,
            targetId: target,
            text,
            idempotencyKey: draft!.key,
          });
      if (!alive.current) return;
      saveStatus(value);
      if (voice) {
        setVoiceKey(crypto.randomUUID());
        setAssetId('');
      } else setDrafts((old) => (old.get(target)?.key === draft?.key ? editDraft(old, target, '') : old));
      try {
        await readPreview(value.metadata.id);
      } catch (e) {
        throw new Error('草稿已保存，预览暂时无法打开。可到任务记录继续。' + message(e));
      }
    });
  }
  const voiceDraft = (e: FormEvent) => create(e, true);
  const cancelItem = items.find((item) => item.metadata.id === canceling);
  async function changeTask(id: string, action: 'cancel_send' | 'reconcile_send') {
    await act(async () => {
      const status = await command<SendStatus>(action, { accountId, outboxId: id });
      if (!alive.current) return;
      saveStatus(status);
      setCanceling(null);
      setNotice((action === 'cancel_send' ? '取消结果' : '回查结果') + ' · ' + sendStates[status.state]);
    });
  }
  const groupItems = filter === 'all' ? items : items.filter((item) => taskGroup(item) === filter);
  const counts = items.reduce(
    (values, item) => {
      values[taskGroup(item)]++;
      return values;
    },
    { all: items.length, review: 0, running: 0, check: 0, finished: 0 },
  );
  return (
    <section className="outbox-workspace">
      <div className="outbox-workspace-nav" role="group" aria-label="发送工作区">
        <button
          className="button"
          aria-pressed={workspace === 'compose'}
          disabled={busy}
          onClick={() => setWorkspace('compose')}
        >
          <SquarePen size={18} />
          新建消息
        </button>
        <button
          className="button"
          aria-pressed={workspace === 'tasks'}
          disabled={busy}
          onClick={() => setWorkspace('tasks')}
        >
          <ListChecks size={18} />
          任务记录{items.length ? ' · ' + items.length : ''}
        </button>
        <button
          className="button"
          aria-pressed={workspace === 'moments'}
          disabled={busy}
          onClick={() => setWorkspace('moments')}
        >
          <UsersRound size={18} />
          朋友圈
        </button>
        <HelpTip label="发送工作区说明">
          桌面发送先保存草稿并核对，再批准一次。授权 Bot
          可以直接排队。入队、服务器接受和接收端确认分开显示。结果未知时只回查，不自动重发。
        </HelpTip>
      </div>
      {!canceling && error && (
        <p className="error-notice" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="local-feedback" data-tone="ok" role="status">
          {notice}
        </p>
      )}
      <div hidden={workspace !== 'moments'}>
        <MomentComposer key={accountId} accountId={accountId} enabled={canMoment} onDraft={open} />
      </div>
      <div className="outbox-compose-panel" hidden={workspace !== 'compose'}>
        <div className="section-title">
          <h2>编辑草稿</h2>
          <span className="state-tag">{canSend ? '保存后需逐条批准' : '真实发送未就绪'}</span>
        </div>
        <RecipientPicker
          accountId={accountId}
          enabled={
            active &&
            workspace === 'compose' &&
            (canSend || canVoice || canImage || canFile || canVideo || canEmoticon)
          }
          busy={busy}
          value={target}
          onReady={setTargetReady}
          onChange={chooseTarget}
        />
        {canSend && !targetReady && target !== 'filehelper' && (
          <div className="actions">
            <button
              type="button"
              className="button"
              onClick={() => navigate({ page: 'history', view: 'live_window' })}
            >
              前往微信会话核验
            </button>
          </div>
        )}
        {!canSend && (
          <div className="actions">
            <span>当前连接暂不能发送文字。</span>
            <button className="button" onClick={() => navigate('connect')}>
              查看连接
            </button>
          </div>
        )}
        <form className="text-compose" onSubmit={(e) => void create(e)}>
          <label>
            文字消息
            <textarea
              aria-label="草稿文字"
              placeholder="输入消息内容，Enter 换行"
              value={text}
              disabled={!canSend || busy}
              onChange={(e) => setDrafts(editDraft(drafts, target, e.target.value))}
            />
          </label>
          <div className="compose-baseline">
            <span className="field" data-invalid={textByteLength(text) > MAX_TEXT_BYTES}>
              {textByteLength(text)} / {MAX_TEXT_BYTES} 字节
              <HelpTip label="文字长度说明">按 UTF-8 计算，超限需要缩短文字，不会自动拆分。</HelpTip>
            </span>
            <button
              className="button primary"
              disabled={!canSend || !targetReady || busy || !validSendText(text) || !target.trim()}
            >
              <FilePenLine size={18} />
              {busy ? '正在处理…' : '保存并预览'}
            </button>
          </div>
        </form>
        <details className="outbox-media-options">
          <summary>图片、语音与其他媒体</summary>
          <details className="outbox-compose">
            <summary>创建原生语音草稿</summary>
            <div className="button-row">
              <span>从已导入音频创建语音</span>
              <HelpTip label="语音草稿要求">
                先在「音频」页导入音频，再回这里选择。要求16kHz单声道PCM16、20毫秒整帧、最长60秒。保存后可预听并逐条批准。
              </HelpTip>
            </div>
            {!voiceAssets.length && (
              <button type="button" className="button" onClick={() => navigate('audio')}>
                前往导入音频
              </button>
            )}
            <form onSubmit={voiceDraft}>
              <label>
                已导入音频
                <select
                  aria-label="语音草稿音频"
                  value={assetId}
                  disabled={!canVoice || busy}
                  onChange={(e) => {
                    setAssetId(e.target.value);
                    setVoiceKey(crypto.randomUUID());
                  }}
                >
                  <option value="">选择音频</option>
                  {voiceAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {(a.audio.duration_ms / 1000).toFixed(2)}秒 / {a.id}
                    </option>
                  ))}
                </select>
              </label>
              <button className="button" disabled={!canVoice || !targetReady || busy || !assetId}>
                保存语音草稿并预览
              </button>
            </form>
          </details>
          <VideoComposer
            key={`VideoComposer:${accountId}:${target}`}
            targetId={target}
            accountId={accountId}
            assets={data.file_assets.filter((a) => a.account_id === accountId)}
            canSend={canVideo && targetReady}
            busy={busy}
            act={act}
            refresh={refreshWorkbench}
            onDraft={open}
            onError={setError}
          />
          <EmoticonComposer
            key={`EmoticonComposer:${accountId}:${target}`}
            targetId={target}
            accountId={accountId}
            assets={data.file_assets.filter((a) => a.account_id === accountId)}
            canSend={canEmoticon && targetReady}
            busy={busy}
            act={act}
            refresh={refreshWorkbench}
            onDraft={open}
            onError={setError}
          />
          <FileComposer
            key={`FileComposer:${accountId}:${target}`}
            targetId={target}
            accountId={accountId}
            assets={data.file_assets.filter((a) => a.account_id === accountId)}
            canSend={canFile && targetReady}
            busy={busy}
            act={act}
            refresh={refreshWorkbench}
            onDraft={open}
            onError={setError}
          />
          <ImageComposer
            key={`ImageComposer:${accountId}:${target}`}
            targetId={target}
            accountId={accountId}
            assets={data.image_assets.filter((a) => a.account_id === accountId)}
            canSend={canImage && targetReady}
            busy={busy}
            act={act}
            refresh={refreshWorkbench}
            onDraft={open}
            onError={setError}
          />
        </details>
      </div>
      {workspace === 'tasks' && (
        <section className="task-browser">
          <header className="task-filter">
            <div className="segmented" role="radiogroup" aria-label="按任务状态筛选">
              {filters.map(([value, label]) => (
                <label key={value}>
                  <input
                    className="sr-only"
                    name="task-filter"
                    type="radio"
                    checked={filter === value}
                    onChange={() => setFilter(value)}
                  />
                  <span>
                    {label} {counts[value]}
                  </span>
                </label>
              ))}
            </div>
            <button className="button" disabled={!desktopAvailable || busy} onClick={() => void act()}>
              刷新发送队列
            </button>
          </header>
          {!groupItems.length && items.length > 0 ? (
            <p className="empty-inline">没有符合此状态的任务。</p>
          ) : (
            <SendTaskList
              key={filter}
              items={groupItems}
              finishedOnly={filter === 'finished'}
              busy={busy}
              onPreview={(id) => void open(id)}
              onCancel={(id) => {
                setError('');
                setCanceling(id);
              }}
              onReconcile={(id) => void changeTask(id, 'reconcile_send')}
            />
          )}
          {!historyDone && (
            <button className="button" disabled={busy} onClick={() => void older()}>
              加载更多历史记录
            </button>
          )}
        </section>
      )}
      {active && preview && (
        <SendReview
          key={preview.status.metadata.id}
          accountId={accountId}
          preview={preview}
          close={() => setPreview(null)}
          onStatus={saveStatus}
        />
      )}
      {active && cancelItem && (
        <Dialog titleId="cancel-title" onDismiss={() => setCanceling(null)} busy={busy}>
          <h2 id="cancel-title">取消这条待发任务？</h2>
          <p>
            {new Date(cancelItem.metadata.created_at * 1000).toLocaleString()} · {sendStates[cancelItem.state]}
          </p>
          <code>{cancelItem.metadata.id}</code>
          {error && (
            <p className="error-notice" role="alert">
              {error}
            </p>
          )}
          <div className="actions">
            <button data-initial-focus className="button" disabled={busy} onClick={() => setCanceling(null)}>
              保留任务
            </button>
            <button
              className="button danger"
              disabled={busy || !['awaiting_approval', 'queued'].includes(cancelItem.state)}
              onClick={() => void changeTask(cancelItem.metadata.id, 'cancel_send')}
            >
              确认取消待发
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}

/** Keep unresolved tasks visible; finished records remain available on demand. */
export function SendTaskList({
  items,
  busy,
  onPreview,
  onCancel,
  onReconcile,
  finishedOnly = false,
}: {
  finishedOnly?: boolean;
  items: SendStatus[];
  busy: boolean;
  onPreview: (id: string) => void;
  onCancel: (id: string) => void;
  onReconcile: (id: string) => void;
}) {
  const [pendingLimit, setPendingLimit] = useState(20),
    [historyLimit, setHistoryLimit] = useState(20);
  const finished = (item: SendStatus) => taskGroup(item) === 'finished';
  const pending = items.filter((item) => !finished(item)),
    history = items.filter(finished);
  const rows = (values: SendStatus[]) => (
    <ul className="outbox-list">
      {values.map((item) => (
        <li key={item.metadata.id}>
          <div>
            <strong data-result={taskGroup(item)}>
              {item.state === 'queued' && item.scheduled_at && item.scheduled_at > Date.now() / 1000
                ? '等待计划时间'
                : sendStates[item.state]}
            </strong>
            {item.scheduled_at && (
              <p className="field">计划发送：{new Date(item.scheduled_at * 1000).toLocaleString()}</p>
            )}
            {[9, 10, 11].includes(item.metadata.schema_version ?? 0) && <span className="field"> · 朋友圈</span>}
            <details className="outbox-meta">
              <summary>任务信息</summary>
              <code>{item.metadata.id}</code>
              {item.error_code && (
                <p>
                  状态码 <code>{item.error_code}</code>
                </p>
              )}
            </details>
            <p className="field">
              {new Date(item.metadata.created_at * 1000).toLocaleString()} /{' '}
              {item.metadata.creator_id === 'desktop' ? '本机草稿' : 'API 草稿'}
            </p>
          </div>
          <div className="outbox-actions">
            <button className="button" disabled={busy} onClick={() => onPreview(item.metadata.id)}>
              预览
            </button>
            {['awaiting_approval', 'queued'].includes(item.state) && (
              <button className="button" disabled={busy} onClick={() => onCancel(item.metadata.id)}>
                取消待发
              </button>
            )}
            {['unknown', 'server_accepted'].includes(item.state) && (
              <button className="button" disabled={busy} onClick={() => onReconcile(item.metadata.id)}>
                回查 / 不重发
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
  if (!items.length) return <p className="empty-inline">尚无发送任务。</p>;
  return (
    <>
      {!finishedOnly && (
        <section aria-label="待处理发送任务">
          <div className="section-title">
            <h3>待处理 / {pending.length}</h3>
            <HelpTip label="待处理任务说明">
              待批准、排队中、提交中，以及结果未知或仅服务器接受的任务保留在这里。回查不会重新发送；只有接收端确认、提交前拒绝、取消或过期的任务才收入已结束记录。
            </HelpTip>
          </div>
          {pending.length ? rows(pending.slice(0, pendingLimit)) : <p className="empty-inline">没有待处理任务。</p>}
          {pending.length > pendingLimit && (
            <button className="button" disabled={busy} onClick={() => setPendingLimit((n) => n + 20)}>
              显示更多待处理任务（{Math.min(pendingLimit, pending.length)} / {pending.length}）
            </button>
          )}
        </section>
      )}
      {history.length > 0 && (
        <details className="outbox-history" open={finishedOnly || undefined}>
          <summary>已结束记录 / {history.length}</summary>
          {rows(history.slice(0, historyLimit))}
          {history.length > historyLimit && (
            <button className="button" disabled={busy} onClick={() => setHistoryLimit((n) => n + 20)}>
              显示更多已结束记录（{Math.min(historyLimit, history.length)} / {history.length}）
            </button>
          )}
        </details>
      )}
    </>
  );
}
