import type { AnnouncementItem, AnnouncementsResponse } from './account-contract';
import * as core from './core';
import * as translations from './i18n';

const READ_KEY = 'readAnnouncements';
const MAX_READ_IDS = 50;
const t = translations.t;
const node = core.createEl;

export interface AnnouncementsController {
  load(force?: boolean): Promise<void>;
  render(): void;
  unreadCount(): number;
  shouldAutoOpen(): boolean;
  markAllRead(): void;
}

function loadReadIds(): string[] {
  const saved: unknown = core.store.get(READ_KEY, []);
  if (!Array.isArray(saved)) return [];
  return saved.filter((id): id is string => typeof id === 'string' && id.length > 0).slice(-MAX_READ_IDS);
}

function saveReadIds(ids: Set<string>): void {
  const list = Array.from(ids).slice(-MAX_READ_IDS);
  core.store.set(READ_KEY, list);
}

function formatDate(ts: number): string {
  if (!Number.isFinite(ts) || ts <= 0) return '';
  try {
    const locale = core.settings.lang === 'zh' ? 'zh-CN' : 'en-US';
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

export function mountAnnouncements(
  listEl: HTMLElement,
  statusEl: HTMLElement,
  onChange: () => void,
): AnnouncementsController {
  let items: AnnouncementItem[] = [];
  let loaded = false;
  let loading = false;
  let failed = false;
  let autoOpened = false;
  const readIds = new Set<string>(loadReadIds());

  function setStatus(key: string | null) {
    if (!key) {
      statusEl.hidden = true;
      statusEl.textContent = '';
      return;
    }
    statusEl.hidden = false;
    statusEl.textContent = t(key);
  }

  function unreadCount(): number {
    return items.reduce((count, item) => count + (readIds.has(item.id) ? 0 : 1), 0);
  }

  function shouldAutoOpen(): boolean {
    if (autoOpened || !loaded) return false;
    const hit = items.some(item => !readIds.has(item.id) && (item.pinned || item.level === 'urgent'));
    if (hit) autoOpened = true;
    return hit;
  }

  function markAllRead(): void {
    let changed = false;
    for (const item of items) {
      if (!readIds.has(item.id)) {
        readIds.add(item.id);
        changed = true;
      }
    }
    if (changed) {
      saveReadIds(readIds);
      onChange();
    }
  }

  function render(): void {
    const lang = core.settings.lang === 'zh' ? 'zh' : 'en';
    if (loading && !items.length) {
      listEl.replaceChildren();
      setStatus('ann_loading');
      return;
    }
    if (failed && !items.length) {
      listEl.replaceChildren();
      setStatus('ann_unavailable');
      return;
    }
    if (!items.length) {
      listEl.replaceChildren();
      setStatus('ann_empty');
      return;
    }
    setStatus(null);
    listEl.replaceChildren(...items.map(item => {
      const article = node('article', undefined, 'ann-entry');
      article.dataset.level = item.level;
      if (item.pinned) article.dataset.pinned = 'true';
      if (!readIds.has(item.id)) article.dataset.unread = 'true';

      const head = node('div', undefined, 'ann-head');
      const badges = node('div', undefined, 'ann-badges');
      if (item.pinned) badges.append(node('span', t('ann_pinned'), 'ann-tag ann-tag-pinned'));
      badges.append(node('span', t('ann_level_' + item.level), 'ann-tag ann-tag-' + item.level));
      if (!readIds.has(item.id)) badges.append(node('span', t('ann_new'), 'ann-tag ann-tag-new'));
      head.append(badges, node('span', formatDate(item.publishedAt), 'ann-date'));

      const titleText = lang === 'zh' ? (item.title.zh || item.title.en) : (item.title.en || item.title.zh);
      const bodyText = lang === 'zh' ? (item.body.zh || item.body.en) : (item.body.en || item.body.zh);
      const title = node('h3', titleText, 'ann-title');

      const bodyWrap = node('div', undefined, 'ann-body');
      const paragraphs = bodyText.split(/\n{2,}/).map(p => p.trim()).filter(Boolean);
      for (const para of paragraphs) {
        bodyWrap.append(node('p', para));
      }

      article.append(head, title, bodyWrap);
      return article;
    }));
  }

  async function load(force = false): Promise<void> {
    if (loading || (loaded && !force)) return;
    loading = true;
    failed = false;
    try {
      const res = await fetch('/api/announcements', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) throw new Error('bad_status');
      const payload = (await res.json()) as Partial<AnnouncementsResponse>;
      if (!Array.isArray(payload.items)) throw new Error('bad_payload');
      items = payload.items.filter((item): item is AnnouncementItem =>
        Boolean(item && typeof item.id === 'string' && item.title && item.body),
      );
      loaded = true;
      onChange();
    } catch {
      failed = true;
    } finally {
      loading = false;
    }
  }

  return { load, render, unreadCount, shouldAutoOpen, markAllRead };
}
