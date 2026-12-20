import { describe, expect, it } from 'vitest';
import { editSegment, entryError, inLibrary, parseTags, type Entry, type LibraryItem } from './library';
import { audioFileError, usableVoice } from './audio';

describe('local library', () => {
  const entry: Entry = { title: '展览', text: '下午开会', tags: ['日程'], source: '邮件' };
  it('keeps tag separators editable and cleans duplicates on save', () => {
    expect(parseTags(' 日程， ,展览,  日程，')).toEqual(['日程', '展览']);
  });
  it('searches across title, tags, body and source without changing the entries', () => {
    const item: LibraryItem = { entry, header: { account_id: 'one', kind: 'note', revision: 1, id: '1' } };
    expect(inLibrary([item], '邮件  日程 下午')).toEqual([item]);
    expect(inLibrary([item], '其他')).toEqual([]);
  });
  it('checks byte limits for multilingual titles and tags', () => {
    expect(entryError(entry)).toBe('');
    expect(entryError({ ...entry, title: '中'.repeat(171) })).toContain('512');
    expect(entryError({ ...entry, tags: ['中'.repeat(43)] })).toContain('128');
    expect(entryError({ ...entry, source: 'a'.repeat(4097) })).toContain('4096');
  });
  it('updates the transcript and plain text together while keeping time codes', () => {
    const original: Entry = {
      ...entry,
      text: 'a\nb',
      transcript: {
        text: 'a\nb',
        model: 'tiny',
        language: 'zh',
        segments: [
          { from_ms: 0, until_ms: 500, text: 'a' },
          { from_ms: 500, until_ms: 900, text: 'b' },
        ],
      },
    };
    const updated = editSegment(original, 1, '校对');
    expect(updated.text).toBe('a\n校对');
    expect(updated.transcript?.text).toBe(updated.text);
    expect(updated.transcript?.segments[1]).toEqual({ from_ms: 500, until_ms: 900, text: '校对' });
    expect(original.transcript?.segments[1].text).toBe('b');
  });
});

describe('local audio', () => {
  it('rejects empty, truncated and oversized files before sending data to the core', () => {
    const check = (size: number) => audioFileError({ name: 'sample.wav', size });
    expect(check(0)).toContain('为空');
    expect(check(43)).toContain('不完整');
    expect(check(8 * 1024 * 1024)).toBe('');
    expect(check(8 * 1024 * 1024 + 1)).toContain('8 MiB');
  });
  it('distinguishes local audio from valid 20 millisecond voice packets', () => {
    const audio = {
      sample_rate: 16000,
      frames: 960000,
      channels: 1,
      bits_per_sample: 16,
      duration_ms: 60000,
      format: 'wav',
      peak: 0,
      rms: 0,
    };
    expect(usableVoice(audio)).toBe(true);
    expect(usableVoice({ ...audio, frames: 960320 })).toBe(false);
    expect(usableVoice({ ...audio, frames: 319 })).toBe(false);
    expect(usableVoice({ ...audio, channels: 2 })).toBe(false);
    expect(usableVoice({ ...audio, bits_per_sample: 24 })).toBe(false);
  });
});
