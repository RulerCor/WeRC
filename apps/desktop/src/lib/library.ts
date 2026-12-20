export const categories = {
  favorite: '本地收藏',
  note: '笔记与记录',
  article: '文章资料',
  template: '文本模板',
  transcript: '语音转写稿',
  report: '已保存报告',
};
export type Category = keyof typeof categories;
export type Entry = {
  title: string;
  text: string;
  tags: string[];
  source: string | null;
  transcript?: {
    model: string;
    language: string;
    text: string;
    segments: { from_ms: number; until_ms: number; text: string }[];
  } | null;
};
export type LibraryItem = {
  header: { id: string; revision: number; kind: Category; account_id: string };
  entry: Entry;
};
export type LibraryPage = { data: LibraryItem[]; next_cursor: number | null };

export function parseTags(tags: string) {
  return [
    ...new Set(
      tags
        .split(/[,，]/)
        .map((t) => t.trim())
        .filter(Boolean),
    ),
  ];
}

export function entryError(entry: Entry): string {
  const encoder = new TextEncoder();
  const bytes = (text: string) => encoder.encode(text).byteLength;
  if (!entry.title.trim()) return '请填写标题。';
  if (bytes(entry.title) > 512) return '标题最多 512 字节，请缩短标题。';
  if (bytes(entry.text) > 2 * 1024 * 1024) return '正文最多 2 MiB，请拆分保存。';
  if (entry.tags.length > 32 || entry.tags.some((tag) => bytes(tag) > 128)) {
    return '最多 32 个标签，每个标签最多 128 字节。';
  }
  if (entry.source && bytes(entry.source) > 4096) return '来源说明最多 4096 字节。';
  if (entry.transcript?.segments.some((s) => bytes(s.text) > 16384)) return '每段字幕最多 16 KiB。';
  return '';
}

export function editSegment(entry: Entry, index: number, value: string): Entry {
  if (!entry.transcript) return entry;
  const segments = entry.transcript.segments.map((s, i) => (i === index ? { ...s, text: value } : s));
  const text = segments.map((s) => s.text).join('\n');
  return { ...entry, text, transcript: { ...entry.transcript, segments, text } };
}

export function inLibrary(items: LibraryItem[], filter: string) {
  const terms = filter.trim().toLocaleLowerCase().split(/\s+/);
  if (!terms[0]) return items;
  return items.filter(({ entry: e }) => {
    const content = [e.title, ...e.tags, e.source, e.text].join('\n').toLocaleLowerCase();
    return terms.every((term) => content.includes(term));
  });
}

export const recordsChanged = 'werc:records-changed';
export function notifyRecordsChanged(accountId: string, category: Category) {
  window.dispatchEvent(new CustomEvent(recordsChanged, { detail: { accountId, category } }));
}
