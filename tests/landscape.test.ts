import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isForceLandscape,
  isLandscapeWanted,
  mapClientPoint,
  mountLandscape,
  setLandscapeMode,
  syncLandscape,
  viewSize,
} from '../src/landscape';

function stubViewport(w: number, h: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
}

describe('virtual landscape fallback', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.className = '';
    document.documentElement.className = '';
    stubViewport(400, 800);
    document.documentElement.requestFullscreen = vi.fn(async () => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('swaps view size and pointer mapping only while portrait force-landscape is active', async () => {
    expect(viewSize()).toEqual({ w: 400, h: 800 });
    expect(mapClientPoint(10, 20)).toEqual({ x: 10, y: 20 });
    expect(isForceLandscape()).toBe(false);

    expect(await setLandscapeMode(true)).toBe(true);
    expect(isLandscapeWanted()).toBe(true);
    expect(isForceLandscape()).toBe(true);
    expect(document.body.classList.contains('force-landscape')).toBe(true);
    expect(viewSize()).toEqual({ w: 800, h: 400 });
    expect(mapClientPoint(10, 20)).toEqual({ x: 20, y: 390 });

    stubViewport(900, 500);
    syncLandscape();
    expect(isForceLandscape()).toBe(false);
    expect(viewSize()).toEqual({ w: 900, h: 500 });

    stubViewport(400, 800);
    expect(await setLandscapeMode(false)).toBe(false);
    expect(isLandscapeWanted()).toBe(false);
    expect(isForceLandscape()).toBe(false);
    expect(document.body.classList.contains('force-landscape')).toBe(false);
  });

  it('mounts listeners and falls back through prefixed fullscreen and orientation lock', async () => {
    vi.useFakeTimers();
    Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
    const webkitRequestFullscreen = vi.fn(async () => undefined);
    (document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> })
      .webkitRequestFullscreen = webkitRequestFullscreen;
    Object.defineProperty(screen, 'orientation', {
      configurable: true,
      value: { lock: vi.fn(async () => { throw new Error('denied'); }), unlock: vi.fn() },
    });
    (screen as Screen & { lockOrientation?: (o: string) => boolean }).lockOrientation = vi.fn(() => true);

    const onChange = vi.fn();
    const ac = new AbortController();
    const ctrl = mountLandscape(ac.signal, onChange);
    expect(ctrl.isWanted()).toBe(false);
    expect(onChange).toHaveBeenCalled();

    await ctrl.toggle();
    expect(ctrl.isWanted()).toBe(true);
    expect(webkitRequestFullscreen).toHaveBeenCalled();
    expect((screen as Screen & { lockOrientation?: (o: string) => boolean }).lockOrientation).toHaveBeenCalledWith('landscape');

    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('orientationchange'));
    document.dispatchEvent(new Event('fullscreenchange'));
    await vi.advanceTimersByTimeAsync(250);
    ac.abort();
  });

  it('uses moz/ms prefixes and exits native fullscreen when disabling', async () => {
    Object.defineProperty(document.documentElement, 'requestFullscreen', { configurable: true, value: undefined });
    Object.defineProperty(document.documentElement, 'webkitRequestFullscreen', { configurable: true, value: undefined });
    Object.defineProperty(document.documentElement, 'mozRequestFullScreen', { configurable: true, value: undefined });
    const msRequestFullscreen = vi.fn(async () => undefined);
    (document.documentElement as HTMLElement & { msRequestFullscreen?: () => Promise<void> })
      .msRequestFullscreen = msRequestFullscreen;
    Object.defineProperty(screen, 'orientation', { configurable: true, value: undefined });
    const scr = screen as Screen & {
      lockOrientation?: (o: string) => boolean;
      mozLockOrientation?: (o: string) => boolean;
      msLockOrientation?: (o: string) => boolean;
    };
    scr.lockOrientation = vi.fn(() => false);
    scr.mozLockOrientation = vi.fn(() => false);
    scr.msLockOrientation = vi.fn(() => true);

    expect(await setLandscapeMode(true)).toBe(true);
    expect(msRequestFullscreen).toHaveBeenCalled();
    expect(scr.msLockOrientation).toHaveBeenCalledWith('landscape');

    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
    Object.defineProperty(document, 'webkitFullscreenElement', {
      configurable: true,
      value: document.documentElement,
    });
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: undefined });
    const webkitExitFullscreen = vi.fn(async () => undefined);
    (document as Document & { webkitExitFullscreen?: () => Promise<void> }).webkitExitFullscreen = webkitExitFullscreen;
    expect(await setLandscapeMode(false)).toBe(false);
    expect(webkitExitFullscreen).toHaveBeenCalled();
    Object.defineProperty(document, 'webkitFullscreenElement', { configurable: true, value: null });
  });
});
