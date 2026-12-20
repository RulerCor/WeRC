import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CommandMenu } from './components/CommandMenu';
import { RecordEditor } from './pages/RecordEditor';
import { SendReview } from './pages/SendReview';
import type { SendPreview } from './lib/outbox';
import { command } from './lib/desktop';
import { Audio } from './pages/Audio';
import type { Workbench } from './hooks/useWorkbench';

vi.mock('./lib/desktop', () => ({ desktopAvailable: true, command: vi.fn() }));

const preview: SendPreview = {
  status: {
    state: 'awaiting_approval',
    updated_at: 10,
    attempt_id: null,
    evidence: null,
    approval_expires_at: null,
    metadata: {
      id: 'sample',
      creator_id: 'desktop',
      account_id: 'one',
      context_digest: 'context',
      request_digest: 'request',
      created_at: 1,
      expires_at: 9999999999,
      connection_revision: 1,
    },
  },
  payload: {
    text: '<img src="example">',
    context: {
      sender_id: 'me',
      target_id: 'target',
      target_display_name: '会话名',
      target_verified: true,
      identity_verified: true,
      execution_mode: 'synthetic',
      epoch: '1',
    },
  },
};
function review(data: SendPreview) {
  return renderToStaticMarkup(<SendReview accountId="one" preview={data} close={vi.fn()} onStatus={vi.fn()} />);
}

describe('workspace safety and navigation', () => {
  it('renders a keyboard-searchable command list and hides account-only jumps', () => {
    const markup = renderToStaticMarkup(<CommandMenu navigate={vi.fn()} close={vi.fn()} hasAccounts={false} />);
    expect(markup).toContain('role="combobox"');
    expect(markup).toContain('aria-activedescendant=');
    expect(markup).toContain('role="listbox"');
    expect(markup).toContain('关于与更新');
    expect(markup).not.toContain('发布朋友圈');
  });

  it('starts a draft review unconfirmed and renders plain text safely', () => {
    const markup = review(preview);
    expect(markup).toContain('&lt;img');
    expect(markup).not.toContain('<img');
    expect(markup).toContain('会话名');
    expect(markup).not.toContain('checked=""');
    expect(markup).toMatch(/<button[^>]+disabled="">批准一次/);
    expect(command).not.toHaveBeenCalled();
  });

  it('considers the shorter recipient deadline and never offers approval for unknown submissions', () => {
    expect(review({ ...preview, schedule_before: 1 })).toContain('已过期，无法批准');
    const unknown = review({ ...preview, status: { ...preview.status, state: 'unknown' } });
    expect(unknown).toContain('核对任务状态');
    expect(unknown).not.toContain('批准一次');
    expect(unknown).not.toContain('type="checkbox"');
  });

  it('renders a bounded set of editable transcript segments without changing the source', () => {
    const segments = Array.from({ length: 75 }, (_, i) => ({ from_ms: i, until_ms: i + 1, text: '片段' + i }));
    const text = segments.map((s) => s.text).join('\n');
    const entry = {
      title: '字幕',
      text,
      tags: ['sample'],
      source: null,
      transcript: { text, model: 'tiny', language: 'zh', segments },
    };
    const markup = renderToStaticMarkup(
      <RecordEditor category="transcript" initial={entry} busy={false} save={vi.fn()} cancel={vi.fn()} />,
    );
    expect(markup.match(/<textarea/g)).toHaveLength(20);
    expect(markup).toContain('下一页');
    expect(markup).not.toContain('片段74');
    expect(entry.transcript.segments).toHaveLength(75);
  });

  it('does not preload audio, start transcription or show another account’s assets', () => {
    const asset = {
      id: 'local-track',
      account_id: 'one',
      sha256: 'sha',
      size: 100,
      created_at: '',
      expires_at: '',
      audio: {
        duration_ms: 1000,
        sample_rate: 16000,
        channels: 1,
        frames: 16000,
        bits_per_sample: 16,
        format: 'wav',
        peak: 0,
        rms: 0,
      },
    };
    const props: Workbench = {
      data: {
        status: { product: 'WeRC', version: '1', api_enabled: false, real_wechat_verified: false, stage: 'stable' },
        current_connection: {
          account_id: 'one',
          identity_verified: true,
          revision: '1',
          selection_required: false,
        },
        accounts: [{ id: 'one', label: '示例', state: 'ready', created_at: '' }],
        tokens: [],
        api_address: null,
        capabilities: [],
        bindings: [],
        key_statuses: [],
        file_assets: [],
        image_assets: [],
        operations: [],
        history_sources: [],
        audio_assets: [asset, { ...asset, id: 'private-track', account_id: 'two' }],
      },
      busy: false,
      loaded: true,
      error: '',
      completed: 0,
      setError: vi.fn(),
      refresh: vi.fn(),
      act: vi.fn(),
    };
    const markup = renderToStaticMarkup(<Audio {...props} />);
    expect(markup).toContain('local-track');
    expect(markup).not.toContain('private-track');
    expect(markup).not.toMatch(/<audio|autoplay|开始转写/);
    expect(command).not.toHaveBeenCalled();
    expect(props.act).not.toHaveBeenCalled();
  });
});
