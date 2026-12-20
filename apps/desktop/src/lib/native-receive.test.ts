import { describe, expect, it } from 'vitest';
import {
  isSelf,
  mergeWindow,
  messageSummary,
  verifiedGroupAuthor,
  verifiedMention,
  visibleRows,
  type NativeRow,
} from './native-receive';

function sample(position: number, target = 'sample@chatroom'): NativeRow {
  return {
    position,
    payload: {
      id: String(position),
      sender_id: 'me',
      target_id: target,
      observed_at: '2026-01-01T00:00:00Z',
      route: { sender: 'me', receiver: 'me', conversation: target },
      message: { native_message_id: '18446744073709551615', text: 'Alice: @我 记录 ' + position },
    },
  };
}

describe('native timeline', () => {
  it('requires group author evidence even for a route that looks like an echo', () => {
    const row = sample(1);
    expect(verifiedGroupAuthor(row)).toBeNull();
    expect(isSelf(row)).toBe(false);
    row.author = { id: 'me', source: 'unknown' };
    expect(verifiedGroupAuthor(row)).toBeNull();
    row.author.source = 'wechat_private_conversation';
    expect(isSelf(row)).toBe(false);
    row.author.source = 'wechat_message_database';
    expect(isSelf(row)).toBe(true);
  });

  it('only displays group mentions with matching database evidence', () => {
    const row = sample(2);
    expect(verifiedMention(row)).toBeNull();
    row.mentions = { member_ids: ['me'], all: true, source: 'unknown' };
    expect(verifiedMention(row)).toBeNull();
    row.mentions = { member_ids: ['me'], all: false, source: 'wechat_message_database' };
    expect(verifiedMention(row)).toBe('self');
    row.mentions.member_ids = ['another'];
    expect(verifiedMention(row)).toBeNull();
    row.mentions.all = true;
    expect(verifiedMention(row)).toBe('all');
    row.payload.target_id = 'filehelper';
    expect(verifiedMention(row)).toBeNull();
  });

  it('replaces a late author at the same position without replaying it', () => {
    const row = sample(9);
    const later = sample(9);
    later.author = { id: 'verified-user', source: 'wechat_message_database' };
    const merged = mergeWindow([row, sample(12)], [later, sample(10)]);
    expect(merged.map((item) => item.position)).toEqual([9, 10, 12]);
    expect(merged[0]).toBe(later);
    expect(verifiedGroupAuthor(row)).toBeNull();
    expect(mergeWindow(merged, [])).toBe(merged);
  });

  it('keeps only the most recent 100 distinct positions in display order', () => {
    const merged = mergeWindow(
      [sample(10)],
      Array.from({ length: 140 }, (_, i) => sample(140 - i)),
    );
    expect(merged).toHaveLength(100);
    expect(merged[0].position).toEqual(41);
    expect(merged.at(-1)?.position).toEqual(140);
  });

  it('filters by the selected conversation and verified author and never displays raw media metadata', () => {
    const file = sample(21, 'filehelper');
    const group = sample(22);
    group.author = { id: 'GroupMember', source: 'wechat_message_database' };
    const image = sample(23);
    image.payload.message.message_type = 3;
    expect(messageSummary(image)).toBe('图片');
    expect(visibleRows([file, group, image], '', 'groupmember')).toEqual([group]);
    expect(visibleRows([file, group, image], 'filehelper', ' 文件传输助手 ')).toEqual([file]);
    expect(visibleRows([file, group, image], '', '记录')).toEqual([file, group]);
  });
});
