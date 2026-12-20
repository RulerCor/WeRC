import { useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Archive, Check, ChevronRight, Plus, Settings2, Trash2 } from 'lucide-react';
import { command, desktopAvailable } from '../lib/desktop';
import type { Workbench } from '../hooks/useWorkbench';
import { ConnectionSetup } from './ConnectionSetup';
import { NativeConnection } from './NativeConnection';
import { Dialog } from '../components/Dialog';
import { RelayArt } from '../components/ConnectionEmpty';

const accountStates: Record<string, string> = {
  registered: '未连接',
  needs_key: '待配置',
  ready: '密钥首验通过',
  unsupported: '未适配',
};

export function Connections({
  startFirstRun,
  startSetup,
  ...workbench
}: Workbench & {
  startFirstRun?: () => void;
  startSetup?: () => void;
}) {
  const { data, busy, act } = workbench;
  const slot = data.current_connection;
  const current = data.accounts.find((a) => a.id === slot.account_id);
  const binding = data.bindings.find((b) => b.account_id === current?.id);
  const keys = data.key_statuses.find((k) => k.account_id === current?.id);
  const archives = data.accounts.filter((a) => a.id !== slot.account_id);
  const [configure, setConfigure] = useState(false);
  const [label, setLabel] = useState('');
  const [choice, setChoice] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removalError, setRemovalError] = useState('');
  const setupButton = useRef<HTMLButtonElement>(null);
  async function register(event: FormEvent) {
    event.preventDefault();
    if (!label.trim() || busy || !desktopAvailable) return;
    await act(async () => {
      await command('register_account', { label: label.trim() });
      setLabel('');
      setConfigure(true);
    });
  }
  function closeSetup() {
    setConfigure(false);
    setupButton.current?.focus();
  }
  return (
    <div className="connections-pane">
      {slot.selection_required ? (
        <form
          className="register-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!choice || !confirmed || !desktopAvailable) return;
            void act(async () => {
              await command('select_current_connection', { accountId: choice, revision: slot.revision, confirmed });
              setConfirmed(false);
              setChoice('');
            });
          }}
        >
          <h2>确认原有资料</h2>
          <p>选择当前微信。其他资料保留为归档，密钥和记录保持不变。</p>
          <label>
            当前来源
            <select
              aria-label="迁移当前来源"
              value={choice}
              disabled={busy || !desktopAvailable}
              onChange={(e) => {
                setChoice(e.target.value);
                setConfirmed(false);
              }}
            >
              <option value="">请选择</option>
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} / {a.id}
                </option>
              ))}
            </select>
          </label>
          <label className="permission-choice">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy || !choice}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            确认此来源，旧 API 令牌保持撤销
          </label>
          <button className="button primary" disabled={busy || !desktopAvailable || !choice || !confirmed}>
            确定当前来源
          </button>
        </form>
      ) : current ? (
        <>
          <section className="device-panel">
            <div className="device-row">
              <div className="account-avatar" aria-hidden="true">
                {Array.from(current.label)[0]}
              </div>
              <div className="account-content">
                <span>当前微信</span>
                <h2>{current.label}</h2>
              </div>
              <button
                ref={setupButton}
                className="button"
                disabled={busy || !desktopAvailable}
                aria-label={'配置 ' + current.label + ' 来源'}
                aria-expanded={configure}
                onClick={() => setConfigure((v) => !v)}
              >
                <Settings2 size={19} />
                {configure ? '收起配置' : '配置'}
              </button>
            </div>
            <dl className="device-details">
              <div>
                <dt>本机客户端</dt>
                <dd>{binding ? '微信 ' + binding.installation.version : '待绑定'}</dd>
              </div>
              <div>
                <dt>登录身份</dt>
                <dd>
                  {slot.identity_verified ? (
                    <>
                      <Check size={18} /> 已核验
                    </>
                  ) : (
                    '待核验'
                  )}
                </dd>
              </div>
              <div>
                <dt>资料状态</dt>
                <dd>
                  {keys?.verified
                    ? '已核验 ' + keys.verified_databases + ' 个库'
                    : (accountStates[current.state] ?? current.state)}
                </dd>
              </div>
            </dl>
            <NativeConnection key={'native/' + current.id} accountId={current.id} {...workbench} />
          </section>
          {configure && (
            <div className="panel">
              <ConnectionSetup key={current.id} accountId={current.id} close={closeSetup} {...workbench} />
            </div>
          )}
          <details className="account-maintenance">
            <summary>来源信息与重新设置</summary>
            <code>{current.id}</code>
            <div className="actions">
              <button
                className="button"
                disabled={!desktopAvailable || busy || !startFirstRun}
                onClick={startFirstRun}
              >
                自动设置微信
              </button>
              <button
                className="button danger"
                aria-label={'移除 ' + current.label + ' 登记'}
                disabled={busy || !desktopAvailable}
                onClick={() => {
                  setRemovalError('');
                  setRemoving(current.id);
                }}
              >
                <Trash2 size={17} />
                移除本机配置
              </button>
            </div>
          </details>
        </>
      ) : (
        <>
          <section className="connect-intro">
            <div>
              <h2>设置当前微信</h2>
              <p>登录电脑微信后，自动检测客户端并核验账号。</p>
              <button
                className="button primary"
                disabled={!desktopAvailable || busy || !startFirstRun}
                onClick={startFirstRun}
              >
                自动设置微信
                <ArrowRight size={19} />
              </button>
              {!desktopAvailable && <p className="field">界面预览，请在桌面版中连接微信。</p>}
            </div>
            <RelayArt />
          </section>
          <details>
            <summary>手动登记微信</summary>
            <form onSubmit={register} className="register-form">
              <label htmlFor="account-label">本机标签</label>
              <div className="input-action">
                <input
                  id="account-label"
                  maxLength={80}
                  placeholder="我的微信"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  disabled={!desktopAvailable || busy}
                />
                <button className="button primary" disabled={!desktopAvailable || busy || !label.trim()}>
                  <Plus size={16} />
                  配置当前微信
                </button>
              </div>
              <p className="field">仅保存本机配置，不自动读取微信。</p>
            </form>
          </details>
        </>
      )}
      {archives.length > 0 && (
        <details>
          <summary>保留的旧资料 · {archives.length}</summary>
          <ul>
            {archives.map((a) => (
              <li key={a.id}>
                <strong>{a.label}</strong> <code>{a.id}</code>
              </li>
            ))}
          </ul>
          <p className="field">在会话页选择归档范围即可浏览和导出。</p>
        </details>
      )}
      <details className="snapshot-entry">
        <summary>历史快照归档</summary>
        <button className="button" disabled={!desktopAvailable || busy || !startSetup} onClick={startSetup}>
          <Archive size={18} />
          导入快照 / 查看进度
          <ChevronRight size={16} />
        </button>
      </details>
      {removing && current?.id === removing && (
        <Dialog titleId="remove-title" busy={busy} onDismiss={() => setRemoving(null)}>
          <h2 id="remove-title">移除 {current.label} 的本机配置？</h2>
          <p>将删除此范围在 WeRC 内的密钥、导入记录、音频和任务，并撤销令牌。微信原数据保持不变。</p>
          {removalError && (
            <p role="alert" className="error-notice">
              {removalError}
            </p>
          )}
          <div className="actions">
            <button data-initial-focus className="button" disabled={busy} onClick={() => setRemoving(null)}>
              取消
            </button>
            <button
              className="button danger"
              disabled={busy || !desktopAvailable}
              onClick={() =>
                void act(async () => {
                  try {
                    await command('remove_account', { id: removing });
                    setRemoving(null);
                    setConfigure(false);
                  } catch (e) {
                    setRemovalError(e instanceof Error ? e.message : String(e));
                  }
                })
              }
            >
              确认移除
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
