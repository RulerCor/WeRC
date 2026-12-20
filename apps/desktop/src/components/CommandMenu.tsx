import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { findCommands, pageItem, type Navigate } from '../lib/workspace';
import { Dialog } from './Dialog';

export function CommandMenu({
  navigate,
  close,
  hasAccounts,
}: {
  navigate: Navigate;
  close: () => void;
  hasAccounts: boolean;
}) {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const results = findCommands(query, hasAccounts);
  const index = Math.min(cursor, results.length - 1);
  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
  }, [index, query]);
  return (
    <Dialog className="command-menu" titleId={id} onDismiss={close}>
      <div className="command-input">
        <Search size={22} aria-hidden="true" />
        <label className="sr-only" id={id} htmlFor={id + '-input'}>
          查找功能
        </label>
        <input
          id={id + '-input'}
          data-initial-focus
          role="combobox"
          aria-expanded="true"
          aria-controls={id + '-list'}
          aria-autocomplete="list"
          aria-activedescendant={index < 0 ? undefined : id + '-' + index}
          value={query}
          placeholder="查找页面或功能"
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229 || !results.length) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setCursor((index + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
            } else if (e.key === 'Enter' && !e.repeat) {
              e.preventDefault();
              navigate(results[index]);
            }
          }}
        />
        <button type="button" className="icon-button" aria-label="关闭查找" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div ref={list} className="command-list" id={id + '-list'} role="listbox" aria-label="功能列表">
        {results.map((item, i) => {
          const { icon: Icon, label } = pageItem(item.page);
          return (
            <button
              key={item.page + '/' + item.view}
              type="button"
              role="option"
              tabIndex={-1}
              id={id + '-' + i}
              aria-selected={index === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => navigate(item)}
            >
              <Icon size={19} />
              <strong>{item.label}</strong>
              {item.view && <span>{label}</span>}
              <ArrowUpRight size={17} />
            </button>
          );
        })}
      </div>
      {!results.length && <p role="status">没有匹配的功能。换个关键词试试。</p>}
    </Dialog>
  );
}
