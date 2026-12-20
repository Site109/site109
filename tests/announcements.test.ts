// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountAnnouncements } from '../src/announcements';
import * as core from '../src/core';

describe('announcements controller', () => {
  beforeEach(() => {
    localStorage.clear();
    core.settings.lang = 'en';
    document.body.innerHTML = '<div id="list"></div><p id="status" hidden></p>';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads, tracks unread state, auto-opens pinned/urgent once, and renders bilingual items', async () => {
    const listEl = document.getElementById('list')!;
    const statusEl = document.getElementById('status')!;
    const onChange = vi.fn();
    const ctrl = mountAnnouncements(listEl, statusEl, onChange);

    // Empty before load
    ctrl.render();
    expect(statusEl.hidden).toBe(false);
    expect(ctrl.shouldAutoOpen()).toBe(false);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({
        serverTime: Date.now(),
        items: [
          {
            id: 'a1',
            level: 'urgent',
            pinned: true,
            title: { en: 'Alert EN', zh: '警报 ZH' },
            body: { en: 'Line 1\n\nLine 2', zh: '第一段\n\n第二段' },
            publishedAt: Date.parse('2026-12-20T00:00:00Z'),
            endsAt: null,
          },
          {
            id: 'a2',
            level: 'info',
            pinned: false,
            title: { en: 'Info EN', zh: '' },
            body: { en: 'Body EN', zh: '' },
            publishedAt: 0,
            endsAt: null,
          },
        ],
      }), { status: 200 }),
    );

    await ctrl.load();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(ctrl.unreadCount()).toBe(2);
    expect(ctrl.shouldAutoOpen()).toBe(true);
    expect(ctrl.shouldAutoOpen()).toBe(false);

    // Second non-forced load is skipped
    await ctrl.load();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    ctrl.render();
    expect(statusEl.hidden).toBe(true);
    expect(listEl.querySelectorAll('.ann-entry')).toHaveLength(2);
    expect(listEl.textContent).toContain('Alert EN');
    expect(listEl.querySelectorAll('p')).toHaveLength(3);

    core.settings.lang = 'zh';
    ctrl.render();
    expect(listEl.textContent).toContain('警报 ZH');
    expect(listEl.textContent).toContain('Info EN');

    ctrl.markAllRead();
    expect(ctrl.unreadCount()).toBe(0);
    expect(onChange).toHaveBeenCalledTimes(2);
    ctrl.render();
    expect(listEl.querySelectorAll('[data-unread="true"]')).toHaveLength(0);

    // Reloading reads persisted IDs
    const ctrl2 = mountAnnouncements(listEl, statusEl, vi.fn());
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({
        serverTime: Date.now(),
        items: [
          {
            id: 'a1',
            level: 'urgent',
            pinned: true,
            title: { en: 'Alert EN', zh: '警报 ZH' },
            body: { en: 'Body', zh: '正文' },
            publishedAt: 1000,
            endsAt: null,
          },
        ],
      }), { status: 200 }),
    );
    await ctrl2.load(true);
    expect(ctrl2.unreadCount()).toBe(0);
  });

  it('handles failed fetches silently and renders unavailable state', async () => {
    const listEl = document.getElementById('list')!;
    const statusEl = document.getElementById('status')!;
    const ctrl = mountAnnouncements(listEl, statusEl, vi.fn());

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('err', { status: 503 }));
    await ctrl.load();
    ctrl.render();
    expect(statusEl.hidden).toBe(false);
    expect(listEl.children).toHaveLength(0);
  });
});
