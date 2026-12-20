import { describe, expect, it } from 'vitest';
import { changePage, findCommands, initialTrail, pageItem } from './workspace';

describe('workspace navigation', () => {
  it('does not create entries past the ends of the trail', () => {
    expect(changePage(initialTrail, 'back')).toBe(initialTrail);
    expect(changePage(initialTrail, 'forward')).toBe(initialTrail);
  });

  it('returns to mounted pages without repeating recipient transfers', () => {
    const queue = changePage(initialTrail, {
      page: 'outbox',
      view: 'compose',
      recipient: { accountId: 'account', targetId: 'friend' },
    });
    const settings = changePage(queue, { page: 'settings', view: 'privacy' });
    const returned = changePage(settings, 'back');
    expect(returned.route.destination).toEqual({ page: 'outbox' });
    expect(returned.visited).toEqual(['history', 'outbox', 'settings']);
    expect(changePage(returned, 'forward').route.destination.page).toBe('settings');
    expect(changePage(returned, { page: 'connect' }).next).toEqual([]);
  });

  it('handles a shortcut on the current page without pushing duplicate pages', () => {
    const next = changePage(initialTrail, { page: 'history', view: 'imported_snapshot' });
    expect(next.previous).toEqual([]);
    expect(next.route.serial).toBeGreaterThan(initialTrail.route.serial);
    expect(next.route.destination.view).toBe('imported_snapshot');
  });

  it('limits page history and keeps a single instance of each page', () => {
    let trail = initialTrail;
    for (let i = 0; i < 100; i++) trail = changePage(trail, { page: i % 2 ? 'history' : 'audio' });
    expect(trail.previous).toHaveLength(40);
    expect(trail.visited).toEqual(['history', 'audio']);
  });

  it('searches localized labels, page names and multiple case-insensitive terms', () => {
    expect(findCommands('   mCp  HTTP ', false)[0].page).toBe('api');
    expect(findCommands('设置 升级', false)[0].view).toBe('about');
    expect(findCommands('任务  回执', true)[0].view).toBe('tasks');
    expect(findCommands('资料库 模板', true)[0].view).toBe('records');
    expect(findCommands('不存在的功能', true)).toEqual([]);
    expect(pageItem('history').label).toBe('会话');
  });

  it('hides unconfigured account shortcuts, preserving the connection entry', () => {
    expect(findCommands('实时新消息', false)).toHaveLength(0);
    expect(findCommands('连接', false)[0].page).toBe('connect');
    expect(findCommands('实时新消息', true)[0].view).toBe('native');
  });
});
