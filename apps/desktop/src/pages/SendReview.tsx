import { useEffect, useRef, useState } from 'react';
import { momentActionLabels, sendStates, type SendPreview, type SendStatus } from '../lib/outbox';
import { localMinute, scheduledTimestamp } from '../lib/send-schedule';
import { command } from '../lib/desktop';
import { Dialog } from '../components/Dialog';
import { HelpTip } from '../components/HelpTip';
import { MomentVideoPreview } from './MomentVideoPreview';
import { MomentImagePreview } from './MomentImagePreview';
import { AudioPreview } from './AudioPreview';
import { ImagePreview } from './ImagePreview';
import { EmoticonPreview } from './EmoticonPreview';
import { VideoPreview } from './VideoPreview';

const modes = {
  native: '后台原生',
  visible_automation: '可见自动化 / 需要前台',
  synthetic: '自有模拟宿主 / 不发微信',
};
export function SendReview({
  accountId,
  preview,
  close,
  onStatus,
}: {
  accountId: string;
  preview: SendPreview;
  close: () => void;
  onStatus: (status: SendStatus) => void;
}) {
  const [scheduleEnabled, setScheduleEnabled] = useState(false);
  const [scheduleTime, setScheduleTime] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pendingCheck, setPendingCheck] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const running = useRef(false);
  const { metadata, state } = preview.status;
  useEffect(() => {
    if (state !== 'awaiting_approval') return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state]);
  const deadline = Math.min(metadata.expires_at, preview.schedule_before ?? Infinity);
  const expired = deadline <= now / 1000;
  const scheduleInvalid =
    scheduleEnabled && scheduledTimestamp(scheduleTime, preview.schedule_before ?? 0) === null;
  async function check() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await command<SendPreview>('preview_send', { accountId, outboxId: metadata.id });
      if (
        result.status.metadata.account_id !== accountId ||
        result.status.metadata.id !== metadata.id ||
        result.status.metadata.request_digest !== metadata.request_digest
      )
        throw new Error('任务内容已变化，请关闭后重新打开预览。');
      onStatus(result.status);
      setPendingCheck(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  async function approve() {
    if (
      running.current ||
      pendingCheck ||
      !confirmed ||
      state !== 'awaiting_approval' ||
      deadline <= Date.now() / 1000
    )
      return;
    const payload = preview.payload;
    if (
      !payload.context.identity_verified ||
      !payload.context.target_verified ||
      ((payload.image || payload.video || payload.emoticon || payload.moment?.images?.length) && !imageReady)
    )
      return;
    const scheduledAt = scheduleEnabled ? scheduledTimestamp(scheduleTime, preview.schedule_before ?? 0) : null;
    if (scheduleEnabled && scheduledAt === null) {
      setError('请选择未来且在当前可用期限内的本地时间。');
      return;
    }
    running.current = true;
    setBusy(true);
    setError('');
    setConfirmed(false);
    try {
      const result = await command<SendStatus>('approve_send', {
        accountId,
        outboxId: metadata.id,
        requestDigest: metadata.request_digest,
        confirmed: true,
        scheduledAt,
      });
      if (
        result.metadata.account_id !== accountId ||
        result.metadata.id !== metadata.id ||
        result.metadata.request_digest !== metadata.request_digest
      )
        throw new Error('批准结果和预览的任务不匹配。');
      onStatus(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPendingCheck(true);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <Dialog className="review-dialog" titleId="review-title" onDismiss={close} busy={busy}>
      <section className="outbox-preview" aria-label="发送预览">
        <div className="section-title">
          <h2 id="review-title" data-initial-focus tabIndex={-1}>
            {preview.payload.moment?.interaction
              ? '确认朋友圈互动'
              : preview.payload.moment
                ? '确认发布朋友圈'
                : '确认发送内容'}
          </h2>
          <button className="button" disabled={busy} onClick={close}>
            关闭预览
          </button>
        </div>
        <dl>
          <dt>发送者</dt>
          <dd>{preview.payload.context.sender_id}</dd>
          <dt>
            {preview.payload.moment?.interaction ? '目标动态' : preview.payload.moment ? '发布位置' : '收件人'}
          </dt>
          <dd>
            {preview.payload.moment?.interaction
              ? `${momentActionLabels[preview.payload.moment.interaction.action]} · 动态 ${preview.payload.moment.interaction.sns_id}`
              : preview.payload.moment
                ? `朋友圈 · ${preview.payload.moment.visibility === 'public' ? '公开 · 朋友可见' : '仅自己可见'}`
                : preview.payload.context.target_display_name}
            <code>{preview.payload.context.target_id}</code>
          </dd>
          {preview.payload.moment?.interaction?.reply && (
            <>
              <dt>回复对象</dt>
              <dd>
                {preview.payload.moment.interaction.reply.username}
                <code>
                  {preview.payload.moment.interaction.reply.id64 ?? preview.payload.moment.interaction.reply.id}
                </code>
              </dd>
            </>
          )}
          <dt>方式</dt>
          <dd>{modes[preview.payload.context.execution_mode]}</dd>
          <dt>当前状态</dt>
          <dd>{sendStates[preview.status.state]}</dd>
          {preview.status.scheduled_at && (
            <>
              <dt>计划发送</dt>
              <dd>{new Date(preview.status.scheduled_at * 1000).toLocaleString()}</dd>
            </>
          )}
        </dl>
        {preview.local_record && (
          <p className="field">
            微信本地记录：
            {preview.local_record.state === 'written'
              ? '已核对写入'
              : preview.local_record.state === 'failed'
                ? '写入失败'
                : '未知'}
            <HelpTip label="本地记录与送达结果">
              这是按原生因果编号、账号、会话、时间和类型核对的本机记录状态，与上方发送状态分别显示。已写入不代表接收端收到；缺少记录或读取失败仍为未知，不据此重复发送。
              {preview.local_record.observed_at
                ? `最近证实写入：${new Date(preview.local_record.observed_at * 1000).toLocaleString()}。`
                : ''}
              重新打开预览可读取最新已保存证据。
            </HelpTip>
          </p>
        )}
        {preview.payload.quote && (
          <section className="quote-source" aria-label="引用原文">
            <strong>引用原文</strong>
            <HelpTip label="引用原文批准说明">
              批准绑定原消息的服务端标识和完整正文摘要，以及此回复和收件人。原消息只能来自当前认证的会话；发送前原生索引会再核验，内容变化时不发送。
            </HelpTip>
            <details>
              <summary>查看完整原文</summary>
              <p className="outbox-body" dir="auto">
                {preview.payload.quote.text}
              </p>
              <small>
                消息标识：<code>{preview.payload.quote.server_id}</code>
              </small>
            </details>
          </section>
        )}
        {Boolean(preview.payload.mentions?.length) && (
          <div className="outbox-body">
            <strong>被提醒成员（@）</strong>
            <HelpTip label="提醒成员批准说明">
              批准同时绑定以下精确成员标识、正文和所选群。昵称可能变化，因此在此显示标识；结果未知时不会自动重发。
            </HelpTip>
            <ul>
              {preview.payload.mentions!.map((id) => (
                <li key={id}>
                  <code dir="auto">{id}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
        {preview.payload.moment?.video ? (
          <div className="outbox-body">
            <p>{preview.payload.text || '未添加正文'}</p>
            <MomentVideoPreview
              key={preview.status.metadata.id}
              accountId={accountId}
              video={preview.payload.moment.video}
              cover={preview.payload.moment.images![0]}
              onError={setError}
              onReady={setImageReady}
            />
          </div>
        ) : Boolean(preview.payload.moment?.images?.length) ? (
          <div className="outbox-body">
            <strong>图片动态 · {preview.payload.moment!.images!.length} 张</strong>
            <p className="outbox-body">{preview.payload.text || '未添加正文'}</p>
            <MomentImagePreview
              key={preview.status.metadata.id}
              accountId={accountId}
              images={preview.payload.moment!.images!}
              onError={setError}
              onReady={setImageReady}
            />
            <HelpTip label="动态图片批准说明">
              请核对全部图片及顺序。每张图片预览成功后才能批准，批准绑定同一份加密图片、正文、发布账号和所选可见范围。图片到期、被删除或内容变化时不会提交。
            </HelpTip>
          </div>
        ) : preview.payload.emoticon ? (
          <div className="outbox-body">
            <strong>原生表情 · {preview.payload.emoticon.info.frames} 帧</strong>
            <HelpTip label="表情批准说明">
              先点预览查看同一份GIF，再批准一次发送。批准绑定字节、尺寸、帧数和收件人。关闭预览会停止动画。
            </HelpTip>
            <EmoticonPreview
              key={preview.payload.emoticon.file.asset_id}
              accountId={accountId}
              assetId={preview.payload.emoticon.file.asset_id}
              onError={setError}
              onReady={setImageReady}
            />
            <details>
              <summary>表情信息与摘要</summary>
              <p>
                {preview.payload.emoticon.file.file_name} · {preview.payload.emoticon.info.width} ×{' '}
                {preview.payload.emoticon.info.height}
              </p>
              <code>{preview.payload.emoticon.file.sha256}</code>
            </details>
          </div>
        ) : preview.payload.video ? (
          <div className="outbox-body">
            <strong>原生视频 · {(preview.payload.video.info.duration_ms / 1000).toFixed(2)} 秒</strong>
            <HelpTip label="视频批准说明">
              预览来自加密保存的同一份MP4。批准绑定内容摘要、文件名、时长和收件人；删除、过期或变化后不会提交。视频不会自动播放。
            </HelpTip>
            <VideoPreview
              key={preview.payload.video.file.asset_id}
              accountId={accountId}
              assetId={preview.payload.video.file.asset_id}
              onError={setError}
              onReady={setImageReady}
            />
            <details>
              <summary>视频信息与摘要</summary>
              <p>
                {preview.payload.video.file.file_name} · {preview.payload.video.info.width} ×{' '}
                {preview.payload.video.info.height}
              </p>
              <code>{preview.payload.video.file.sha256}</code>
            </details>
          </div>
        ) : preview.payload.file ? (
          <div className="outbox-body">
            <strong>原生文件 / {preview.payload.file.size}字节</strong>
            <p>{preview.payload.file.file_name}</p>
            <details>
              <summary>批准文件摘要</summary>
              <code>{preview.payload.file.sha256}</code>
            </details>
            <p className="field">批准绑定名称、字节内容、大小和收件人；文件过期、被删除或变化时不提交。</p>
          </div>
        ) : preview.payload.image ? (
          <div className="outbox-body">
            <strong>
              原生图片 / {preview.payload.image.width}×{preview.payload.image.height}
            </strong>
            <ImagePreview
              key={preview.payload.image.asset_id}
              accountId={accountId}
              assetId={preview.payload.image.asset_id}
              onError={setError}
              onReady={setImageReady}
            />
            <details>
              <summary>批准图片摘要</summary>
              <code>{preview.payload.image.png_sha256}</code>
            </details>
            <p className="field">批准绑定此图片和收件人；图片被删除或内容变化时不提交。</p>
          </div>
        ) : preview.payload.voice ? (
          <div className="outbox-body">
            <strong>原生语音 / {(preview.payload.voice.duration_ms / 1000).toFixed(2)} 秒</strong>
            <AudioPreview
              key={preview.payload.voice.asset_id}
              accountId={accountId}
              assetId={preview.payload.voice.asset_id}
              disabled={busy}
              onError={setError}
            />
            <details>
              <summary>音频摘要</summary>
              <code>{preview.payload.voice.source_sha256}</code>
            </details>
            <p className="field">批准绑定该音频、编码器和收件人；音频被删除或内容变化时不提交。</p>
          </div>
        ) : (
          <p className="outbox-body">{preview.payload.text}</p>
        )}
        {error && (
          <p role="alert" className="error-notice">
            {error}
          </p>
        )}
        {pendingCheck && state === 'awaiting_approval' && (
          <div className="local-feedback" data-tone="warning">
            <p>尚未拿到批准结果。请先核对原任务，不要重复批准。</p>
            <button className="button" disabled={busy} onClick={() => void check()}>
              核对任务状态
            </button>
          </div>
        )}
        {preview.status.state === 'awaiting_approval' && !pendingCheck && (
          <>
            {expired && (
              <p className="error-notice" role="status">
                草稿或收件人已过期，无法批准。
              </p>
            )}
            {(!preview.payload.context.identity_verified || !preview.payload.context.target_verified) && (
              <p className="error-notice" role="status">
                发送者或收件人未核验，请重新选择。
              </p>
            )}
            <details className="send-schedule">
              <summary>
                {scheduleEnabled
                  ? '计划发送 · ' + (scheduleTime.replace('T', ' ') || '请选择时间')
                  : '发送时间 · 立即发送'}
              </summary>
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={scheduleEnabled}
                  disabled={busy || expired || !preview.schedule_before}
                  onChange={(e) => {
                    setScheduleEnabled(e.target.checked);
                    setConfirmed(false);
                  }}
                />
                安排稍后发送
              </label>
              {scheduleEnabled && (
                <label>
                  本地时间
                  <input
                    type="datetime-local"
                    aria-label="计划发送时间"
                    value={scheduleTime}
                    min={localMinute(Math.floor(Date.now() / 60000) * 60 + 60)}
                    max={localMinute((preview.schedule_before ?? 0) - 1)}
                    disabled={busy || expired}
                    onChange={(e) => {
                      setScheduleTime(e.target.value);
                      setConfirmed(false);
                    }}
                  />
                </label>
              )}
              <HelpTip label="计划发送说明">
                计划保存在本机队列，批准同时绑定发送时间、内容和收件人。草稿创建后最多保留一小时，计划时间需早于到期时间。联系人和群的收件人选择仅约五分钟有效，因此可选时间还会受收件人期限限制；界面显示两者中的较早期限。到点时需WeRC运行且原微信连接仍有效；系统休眠或关闭期间不会发送，恢复后只有计划时间起最多五分钟且草稿未过期时才可提交。更换账号、连接、删除附件或权限失效会取消执行。未到时间不会提交，结果未知不会重发。更改已批准计划请先取消，再创建新草稿。
              </HelpTip>
              {scheduleEnabled && (
                <p className="field">
                  可计划至：
                  {new Date(
                    (preview.schedule_before ?? preview.status.metadata.expires_at) * 1000,
                  ).toLocaleString()}
                  之前 · {Intl.DateTimeFormat().resolvedOptions().timeZone}
                </p>
              )}
              {scheduleInvalid && (
                <p className="field" role="status">
                  请选择未来且在当前可用期限内的有效本地时间。
                </p>
              )}
            </details>
            <label className="check-line">
              <input
                type="checkbox"
                checked={confirmed}
                disabled={busy || expired}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              {preview.payload.moment?.interaction
                ? `确认以上账号、动态标识和${momentActionLabels[preview.payload.moment.interaction.action]}，`
                : preview.payload.moment
                  ? `确认以上发布账号、朋友圈${preview.payload.moment.visibility === 'public' ? '公开（朋友可见）' : '仅自己可见'}、`
                  : '确认以上发送者、唯一收件人、'}
              {preview.payload.moment?.video
                ? '正文、视频与封面'
                : preview.payload.moment?.images?.length
                  ? '文字、图片内容和顺序'
                  : preview.payload.emoticon
                    ? '表情内容'
                    : preview.payload.video
                      ? '视频内容'
                      : preview.payload.file
                        ? '文件名称、大小及内容'
                        : preview.payload.image
                          ? '图片内容'
                          : preview.payload.voice
                            ? '语音内容'
                            : '文字'}
              和方式{scheduleEnabled ? `，计划于${scheduleTime.replace('T', ' ')}（本地时间）发送` : ''}
            </label>
            <button
              className="button primary"
              disabled={
                busy ||
                scheduleInvalid ||
                !confirmed ||
                (Boolean(
                  preview.payload.image ||
                  preview.payload.video ||
                  preview.payload.emoticon ||
                  preview.payload.moment?.images?.length,
                ) &&
                  !imageReady) ||
                expired ||
                !preview.payload.context.identity_verified ||
                !preview.payload.context.target_verified
              }
              onClick={() => void approve()}
            >
              {busy ? '正在核对…' : scheduleEnabled ? '批准一次 / 按计划发送' : '批准一次 / 五分钟内提交'}
            </button>
          </>
        )}
        {state !== 'awaiting_approval' && (
          <div className="review-result">
            <strong role="status">{sendStates[state]}</strong>
            <button className="button" disabled={busy} onClick={() => void check()}>
              核对任务状态
            </button>
            <button className="button primary" disabled={busy} onClick={close}>
              完成
            </button>
          </div>
        )}
      </section>
    </Dialog>
  );
}
