import { useState } from 'react';
import { Layers3, RefreshCw } from 'lucide-react';
import { desktopAvailable } from '../lib/desktop';
import type { Workbench } from '../hooks/useWorkbench';

const evidenceLabels: Record<string, string> = {
  not_implemented: '未实现',
  implemented: '已实现',
  fixture_verified: '合成测试通过',
  real_verified: '真机验证通过',
};
const capabilityLabels: Record<string, string> = {
  'wechat.discover': '微信检测',
  'wechat.data_sources': '数据来源发现',
  'keys.acquire': '自动取钥',
  'keys.import': '导入密钥',
  'keys.protect': '密钥保护',
  'messages.read': '读取微信消息',
  'messages.observe': '实时接收',
  'messages.send_text': '发送文字',
  'messages.send_image': '发送图片',
  'messages.send_video': '发送视频',
  'messages.send_emoticon': '发送表情',
  'messages.send_file': '发送文件',
  'messages.send_media': '发送媒体',
  'messages.send_voice': '发送语音',
  'media.read': '读取媒体',
  'media.audio_preview': '语音播放',
  'moments.read': '朋友圈浏览',
  'moments.publish': '朋友圈发布与互动',
  'exports.create': '资料导出',
  'history.import': '导入快照',
  'history.read': '浏览快照',
  'history.export': '导出快照',
};
const availabilityLabels: Record<string, string> = {
  ready: '就绪',
  needs_setup: '待配置',
  unsupported: '不支持',
  degraded: '受限',
  blocked: '受阻',
};

export function Capabilities({ data, busy, act }: Workbench) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const items = data.capabilities;
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.availability, 1 + (counts.get(item.availability) ?? 0));
  const terms = search.trim().toLowerCase().split(/\s+/);
  const entries = items.filter((c) => {
    if (filter !== 'all' && filter !== c.availability) return false;
    const value = [
      c.id,
      capabilityLabels[c.id],
      c.reason,
      c.availability,
      availabilityLabels[c.availability],
      evidenceLabels[c.evidence],
      c.execution_mode,
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((term) => value.includes(term));
  });
  function clear() {
    setSearch('');
    setFilter('all');
  }
  if (!items.length)
    return (
      <div className="empty-state">
        <Layers3 strokeWidth={1.3} />
        <h3>暂无能力数据</h3>
        {desktopAvailable ? (
          <button className="button" disabled={busy} onClick={() => void act()}>
            重新读取
          </button>
        ) : (
          <p>请在桌面应用中查看。</p>
        )}
      </div>
    );
  return (
    <section className="capability-browser tool-page">
      <div className="capability-toolbar">
        <div>
          <h2>本机能力</h2>
          <p className="field" role="status">
            {counts.get('ready') ?? 0} 项就绪 · {items.length - (counts.get('ready') ?? 0)} 项需留意
          </p>
        </div>
        <input
          type="search"
          aria-label="搜索能力"
          placeholder="搜索名称、标识或原因"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          className="icon-button"
          disabled={busy || !desktopAvailable}
          title="刷新能力"
          aria-label="刷新能力"
          onClick={() => void act()}
        >
          <RefreshCw size={19} />
        </button>
      </div>
      <div className="record-categories" role="group" aria-label="按能力状态筛选">
        {Object.entries({ all: '全部', ...availabilityLabels }).map(([id, label]) => (
          <button className="button" aria-pressed={filter === id} key={id} onClick={() => setFilter(id)}>
            {label} {id === 'all' ? items.length : (counts.get(id) ?? 0)}
          </button>
        ))}
      </div>
      {entries.length ? (
        <div className="capability-table" role="table" aria-label="能力状态">
          <div className="capability-row table-heading" role="row">
            <span role="columnheader">能力 · {entries.length}</span>
            <span role="columnheader">当前状态</span>
            <span role="columnheader">详情</span>
          </div>
          {entries.map((c) => (
            <div key={c.id} className="capability-row" role="row">
              <strong role="rowheader">{capabilityLabels[c.id] ?? c.id}</strong>
              <div className="capability-status" role="cell" data-value={c.availability}>
                <span className={'state-tag ' + (c.availability === 'ready' ? 'ready' : '')}>
                  {availabilityLabels[c.availability] ?? c.availability}
                </span>
              </div>
              <div role="cell" className="capability-detail">
                <details>
                  <summary>原因</summary>
                  <p>{c.reason || '当前组件没有提供详细原因。'}</p>
                  <p className="field">
                    {evidenceLabels[c.evidence] ?? c.evidence} · <code>{c.id}</code>
                  </p>
                  {(c.requires_foreground || c.requires_user_action) && (
                    <p>
                      {[c.requires_foreground && '需要前台窗口', c.requires_user_action && '需要手动操作']
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  )}
                </details>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty-state" role="status">
          <h3>没有符合条件的能力</h3>
          <button className="button" onClick={clear}>
            清空筛选
          </button>
        </div>
      )}
    </section>
  );
}
