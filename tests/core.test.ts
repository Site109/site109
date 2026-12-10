import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  angDiff,
  approach,
  applySettings,
  byId,
  chance,
  clamp,
  cloudSettingsSnapshot,
  createEl,
  dist,
  dist2,
  drawHazardStripes,
  easeIn,
  easeOut,
  fetchJson,
  fmt,
  fmtTime,
  lerp,
  pad,
  pick,
  pointSegDist,
  rand,
  randi,
  renderTabStrip,
  restoreSettings,
  saveSettings,
  seeded,
  segCircle,
  settings,
  smooth,
  store,
  turnTo,
} from '../src/core';

describe('core math & geometry', () => {
  it('handles clamp, lerp, approach, easing and angles accurately', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(15, 0, 10)).toBe(10);

    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(approach(0, 10, 4)).toBe(4);
    expect(approach(8, 10, 4)).toBe(10);
    expect(approach(10, 0, 3)).toBe(7);

    expect(easeOut(0)).toBe(0);
    expect(easeOut(1)).toBe(1);
    expect(easeIn(0.5)).toBe(0.125);
    expect(smooth(0)).toBe(0);
    expect(smooth(0.5)).toBe(0.5);
    expect(smooth(1)).toBe(1);

    expect(dist(0, 0, 3, 4)).toBe(5);
    expect(dist2(1, 2, 4, 6)).toBe(25);

    expect(angDiff(0, Math.PI)).toBeCloseTo(Math.PI, 6);
    expect(angDiff(Math.PI * 1.9, 0.2)).toBeCloseTo(Math.PI * 0.1 + 0.2, 5);
    expect(Math.abs(angDiff(-Math.PI, Math.PI))).toBeLessThan(1e-6);

    const rotated = turnTo(0, Math.PI, 0.5);
    expect(rotated).toBeCloseTo(0.5, 6);
    expect(turnTo(1.0, 1.1, 0.5)).toBeCloseTo(1.1, 6);
  });

  it('provides deterministic seeded PRNG and random utilities', () => {
    const a = seeded(109);
    const b = seeded(109);
    const seqA = Array.from({ length: 8 }, () => a());
    const seqB = Array.from({ length: 8 }, () => b());
    expect(seqA).toEqual(seqB);
    expect(seqA.every(v => v >= 0 && v < 1)).toBe(true);

    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(rand(10)).toBe(5);
    expect(rand(2, 6)).toBe(4);
    expect(randi(1, 3)).toBe(2);
    expect(pick(['x', 'y', 'z'])).toBe('y');
    expect(chance(0.6)).toBe(true);
    expect(chance(0.4)).toBe(false);
  });

  it('computes segment-to-circle intersection and point-to-segment distance', () => {
    expect(segCircle(-10, 0, 10, 0, 0, 2, 5)).toBeGreaterThanOrEqual(0);
    expect(segCircle(-10, 10, 10, 10, 0, 0, 5)).toBe(-1);
    expect(segCircle(0, 0, 0, 0, 1, 1, 2)).toBe(0);

    expect(pointSegDist(5, 3, 0, 0, 10, 0)).toBeCloseTo(3, 6);
    expect(pointSegDist(-3, 4, 0, 0, 10, 0)).toBeCloseTo(5, 6);
    expect(pointSegDist(5, 5, 2, 1, 2, 1)).toBeCloseTo(5, 6);
  });
});

describe('core store, settings, formatting & DOM helpers', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('persists, recovers from invalid JSON, and removes keys via store', () => {
    expect(store.get('missing', 42)).toBe(42);
    store.set('test_key', { ok: true, count: 3 });
    expect(store.get('test_key', null)).toEqual({ ok: true, count: 3 });

    localStorage.setItem('s109_corrupt', '{not-json');
    expect(store.get('corrupt', 'fallback')).toBe('fallback');

    store.remove('test_key');
    expect(store.get('test_key', 'gone')).toBe('gone');
  });

  it('persists settings and snapshots them cleanly', () => {
    applySettings('invalid');
    applySettings({
      master: 0.9,
      music: 0.2,
      sfx: 0.4,
      shake: 0.9,
      difficulty: 2,
      dmgNums: false,
      hints: true,
      rumble: false,
      cleanHud: true,
      lang: 'zh',
    });
    expect(settings.master).toBe(0.9);
    expect(settings.music).toBe(0.2);
    expect(settings.sfx).toBe(0.4);
    expect(settings.difficulty).toBe(2);
    expect(settings.lang).toBe('zh');
    expect(settings.cleanHud).toBe(true);
    expect(cloudSettingsSnapshot()).toEqual(settings);

    saveSettings();
    settings.master = 0.1;
    restoreSettings();
    expect(settings.master).toBe(0.9);
  });

  it('formats numbers, timestamps, pads, stripes, tabs and element queries', () => {
    expect(fmt(1234567)).toBe('1 234 567');
    expect(pad(4)).toBe('04');
    expect(pad(4, 3)).toBe('004');
    expect(fmtTime(125)).toBe('02:05');

    document.body.innerHTML = '<div id="box"><div id="tabs"></div><canvas id="cv"></canvas></div>';
    expect(byId('box').id).toBe('box');
    expect(() => byId('nope', 'test')).toThrow('Missing test nope');

    const el = createEl('span', 'hello', 'chip');
    expect(el.textContent).toBe('hello');
    expect(el.className).toBe('chip');

    const cv = byId<HTMLCanvasElement>('cv');
    const ctx = cv.getContext('2d')!;
    drawHazardStripes(ctx, 0, 0, 100, 12, '#14181c', '#e9a23b');
    expect(ctx.fillRect).toHaveBeenCalled();

    const selected = vi.fn();
    renderTabStrip(byId('tabs'), [['a', 'Alpha'], ['b', 'Beta']], 'b', selected);
    const buttons = byId('tabs').querySelectorAll('button');
    expect(buttons[0].getAttribute('aria-pressed')).toBe('false');
    expect(buttons[1].getAttribute('aria-pressed')).toBe('true');
    buttons[0].click();
    expect(selected).toHaveBeenCalledWith('a');
  });

  it('handles fetchJson success, non-JSON error responses, and network rejections', async () => {
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }))
      .mockResolvedValueOnce(new Response('oops', {
        status: 500,
        headers: { 'content-type': 'text/plain' },
      }))
      .mockRejectedValueOnce(new Error('offline')));

    expect(await fetchJson<{ ok: boolean }>('/ok', controller.signal)).toEqual({ ok: true });
    await expect(fetchJson<{ error?: string }>('/err', controller.signal, { method: 'POST', body: { a: 1 } }, 'fallback'))
      .rejects.toThrow('fallback');
    await expect(fetchJson<{ error?: string }>('/net', controller.signal, undefined, 'network_down'))
      .rejects.toThrow('offline');
  });
});
