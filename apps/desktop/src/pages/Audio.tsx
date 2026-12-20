import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AudioLines, FileAudio2, FolderOpen, Trash2, X } from 'lucide-react';
import { command, desktopAvailable, type AudioAsset } from '../lib/desktop';
import { audioFileError, audioTime, usableVoice } from '../lib/audio';
import type { Workbench } from '../hooks/useWorkbench';
import { Dialog } from '../components/Dialog';
import { HelpTip } from '../components/HelpTip';
import { AudioPreview } from './AudioPreview';
import { Transcription } from './Transcription';
import { ModelManager } from './ModelManager';

const states: Record<string, string> = {
  queued: '排队中',
  preparing: '处理中',
  succeeded: '分析完成',
  failed: '分析失败',
  canceled: '已取消',
  unknown: '结果未知',
  submitting: '提交中',
};
const running = (state: string) => state === 'queued' || state === 'preparing';
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function Audio({ data, busy, act, refresh, setError }: Workbench) {
  const [accountId, setAccountId] = useState(data.current_connection.account_id ?? '');
  const [file, setFile] = useState<File | null>(null);
  const [notice, setNotice] = useState('');
  const [removing, setRemoving] = useState<AudioAsset | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [view, setView] = useState<'audio' | 'operations'>('audio');
  const input = useRef<HTMLInputElement>(null);
  const jobs = useRef(false);
  const alive = useRef(true);
  const account = data.accounts.find((a) => a.id === accountId);
  const assets = data.audio_assets.filter((a) => a.account_id === accountId);
  const operations = data.operations.filter((o) => o.account_id === accountId);
  const processing = operations.filter((o) => running(o.state));
  const fileError = file ? audioFileError(file) : '';
  const canUse = Boolean(desktopAvailable && account && !busy);

  function clearFile() {
    setFile(null);
    if (input.current) input.current.value = '';
  }
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (account) return;
    setAccountId(data.current_connection.account_id ?? (data.accounts.length === 1 ? data.accounts[0].id : ''));
    setRemoving(null);
    clearFile();
    setNotice('');
  }, [account, data.current_connection.account_id, data.accounts]);
  useEffect(() => {
    if (!processing.length) return;
    const timer = window.setInterval(() => {
      if (document.hidden || jobs.current) return;
      jobs.current = true;
      void refresh()
        .catch(() => {
          if (alive.current) setError('无法刷新本地分析任务。');
        })
        .finally(() => {
          jobs.current = false;
        });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [processing.length, refresh, setError]);

  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!canUse || !file || fileError) return;
    setNotice('');
    await act(async () => {
      const bytes = new Uint8Array(await file.arrayBuffer());
      try {
        if (!alive.current) return;
        const isWave =
          String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' &&
          String.fromCharCode(...bytes.subarray(8, 12)) === 'WAVE';
        if (!isWave) throw new Error('无法识别 WAV 文件头，请导出为 PCM16 WAV 后重新选择。');
        const values = Array.from(bytes);
        try {
          await command('upload_audio', { accountId, bytes: values });
        } finally {
          values.fill(0);
        }
      } finally {
        bytes.fill(0);
      }
      clearFile();
      setNotice('已导入本机音频，可预听、转写或分析。');
    });
  }

  async function remove(asset: AudioAsset) {
    if (!canUse || asset.account_id !== accountId) return;
    setDeleteError('');
    await act(async () => {
      try {
        await command('delete_audio', { accountId, id: asset.id });
        setRemoving(null);
        setNotice('已删除本机音频副本。');
      } catch (e) {
        setDeleteError(message(e));
      }
    });
  }

  return (
    <div className="tool-page">
      <div className="tool-header">
        <nav className="history-tabs" aria-label="音频工具">
          <button className="button" aria-pressed={view === 'audio'} onClick={() => setView('audio')}>
            本地音频 · {assets.length}
          </button>
          <button className="button" aria-pressed={view === 'operations'} onClick={() => setView('operations')}>
            处理任务 · {operations.length}
          </button>
        </nav>
        <select
          aria-label="音频账号"
          value={accountId}
          disabled={busy || !desktopAvailable}
          onChange={(e) => {
            setAccountId(e.target.value);
            clearFile();
            setNotice('');
            setError('');
          }}
        >
          {!account && <option value="">选择账号</option>}
          {data.accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label}
            </option>
          ))}
        </select>
      </div>
      <div
        hidden={view !== 'audio'}
        ref={(node) => {
          if (node?.hidden) node.querySelectorAll('audio').forEach((el) => el.pause());
        }}
      >
        <form className="audio-import" onSubmit={upload}>
          <FileAudio2 size={38} strokeWidth={1.5} />
          <div>
            <h2>{file?.name ?? '导入本地音频'}</h2>
            <p className="field">
              {file && (file.size / 1024).toFixed(1) + ' KiB · '}PCM16 WAV · 最多 8 MiB、10 分钟
              <HelpTip label="音频格式要求">
                支持单声道或立体声，采样率 8 至 96 kHz。文件在本机加密保存，24
                小时后清理。导入、预听和转写不会发送消息。
              </HelpTip>
            </p>
            {fileError && (
              <p className="error-notice" role="alert">
                {fileError}
              </p>
            )}
          </div>
          <input
            ref={input}
            hidden
            aria-label="音频文件"
            type="file"
            accept=".wav,audio/wav,audio/x-wav"
            disabled={!canUse}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setNotice('');
              setError('');
            }}
          />
          <div className="audio-actions">
            <button
              className={'button' + (file ? '' : ' primary')}
              type="button"
              disabled={!canUse}
              onClick={() => input.current?.click()}
            >
              <FolderOpen size={19} />
              {file ? '重新选择' : '选择音频'}
            </button>
            {file && (
              <>
                <button className="button primary" disabled={!canUse || !!fileError}>
                  {busy ? '处理中…' : '导入音频'}
                </button>
                <button
                  className="icon-button"
                  aria-label="清除所选文件"
                  type="button"
                  disabled={busy}
                  onClick={clearFile}
                >
                  <X size={18} />
                </button>
              </>
            )}
          </div>
        </form>
        {notice && (
          <p className="local-feedback" data-tone="ok" role="status">
            {notice}
          </p>
        )}
        {assets.length ? (
          <ul className="audio-tracks">
            {assets.map((asset) => {
              const analyzing = processing.some((o) => o.asset_id === asset.id);
              return (
                <li key={asset.id}>
                  <div className="track-heading">
                    <AudioLines size={25} />
                    <div>
                      <h3>
                        {(asset.audio.duration_ms / 1000).toFixed(2)} 秒 · {asset.audio.sample_rate} Hz ·{' '}
                        {asset.audio.channels} 声道
                      </h3>
                      <p className="field">
                        {(asset.size / 1024).toFixed(1)} KiB · {audioTime(asset.created_at)} 导入
                      </p>
                    </div>
                    <div className="audio-actions">
                      <AudioPreview
                        key={accountId + '/' + asset.id}
                        accountId={accountId}
                        assetId={asset.id}
                        disabled={busy}
                        onError={setError}
                      />
                      <button
                        className="button"
                        disabled={!canUse || analyzing}
                        onClick={() => {
                          setNotice('');
                          void act(async () => {
                            await command('inspect_audio_task', {
                              accountId,
                              assetId: asset.id,
                              key: crypto.randomUUID(),
                            });
                            setView('operations');
                          });
                        }}
                      >
                        {analyzing ? '分析中…' : '本地分析'}
                      </button>
                      <button
                        className="icon-button"
                        title="删除音频"
                        aria-label="删除音频"
                        disabled={!canUse || analyzing}
                        onClick={() => {
                          setDeleteError('');
                          setRemoving(asset);
                        }}
                      >
                        <Trash2 size={18} />
                      </button>
                    </div>
                  </div>
                  <Transcription
                    accountId={accountId}
                    source={{ kind: 'uploaded', asset_id: asset.id }}
                    disabled={busy}
                  />
                  <details>
                    <summary>文件信息与用途</summary>
                    <p>本机加密保存 · {audioTime(asset.expires_at)} 到期</p>
                    <p>
                      {usableVoice(asset.audio)
                        ? '格式满足语音草稿要求，可在发送队列选择。'
                        : '可用于本地处理。语音草稿要求 16 kHz 单声道、20 毫秒整帧，最长 60 秒。'}
                    </p>
                    <code>{asset.id}</code>
                  </details>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty-state audio-empty">
            <AudioLines strokeWidth={1.4} />
            <h3>{account ? '尚未导入音频' : '请先选择账号'}</h3>
            <p>音频加密保存在本机，24 小时后清理。预听和转写不会发送消息。</p>
          </div>
        )}
      </div>
      {view === 'operations' && (
        <section className="panel">
          <div className="section-title">
            <h2>本地分析</h2>
            <span className="field">{processing.length} 项处理中</span>
          </div>
          {operations.length ? (
            <ul className="operation-list">
              {operations.map((op) => (
                <li key={op.id}>
                  <div>
                    <strong>{audioTime(op.created_at)}</strong>
                    <code>{op.asset_id}</code>
                    {op.error_code && <p className="error-notice">{op.error_code}</p>}
                    {op.result && (
                      <p>
                        峰值 {op.result.audio.peak.toFixed(4)} · 均方根 {op.result.audio.rms.toFixed(4)}
                      </p>
                    )}
                    <details>
                      <summary>任务标识</summary>
                      <code>{op.id}</code>
                    </details>
                  </div>
                  <span className={'state-tag ' + (op.state === 'succeeded' ? 'ready' : '')}>
                    {states[op.state] ?? op.state}
                  </span>
                  {running(op.state) && (
                    <button
                      className="button"
                      disabled={!canUse}
                      onClick={() => void act(() => command('cancel_operation', { accountId, id: op.id }))}
                    >
                      取消分析
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty-state">
              <p>选择一段已导入的音频即可开始分析。</p>
              <button className="button" onClick={() => setView('audio')}>
                返回本地音频
              </button>
            </div>
          )}
        </section>
      )}
      <ModelManager />
      {removing && (
        <Dialog titleId="audio-delete-title" busy={busy} onDismiss={() => setRemoving(null)}>
          <h2 id="audio-delete-title">删除音频副本？</h2>
          <p>
            {(removing.audio.duration_ms / 1000).toFixed(2)} 秒 · {audioTime(removing.created_at)} 导入
          </p>
          <p>原始文件保留。引用此音频的未提交草稿将无法使用它。</p>
          {deleteError && (
            <p className="error-notice" role="alert">
              {deleteError}
            </p>
          )}
          <div className="actions">
            <button className="button" data-initial-focus disabled={busy} onClick={() => setRemoving(null)}>
              保留音频
            </button>
            <button className="button danger" disabled={busy} onClick={() => void remove(removing)}>
              确认删除
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
