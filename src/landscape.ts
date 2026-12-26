import * as core from './core';

/* Universal landscape controller:
 * 1) Tries native fullscreen + screen.orientation.lock (plus legacy prefixed APIs).
 * 2) Falls back to CSS 90-degree virtual landscape (body.force-landscape) for modified
 *    mobile browsers (MIUI/HyperOS, UC, Quark, QQ/WeChat WebView, iOS Safari) that ignore
 *    auto-rotate or reject orientation locks.
 */
interface LegacyScreen extends Screen {
  lockOrientation?: (orientation: string | string[]) => boolean;
  unlockOrientation?: () => boolean;
  mozLockOrientation?: (orientation: string | string[]) => boolean;
  msLockOrientation?: (orientation: string | string[]) => boolean;
}

interface LegacyElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
  mozRequestFullScreen?: () => Promise<void> | void;
  msRequestFullscreen?: () => Promise<void> | void;
}

interface LegacyDocument extends Document {
  webkitExitFullscreen?: () => Promise<void> | void;
  mozCancelFullScreen?: () => Promise<void> | void;
  msExitFullscreen?: () => Promise<void> | void;
  webkitFullscreenElement?: Element | null;
}

let wanted = core.store.get<boolean>('forceLandscape', false) === true;
let active = false;

export const isForceLandscape = () => active;

export function viewSize(): { w: number; h: number } {
  return active
    ? { w: window.innerHeight, h: window.innerWidth }
    : { w: window.innerWidth, h: window.innerHeight };
}

export function mapClientPoint(clientX: number, clientY: number): { x: number; y: number } {
  return active
    ? { x: clientY, y: window.innerWidth - clientX }
    : { x: clientX, y: clientY };
}

function applyClass() {
  const isPortrait = window.innerWidth < window.innerHeight;
  const next = wanted && isPortrait;
  if (next === active && document.body.classList.contains('force-landscape') === next) return false;
  active = next;
  document.body.classList.toggle('force-landscape', next);
  document.documentElement.classList.toggle('force-landscape', next);
  return true;
}

async function tryNativeFullscreenAndLock(): Promise<boolean> {
  const doc = document as LegacyDocument;
  const el = document.documentElement as LegacyElement;
  if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
    try {
      if (el.requestFullscreen) await el.requestFullscreen();
      else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen();
      else if (el.mozRequestFullScreen) await el.mozRequestFullScreen();
      else if (el.msRequestFullscreen) await el.msRequestFullscreen();
    } catch { /* modified WebViews commonly reject fullscreen */ }
  }
  const scr = screen as LegacyScreen;
  const orientation = scr.orientation as (ScreenOrientation & { lock?: (mode: string) => Promise<void> }) | undefined;
  try {
    if (orientation?.lock) {
      await orientation.lock('landscape');
      return true;
    }
  } catch { /* ignore unsupported or denied lock */ }
  try {
    if (scr.lockOrientation?.('landscape')) return true;
    if (scr.mozLockOrientation?.('landscape')) return true;
    if (scr.msLockOrientation?.('landscape')) return true;
  } catch { /* ignore legacy errors */ }
  return false;
}

function tryNativeUnlock() {
  const scr = screen as LegacyScreen;
  const orientation = scr.orientation as (ScreenOrientation & { unlock?: () => void }) | undefined;
  try { orientation?.unlock?.(); } catch { /* ignore */ }
  try { scr.unlockOrientation?.(); } catch { /* ignore */ }
  const doc = document as LegacyDocument;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) {
    try {
      if (doc.exitFullscreen) void doc.exitFullscreen();
      else if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen();
      else if (doc.mozCancelFullScreen) void doc.mozCancelFullScreen();
      else if (doc.msExitFullscreen) void doc.msExitFullscreen();
    } catch { /* ignore */ }
  }
}

export function isLandscapeWanted(): boolean {
  return wanted;
}

export async function setLandscapeMode(enable: boolean): Promise<boolean> {
  wanted = enable;
  core.store.set('forceLandscape', enable);
  if (!enable) {
    tryNativeUnlock();
    if (applyClass()) window.dispatchEvent(new Event('resize'));
    return false;
  }
  // Apply virtual landscape immediately if still portrait so the tap feels instant
  // even on browsers where requestFullscreen hangs or silently rejects.
  applyClass();
  window.dispatchEvent(new Event('resize'));
  await tryNativeFullscreenAndLock();
  // Re-sync after native orientation change completes (if supported)
  applyClass();
  window.dispatchEvent(new Event('resize'));
  window.setTimeout(() => {
    if (applyClass()) window.dispatchEvent(new Event('resize'));
  }, 220);
  return wanted;
}

export function toggleLandscapeMode(): Promise<boolean> {
  return setLandscapeMode(!wanted);
}

export function syncLandscape() {
  if (applyClass()) window.dispatchEvent(new Event('resize'));
}

export function mountLandscape(signal: AbortSignal, onChange?: (enabled: boolean) => void) {
  const notify = () => {
    applyClass();
    onChange?.(wanted);
  };
  notify();
  window.addEventListener('resize', () => {
    if (applyClass()) onChange?.(wanted);
  }, { signal });
  window.addEventListener('orientationchange', () => {
    window.setTimeout(() => {
      applyClass();
      onChange?.(wanted);
      window.dispatchEvent(new Event('resize'));
    }, 120);
  }, { signal });
  document.addEventListener('fullscreenchange', () => {
    if (applyClass()) onChange?.(wanted);
  }, { signal });
  return {
    toggle: async () => {
      const next = await toggleLandscapeMode();
      onChange?.(next);
      return next;
    },
    isWanted: () => wanted,
    isActive: () => active,
  };
}
