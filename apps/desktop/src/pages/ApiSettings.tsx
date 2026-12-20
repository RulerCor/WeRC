import { useContext, useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, Power, Server, ShieldCheck } from 'lucide-react';
import { command, desktopAvailable, type IssuedToken, type TokenInfo } from '../lib/desktop';
import type { Workbench } from '../hooks/useWorkbench';
import { Workspace } from '../lib/workspace';
import { Dialog } from '../components/Dialog';
import { HelpTip } from '../components/HelpTip';
import { rememberApi } from '../lib/connection-resume';
import { readScopes, botScopes, botConnection, mcpConnection, mcpStdioConnection } from '../lib/bot-connection';
import { permanentTokenExpiry, useTokenValidity } from '../components/TokenValidity';
import './api.css';
const draftChoices = [
  ['messages:send', '文字'],
  ['messages:send_voice', '语音'],
  ['messages:send_image', '图片'],
  ['messages:send_file', '文件'],
  ['messages:send_video', '视频'],
  ['messages:send_emoticon', '表情'],
] as const;
const purposes = [
  ['bot', 'Bot 收发'],
  ['read', '只读资料'],
  ['custom', '自选权限'],
] as const;
const copyKinds = [
  ['token', '复制令牌'],
  ['bot', '复制 Bot 连接配置'],
  ['mcp', '复制 MCP 配置'],
  ['stdio', '复制 STDIO 配置'],
] as const;
type CopyKind = (typeof copyKinds)[number][0];
type Access = { key: string; label: string; secret: string; accountId: string; readOnly: boolean };
type Decision = { kind: 'stop' } | { kind: 'revoke'; token: TokenInfo };

function IssuedAccess({ access, address, close }: { access: Access; address: string | null; close: () => void }) {
  const [copied, setCopied] = useState<CopyKind | null>(null);
  const [copying, setCopying] = useState<CopyKind | null>(null);
  const [manual, setManual] = useState('');
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const waiting = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const { secret, accountId, readOnly } = access;
  async function copy(kind: CopyKind) {
    if (waiting.current || (kind !== 'token' && !address)) return;
    waiting.current = true;
    setCopying(kind);
    setError('');
    setCopied(null);
    setManual('');
    setConfirm(false);
    try {
      let value = secret;
      if (address && kind !== 'token') {
        const location = kind === 'stdio' ? await command<{ executable: string }>('runtime_location') : null;
        if (!alive.current) return;
        const executable = location?.executable.replace(/[^\\/]+$/, 'werc-mcp-stdio.exe');
        const config =
          kind === 'stdio'
            ? mcpStdioConnection(address, secret, readOnly, executable)
            : kind === 'mcp'
              ? mcpConnection(address, secret, readOnly)
              : botConnection(address, accountId, secret, readOnly);
        value = JSON.stringify(config, null, 2);
      }
      try {
        await navigator.clipboard.writeText(value);
        if (alive.current) setCopied(kind);
      } catch {
        if (alive.current) {
          setManual(value);
          setError('无法访问剪贴板。请选中下方内容手动复制。');
        }
      }
    } catch {
      if (alive.current) setError('读取程序位置失败，请重试或复制其他格式。');
    } finally {
      waiting.current = false;
      if (alive.current) setCopying(null);
    }
  }
  return (
    <Dialog
      titleId="access-title"
      className="token-dialog"
      busy={!!copying}
      onDismiss={() => (confirm ? setConfirm(false) : setConfirm(true))}
    >
      <section className="secret-box">
        <h2 id="access-title" data-initial-focus tabIndex={-1}>
          {access.label} 已授权
        </h2>
        <p>令牌仅显示一次。连接配置包含令牌，只粘贴到信任的客户端。</p>
        <input type="password" readOnly value={secret} aria-label="新签发令牌" />
        <div className="actions">
          {copyKinds.map(([key, label]) => (
            <button
              className={'button' + (key === 'bot' ? ' primary' : '')}
              key={key}
              disabled={!!copying || (key !== 'token' && !address)}
              onClick={() => void copy(key)}
            >
              {copied === key ? <Check size={18} /> : <Copy size={18} />}
              <span aria-live="polite">
                {copying === key ? '正在复制…' : copied === key ? label.replace('复制', '已复制') : label}
              </span>
            </button>
          ))}
        </div>
        {!address && <p>HTTP 服务尚未启动。请先保存令牌，启动服务后再填写地址。</p>}
        {error && (
          <p className="error-notice" role="alert">
            {error}
          </p>
        )}
        {manual && (
          <textarea readOnly aria-label="手动复制内容" value={manual} onFocus={(e) => e.currentTarget.select()} />
        )}
        {confirm && <p role="status">关闭后无法再次查看这份令牌。</p>}
        <div className="actions">
          {confirm && (
            <button className="button" onClick={() => setConfirm(false)}>
              继续查看
            </button>
          )}
          <button className="button" disabled={!!copying} onClick={close}>
            {confirm ? '确认清除令牌显示' : '已保存，关闭并清除'}
          </button>
        </div>
      </section>
    </Dialog>
  );
}

function tokenExpiry(token: TokenInfo, now: number) {
  if (token.revoked) return '已撤销';
  if (token.expires_at === permanentTokenExpiry) return '永久有效';
  const expiry = new Date(token.expires_at);
  if (Number.isNaN(expiry.getTime())) return '有效期未知';
  return expiry.getTime() <= now ? '已过期' : '到期 ' + expiry.toLocaleString('zh-CN', { hour12: false });
}

export function ApiSettings({ data, busy, act }: Workbench) {
  const { navigate } = useContext(Workspace);
  const [port, setPort] = useState(() => (data.api_address ? Number(new URL(data.api_address).port) : 5031));
  useEffect(() => {
    if (data.api_address) setPort(Number(new URL(data.api_address).port));
  }, [data.api_address]);
  const [label, setLabel] = useState('我的 Bot');
  const [preset, setPreset] = useState<'bot' | 'read' | 'custom'>('bot');
  const { validity, fields } = useTokenValidity(preset === 'bot' ? 90 : 7, !desktopAvailable || busy);

  const [audioAccess, setAudioAccess] = useState(false);
  const [exportAccess, setExportAccess] = useState(false);
  const [settingsAccess, setSettingsAccess] = useState(false);
  const [draftScopes, setDraftScopes] = useState<string[]>([]);
  const [groupNamesAccess, setGroupNamesAccess] = useState(false);
  const baseScopes =
    preset === 'bot'
      ? [...botScopes, ...(settingsAccess ? ['wechat:settings:write'] : [])]
      : preset === 'read'
        ? readScopes
        : [
            ...new Set([
              ...readScopes,
              ...(audioAccess ? ['media:write', 'operations:create'] : []),
              ...(exportAccess ? ['exports:create'] : []),
              ...draftScopes,
              ...(draftScopes.length ? ['operations:create'] : []),
            ]),
          ];
  const [friendsAccess, setFriendsAccess] = useState(false);
  const [directoryAccess, setDirectoryAccess] = useState(false);
  const scopes =
    preset === 'bot'
      ? baseScopes
      : [
          ...baseScopes,
          ...(groupNamesAccess ? ['group-names:read'] : []),
          ...(friendsAccess ? ['friends:read'] : []),
          ...(directoryAccess ? ['directory:read'] : []),
        ];
  const accountId = data.current_connection.account_id ?? '';

  const [issued, setIssued] = useState<Access | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [query, setQuery] = useState('');
  const [copiedAddress, setCopiedAddress] = useState('');
  const generation = useRef(0);
  const service = data.status.api_enabled;
  const address = data.api_address;
  const validPort = Number.isInteger(port) && port >= 1024 && port <= 65535;
  useEffect(() => {
    generation.current++;
    setIssued(null);
    setDecision(null);
    setError('');
    setDraftScopes([]);
    setAudioAccess(false);
    setExportAccess(false);
    setSettingsAccess(false);
    setGroupNamesAccess(false);
    setFriendsAccess(false);
    setDirectoryAccess(false);
    return () => {
      generation.current++;
    };
  }, [accountId]);
  useEffect(() => {
    if (!data.tokens.length) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [data.tokens.length]);
  useEffect(() => {
    setCopiedAddress('');
  }, [address]);
  function createToken(event: FormEvent) {
    event.preventDefault();
    if (busy || !desktopAvailable || !accountId || !validity || !label.trim() || issued) return;
    const ticket = generation.current;
    setError('');
    void act(async () => {
      const token = await command<IssuedToken>('issue_token', {
        label: label.trim(),
        accountIds: [accountId],
        scopes,
        validity,
      });
      if (generation.current === ticket)
        setIssued({
          key: token.info.id,
          label: token.info.label,
          secret: token.secret,
          accountId,
          readOnly: preset !== 'bot',
        });
    });
  }
  function setService(enabled: boolean) {
    if (!desktopAvailable || busy || !validPort) return;
    setError('');
    void act(async () => {
      try {
        await command('set_api_enabled', { enabled, port });
        if (accountId) rememberApi(accountId, enabled ? port : null);
        setDecision(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });
  }
  function revoke(token: TokenInfo) {
    if (busy || token.revoked || !desktopAvailable) return;
    setError('');
    void act(async () => {
      try {
        await command('revoke_token', { id: token.id });
        setDecision(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    });
  }
  const shown = data.tokens.filter((t) => t.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const current = data.accounts.find((a) => a.id === accountId);
  return (
    <div className="api-page">
      <section className="service-band">
        <div className="service-line">
          <Server size={25} />
          <h2>HTTP 服务</h2>
          <span className="server-state" data-ready={service}>
            {service ? '运行中' : '已停止'}
          </span>
        </div>
        <div className="server-controls">
          <label>
            端口
            <input
              aria-label="API监听端口"
              type="number"
              min={1024}
              max={65535}
              value={port || ''}
              disabled={service || busy}
              onChange={(e) => setPort(Number(e.target.value))}
            />
          </label>
          <div className="server-address">
            <span>{address ? '监听地址' : '本机地址'}</span>
            <div>
              <code>{address ?? (validPort ? 'http://127.0.0.1:' + port : '端口范围为 1024–65535')}</code>
              {address && (
                <button
                  className="icon-button"
                  aria-label={copiedAddress === address ? '已复制地址' : '复制地址'}
                  onClick={async () => {
                    const ticket = generation.current;
                    setError('');
                    try {
                      await navigator.clipboard.writeText(address);
                      if (generation.current === ticket) setCopiedAddress(address);
                    } catch {
                      setError('无法访问剪贴板，请选中监听地址手动复制。');
                    }
                  }}
                >
                  {copiedAddress === address ? <Check size={18} /> : <Copy size={18} />}
                </button>
              )}
            </div>
          </div>
          <button
            className={'button' + (service ? '' : ' primary')}
            disabled={!desktopAvailable || busy || !validPort}
            onClick={() => {
              setError('');
              if (service) setDecision({ kind: 'stop' });
              else setService(true);
            }}
          >
            <Power size={18} />
            {service ? '停止服务' : '启动服务'}
          </button>
        </div>
      </section>
      {!decision && error && (
        <p className="error-notice" role="alert">
          {error}
        </p>
      )}
      <div className="api-columns">
        <section className="authorization">
          <div className="section-title">
            <h2>连接 Bot 客户端</h2>
            <HelpTip label="Bot 连接说明">
              平台负责授权、收发和回执。自动回复、名单和免打扰由 Bot 配置。只读资料不会获得发送权限。
            </HelpTip>
          </div>
          {!current && (
            <div className="actions">
              <span>{desktopAvailable ? '先连接当前微信，再签发令牌。' : '界面预览，请在桌面版中授权。'}</span>
              <button className="button" onClick={() => navigate('connect')}>
                查看连接
              </button>
            </div>
          )}
          <div className="segmented" role="radiogroup" aria-label="连接用途">
            {purposes.map(([value, name]) => (
              <label key={value}>
                <input
                  className="sr-only"
                  type="radio"
                  name="purpose"
                  value={value}
                  checked={preset === value}
                  disabled={busy}
                  onChange={() => setPreset(value)}
                />
                <span>{name}</span>
              </label>
            ))}
          </div>
          <div className="access-summary">
            {preset === 'bot' && (
              <label className="permission-choice">
                <input
                  type="checkbox"
                  aria-label="允许调整微信设置"
                  checked={settingsAccess}
                  disabled={busy || !desktopAvailable}
                  onChange={(e) => setSettingsAccess(e.target.checked)}
                />
                允许调整微信设置{' '}
                <HelpTip label="微信设置权限说明">
                  仅开放当前微信版本已验证的后台原生设置。首次默认关闭；勾选仅影响随后签发的新令牌，不修改已有授权。支持项由
                  Agent 查询能力接口取得。
                </HelpTip>
              </label>
            )}
            {preset === 'bot' ? (
              <p className="field">允许客户端读取消息、群名和通讯录，并直接收发消息，无需逐条批准。</p>
            ) : (
              <>
                <label className="permission-choice">
                  <input
                    type="checkbox"
                    checked={groupNamesAccess}
                    disabled={busy || !desktopAvailable}
                    onChange={(e) => setGroupNamesAccess(e.target.checked)}
                  />
                  允许同步群名（仅群标识和名称）
                </label>
                <label className="permission-choice">
                  <input
                    type="checkbox"
                    checked={friendsAccess}
                    disabled={busy || !desktopAvailable}
                    onChange={(e) => setFriendsAccess(e.target.checked)}
                  />
                  允许读取好友列表（仅好友标识、昵称和备注）
                </label>
                <label className="permission-choice">
                  <input
                    type="checkbox"
                    checked={directoryAccess}
                    disabled={busy || !desktopAvailable}
                    onChange={(e) => setDirectoryAccess(e.target.checked)}
                  />
                  允许读取分类通讯录（包括非好友，仅标识、名称、备注和类别）
                </label>
              </>
            )}
          </div>
          {preset === 'custom' && (
            <details className="permission-settings">
              <summary>额外权限（可选）</summary>
              <label className="permission-choice">
                <input
                  type="checkbox"
                  checked={audioAccess}
                  disabled={busy || !desktopAvailable}
                  onChange={(e) => setAudioAccess(e.target.checked)}
                />
                允许上传、删除和处理本地媒体
              </label>
              <label className="permission-choice">
                <input
                  type="checkbox"
                  checked={exportAccess}
                  disabled={busy || !desktopAvailable}
                  onChange={(e) => setExportAccess(e.target.checked)}
                />
                允许下载筛选后的消息导出，不含来源路径访问
              </label>
              <fieldset className="draft-permissions">
                <legend>
                  允许创建消息草稿{' '}
                  <HelpTip label="API消息草稿权限说明">
                    自选权限仅创建待批准草稿，需在桌面批准。需要自动收发请选“Bot收发”。上传新媒体还需本地媒体权限；可用目标与类型由原生连接报告。
                  </HelpTip>
                </legend>
                {draftChoices.map(([scope, label]) => (
                  <label className="permission-choice" key={scope}>
                    <input
                      type="checkbox"
                      aria-label={`允许API创建${label}草稿`}
                      checked={draftScopes.includes(scope)}
                      disabled={busy || !desktopAvailable}
                      onChange={(e) =>
                        setDraftScopes((previous) =>
                          e.target.checked ? [...previous, scope] : previous.filter((s) => s !== scope),
                        )
                      }
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            </details>
          )}
          <details className="permission-details">
            <summary>权限范围</summary>
            <div className="scope-line">
              {scopes.map((scope) => (
                <code key={scope}>{scope}</code>
              ))}
            </div>
          </details>

          <form className="token-form" onSubmit={createToken}>
            <label>
              名称
              <input
                value={label}
                maxLength={80}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="调用方名称"
                disabled={!desktopAvailable || busy}
              />
            </label>
            <label>
              授权范围
              <input aria-label="令牌当前来源" readOnly value={current?.label ?? '请先配置当前微信'} />
            </label>
            {fields}
            {!validity && <p className="error-notice">请填写有效的正整数时长。</p>}
            <button
              className="button primary"
              disabled={!desktopAvailable || busy || !label.trim() || !accountId || !validity || !!issued}
            >
              <KeyRound size={18} />
              {preset === 'bot' ? '授权 Bot 收发' : '生成令牌'}
            </button>
          </form>
        </section>
        <section className="authorized-list">
          <div className="section-title">
            <h2>已签发令牌</h2>
            <span>{data.tokens.length} 份</span>
          </div>
          {data.tokens.length > 4 && (
            <input
              type="search"
              aria-label="查找令牌"
              placeholder="按名称查找"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {shown.length ? (
            <ul className="token-list">
              {shown.map((token) => (
                <li key={token.id}>
                  <div>
                    <strong>{token.label}</strong>
                    <p className="field">{tokenExpiry(token, now)}</p>
                  </div>
                  <details>
                    <summary>授权详情</summary>
                    <p>签发时间 {new Date(token.created_at).toLocaleString('zh-CN')}</p>
                    <code>{token.id}</code>
                    <div className="scope-line">
                      {token.scopes.map((scope) => (
                        <code key={scope}>{scope}</code>
                      ))}
                    </div>
                    <button
                      className="button danger"
                      disabled={!desktopAvailable || token.revoked || busy}
                      onClick={() => {
                        setError('');
                        setDecision({ kind: 'revoke', token });
                      }}
                    >
                      撤销令牌
                    </button>
                  </details>
                </li>
              ))}
            </ul>
          ) : (
            <div className="token-empty">
              <ShieldCheck size={34} />
              {query ? '无匹配令牌' : '暂无令牌'}
            </div>
          )}
        </section>
      </div>
      {issued && <IssuedAccess key={issued.key} access={issued} address={address} close={() => setIssued(null)} />}
      {decision && (
        <Dialog
          titleId="auth-title"
          onDismiss={() => {
            setDecision(null);
            setError('');
          }}
          busy={busy}
        >
          <h2 id="auth-title">
            {decision.kind === 'stop' ? '停止本机 HTTP 服务？' : '撤销 ' + decision.token.label + ' 的授权？'}
          </h2>
          {decision.kind === 'stop' ? (
            <p>使用该地址的 Bot 和 MCP 客户端将暂时无法接入。重新启动服务后可继续使用原有令牌。</p>
          ) : (
            <>
              <p>撤销后，此令牌立即失效。重新接入需要签发新令牌。</p>
              <code>{decision.token.id}</code>
            </>
          )}
          {error && (
            <p role="alert" className="error-notice">
              {error}
            </p>
          )}
          <div className="actions">
            <button
              className="button"
              data-initial-focus
              disabled={busy}
              onClick={() => {
                setDecision(null);
                setError('');
              }}
            >
              取消
            </button>
            <button
              className="button danger"
              disabled={busy}
              onClick={() => (decision.kind === 'stop' ? setService(false) : revoke(decision.token))}
            >
              {decision.kind === 'stop' ? '确认停止服务' : '确认撤销令牌'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
