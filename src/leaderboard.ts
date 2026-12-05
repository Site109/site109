import { DIFFICULTY_KEYS, GAME_MODES } from './account-contract';
import type {
  DifficultyKey,
  GameMode,
  LeaderboardEntry,
  LeaderboardResponse,
  LeaderboardSubmission,
  LeaderboardSubmitResponse,
} from './account-contract';
import * as core from './core';
import { t } from './i18n';

export interface LeaderboardController {
  setFilter(mode: GameMode, difficulty: DifficultyKey): void;
  load(): void;
  draw(): void;
  submit(submission: LeaderboardSubmission): Promise<LeaderboardSubmitResponse | null>;
}

export function mountLeaderboard(
  getUsername: () => string | null,
  signal: AbortSignal,
): LeaderboardController {
  function element<T extends HTMLElement>(id: string): T {
    const node = document.getElementById(id);
    if (!node) throw new Error('Missing leaderboard element ' + id);
    return node as T;
  }

  const modeTabs = element('lb-mode-tabs');
  const diffTabs = element('lb-diff-tabs');
  const refreshBtn = element<HTMLButtonElement>('lb-refresh');
  const summary = element('lb-me');
  const tableWrap = element('lb-table-wrap');
  const body = element('lb-body');
  const status = element('lb-status');

  const endpoint = new URL('./api/leaderboard', document.baseURI);
  let activeMode: GameMode = 'operation';
  let activeDiff: DifficultyKey = 'euclid';
  let loading = false;
  let lastData: Extract<LeaderboardResponse, { entries: LeaderboardEntry[] }> | null = null;
  let lastError: string | null = null;
  let fetchSeq = 0;

  function cell(text: string, className?: string): HTMLTableCellElement {
    const td = document.createElement('td');
    td.textContent = text;
    if (className) td.className = className;
    return td;
  }

  function renderTabs<K extends string>(
    container: HTMLElement,
    keys: readonly K[],
    active: K,
    labelFor: (key: K) => string,
    onSelect: (key: K) => void,
  ): void {
    const focused = container.contains(document.activeElement);
    container.replaceChildren(...keys.map(key => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = labelFor(key);
      btn.setAttribute('aria-pressed', String(key === active));
      btn.addEventListener('click', () => { onSelect(key); });
      return btn;
    }));
    if (focused) container.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  function render(): void {
    renderTabs(modeTabs, GAME_MODES, activeMode, m => t('lb_' + m), m => {
      if (activeMode !== m) { activeMode = m; void load(); }
    });
    renderTabs(diffTabs, DIFFICULTY_KEYS, activeDiff, d => t('diff_' + d), d => {
      if (activeDiff !== d) { activeDiff = d; void load(); }
    });
    refreshBtn.disabled = loading;

    if (loading && !lastData) {
      tableWrap.hidden = true;
      summary.hidden = true;
      status.hidden = false;
      status.textContent = t('lb_loading');
      return;
    }

    if (lastError) {
      tableWrap.hidden = true;
      summary.hidden = true;
      status.hidden = false;
      status.textContent = t(lastError);
      return;
    }

    if (!lastData) return;

    const user = getUsername();
    summary.hidden = false;
    summary.replaceChildren();
    if (lastData.me) {
      const label = document.createElement('span');
      label.textContent = t('lb_your_rank', { rank: lastData.me.rank, total: lastData.total });
      const stats = document.createElement('strong');
      stats.textContent = `${core.fmt(lastData.me.score)} · ${t('end_wave')} ${lastData.me.wave}`;
      summary.append(label, stats);
    } else if (user) {
      const label = document.createElement('span');
      label.textContent = t('lb_no_rank');
      summary.append(label);
    } else {
      const label = document.createElement('span');
      label.textContent = t('lb_guest_hint');
      summary.append(label);
    }

    if (!lastData.entries.length) {
      tableWrap.hidden = true;
      status.hidden = false;
      status.textContent = t('lb_empty');
      return;
    }

    status.hidden = true;
    tableWrap.hidden = false;
    body.replaceChildren(...lastData.entries.map(entry => {
      const tr = document.createElement('tr');
      if (entry.isSelf) tr.dataset.self = 'true';
      if (entry.rank <= 3) tr.dataset.top = String(entry.rank);
      tr.append(
        cell('#' + entry.rank, 'lb-rank'),
        cell(entry.username, 'lb-name'),
        cell(core.fmt(entry.score), 'lb-num'),
        cell(String(entry.wave), 'lb-num'),
        cell(String(entry.kills), 'lb-num'),
        cell(entry.accuracy + '%', 'lb-num'),
        cell(entry.intact + ' / 3', 'lb-num'),
        cell(core.fmtTime(entry.time), 'lb-num'),
      );
      return tr;
    }));
  }

  async function load(): Promise<void> {
    const seq = ++fetchSeq;
    loading = true;
    lastError = null;
    render();
    try {
      const url = new URL(endpoint);
      url.searchParams.set('mode', activeMode);
      url.searchParams.set('difficulty', activeDiff);
      const response = await fetch(url, { signal, cache: 'no-store' });
      if (signal.aborted || seq !== fetchSeq) return;
      if (!response.headers.get('Content-Type')?.includes('application/json')) {
        lastError = 'lb_unavailable';
        return;
      }
      const data = await response.json() as LeaderboardResponse;
      if (signal.aborted || seq !== fetchSeq) return;
      if ('error' in data) {
        lastError = 'lb_unavailable';
      } else {
        lastData = data;
      }
    } catch {
      if (!signal.aborted && seq === fetchSeq) lastError = 'lb_unavailable';
    } finally {
      if (!signal.aborted && seq === fetchSeq) {
        loading = false;
        render();
      }
    }
  }

  async function submit(submission: LeaderboardSubmission): Promise<LeaderboardSubmitResponse | null> {
    if (getUsername() === null) return null;
    try {
      const response = await fetch(endpoint, {
        signal, cache: 'no-store', method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(submission),
      });
      if (!response.headers.get('Content-Type')?.includes('application/json')) return null;
      return await response.json() as LeaderboardSubmitResponse;
    } catch {
      return null;
    }
  }

  refreshBtn.addEventListener('click', () => { void load(); }, { signal });

  return {
    setFilter(mode: GameMode, difficulty: DifficultyKey) {
      activeMode = mode;
      activeDiff = difficulty;
    },
    load() { void load(); },
    draw: render,
    submit,
  };
}
