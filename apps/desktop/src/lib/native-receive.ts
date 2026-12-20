import type { CardContent } from '../components/MessageCard';
export interface ReceivedEnvelope {
  sender: string;
  receiver: string;
  conversation: string;
}
export interface NativeRow {
  position: number;
  card?: CardContent | null;
  author?: { id: string | null; source: 'wechat_message_database' | 'wechat_private_conversation' | 'unknown' };
  mentions?: { member_ids: string[]; all: boolean; source: 'wechat_message_database' | 'unknown' };
  payload: {
    id: string;
    sender_id: string;
    target_id: string;
    route?: ReceivedEnvelope;
    observed_at: string;
    message: { text: string; native_message_id: string; message_type?: number; metadata?: string };
  };
}
export function conversationName(target: string): string {
  if (target === 'filehelper') return '文件传输助手';
  const name = target.endsWith('@chatroom') ? '群聊' : '会话';
  return name + ' · ' + (target.length > 22 ? target.slice(0, 12) + '…' + target.slice(-8) : target);
}
export function observationDirection(row: NativeRow): string {
  const { route, sender_id } = row.payload;
  if (!route) return '原生观测';
  if (route.conversation.endsWith('@chatroom')) return '群内消息';
  if (route.sender === sender_id && route.receiver === sender_id) return '自己的设备';
  if (route.sender === sender_id) return '我发出的消息';
  return '收到的消息';
}

const kinds: Record<number, string> = {
  3: '图片',
  34: '语音',
  37: '好友验证',
  42: '联系人名片',
  48: '位置',
  50: '通话记录',
  43: '视频',
  47: '表情',
  49: '文件或应用消息',
  62: '短视频',
  10000: '系统消息',
  10002: '撤回通知',
};
export function messageSummary({ payload }: NativeRow) {
  const type = payload.message.message_type ?? 1;
  return type === 1 ? payload.message.text || '未保存文字' : (kinds[type] ?? '消息');
}

export function verifiedGroupAuthor(row: NativeRow) {
  if (!row.payload.target_id.endsWith('@chatroom') || row.author?.source !== 'wechat_message_database') return null;
  return row.author.id || null;
}
export function verifiedMention(row: NativeRow): 'all' | 'self' | null {
  if (!row.payload.target_id.endsWith('@chatroom') || row.mentions?.source !== 'wechat_message_database')
    return null;
  if (row.mentions.all) return 'all';
  return row.mentions.member_ids.includes(row.payload.sender_id) ? 'self' : null;
}
export function isSelf(row: NativeRow) {
  const {
    payload: { target_id, route, sender_id },
  } = row;
  if (target_id.endsWith('@chatroom')) return verifiedGroupAuthor(row) === sender_id;
  return Boolean(route && route.sender === sender_id);
}

// Re-reading a window can fill in author information without advancing its cursor.
export function mergeWindow(previous: NativeRow[], incoming: NativeRow[]) {
  if (!incoming.length) return previous;
  const byPosition = new Map(previous.map((row) => [row.position, row]));
  for (const row of incoming) byPosition.set(row.position, row);
  return [...byPosition.values()].sort((a, b) => a.position - b.position).slice(-100);
}
export function visibleRows(rows: NativeRow[], target: string, search: string) {
  const query = search.trim().toLocaleLowerCase();
  return rows.filter((row) => {
    const id = row.payload.target_id;
    return (
      (!target || id === target) &&
      (!query ||
        [id, conversationName(id), messageSummary(row), verifiedGroupAuthor(row)].some((value) =>
          value?.toLocaleLowerCase().includes(query),
        ))
    );
  });
}
