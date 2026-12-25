import type {
  ProposalCategory,
  ProposalComment,
  ProposalDetailResponse,
  ProposalItem,
  ProposalsResponse,
  ProposalVoteResponse,
} from './account-contract';
import * as core from './core';
import * as translations from './i18n';

const t = translations.t;
const el = core.createEl;

const CATEGORIES: readonly ProposalCategory[] = ['gameplay', 'map', 'weapon', 'ui', 'other'];

function fmtDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface ProposalsController {
  load(): Promise<void>;
  render(): void;
  toggleComposer(): void;
}

export function mountProposals(
  listEl: HTMLElement,
  statusEl: HTMLElement,
  composeEl: HTMLElement,
  isSignedIn: () => boolean,
): ProposalsController {
  let items: ProposalItem[] = [];
  let loaded = false;
  let loading = false;
  let filterCat: ProposalCategory | 'all' = 'all';
  let openDetailId: string | null = null;
  const commentsCache = new Map<string, ProposalComment[]>();

  function setStatus(msg: string, isErr = false) {
    statusEl.textContent = msg;
    statusEl.dataset.state = isErr ? 'error' : 'info';
    statusEl.hidden = !msg;
  }

  async function load(): Promise<void> {
    if (loading) return;
    loading = true;
    setStatus(t('prop_loading'));
    try {
      const res = await fetch('./api/proposals', { cache: 'no-store' });
      if (!res.ok) throw new Error('http ' + res.status);
      const data = await res.json() as ProposalsResponse;
      items = Array.isArray(data.items) ? data.items : [];
      loaded = true;
      setStatus(items.length ? '' : t('prop_empty'));
    } catch {
      setStatus(t('prop_load_err'), true);
    } finally {
      loading = false;
      render();
    }
  }

  async function loadComments(id: string): Promise<void> {
    try {
      const res = await fetch(`./api/proposals/${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json() as ProposalDetailResponse;
      commentsCache.set(id, data.comments || []);
      render();
    } catch {
      // ignore transient error
    }
  }

  async function castVote(item: ProposalItem, next: -1 | 1): Promise<void> {
    if (!isSignedIn()) {
      setStatus(t('prop_login_req'), true);
      return;
    }
    const target: -1 | 0 | 1 = item.myVote === next ? 0 : next;
    try {
      const res = await fetch(`./api/proposals/${encodeURIComponent(item.id)}/vote`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ vote: target }),
      });
      if (!res.ok) {
        setStatus(t(res.status === 401 ? 'prop_login_req' : 'prop_action_err'), true);
        return;
      }
      const data = await res.json() as ProposalVoteResponse;
      item.upvotes = data.upvotes;
      item.downvotes = data.downvotes;
      item.myVote = data.myVote;
      setStatus('');
      render();
    } catch {
      setStatus(t('prop_action_err'), true);
    }
  }

  async function submitProposal(cat: ProposalCategory, title: string, body: string): Promise<boolean> {
    if (!isSignedIn()) {
      setStatus(t('prop_login_req'), true);
      return false;
    }
    try {
      const res = await fetch('./api/proposals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: cat, title, body }),
      });
      if (!res.ok) {
        setStatus(t(res.status === 401 ? 'prop_login_req' : 'prop_submit_err'), true);
        return false;
      }
      const data = await res.json() as { proposal: ProposalItem };
      items.unshift(data.proposal);
      composeEl.hidden = true;
      setStatus(t('prop_submitted'));
      render();
      return true;
    } catch {
      setStatus(t('prop_submit_err'), true);
      return false;
    }
  }

  async function submitComment(item: ProposalItem, body: string): Promise<boolean> {
    if (!isSignedIn()) {
      setStatus(t('prop_login_req'), true);
      return false;
    }
    try {
      const res = await fetch(`./api/proposals/${encodeURIComponent(item.id)}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      if (!res.ok) {
        setStatus(t(res.status === 401 ? 'prop_login_req' : 'prop_action_err'), true);
        return false;
      }
      const data = await res.json() as { comment: ProposalComment };
      const list = commentsCache.get(item.id) || [];
      list.push(data.comment);
      commentsCache.set(item.id, list);
      item.commentCount++;
      setStatus('');
      render();
      return true;
    } catch {
      setStatus(t('prop_action_err'), true);
      return false;
    }
  }

  function renderComposer() {
    composeEl.replaceChildren();
    if (!isSignedIn()) {
      composeEl.append(el('p', t('prop_login_req'), 'prop-hint'));
      return;
    }
    const form = el('div', null, 'prop-form');
    const catSelect = document.createElement('select');
    catSelect.className = 'prop-select';
    for (const c of CATEGORIES) {
      const opt = document.createElement('option');
      opt.value = c;
      opt.textContent = t('prop_cat_' + c);
      catSelect.append(opt);
    }
    const titleInput = document.createElement('input');
    titleInput.type = 'text';
    titleInput.maxLength = 80;
    titleInput.placeholder = t('prop_title_ph');
    const bodyInput = document.createElement('textarea');
    bodyInput.rows = 3;
    bodyInput.maxLength = 1200;
    bodyInput.placeholder = t('prop_body_ph');
    const submitBtn = el('button', t('prop_submit'), 'primary');
    submitBtn.type = 'button';
    submitBtn.addEventListener('click', () => {
      const title = titleInput.value.trim();
      const body = bodyInput.value.trim();
      if (title.length < 3 || body.length < 6) {
        setStatus(t('prop_short_err'), true);
        return;
      }
      submitBtn.disabled = true;
      void submitProposal(catSelect.value as ProposalCategory, title, body).then(ok => {
        submitBtn.disabled = false;
        if (ok) { titleInput.value = ''; bodyInput.value = ''; }
      });
    });
    form.append(catSelect, titleInput, bodyInput, submitBtn);
    composeEl.append(form);
  }

  function toggleComposer() {
    composeEl.hidden = !composeEl.hidden;
    if (!composeEl.hidden) renderComposer();
  }

  function render() {
    const filterRow = el('div', null, 'prop-filters');
    for (const c of ['all' as const, ...CATEGORIES]) {
      const btn = el('button', t('prop_cat_' + c), 'flat prop-filter-btn');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(filterCat === c));
      btn.addEventListener('click', () => { filterCat = c; render(); });
      filterRow.append(btn);
    }

    const visible = filterCat === 'all' ? items : items.filter(i => i.category === filterCat);
    const cards: HTMLElement[] = [filterRow];
    if (!loaded && loading) {
      listEl.replaceChildren(...cards);
      return;
    }
    if (!visible.length) {
      cards.push(el('p', t('prop_empty'), 'prop-hint'));
      listEl.replaceChildren(...cards);
      return;
    }

    for (const item of visible) {
      const card = el('article', null, 'prop-card');
      const meta = el('div', null, 'prop-meta');
      meta.append(
        el('span', item.code, 'prop-code'),
        el('span', t('prop_cat_' + item.category), 'prop-badge'),
        el('span', `${item.authorName} · ${fmtDate(item.createdAt)}`, 'prop-author'),
      );
      const title = el('h3', item.title, 'prop-title');
      const body = el('p', item.body, 'prop-body');

      const actions = el('div', null, 'prop-actions');
      const upBtn = el('button', `${t('prop_up')} ${item.upvotes}`, 'flat prop-vote');
      upBtn.type = 'button';
      upBtn.dataset.active = String(item.myVote === 1);
      upBtn.addEventListener('click', () => { void castVote(item, 1); });

      const downBtn = el('button', `${t('prop_down')} ${item.downvotes}`, 'flat prop-vote');
      downBtn.type = 'button';
      downBtn.dataset.active = String(item.myVote === -1);
      downBtn.addEventListener('click', () => { void castVote(item, -1); });

      const cmtBtn = el('button', `${t('prop_comments')} ${item.commentCount}`, 'flat prop-vote');
      cmtBtn.type = 'button';
      cmtBtn.dataset.active = String(openDetailId === item.id);
      cmtBtn.addEventListener('click', () => {
        if (openDetailId === item.id) {
          openDetailId = null;
          render();
        } else {
          openDetailId = item.id;
          render();
          void loadComments(item.id);
        }
      });

      actions.append(upBtn, downBtn, cmtBtn);
      card.append(meta, title, body, actions);

      if (openDetailId === item.id) {
        const drawer = el('div', null, 'prop-comments');
        const cmts = commentsCache.get(item.id) || [];
        if (!cmts.length) {
          drawer.append(el('p', t('prop_no_comments'), 'prop-hint'));
        } else {
          for (const c of cmts) {
            const row = el('div', null, 'prop-comment-row');
            row.append(
              el('strong', `${c.authorName} · ${fmtDate(c.createdAt)}`),
              el('p', c.body),
            );
            drawer.append(row);
          }
        }
        if (isSignedIn()) {
          const replyBox = el('div', null, 'prop-reply');
          const input = document.createElement('input');
          input.type = 'text';
          input.maxLength = 600;
          input.placeholder = t('prop_reply_ph');
          const sendBtn = el('button', t('prop_send'), 'secondary');
          sendBtn.type = 'button';
          sendBtn.addEventListener('click', () => {
            const txt = input.value.trim();
            if (txt.length < 2) return;
            sendBtn.disabled = true;
            void submitComment(item, txt).then(ok => {
              sendBtn.disabled = false;
              if (ok) input.value = '';
            });
          });
          replyBox.append(input, sendBtn);
          drawer.append(replyBox);
        }
        card.append(drawer);
      }

      cards.push(card);
    }

    listEl.replaceChildren(...cards);
  }

  return { load, render, toggleComposer };
}
