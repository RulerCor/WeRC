import { useEffect, useRef, useState } from 'react';
import { Dialog } from '../components/Dialog';
import { categories, editSegment, entryError, parseTags, type Entry, type Category } from '../lib/library';

export function RecordEditor({
  initial,
  category,
  busy,
  cancel,
  save,
}: {
  initial?: Entry;
  category: Category;
  busy: boolean;
  cancel: () => void;
  save: (entry: Entry) => void;
}) {
  const [entry, setEntry] = useState<Entry>(() => initial ?? { title: '', text: '', tags: [], source: null });
  const [tags, setTags] = useState(initial?.tags.join('，') ?? '');
  const [discard, setDiscard] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const title = useRef<HTMLInputElement>(null);
  const segments = entry.transcript?.segments;
  const start = page * 20;
  useEffect(() => {
    title.current?.focus();
  }, []);
  function update(value: Entry) {
    setEntry(value);
    setError('');
  }
  function leave() {
    if (
      (initial && entry === initial && tags === initial.tags.join('，')) ||
      (!initial && !entry.title && !entry.text && !entry.source && !tags)
    )
      cancel();
    else setDiscard(true);
  }

  return (
    <form
      className="record-editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        const value = { ...entry, title: entry.title.trim(), tags: parseTags(tags) };
        const problem = entryError(value);
        if (problem) setError(problem);
        else save(value);
      }}
    >
      <div className="split-title">
        <h3>{initial ? '编辑副本' : '新建资料'}</h3>
        <span className="field">{categories[category]} · 未保存</span>
      </div>
      <label>
        标题
        <input
          ref={title}
          required
          maxLength={512}
          value={entry.title}
          disabled={busy}
          onChange={(e) => update({ ...entry, title: e.target.value })}
        />
      </label>
      {segments ? (
        <fieldset>
          <legend>逐段校对字幕</legend>
          {segments.slice(start, start + 20).map((segment, i) => (
            <label key={start + i}>
              {(segment.from_ms / 1000).toFixed(2)} — {(segment.until_ms / 1000).toFixed(2)} 秒
              <textarea
                value={segment.text}
                disabled={busy}
                onChange={(e) => update(editSegment(entry, start + i, e.target.value))}
              />
            </label>
          ))}
          {segments.length > 20 && (
            <div className="actions">
              <button type="button" className="button" disabled={!page || busy} onClick={() => setPage(page - 1)}>
                上一页
              </button>
              <span>
                {page + 1} / {Math.ceil(segments.length / 20)}
              </span>
              <button
                type="button"
                className="button"
                disabled={start + 20 >= segments.length || busy}
                onClick={() => setPage(page + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </fieldset>
      ) : (
        <label>
          正文
          <textarea
            rows={8}
            value={entry.text}
            disabled={busy}
            onChange={(e) => update({ ...entry, text: e.target.value })}
          />
        </label>
      )}
      <label>
        标签
        <input
          placeholder="用逗号分隔"
          value={tags}
          disabled={busy}
          onChange={(e) => {
            setTags(e.target.value);
            setError('');
          }}
        />
      </label>
      <label>
        来源说明
        <input
          value={entry.source ?? ''}
          disabled={busy}
          onChange={(e) => update({ ...entry, source: e.target.value || null })}
        />
      </label>
      {error && (
        <p className="error-notice" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button className="button primary" disabled={busy || !entry.title.trim()}>
          {busy ? '保存中…' : '加密保存'}
        </button>
        <button type="button" className="button" disabled={busy} onClick={leave}>
          取消编辑
        </button>
      </div>
      {discard && (
        <Dialog titleId="discard-title" onDismiss={() => setDiscard(false)}>
          <h2 id="discard-title">放弃未保存的修改？</h2>
          <p>关闭后，这次编辑的内容将丢失。</p>
          <div className="actions">
            <button type="button" data-initial-focus className="button" onClick={() => setDiscard(false)}>
              继续编辑
            </button>
            <button type="button" className="button danger" onClick={cancel}>
              放弃修改
            </button>
          </div>
        </Dialog>
      )}
    </form>
  );
}
