import * as core from './core';
import type { Point } from './core';
import { haptics } from './haptics';
import { mapClientPoint, viewSize } from './landscape';
import type { RuntimeSession } from './session';

/* Keyboard, mouse, gamepad and touch unified into one per-frame snapshot */
export interface InputSnapshot {
  mx: number; my: number; aimX: number; aimY: number; crossX: number; crossY: number;
  fire: boolean; firePressed: boolean; grenade: boolean; dash: boolean; reload: boolean; interact: boolean;
  interactPressed: boolean; heal: boolean; ball: boolean; cola: boolean; sentry: boolean;
  weapon: number; weaponDelta: number; pause: boolean;
  orderNext?: boolean; orderRally?: boolean;
  padAim?: boolean; aiming?: boolean;
  grenadeAngle?: number; grenadeRange?: number;
  grenadePreview?: { angle: number | null; range: number };
  menuMove?: number; menuSelect?: boolean; menuBack?: boolean;
}

type PadButtons = Record<number, boolean>;
interface TouchStick extends Point { id: number; ox: number; oy: number }
export interface InputState {
  keys: Record<string, boolean>;
  pressed: Record<string, boolean>;
  mouse: Point & { ready: boolean; down: boolean; rdown: boolean; rpressed: boolean; lpressed: boolean };
  wheel: number;
  usingPad: boolean;
  touch: boolean;
  state: InputSnapshot | null;
  setupTouch(): void;
  resetTouch(): void;
  poll(px: number, py: number, screenToWorld: (x: number, y: number) => Point): InputSnapshot;
  endFrame(): void;
}

export function createInput(session: RuntimeSession, signal: AbortSignal): InputState {
  const I: InputState = {
    keys: {}, pressed: {}, mouse: { x: 0, y: 0, ready: false, down: false, rdown: false, rpressed: false, lpressed: false },
    wheel: 0, usingPad: false, touch: false, state: null,
    setupTouch, resetTouch, poll, endFrame,
  };
  const pad: { aimX: number; aimY: number; prev: PadButtons; trigger: boolean; menuStick?: number } = { aimX: 1, aimY: 0, prev: {}, trigger: false };
  const touch: { move: TouchStick | null; aim: TouchStick | null; buttons: Record<string, number>; firing: boolean } = {
    move: null, aim: null, buttons: {}, firing: false,
  };
  const wheel = { total: 0, at: 0, stepAt: 0 };
  const buttonTouch = new WeakMap<Element, number>();
  let interactionTouchId: number | null = null;
  let fragHold: { id: number; ox: number; oy: number; x: number; y: number; el: HTMLElement; cancelled?: boolean } | null = null;
  let pendingGrenade: { angle?: number; range: number } | null = null;
  const AIM_FIRE_START = 24;
  const AIM_FIRE_HOLD = 16;

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && ['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'Digit0', 'Numpad0'].includes(e.code)) {
      e.preventDefault();
      return;
    }
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (!I.keys[e.code]) I.pressed[e.code] = true;
    I.keys[e.code] = true;
    I.usingPad = false;
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown'].includes(e.code) && session.state === 'play') e.preventDefault();
  }, { signal });
  window.addEventListener('keyup', (e) => { I.keys[e.code] = false; }, { signal });
  window.addEventListener('blur', () => { I.keys = {}; I.mouse.down = false; I.mouse.rdown = false; resetTouch(); }, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { I.keys = {}; I.mouse.down = false; I.mouse.rdown = false; resetTouch(); } }, { signal });
  window.addEventListener('mousemove', (e) => { const pt = mapClientPoint(e.clientX, e.clientY); I.mouse.x = pt.x; I.mouse.y = pt.y; I.mouse.ready = true; I.usingPad = false; }, { signal });
  window.addEventListener('mousedown', (e) => {
    if (e.target instanceof Element && e.target.closest('.ui-layer button, .ui-layer input, .panel')) return;
    const pt = mapClientPoint(e.clientX, e.clientY);
    I.mouse.x = pt.x; I.mouse.y = pt.y; I.mouse.ready = true;
    if (e.button === 0) { I.mouse.down = true; I.mouse.lpressed = true; }
    if (e.button === 2) { I.mouse.rdown = true; I.mouse.rpressed = true; }
  }, { signal });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) I.mouse.down = false;
    if (e.button === 2) I.mouse.rdown = false;
  }, { signal });
  window.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
  // Block browser/trackpad pinch zoom while allowing normal wheel weapon cycling.
  window.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      return;
    }
    const now = performance.now();
    if (now - wheel.at > 250) wheel.total = 0;
    wheel.at = now;
    wheel.total += e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 800 : 1);
    if (Math.abs(wheel.total) < 50 || now - wheel.stepAt < 120) return;
    I.wheel += Math.sign(wheel.total);
    wheel.total = 0;
    wheel.stepAt = now;
  }, { passive: false, signal });
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    document.addEventListener(type, (e) => e.preventDefault(), { passive: false, signal });
  }
  const blockPinch = (e: TouchEvent) => {
    if (e.touches.length > 1 && !(e.target instanceof Element && e.target.closest('#touch'))) e.preventDefault();
  };
  document.addEventListener('touchstart', blockPinch, { passive: false, signal });
  document.addEventListener('touchmove', blockPinch, { passive: false, signal });

  /* Touch: left half moves (with dynamic follow), right half aims and fires, buttons on the right */
  function setupTouch() {
    const markTouch = () => {
      if (!I.touch) {
        I.touch = true;
        document.body.classList.add('touch');
      }
    };
    document.addEventListener('touchstart', markTouch, { passive: true, once: true, signal });
    const layer = document.getElementById('touch');
    if (!layer) return;
    const stickL = layer.querySelector<HTMLElement>('.stick-l'), stickR = layer.querySelector<HTMLElement>('.stick-r');
    if (!stickL || !stickR) return;
    const leftKnob = stickL.querySelector<HTMLElement>('.knob'), rightKnob = stickR.querySelector<HTMLElement>('.knob');
    if (!leftKnob || !rightKnob) return;
    const interactionEl = document.getElementById('interaction');

    function place(el: HTMLElement, t: TouchStick) {
      el.style.left = t.ox + 'px'; el.style.top = t.oy + 'px'; el.classList.add('on');
    }

    if (interactionEl) {
      interactionEl.addEventListener('touchstart', (e) => {
        markTouch();
        if (e.changedTouches.length) {
          interactionTouchId = e.changedTouches[0].identifier;
          touch.buttons.use = 2;
          interactionEl.classList.add('down');
        }
        e.preventDefault();
      }, { passive: false, signal });
    }

    layer.addEventListener('touchstart', (e) => {
      markTouch();
      for (const tc of e.changedTouches) {
        const b = tc.target instanceof Element && tc.target.closest<HTMLElement>('[data-tb]');
        const pt = mapClientPoint(tc.clientX, tc.clientY);
        if (b && b.dataset.tb) {
          if (b.dataset.tb === 'frag') {
            if (!b.hasAttribute('data-empty') && !fragHold) {
              fragHold = { id: tc.identifier, ox: pt.x, oy: pt.y, x: pt.x, y: pt.y, el: b };
              b.classList.add('down');
            }
            continue;
          }
          touch.buttons[b.dataset.tb] = 2;
          b.classList.add('down');
          buttonTouch.set(b, tc.identifier);
          haptics.pulse(0, 0.2, 22);
          continue;
        }
        const right = pt.x > viewSize().w * 0.48;
        const t = { id: tc.identifier, ox: pt.x, oy: pt.y, x: pt.x, y: pt.y };
        if (right && !touch.aim) { touch.aim = t; place(stickR, t); }
        else if (!right && !touch.move) { touch.move = t; place(stickL, t); }
      }
      e.preventDefault();
    }, { passive: false, signal });

    layer.addEventListener('touchmove', (e) => {
      const vs = viewSize();
      for (const tc of e.changedTouches) {
        const pt = mapClientPoint(tc.clientX, tc.clientY);
        if (fragHold && tc.identifier === fragHold.id) {
          fragHold.x = pt.x;
          fragHold.y = pt.y;
          const isCancel = Math.hypot(fragHold.x - fragHold.ox, fragHold.y - fragHold.oy) > 120;
          if (isCancel && !fragHold.cancelled) haptics.pulse(0.28, 0.2, 35);
          fragHold.cancelled = isCancel;
          fragHold.el.classList.toggle('cancel', isCancel);
          continue;
        }
        for (const k of ['move', 'aim'] as const) {
          const t = touch[k];
          if (t && t.id === tc.identifier) {
            t.x = pt.x; t.y = pt.y;
            const control = k === 'move' ? leftKnob : rightKnob;
            let dx = t.x - t.ox, dy = t.y - t.oy;
            const m = Math.hypot(dx, dy);
            const mx = k === 'aim' ? 58 : 52;
            const followLimit = k === 'aim' ? 66 : 58;
            // Smooth dynamic origin follow keeps both sticks centered under thumb during rapid reversals.
            if (m > followLimit) {
              const pull = (m - followLimit) / m;
              const minX = k === 'aim' ? vs.w * 0.46 : 16;
              const maxX = k === 'aim' ? vs.w - 16 : vs.w * 0.54;
              t.ox = Math.max(minX, Math.min(maxX, t.ox + dx * pull));
              t.oy = Math.max(16, Math.min(vs.h - 16, t.oy + dy * pull));
              place(k === 'move' ? stickL : stickR, t);
              dx = t.x - t.ox; dy = t.y - t.oy;
            }
            const clampedM = Math.hypot(dx, dy);
            if (clampedM > mx) { dx *= mx / clampedM; dy *= mx / clampedM; }
            control.style.transform = `translate(${dx}px,${dy}px)`;
            if (k === 'aim') {
              const allowStickFire = core.settings.touchFireMode !== 'button';
              const fireThreshold = stickR.classList.contains('firing') ? AIM_FIRE_HOLD : AIM_FIRE_START;
              stickR.classList.toggle('firing', allowStickFire && m > fireThreshold);
            }
          }
        }
      }
      e.preventDefault();
    }, { passive: false, signal });

    const clearInteraction = (identifier: number) => {
      if (interactionTouchId !== identifier) return;
      interactionTouchId = null;
      interactionEl?.classList.remove('down');
      touch.buttons.use = 0;
    };
    const end = (e: TouchEvent) => {
      const cancelled = e.type === 'touchcancel';
      for (const tc of e.changedTouches) {
        clearInteraction(tc.identifier);
        if (fragHold && tc.identifier === fragHold.id) {
          const pt = mapClientPoint(tc.clientX, tc.clientY);
          const dx = pt.x - fragHold.ox, dy = pt.y - fragHold.oy;
          const d = Math.hypot(dx, dy);
          fragHold.el.classList.remove('down', 'cancel');
          if (!cancelled && d <= 120) {
            pendingGrenade = d > 18
              ? { angle: Math.atan2(dy, dx), range: Math.max(0.35, Math.min(1, d / 85)) }
              : { range: 0.78 };
          }
          fragHold = null;
        }
        for (const k of ['move', 'aim'] as const) {
          if (touch[k]?.id === tc.identifier) {
            const el = k === 'move' ? stickL : stickR;
            const control = k === 'move' ? leftKnob : rightKnob;
            el.classList.remove('on', 'firing'); control.style.transform = '';
            touch[k] = null;
          }
        }
        layer.querySelectorAll<HTMLElement>('[data-tb]').forEach((b) => {
          if (b.dataset.tb && buttonTouch.get(b) === tc.identifier) {
            b.classList.remove('down');
            touch.buttons[b.dataset.tb] = 0;
            buttonTouch.delete(b);
          }
        });
      }
    };
    const endInteraction = (e: TouchEvent) => {
      if (interactionTouchId === null) return;
      for (const tc of e.changedTouches) clearInteraction(tc.identifier);
    };
    layer.addEventListener('touchend', end, { signal });
    layer.addEventListener('touchcancel', end, { signal });
    document.addEventListener('touchend', endInteraction, { signal });
    document.addEventListener('touchcancel', endInteraction, { signal });
  }

  function resetTouch() {
    touch.move = touch.aim = null;
    touch.firing = false;
    touch.buttons = {};
    interactionTouchId = null;
    fragHold = null;
    pendingGrenade = null;
    document.getElementById('interaction')?.classList.remove('down');
    const layer = document.getElementById('touch');
    if (!layer) return;
    layer.querySelectorAll('.stick').forEach(el => {
      el.classList.remove('on', 'firing');
      const control = el.querySelector<HTMLElement>('.knob');
      if (control) control.style.transform = '';
    });
    layer.querySelectorAll('[data-tb]').forEach(el => {
      el.classList.remove('down', 'cancel');
      buttonTouch.delete(el);
    });
  }

  function padButtons(gp: Gamepad) {
    const b = (i: number) => !!(gp.buttons[i] && gp.buttons[i].pressed);
    const cur: PadButtons = {}, edge: PadButtons = {};
    for (let i = 0; i < 17; i++) { cur[i] = b(i); edge[i] = cur[i] && !pad.prev[i]; }
    pad.prev = cur;
    return { cur, edge };
  }

  /* Builds the input snapshot. player and camera supply world mapping */
  function poll(px: number, py: number, screenToWorld: (x: number, y: number) => Point): InputSnapshot {
    const k = I.keys, p = I.pressed;
    let mx = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0);
    let my = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
    const w = I.mouse.ready ? screenToWorld(I.mouse.x, I.mouse.y) : { x: px, y: py - 200 };
    const s: InputSnapshot = {
      mx, my, aimX: w.x, aimY: w.y,
      fire: I.mouse.down || I.mouse.lpressed, firePressed: I.mouse.lpressed, grenade: I.mouse.rpressed,
      dash: !!(p.Space || p.ShiftLeft || p.ShiftRight),
      reload: !!p.KeyR, interact: !!k.KeyE, interactPressed: !!p.KeyE,
      heal: !!p.KeyQ, ball: !!p.KeyF, cola: !!p.KeyC, sentry: !!p.KeyX,
      weapon: -1, weaponDelta: 0, pause: !!(p.Escape || p.KeyP),
      crossX: I.mouse.x, crossY: I.mouse.y,
    };
    for (let i = 1; i <= 9; i++) if (p['Digit' + i]) s.weapon = i - 1;
    if (I.wheel) { s.weaponDelta = I.wheel > 0 ? 1 : -1; }
    if (p.KeyG) s.grenade = true;
    if (p.KeyZ) s.orderNext = true;
    if (p.KeyV) s.orderRally = true;

    // gamepad
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    const gp = gps && Array.from(gps).find((g) => g && g.connected);
    if (gp) {
      const { cur, edge } = padButtons(gp);
      const ax = gp.axes;
      const lx = ax[0] || 0, ly = ax[1] || 0, rx = ax[2] || 0, ry = ax[3] || 0;
      // Radial dead zones keep diagonal aim from snapping to the axes.
      const move = Math.hypot(lx, ly), aim = Math.hypot(rx, ry);
      const any = move > 0.18 || aim > 0.18 || Object.values(cur).some(Boolean);
      if (any) I.usingPad = true;
      if (I.usingPad) {
        if (move > 0.18) {
          const k = Math.min(1, (move - 0.18) / 0.82) / move;
          s.mx = lx * k; s.my = ly * k;
        }
        if (aim > 0.3) { pad.aimX = rx; pad.aimY = ry; s.aiming = true; }
        const m = Math.hypot(pad.aimX, pad.aimY) || 1;
        s.aimX = px + (pad.aimX / m) * 240; s.aimY = py + (pad.aimY / m) * 240;
        s.padAim = true;
        const trigger = cur[7] || (gp.buttons[7]?.value ?? 0) > 0.3;
        s.fire = s.fire || trigger;
        s.firePressed = s.firePressed || (trigger && !pad.trigger);
        pad.trigger = trigger;
        s.grenade = s.grenade || edge[6];
        s.dash = s.dash || edge[0];
        s.reload = s.reload || edge[2];
        s.interact = s.interact || cur[1];
        s.interactPressed = s.interactPressed || edge[1];
        s.heal = s.heal || edge[3];
        s.ball = s.ball || edge[14];
        s.cola = s.cola || edge[15];
        s.sentry = s.sentry || edge[13];
        if (edge[5]) s.weaponDelta = 1;
        if (edge[4]) s.weaponDelta = -1;
        s.pause = s.pause || edge[9];
        const stick = ly > 0.55 || lx > 0.55 ? 1 : ly < -0.55 || lx < -0.55 ? -1 : 0;
        s.menuMove = edge[13] || edge[15] ? 1 : edge[12] || edge[14] ? -1 : stick !== pad.menuStick ? stick : 0;
        pad.menuStick = stick;
        s.menuSelect = edge[0];
        s.menuBack = edge[1];
      }
    }

    // touch
    if (I.touch) {
      if (touch.move) {
        const dx = touch.move.x - touch.move.ox, dy = touch.move.y - touch.move.oy;
        const m = Math.hypot(dx, dy);
        if (m > 6) { const f = Math.min(1, (m - 6) / 26); s.mx = (dx / m) * f; s.my = (dy / m) * f; }
      }
      const fireMode = core.settings.touchFireMode;
      const allowStickFire = fireMode === 'stick' || fireMode === 'both';
      const allowBtnFire = fireMode === 'button' || fireMode === 'both';
      let stickFiring = false;
      if (touch.aim) {
        const dx = touch.aim.x - touch.aim.ox, dy = touch.aim.y - touch.aim.oy;
        const m = Math.hypot(dx, dy);
        if (m > 5) { pad.aimX = dx; pad.aimY = dy; s.aiming = true; }
        if (allowStickFire) {
          const fireThreshold = touch.firing ? AIM_FIRE_HOLD : AIM_FIRE_START;
          stickFiring = m > fireThreshold;
        }
      }
      const btnFiring = allowBtnFire && !!touch.buttons.fire;
      s.fire = s.fire || stickFiring || btnFiring;
      s.firePressed = s.firePressed || ((stickFiring || btnFiring) && !touch.firing);
      touch.firing = stickFiring || btnFiring;
      if (fragHold) {
        const dx = fragHold.x - fragHold.ox, dy = fragHold.y - fragHold.oy;
        const d = Math.hypot(dx, dy);
        if (d <= 120) {
          if (d > 18) {
            pad.aimX = dx;
            pad.aimY = dy;
            s.aiming = true;
            s.grenadePreview = { angle: Math.atan2(dy, dx), range: Math.max(0.35, Math.min(1, d / 85)) };
          } else {
            s.grenadePreview = { angle: null, range: 0.78 };
          }
        }
      }
      const mm = Math.hypot(pad.aimX, pad.aimY) || 1;
      s.aimX = px + (pad.aimX / mm) * 240; s.aimY = py + (pad.aimY / mm) * 240;
      s.padAim = true;
      const tb = touch.buttons;
      const edgeB = (n: string) => { if (tb[n] === 2) { tb[n] = 1; return true; } return false; };
      s.dash = s.dash || edgeB('dash');
      if (pendingGrenade) {
        s.grenade = true;
        s.grenadeAngle = pendingGrenade.angle;
        s.grenadeRange = pendingGrenade.range;
        pendingGrenade = null;
      }
      s.reload = s.reload || edgeB('reload');
      s.heal = s.heal || edgeB('heal');
      s.ball = s.ball || edgeB('ball');
      s.cola = s.cola || edgeB('cola');
      s.sentry = s.sentry || edgeB('sentry');
      if (edgeB('swap')) s.weaponDelta = 1;
      s.interact = s.interact || !!tb.use;
      s.interactPressed = s.interactPressed || edgeB('use');
      s.pause = s.pause || edgeB('pause');
    }
    haptics.setTouch(I.touch && !I.usingPad);
    haptics.use(I.usingPad && gp ? gp : null);
    I.state = s;
    return s;
  }

  function endFrame() {
    I.pressed = {};
    I.mouse.lpressed = false;
    I.mouse.rpressed = false;
    I.wheel = 0;
  }

  setupTouch();
  return I;
}
