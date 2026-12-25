import { afterEach, describe, expect, it, vi } from 'vitest';
import { art } from '../src/art';
import { audio } from '../src/audio';
import { settings } from '../src/core';
import * as data from '../src/data';
import { Operation } from '../src/game';
import { createInput } from '../src/input';
import { ChunkLayer } from '../src/layer';
import { map } from '../src/map';
import { createRenderer } from '../src/render';
import type { RuntimeSession } from '../src/session';
import { mountHtmlFixture } from './helpers/dom-fixture';

describe('input, renderer, chunk layer, procedural art & web audio', () => {
  const controllers: AbortController[] = [];

  afterEach(() => {
    while (controllers.length) controllers.pop()!.abort();
    vi.useRealTimers();
  });

  it('captures keyboard, mouse, wheel, and touch inputs accurately', () => {
    mountHtmlFixture();
    const ac = new AbortController();
    controllers.push(ac);
    const session: RuntimeSession = { state: 'play' };
    const controls = createInput(session, ac.signal);

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit2' }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 500, clientY: 320 }));
    window.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));

    const snap = controls.poll(400, 300, (x, y) => ({ x, y }));
    expect(snap.mx).toBe(1);
    expect(snap.reload).toBe(true);
    expect(snap.dash).toBe(true);
    expect(snap.weapon).toBe(1);
    expect(snap.fire).toBe(true);
    expect(snap.firePressed).toBe(true);
    controls.endFrame();

    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD' }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    const pausedSnap = controls.poll(400, 300, (x, y) => ({ x, y }));
    expect(pausedSnap.pause).toBe(true);

    // Test mouse wheel + touch controls setup & buttons
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: 120 }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyE' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyG' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX' }));
    controls.setupTouch();
    const reloadBtn = document.querySelector<HTMLElement>('#touch [data-tb="reload"]')!;
    reloadBtn.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    const wheelSnap = controls.poll(400, 300, (x, y) => ({ x, y }));
    expect(wheelSnap.interact).toBe(true);
    expect(wheelSnap.grenade).toBe(true);
    controls.endFrame();
    controls.resetTouch();

    // Exercise menu navigation & gamepad input polling
    session.state = 'menu';
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown' }));
    controls.poll(400, 300, (x, y) => ({ x, y }));
    controls.endFrame();

    // Dual-stick touch drag + utility/combat touch buttons
    session.state = 'play';
    const touchLayer = document.getElementById('touch')!;
    const mkTouch = (type: string, id: number, x: number, y: number, target: EventTarget = touchLayer) => {
      const ev = new Event(type, { bubbles: true, cancelable: true }) as unknown as Record<string, unknown>;
      const list = [{ identifier: id, clientX: x, clientY: y, target }];
      ev.changedTouches = list;
      ev.touches = type === 'touchend' ? [] : list;
      target.dispatchEvent(ev as unknown as Event);
    };
    mkTouch('touchstart', 1, 100, 420);
    mkTouch('touchmove', 1, 160, 400);
    mkTouch('touchstart', 2, 700, 420);
    mkTouch('touchmove', 2, 790, 420);
    const touchSnap = controls.poll(400, 300, (x, y) => ({ x, y }));
    expect(touchSnap.mx).not.toBe(0);
    expect(touchSnap.fire).toBe(true);
    controls.endFrame();
    mkTouch('touchend', 1, 160, 400);
    mkTouch('touchend', 2, 790, 420);

    // Touch grenade aim drag + release, plus window blur cleanup
    const fragBtn = document.querySelector<HTMLElement>('#touch [data-tb="grenade"]');
    if (fragBtn) {
      mkTouch('touchstart', 3, 660, 460, fragBtn);
      mkTouch('touchmove', 3, 710, 440, fragBtn);
      const fragHoldSnap = controls.poll(400, 300, (x, y) => ({ x, y }));
      expect(fragHoldSnap.grenadePreview).toBeDefined();
      controls.endFrame();
      mkTouch('touchend', 3, 710, 440, fragBtn);
      const fragRelSnap = controls.poll(400, 300, (x, y) => ({ x, y }));
      expect(fragRelSnap.grenade).toBe(true);
      controls.endFrame();
    }
    window.dispatchEvent(new Event('blur'));

    // Gamepad polling
    const padBtn = (pressed: boolean, value = pressed ? 1 : 0) => ({ pressed, touched: pressed, value });
    const fakePad = {
      index: 0,
      connected: true,
      axes: [0.85, -0.4, 0.9, 0.2],
      buttons: Array.from({ length: 16 }, (_, i) => padBtn(i === 0 || i === 5 || i === 6 || i === 7)),
    } as unknown as Gamepad;
    vi.spyOn(navigator, 'getGamepads').mockReturnValue([fakePad]);
    window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: fakePad }));
    const padSnap = controls.poll(400, 300, (x, y) => ({ x, y }));
    expect(padSnap.padAim).toBe(true);
    expect(padSnap.fire).toBe(true);
    controls.endFrame();
  });

  it('renders both attract surveillance and live gameplay frames + minimap', () => {
    mountHtmlFixture();
    const ac = new AbortController();
    controllers.push(ac);
    const arena = document.getElementById('arena') as HTMLCanvasElement;
    const radar = document.getElementById('radar') as HTMLCanvasElement;
    const session: RuntimeSession = { state: 'start' };
    const controls = createInput(session, ac.signal);
    const renderer = createRenderer(arena, radar, session, controls, ac.signal);

    map.loadArtwork(ac.signal);
    renderer.attract(0.016);
    session.state = 'menu';
    renderer.attract(0.016);

    const op = new Operation(false, 1, undefined, false, true, false);
    op.remotePlayers = [
      {
        id: 'r1',
        name: 'Alpha',
        colorIdx: 1,
        x: op.player.x + 60,
        y: op.player.y,
        r: 13,
        angle: 0,
        weapon: 1,
        hp: 80,
        maxHp: 100,
        armor: 40,
        maxArmor: 50,
        down: false,
        step: 0.4,
        flash: 0,
        hit: 0,
        kills: 0,
        tx: op.player.x + 60,
        ty: op.player.y,
        ta: 0,
      },
    ];
    op.devices.push({
      kind: 'sentry',
      type: 'sentry',
      x: op.player.x + 40,
      y: op.player.y,
      angle: 0,
      life: 10,
      duration: 20,
      cd: 0.1,
      vx: 0,
      vy: 0,
      vz: 0,
      z: 0,
      hostile: false,
    } as unknown as typeof op.devices[number]);
    op.threats.spawn('marksman', { x: op.player.x + 140, y: op.player.y });
    op.threats.spawn('marksman', { x: op.player.x + 1200, y: op.player.y });
    op.enemies[1].lock = 0.2;
    op.combat.bullet(op.player.x + 300, op.player.y, Math.PI, 800, 15, 'hostile');
    op.remotePlayers[0].down = true;
    op.threats.spawn('exo', { x: op.player.x + 180, y: op.player.y + 40 });
    op.threats.spawn('sapper', { x: op.player.x + 110, y: op.player.y + 30 }, { elite: true });
    op.threats.spawn('drone', { x: op.player.x + 120, y: op.player.y - 20 });
    op.threats.spawn('archon', { x: op.player.x + 200, y: op.player.y - 40 });
    op.threats.spawn('pylon', { x: op.player.x + 220, y: op.player.y });
    op.enemies[0].hp = op.enemies[0].max * 0.5;
    op.enemies[3].hp = op.enemies[3].max * 0.5;
    op.enemies[3].planting = 0.8;
    op.enemies[0].lock = 0.8;
    op.cells[0].charge = { x: op.cells[0].x, y: op.cells[0].padY, fuse: 8, max: 18, progress: 0.3, nextBeep: 0 };
    op.cells[1].hp = 0;
    op.breach(op.cells[1]);
    op.airdropZones.push({ x: op.player.x + 90, y: op.player.y, radius: 60, life: 1.5, max: 3 });
    op.placeRallyBeacon(op.player.x + 50, op.player.y);
    op.drops.push(
      { x: op.player.x + 25, y: op.player.y, kind: 'ammo', life: 15 },
      { x: op.player.x + 35, y: op.player.y + 10, kind: 'med', life: 15 },
      { x: op.player.x + 45, y: op.player.y - 10, kind: 'plate', life: 15 },
    );
    op.combat.bullet(op.player.x + 40, op.player.y, 0, 900, 20, 'player', { len: 30, color: '#8ae6ff' });
    op.combat.bullet(op.player.x + 120, op.player.y, Math.PI, 600, 15, 'hostile', { blast: 60, lob: true, life: 0.6, color: '#ffb070' });
    op.player.hit = 0.3;
    op.player.hurtAngle = 1.2;
    op.player.hp = 22;
    op.player.cola = 4;
    op.player.flash = 0.08;
    op.player.dryFire = 0.4;
    op.player.weapon = 2;
    op.player.arms[2].owned = true;
    op.player.arms[2].reload = 0;
    op.player.arms[2].mag = 1;
    op.hitMarker = op.time + 0.5;
    op.killMarker = op.time + 0.5;
    op.hitMarkerKind = 'kill';
    op.shake = 0.6;
    op.interaction = { key: 'w_defuse', progress: 0.55 };
    op.fx(op.player.x + 20, op.player.y, { type: 'text', text: '+50', color: '#7ee0a0', vx: 0, vy: -20, duration: 0.6 });
    op.fx(op.player.x + 25, op.player.y - 10, { type: 'number', text: '190', big: true, color: '#ffdf88', vx: 0, vy: -20, duration: 0.6 });
    op.fx(op.player.x + 30, op.player.y, { type: 'beam', tx: op.player.x + 120, ty: op.player.y, color: '#5cc6ff', duration: 0.2 });

    session.state = 'play';
    renderer.snap(op.player);
    const input = controls.poll(op.player.x, op.player.y, renderer.world);
    input.grenadePreview = { angle: 0, range: 260 };
    controls.mouse.ready = true;
    input.padAim = false;
    renderer.frame(op, input, 0.2);
    op.player.weapon = 5;
    op.player.arms[5].owned = true;
    op.player.arms[5].reload = 0.4;
    input.padAim = true;
    renderer.frame(op, input, 0.2);
    const pt = renderer.world(400, 300);
    expect(Number.isFinite(pt.x)).toBe(true);
    expect(data.DIFFS.length).toBe(3);

    try {
      map.setMap('outskirts');
      const outOp = new Operation(false, 1);
      outOp.cells[0].hp = 100;
      outOp.cells[1].hp = 50;
      outOp.cells[2].hp = 0;
      outOp.time += 1;
      renderer.snap({ x: outOp.cells[1].x, y: outOp.cells[1].padY });
      renderer.frame(outOp, input, 0.2);
    } finally {
      map.setMap('site109');
    }
    const ctx = arena.getContext('2d')!;
    expect(ctx.fillRect).toHaveBeenCalled();
  });

  it('draws procedural sprites, chunk decals, and schedules audio safely', () => {
    const ctx = document.createElement('canvas').getContext('2d')!;
    const layer = new ChunkLayer(1024, 1024, 512, 1, (c, x0, y0) => c.fillRect(x0, y0, 10, 10));
    layer.paint(180, 180, 220, 220, c => c.fillRect(-10, -10, 20, 20));
    layer.warm(2);
    layer.draw(ctx, 0, 0, 1024, 1024);
    layer.invalidate();
    layer.clear();

    const op = new Operation(false, 1, undefined, false, true, false);
    art.player(ctx, op.player, 0.2);
    art.remotePlayer(ctx, {
      id: 'p2', name: 'B', colorIdx: 2, x: 100, y: 100, r: 13, angle: 0, weapon: 2,
      hp: 90, maxHp: 100, armor: 40, maxArmor: 50, down: false, step: 0, flash: 0, hit: 0, kills: 0,
      tx: 100, ty: 100, ta: 0,
    }, 0.2);
    if (op.allies[0]) art.ally(ctx, op.allies[0], 0.2);
    for (const kind of ['trooper', 'breacher', 'sapper', 'marksman', 'shield', 'adept', 'zombie'] as const) {
      art.enemy(ctx, {
        type: kind, x: 100, y: 100, r: 14, angle: 0, step: 0.3, hp: 50, max: 100, flash: 0,
      } as unknown as Parameters<typeof art.enemy>[1], 0.2);
    }
    art.drone(ctx, { x: 100, y: 100, r: 12, angle: 0, flash: 0 } as unknown as Parameters<typeof art.drone>[1], 0.2);
    art.exo(ctx, { x: 100, y: 100, r: 22, angle: 0, step: 0, flash: 0 } as unknown as Parameters<typeof art.exo>[1], 0.2);
    art.archon(ctx, { x: 100, y: 100, r: 20, angle: 0, step: 0, flash: 0 } as unknown as Parameters<typeof art.archon>[1], 0.2);
    art.pylon(ctx, { x: 100, y: 100, r: 16, angle: 0, flash: 0 } as unknown as Parameters<typeof art.pylon>[1], 0.2);
    for (const anomalyKind of ['scp173', 'scp049', 'scp106'] as const) {
      art.anomaly(ctx, { kind: anomalyKind, cell: map.cells[0], x: 100, y: 100, r: 17, angle: 0, dormant: 0 }, 0.2);
    }

    const ac = new AbortController();
    controllers.push(ac);
    vi.useFakeTimers();
    settings.master = 0.8;
    settings.music = 0.5;
    settings.sfx = 0.8;
    audio.attach(ac.signal);
    audio.init();
    audio.listener.x = op.player.x;
    audio.listener.y = op.player.y;
    audio.setVolumes();
    for (const lv of [0, 1, 2, 3] as const) {
      audio.setMusic(lv);
      vi.advanceTimersByTime(400);
    }
    audio.siren(true);
    const allSounds = [
      'pistol', 'rifle', 'shotgun', 'lmg', 'tesla', 'rail', 'enemy', 'eshotgun',
      'sniper', 'minigun', 'orb', 'missile', 'explosion', 'smallboom', 'hit', 'hurt',
      'kill', 'shield', 'ricochet', 'reload', 'reloadEnd', 'empty', 'swap', 'dash',
      'pickup', 'buy', 'deny', 'ui', 'hover', 'bounce', 'beep', 'plant', 'defuse',
      'snap', 'scrape', 'growl', 'heartbeat', 'radio', 'alert', 'horn', 'blink',
      'servo', 'spin', 'ball', 'zombie', 'ding', 'clang', 'pill', 'can', 'throw',
      'deploy', 'wardon', 'rise', 'gameover', 'victory',
    ];
    for (const snd of allSounds) {
      audio.play(snd, { x: op.player.x + 20, y: op.player.y, ui: snd === 'ui', p: 0.5 });
    }
    for (const pVal of [0, 1, 2, 3]) {
      vi.advanceTimersByTime(50);
      audio.play('hitmarker', { p: pVal });
    }
    audio.siren(false);
    vi.advanceTimersByTime(1600);
    audio.setMusic(0);
    audio.play('nonexistent_sound');
    audio.play('pistol', { x: op.player.x + 9999, y: op.player.y });
    settings.master = 0;
    audio.setVolumes();
    audio.play('ui', { ui: true });
  });
});
