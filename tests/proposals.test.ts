// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as core from '../src/core';
import { mountProposals } from '../src/proposals';

describe('proposals controller', () => {
  beforeEach(() => {
    core.settings.lang = 'en';
    document.body.innerHTML = '<div id="compose" hidden></div><p id="status" hidden></p><div id="list"></div>';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads proposals, filters by category, casts votes, expands comments, and publishes a proposal', async () => {
    const listEl = document.getElementById('list')!;
    const statusEl = document.getElementById('status')!;
    const composeEl = document.getElementById('compose')!;

    const sample = {
      id: 'p1',
      code: 'PROP-001',
      category: 'map' as const,
      status: 'open' as const,
      title: 'Add night optics',
      body: 'Optional thermal optics for highway defense.',
      authorName: 'AgentA',
      upvotes: 2,
      downvotes: 0,
      commentCount: 0,
      myVote: 0 as const,
      createdAt: Date.parse('2026-12-25T00:00:00Z'),
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method || 'GET';
      if (url.endsWith('/api/proposals') && method === 'GET') {
        return new Response(JSON.stringify({ serverTime: Date.now(), items: [sample] }), { status: 200 });
      }
      if (url.endsWith('/vote')) {
        return new Response(JSON.stringify({ upvotes: 3, downvotes: 0, myVote: 1 }), { status: 200 });
      }
      if (url.endsWith('/api/proposals/p1')) {
        return new Response(JSON.stringify({
          proposal: sample,
          comments: [{ id: 'c1', authorName: 'AgentB', body: 'Agreed!', createdAt: Date.now() }],
        }), { status: 200 });
      }
      if (url.endsWith('/comments')) {
        return new Response(JSON.stringify({
          comment: { id: 'c2', authorName: 'AgentA', body: 'Testing comment', createdAt: Date.now() },
        }), { status: 201 });
      }
      if (url.endsWith('/api/proposals') && method === 'POST') {
        return new Response(JSON.stringify({
          proposal: { ...sample, id: 'p2', code: 'PROP-002', title: 'More ammo crates' },
        }), { status: 201 });
      }
      return new Response('{}', { status: 404 });
    });

    const ctrl = mountProposals(listEl, statusEl, composeEl, () => true);
    await ctrl.load();
    expect(listEl.textContent).toContain('PROP-001');

    // Filter to weapon -> empty, back to all
    const filters = listEl.querySelectorAll<HTMLButtonElement>('.prop-filter-btn');
    filters[3].click();
    expect(listEl.textContent).toContain('No proposals yet');
    filters[0].click();

    // Upvote
    const voteBtns = listEl.querySelectorAll<HTMLButtonElement>('.prop-vote');
    voteBtns[0].click();
    await new Promise(r => setTimeout(r, 10));
    expect(listEl.textContent).toContain('Support 3');

    // Expand comments & reply
    listEl.querySelectorAll<HTMLButtonElement>('.prop-vote')[2].click();
    await new Promise(r => setTimeout(r, 10));
    expect(listEl.textContent).toContain('Agreed!');
    const replyInput = listEl.querySelector<HTMLInputElement>('.prop-reply input')!;
    replyInput.value = 'Testing comment';
    listEl.querySelector<HTMLButtonElement>('.prop-reply button')!.click();
    await new Promise(r => setTimeout(r, 10));
    expect(listEl.textContent).toContain('Testing comment');

    // Composer submit
    ctrl.toggleComposer();
    expect(composeEl.hidden).toBe(false);
    const titleInput = composeEl.querySelector<HTMLInputElement>('input')!;
    const bodyInput = composeEl.querySelector<HTMLTextAreaElement>('textarea')!;
    titleInput.value = 'More ammo crates';
    bodyInput.value = 'Add extra crates near Relay Bunker A.';
    composeEl.querySelector<HTMLButtonElement>('button.primary')!.click();
    await new Promise(r => setTimeout(r, 10));
    expect(listEl.textContent).toContain('PROP-002');
  });
});
