import { createContext, useContext, useEffect, useRef } from 'react';
import { AudioLines, Cable, Database, MessagesSquare, PlugZap, ScanLine, Send, Settings2 } from 'lucide-react';

export const navigation = [
  { id: 'history', label: '会话', icon: MessagesSquare, terms: '聊天 消息 微信' },
  { id: 'outbox', label: '发送队列', icon: Send, terms: '写消息 草稿 发送' },
  { id: 'api', label: 'Bot 接入', icon: PlugZap, terms: '机器人 HTTP API MCP 令牌 授权' },
  { id: 'connect', label: '连接', icon: Cable, terms: '微信 自动设置 客户端 重连' },
  { id: 'library', label: '资料库', icon: Database, terms: '导出 归档 文章 转写稿' },
  { id: 'audio', label: '音频', icon: AudioLines, terms: '语音 转写 模型 WAV' },
  { id: 'capabilities', label: '能力', icon: ScanLine, terms: '兼容 支持 可用性' },
  { id: 'settings', label: '设置', icon: Settings2, terms: '外观 主题 动画 偏好' },
] as const;

export type Page = (typeof navigation)[number]['id'];
export type ChatMode = 'live_window' | 'native' | 'imported_snapshot';
export type QueueView = 'compose' | 'tasks' | 'moments';
export type SettingView = 'appearance' | 'desktop' | 'storage' | 'privacy' | 'diagnostics' | 'about';
export type LibraryView = 'records' | 'archives' | 'plans' | 'moments' | 'articles';
type Views = { history: ChatMode; outbox: QueueView; settings: SettingView; library: LibraryView };
export type Destination =
  | { page: 'history'; view?: ChatMode }
  | { page: 'outbox'; view?: QueueView; recipient?: { accountId: string; targetId: string } }
  | { page: 'settings'; view?: SettingView }
  | { page: 'library'; view?: LibraryView }
  | { page: 'api' | 'connect' | 'audio' | 'capabilities'; view?: never };
export type Navigate = (destination: Page | Destination) => void;

type Shortcut = Destination & { label: string; terms: string };
const shortcuts: Shortcut[] = [
  { page: 'history', view: 'live_window', label: '微信会话', terms: '聊天 搜索 联系人 历史消息' },
  { page: 'history', view: 'native', label: '实时新消息', terms: '接收 群消息 补读' },
  { page: 'history', view: 'imported_snapshot', label: '离线归档', terms: '快照 导入 导出' },
  { page: 'outbox', view: 'compose', label: '新建消息', terms: '文字 图片 视频 草稿 文件' },
  { page: 'outbox', view: 'tasks', label: '任务记录', terms: '发送 状态 回执 回查 批准 定时' },
  { page: 'outbox', view: 'moments', label: '发布朋友圈', terms: '动态' },
  { page: 'library', view: 'records', label: '资料与转写稿', terms: '笔记 模板 本地收藏 转写 校对 报告' },
  { page: 'library', view: 'archives', label: '聊天归档', terms: '导入 导出' },
  { page: 'library', view: 'plans', label: '导出计划', terms: '定时' },
  { page: 'library', view: 'moments', label: '朋友圈保留', terms: '动态' },
  { page: 'library', view: 'articles', label: '公众号文章', terms: '订阅' },
  { page: 'settings', view: 'appearance', label: '外观', terms: '深色 主题 浅色 动画' },
  { page: 'settings', view: 'desktop', label: '本机运行', terms: '通知 托盘 自启动' },
  { page: 'settings', view: 'storage', label: '存储', terms: '目录 空间 清理 迁移' },
  { page: 'settings', view: 'privacy', label: '隐私与锁', terms: '密码 锁定 解锁' },
  { page: 'settings', view: 'diagnostics', label: '诊断', terms: '故障 日志 截屏' },
  { page: 'settings', view: 'about', label: '关于与更新', terms: '版本 升级 首次设置' },
];
const commands: Shortcut[] = [
  ...navigation.map(({ id, label, terms }) => ({ page: id, label, terms })),
  ...shortcuts,
];
export const pageItem = (page: Page) => navigation.find((item) => item.id === page)!;
export function findCommands(query: string, hasAccounts: boolean) {
  const words = query.toLowerCase().trim().split(/\s+/);
  return commands
    .filter((item) => {
      if (!hasAccounts && item.view && item.page !== 'settings') return false;
      const haystack = [item.label, pageItem(item.page).label, item.terms].join(' ').toLowerCase();
      return words.every((word) => haystack.includes(word));
    })
    .sort(
      (a, b) =>
        Number(b.label.toLowerCase().startsWith(words[0])) - Number(a.label.toLowerCase().startsWith(words[0])),
    );
}

export type Route = { destination: Destination; serial: number };
export type Trail = { previous: Page[]; route: Route; next: Page[]; visited: Page[] };
export const initialTrail: Trail = {
  previous: [],
  route: { destination: { page: 'history' }, serial: 0 },
  next: [],
  visited: ['history'],
};
export function changePage(state: Trail, action: Destination | 'back' | 'forward'): Trail {
  const current = state.route.destination.page;
  const { previous, next } = state;
  const destination =
    action === 'back' ? { page: previous.at(-1) } : action === 'forward' ? { page: next.at(-1) } : action;
  const page = destination.page;
  if (!page) return state;
  const same = current === page;
  return {
    previous: same ? previous : action === 'back' ? previous.slice(0, -1) : [...previous, current].slice(-40),
    next: same ? next : action === 'back' ? [...next, current] : action === 'forward' ? next.slice(0, -1) : [],
    visited: state.visited.includes(page) ? state.visited : [...state.visited, page],
    route: { destination: typeof action === 'string' ? { page } : action, serial: state.route.serial + 1 },
  };
}

export const PageActive = createContext(true);

/** A retained page may finish a user action, but must not keep polling in the background. */
export function useCanPoll() {
  const visible = useRef(true);
  visible.current = useContext(PageActive);
  return () => visible.current && !document.hidden;
}

export const Workspace = createContext<{ route: Route; navigate: Navigate }>({
  route: initialTrail.route,
  navigate: () => {},
});
export function useDestination<P extends keyof Views>(page: P, onJump: (view: Views[P]) => void) {
  const { route, navigate } = useContext(Workspace);
  const handled = useRef(-1);
  const active = useContext(PageActive) && route.destination.page === page;
  useEffect(() => {
    if (!active || handled.current === route.serial) return;
    handled.current = route.serial;
    if (route.destination.view) onJump(route.destination.view as Views[P]);
  }, [route, active, onJump]);
  return { active, navigate };
}
