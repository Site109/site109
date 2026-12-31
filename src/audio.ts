import * as core from './core';
import type { Point } from './core';

/* Procedural audio: every sound is synthesized with WebAudio */
export interface SoundOptions {
  x?: number; y?: number;
  ui?: boolean; vol?: number; p?: number;
}
export const audio = (() => {
  const listener: Point = { x: 0, y: 0 };
  let ctx: AudioContext | null = null;
  let master: GainNode, sfx: GainNode, music: GainNode, ui: GainNode;
  let verbSend: GainNode, noiseBuf: AudioBuffer;
  let last: Partial<Record<string, number>> = {};
  const STARTUP_WINDOW = 250;
  let homeScreen = false;
  let resumeAt = -Infinity;
  let pendingSounds: { name: string; opts: SoundOptions; at: number }[] = [];
  let outputCheck = 0, rebuildOnInput = false, primeAt = -Infinity;

  function setPlaybackSession(active: boolean) {
    const session = homeScreen && navigator.audioSession;
    if (!session) return;
    const { master, sfx, music } = core.settings;
    const type = active && master > 0 && (sfx > 0 || music > 0) ? 'playback' : 'auto';
    // Web Audio defaults to ambient on iPadOS, which can be silenced by the system.
    try { if (session.type !== type) session.type = type; } catch { /* optional Safari API */ }
  }

  function checkOutputClock(context: AudioContext) {
    if (!homeScreen || outputCheck) return;
    const time = context.currentTime;
    outputCheck = window.setTimeout(() => {
      outputCheck = 0;
      if (ctx !== context || document.hidden) return;
      // WebKit can report running even when the rendering clock has stopped.
      rebuildOnInput = context.state !== 'running' || context.currentTime <= time;
    }, 450);
  }

  function primeOutput() {
    const now = performance.now();
    if (!ctx || !homeScreen || now - primeAt < 100) return;
    primeAt = now;
    const source = ctx.createBufferSource();
    source.buffer = ctx.createBuffer(1, 128, ctx.sampleRate);
    source.connect(ctx.destination);
    source.onended = () => source.disconnect();
    source.start();
  }

  function replaceContext() {
    const old = ctx;
    if (!old) return;
    ctx = null;
    siren = null;
    last = {};
    primeAt = -Infinity;
    rebuildOnInput = false;
    clearTimeout(outputCheck);
    outputCheck = 0;
    if (old.state !== 'closed') old.close().catch(() => {});
  }

  function flushPending() {
    if (document.hidden || ctx?.state !== 'running') return;
    const now = performance.now();
    const sounds = pendingSounds;
    pendingSounds = [];
    for (const sound of sounds) {
      if (now - sound.at <= STARTUP_WINDOW) play(sound.name, sound.opts);
    }
  }

  function resume(force = false) {
    if (!ctx || ctx.state === 'closed' || document.hidden) return;
    setPlaybackSession(true);
    checkOutputClock(ctx);
    if (ctx.state === 'running' && !force) return;
    resumeAt = performance.now();
    pendingSounds = pendingSounds.filter(sound => resumeAt - sound.at <= STARTUP_WINDOW);
    // Call synchronously so a pointer or key event can authorize playback.
    const context = ctx;
    context.resume().then(() => { if (ctx === context) flushPending(); }, () => { /* retry on input */ });
  }

  function init(trusted = false) {
    if (document.hidden) return;
    if (trusted && ctx && (rebuildOnInput || ctx.state === 'closed')) replaceContext();
    if (ctx) {
      if (trusted && ctx.state !== 'running') primeOutput();
      resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    setPlaybackSession(true);
    try { ctx = new AC(); } catch { return; }
    const context = ctx;
    context.addEventListener('statechange', () => { if (ctx === context) flushPending(); });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 5;
    comp.attack.value = 0.004; comp.release.value = 0.2;
    master = ctx.createGain();
    master.connect(comp); comp.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.connect(master);
    music = ctx.createGain(); music.connect(master);
    ui = ctx.createGain(); ui.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // facility reverb
    const verb = ctx.createConvolver();
    const len = ctx.sampleRate * 2.4;
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = ir.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    verb.buffer = ir;
    verbSend = ctx.createGain(); verbSend.gain.value = 0.22;
    verbSend.connect(verb); verb.connect(sfx);
    setVolumes(true);
    if (trusted) primeOutput();
    startMusic(ctx);
    if (sirenWanted) setSiren(true);
    resume(true);
  }

  function setVolumes(initial = false) {
    if (!ctx) return;
    setPlaybackSession(!document.hidden);
    const s = core.settings;
    const time = ctx.currentTime;
    const volume = (node: GainNode, value: number) => {
      if (initial) node.gain.value = value;
      else node.gain.setTargetAtTime(value, time, 0.05);
    };
    volume(master, s.master);
    volume(sfx, s.sfx);
    volume(ui, s.sfx * 0.9);
    volume(music, s.music * 0.55);
  }

  function unlockOnInput(event: Event) {
    if (!event.isTrusted || (event instanceof KeyboardEvent && event.repeat)) return;
    if ('pointerType' in event) {
      if (event.type === 'pointerdown' && event.pointerType !== 'mouse') return;
      if (event.type === 'pointerup' && event.pointerType === 'mouse') return;
    }
    init(true);
  }

  function attach(signal: AbortSignal) {
    // iPad can present a desktop Safari user agent even in a Home Screen app.
    const appleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    homeScreen = navigator.standalone === true ||
      (appleMobile && window.matchMedia('(display-mode: standalone)').matches);

    for (const type of ['pointerdown', 'pointerup', 'click', 'keydown', 'touchend']) {
      document.addEventListener(type, unlockOnInput, { capture: true, passive: true, signal });
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        pendingSounds = [];
        clearTimeout(outputCheck);
        outputCheck = 0;
        if (ctx && ctx.state !== 'closed') ctx.suspend().catch(() => {});
        setPlaybackSession(false);
      } else {
        // Request resume even if the earlier suspend is still taking effect.
        resume(true);
      }
    }, { signal });
    window.addEventListener('pageshow', () => resume(), { signal });
    signal.addEventListener('abort', () => {
      pendingSounds = [];
      window.clearInterval(musicTimer);
      musicTimer = undefined;
      setPlaybackSession(false);
      replaceContext();
    }, { once: true });
  }

  /* building blocks */
  function out(ctx: AudioContext, dest: GainNode, pan: number, vol: number, wet: boolean): GainNode {
    const g = ctx.createGain();
    g.gain.value = vol;
    let node: AudioNode = g;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = core.clamp(pan, -1, 1);
      g.connect(p); node = p;
    }
    node.connect(dest);
    if (wet) node.connect(verbSend);
    return g;
  }
  function noise(t: number, dur: number, type: BiquadFilterType, f0: number, f1: number, q: number, gain: number, dest: AudioNode, attack = 0.002) {
    const ctx = dest.context;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter();
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }
  function tone(t: number, type: OscillatorType, f0: number, f1: number, dur: number, gain: number, dest: AudioNode, attack = 0.002) {
    const ctx = dest.context;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  const SOUNDS: Partial<Record<string, (time: number, dest: AudioNode, opts: SoundOptions) => void>> = {
    pistol(t, d) { const v = 0.96 + Math.random() * 0.08; noise(t, 0.14, 'bandpass', 2500 * v, 850, 0.8, 0.58, d); tone(t, 'sine', 200 * v, 52, 0.11, 0.58, d); },
    rifle(t, d) { const v = 0.95 + Math.random() * 0.1; noise(t, 0.1, 'highpass', 1200 * v, 680, 0.6, 0.48, d); noise(t, 0.07, 'bandpass', 650 * v, 290, 1, 0.42, d); tone(t, 'sine', 160 * v, 48, 0.085, 0.54, d); },
    shotgun(t, d) { const v = 0.96 + Math.random() * 0.08; noise(t, 0.36, 'lowpass', 3600 * v, 460, 0.7, 0.92, d); tone(t, 'sine', 135 * v, 36, 0.27, 0.9, d); noise(t + 0.25, 0.05, 'bandpass', 2500, 2500, 3, 0.14, d); },
    lmg(t, d) { const v = 0.95 + Math.random() * 0.1; noise(t, 0.12, 'bandpass', 1350 * v, 580, 0.7, 0.58, d); tone(t, 'sine', 138 * v, 44, 0.11, 0.64, d); },
    tesla(t, d) { const v = 0.94 + Math.random() * 0.12; tone(t, 'sawtooth', 1450 * v, 220, 0.13, 0.14, d); noise(t, 0.09, 'highpass', 3500, 2000, 0.5, 0.32, d); tone(t, 'square', 92 * v, 60, 0.08, 0.09, d); },
    rail(t, d) { tone(t, 'sine', 500, 2600, 0.07, 0.12, d); noise(t + 0.03, 0.5, 'lowpass', 7000, 400, 0.6, 0.85, d); tone(t + 0.03, 'sine', 75, 28, 0.45, 0.8, d); tone(t + 0.03, 'triangle', 1800, 900, 0.3, 0.08, d); },
    enemy(t, d) { noise(t, 0.09, 'bandpass', 3000, 1500, 1.4, 0.32, d); tone(t, 'square', 950, 280, 0.06, 0.05, d); tone(t, 'sine', 160, 70, 0.06, 0.25, d); },
    eshotgun(t, d) { noise(t, 0.28, 'lowpass', 2600, 500, 0.8, 0.6, d); tone(t, 'sine', 110, 45, 0.2, 0.5, d); },
    sniper(t, d) { noise(t, 0.3, 'bandpass', 1900, 500, 0.7, 0.8, d); tone(t, 'sine', 95, 35, 0.25, 0.7, d); tone(t, 'sine', 3200, 1600, 0.12, 0.06, d); },
    minigun(t, d) { noise(t, 0.06, 'bandpass', 1800, 900, 0.9, 0.4, d); tone(t, 'sine', 120, 60, 0.05, 0.35, d); },
    orb(t, d) { tone(t, 'sine', 420, 980, 0.28, 0.14, d, 0.02); tone(t, 'triangle', 840, 1960, 0.2, 0.05, d, 0.02); },
    missile(t, d) { noise(t, 0.5, 'bandpass', 900, 2600, 1.2, 0.3, d, 0.05); },
    explosion(t, d) { noise(t, 1.4, 'lowpass', 2600, 120, 0.7, 1.0, d); tone(t, 'sine', 85, 24, 1.0, 1.0, d); noise(t, 0.12, 'highpass', 2000, 1000, 0.5, 0.5, d); },
    smallboom(t, d) { noise(t, 0.6, 'lowpass', 2200, 160, 0.7, 0.7, d); tone(t, 'sine', 110, 35, 0.4, 0.6, d); },
    hit(t, d) { const v = 0.93 + Math.random() * 0.14; tone(t, 'sine', 260 * v, 85, 0.075, 0.34, d); noise(t, 0.055, 'bandpass', 1400 * v, 500, 0.9, 0.3, d); },
    hurt(t, d) { tone(t, 'sawtooth', 160, 70, 0.18, 0.2, d); noise(t, 0.15, 'lowpass', 1400, 300, 1, 0.4, d); },
    hitmarker(t, d, o) {
      const kind = o.p || 0;
      const v = 0.97 + Math.random() * 0.06;
      if (kind === 3) {
        tone(t, 'sine', 1950, 3100, 0.065, 0.2, d);
        tone(t, 'sine', 180, 58, 0.095, 0.28, d);
        tone(t + 0.028, 'sine', 3300, 2900, 0.045, 0.12, d);
      } else if (kind === 2) {
        tone(t, 'triangle', 1200 * v, 950, 0.045, 0.13, d);
      } else if (kind === 1) {
        tone(t, 'sine', 3200 * v, 2800, 0.042, 0.19, d);
        tone(t, 'triangle', 220, 95, 0.032, 0.18, d);
        tone(t + 0.024, 'sine', 3750, 3500, 0.04, 0.14, d);
      } else {
        tone(t, 'sine', 2800 * v, 2400, 0.036, 0.16, d);
        tone(t, 'triangle', 195 * v, 80, 0.024, 0.15, d);
      }
    },
    kill(t, d) { tone(t, 'sine', 1700, 2700, 0.07, 0.12, d); tone(t + 0.03, 'sine', 900, 900, 0.08, 0.08, d); },
    shield(t, d) { tone(t, 'triangle', 1350, 1250, 0.28, 0.12, d); tone(t, 'triangle', 2150, 2000, 0.2, 0.07, d); },
    ricochet(t, d) { tone(t, 'sine', 3400, 1100, 0.16, 0.06, d); },
    reload(t, d) { noise(t, 0.04, 'bandpass', 2600, 2600, 3, 0.25, d); noise(t + 0.18, 0.05, 'bandpass', 1700, 1700, 3, 0.3, d); },
    reloadEnd(t, d) { noise(t, 0.05, 'bandpass', 3200, 3200, 4, 0.35, d); tone(t, 'square', 600, 400, 0.03, 0.05, d); },
    empty(t, d) { tone(t, 'square', 1900, 1900, 0.025, 0.07, d); },
    swap(t, d) { noise(t, 0.04, 'bandpass', 2000, 2000, 3, 0.2, d); noise(t + 0.07, 0.04, 'bandpass', 3000, 3000, 4, 0.18, d); },
    dash(t, d) { noise(t, 0.24, 'bandpass', 500, 2200, 1.3, 0.3, d, 0.03); },
    pickup(t, d) { tone(t, 'sine', 880, 880, 0.07, 0.12, d); tone(t + 0.06, 'sine', 1320, 1320, 0.1, 0.12, d); },
    buy(t, d) { tone(t, 'sine', 660, 660, 0.06, 0.12, d); tone(t + 0.05, 'sine', 990, 990, 0.08, 0.12, d); tone(t + 0.1, 'sine', 1320, 1320, 0.12, 0.1, d); },
    deny(t, d) { tone(t, 'square', 170, 150, 0.14, 0.08, d); },
    ui(t, d) { tone(t, 'sine', 1250, 1250, 0.03, 0.06, d); },
    hover(t, d) { tone(t, 'sine', 1900, 1900, 0.018, 0.025, d); },
    bounce(t, d) { noise(t, 0.05, 'bandpass', 1400, 900, 2, 0.25, d); },
    beep(t, d) { tone(t, 'square', 1750, 1750, 0.05, 0.08, d); },
    plant(t, d) { for (let i = 0; i < 3; i++) tone(t + i * 0.09, 'square', 1500, 1500, 0.04, 0.07, d); },
    defuse(t, d) { tone(t, 'sine', 500, 1500, 0.3, 0.12, d); tone(t + 0.3, 'sine', 1500, 1500, 0.15, 0.1, d); },
    snap(t, d) { noise(t, 0.06, 'highpass', 2500, 1500, 0.8, 0.7, d); tone(t, 'sine', 320, 80, 0.05, 0.4, d); },
    scrape(t, d) { noise(t, 0.3, 'bandpass', 320, 260, 3, 0.4, d, 0.02); },
    growl(t, d) { tone(t, 'sawtooth', 52, 46, 1.3, 0.16, d, 0.2); tone(t, 'sawtooth', 55.5, 49, 1.3, 0.16, d, 0.2); noise(t, 1.2, 'lowpass', 300, 200, 1, 0.2, d, 0.3); },
    heartbeat(t, d) { tone(t, 'sine', 62, 38, 0.13, 0.4, d); tone(t + 0.2, 'sine', 55, 34, 0.12, 0.3, d); },
    radio(t, d) { noise(t, 0.13, 'bandpass', 1800, 1800, 2, 0.1, d); tone(t + 0.1, 'sine', 1450, 1450, 0.05, 0.06, d); },
    alert(t, d) { tone(t, 'square', 880, 880, 0.12, 0.07, d); tone(t + 0.14, 'square', 660, 660, 0.18, 0.07, d); },
    horn(t, d) { tone(t, 'sawtooth', 220, 220, 0.6, 0.12, d, 0.05); tone(t, 'sawtooth', 223, 223, 0.6, 0.12, d, 0.05); tone(t + 0.7, 'sawtooth', 185, 185, 0.8, 0.12, d, 0.05); },
    blink(t, d) { tone(t, 'sine', 2000, 180, 0.26, 0.12, d); noise(t, 0.2, 'highpass', 4000, 1500, 0.7, 0.12, d); },
    servo(t, d) { noise(t, 0.22, 'lowpass', 340, 120, 1, 0.55, d); tone(t, 'sine', 55, 32, 0.25, 0.5, d); },
    spin(t, d) { tone(t, 'sawtooth', 80, 420, 0.8, 0.06, d, 0.1); },
    ball(t, d, o) { const f = 700 + (o.p || 0) * 900; tone(t, 'sine', f, f * 0.8, 0.06, 0.18, d); },
    zombie(t, d) { tone(t, 'sawtooth', 95, 70, 0.5, 0.08, d, 0.08); noise(t, 0.4, 'bandpass', 500, 300, 2, 0.08, d, 0.08); },
    ding(t, d) { tone(t, 'sine', 1046, 1046, 1.2, 0.12, d); tone(t, 'sine', 1318, 1318, 1.0, 0.07, d); tone(t + 0.35, 'sine', 784, 784, 1.2, 0.1, d); },
    clang(t, d) { tone(t, 'triangle', 130, 110, 0.7, 0.4, d); noise(t, 0.4, 'bandpass', 900, 500, 1.5, 0.5, d); tone(t, 'sine', 420, 400, 0.6, 0.12, d); },
    pill(t, d) { tone(t, 'sine', 520, 1040, 0.25, 0.12, d, 0.02); tone(t + 0.12, 'sine', 780, 1560, 0.3, 0.1, d, 0.02); },
    can(t, d) { noise(t, 0.12, 'highpass', 5000, 3000, 0.7, 0.3, d); noise(t + 0.1, 0.35, 'bandpass', 3500, 6000, 2, 0.1, d, 0.05); },
    throw(t, d) { noise(t, 0.15, 'bandpass', 900, 1800, 1, 0.15, d, 0.02); },
    deploy(t, d) { tone(t, 'square', 300, 600, 0.12, 0.06, d); tone(t + 0.15, 'square', 600, 900, 0.12, 0.06, d); noise(t, 0.1, 'bandpass', 2000, 2000, 2, 0.2, d); },
    wardon(t, d) { tone(t, 'sine', 300, 600, 0.5, 0.1, d, 0.1); tone(t, 'sine', 450, 900, 0.5, 0.06, d, 0.1); },
    rise(t, d) { tone(t, 'sawtooth', 60, 240, 1.4, 0.1, d, 0.4); noise(t, 1.4, 'bandpass', 200, 1600, 1, 0.12, d, 0.4); },
    gameover(t, d) { tone(t, 'sawtooth', 110, 55, 2.2, 0.14, d, 0.1); tone(t, 'sawtooth', 112, 56, 2.2, 0.14, d, 0.1); },
    victory(t, d) { [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.12, 'triangle', f, f, 0.6, 0.1, d)); },
  };
  const MIN_GAP: Partial<Record<string, number>> = { enemy: 0.03, hit: 0.03, hitmarker: 0.035, minigun: 0.045, ricochet: 0.06, bounce: 0.05, shield: 0.05, scrape: 0.18, zombie: 0.6, hover: 0.04, swap: 0.05 };

  /* opts: {x, y} positional, {ui:true}, {vol}, {p} */
  function play(name: string, opts: SoundOptions = {}) {
    const fn = SOUNDS[name];
    if (!fn || !ctx || document.hidden) return;
    if (ctx.state !== 'running') {
      const at = performance.now();
      if (at - resumeAt <= STARTUP_WINDOW && pendingSounds.length < 12) {
        pendingSounds.push({ name, opts: { ...opts }, at });
      }
      return;
    }
    const now = ctx.currentTime;
    const gap = MIN_GAP[name] || 0.012;
    const previous = last[name];
    if (previous !== undefined && now - previous < gap) return;
    let vol = opts.vol == null ? 1 : opts.vol, pan = 0;
    if (opts.x != null && opts.y != null) {
      const dx = opts.x - listener.x, dy = opts.y - listener.y;
      const dd = Math.hypot(dx, dy);
      if (dd > 1700) return;
      vol *= 1 / (1 + dd / 380);
      pan = core.clamp(dx / 700, -0.85, 0.85);
    }
    last[name] = now;
    const dest = out(ctx, opts.ui ? ui : sfx, pan, vol, !opts.ui);
    fn(now + 0.005, dest, opts);
  }

  /* Alarm siren */
  let siren: { o: OscillatorNode; lfo: OscillatorNode; g: GainNode } | null = null;
  let sirenWanted = false;
  function setSiren(on: boolean) {
    sirenWanted = on;
    if (!ctx) return;
    if (on && !siren) {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 700;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.55;
      const lg = ctx.createGain(); lg.gain.value = 180;
      lfo.connect(lg); lg.connect(o.frequency);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.8;
      const g = ctx.createGain(); g.gain.value = 0.0001;
      g.gain.setTargetAtTime(0.045, ctx.currentTime, 0.4);
      o.connect(f); f.connect(g); g.connect(sfx); g.connect(verbSend);
      o.start(); lfo.start();
      siren = { o, lfo, g };
    } else if (!on && siren) {
      const s = siren; siren = null;
      s.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.3);
      setTimeout(() => { try { s.o.stop(); s.lfo.stop(); } catch (e) { /* stopped */ } }, 1500);
    }
  }

  /* Generative score: 118 bpm sixteenth grid, intensity layers 0 to 3 */
  const M = { level: 0, lastLv: 0, step: 0, next: 0, bar: -1, pad: [] as OscillatorNode[], drone: null as OscillatorNode | null };
  const BPM = 118;
  const STEP = 60 / BPM / 4;
  // 8-bar A Phrygian / harmonic minor progression: Am - Bb - F - E | Am - Gm - F - E
  const PROG = [0, 1, -4, -5, 0, -2, -4, -5];
  const CHORD = [
    [0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7],
    [0, 3, 7], [0, 3, 7], [0, 4, 7], [0, 4, 7],
  ];
  const BASS_PAT_LV2 = [1, 0, 1, 0, 1, 0, 2, 0, 1, 0, 1, 1, 0, 1, 2, 0];
  const BASS_PAT_LV3 = [1, 0, 1, 1, 1, 1, 2, 0, 1, 1, 2, 1, 1, 1, 2, 1];
  const ARP_LV2 = [0, 7, 12, 8, 7, 3, 1, 3];
  const ARP_LV3 = [0, 12, 7, 1, 12, 6, 3, 1];
  const mf = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
  let padFilter: BiquadFilterNode, padGain: GainNode, droneGain: GainNode;
  let musicDuck: GainNode, mDelay: DelayNode, mVerbSend: GainNode;
  let musicTimer: number | undefined;

  function startMusic(ctx: AudioContext) {
    M.pad = [];
    M.bar = -1;
    M.lastLv = M.level;

    // Dedicated music ducking bus so kicks punch through bass, pad, and stabs
    musicDuck = ctx.createGain();
    musicDuck.gain.value = 1;
    musicDuck.connect(music);

    // Compact dark facility reverb dedicated to the music bus
    const mVerb = ctx.createConvolver();
    const mvLen = Math.floor(ctx.sampleRate * 1.4);
    const mvIr = ctx.createBuffer(2, mvLen, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = mvIr.getChannelData(c);
      for (let i = 0; i < mvLen; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / mvLen, 3.8);
    }
    mVerb.buffer = mvIr;
    mVerbSend = ctx.createGain();
    mVerbSend.gain.value = 0.24;
    mVerbSend.connect(mVerb);
    mVerb.connect(musicDuck);

    // Beat-synced dotted-eighth delay with band-limited feedback
    mDelay = ctx.createDelay(1);
    mDelay.delayTime.value = STEP * 3;
    const fb = ctx.createGain(); fb.gain.value = 0.36;
    const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2100;
    const dh = ctx.createBiquadFilter(); dh.type = 'highpass'; dh.frequency.value = 240;
    mDelay.connect(dh); dh.connect(dl); dl.connect(fb); fb.connect(mDelay); dl.connect(musicDuck);

    // Brooding sub-drone
    const drone = ctx.createOscillator();
    drone.type = 'triangle';
    drone.frequency.value = mf(33);
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass'; droneFilter.frequency.value = 135; droneFilter.Q.value = 1.2;
    droneGain = ctx.createGain();
    droneGain.gain.value = 0.0001;
    drone.connect(droneFilter); droneFilter.connect(droneGain); droneGain.connect(musicDuck);
    drone.start();
    M.drone = drone;

    // Detuned Phrygian brassy pad
    padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 340; padFilter.Q.value = 1.35;
    padGain = ctx.createGain(); padGain.gain.value = 0.0001;
    padFilter.connect(padGain); padGain.connect(musicDuck);
    for (let i = 0; i < 6; i++) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = (i % 2 ? 1 : -1) * (8 + i * 1.1);
      o.frequency.value = mf(45);
      const g = ctx.createGain(); g.gain.value = 0.048;
      o.connect(g); g.connect(padFilter); o.start();
      M.pad.push(o);
    }
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
    const lg = ctx.createGain(); lg.gain.value = 190;
    lfo.connect(lg); lg.connect(padFilter.frequency); lfo.start();
    padGain.gain.setTargetAtTime(0.46, ctx.currentTime, 1.8);
    droneGain.gain.setTargetAtTime(0.18, ctx.currentTime, 1.6);

    M.next = ctx.currentTime + 0.1;
    if (musicTimer === undefined) musicTimer = window.setInterval(schedule, 25);
  }

  function duck(t: number, depth: number, release = 0.18) {
    musicDuck.gain.cancelScheduledValues(t);
    musicDuck.gain.setValueAtTime(1, t);
    musicDuck.gain.linearRampToValueAtTime(depth, t + 0.008);
    musicDuck.gain.exponentialRampToValueAtTime(1, t + release);
  }

  function kick(t: number, vol: number, heavy: boolean) {
    tone(t, 'sine', heavy ? 172 : 148, 36, heavy ? 0.24 : 0.19, vol, music);
    tone(t, 'triangle', heavy ? 320 : 250, 68, 0.055, vol * 0.42, music);
    if (heavy) noise(t, 0.018, 'highpass', 2800, 1400, 0.7, vol * 0.14, music, 0.001);
    duck(t, heavy ? 0.42 : 0.58, heavy ? 0.2 : 0.16);
  }

  function snare(t: number, vol: number, ghost = false) {
    const dur = ghost ? 0.075 : 0.165;
    noise(t, dur, 'bandpass', ghost ? 2200 : 1950, 760, ghost ? 1.2 : 0.75, vol, music);
    tone(t, 'triangle', ghost ? 250 : 225, 92, ghost ? 0.05 : 0.095, vol * 0.55, music);
    if (!ghost) {
      noise(t, 0.11, 'highpass', 3600, 2200, 0.5, vol * 0.34, mVerbSend);
    }
  }

  function hat(t: number, open: boolean, vol: number) {
    noise(t, open ? 0.12 : 0.032, 'highpass', open ? 6500 : 8200, open ? 5400 : 7600, 0.5, vol, music, 0.001);
  }

  function clang(t: number, baseFreq: number, vol: number) {
    tone(t, 'square', baseFreq, baseFreq * 0.96, 0.24, vol * 0.32, mVerbSend);
    tone(t, 'triangle', baseFreq * 1.414, baseFreq * 1.38, 0.2, vol * 0.28, mDelay);
    noise(t, 0.12, 'bandpass', baseFreq * 2.2, baseFreq * 1.5, 2.8, vol * 0.36, music);
  }

  function bassHit(ctx: AudioContext, t: number, midi: number, dur: number, cutoff: number, q: number, vol: number) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.Q.value = q;
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(115, t + dur);
    f.connect(musicDuck);
    const freq = mf(midi);
    tone(t, 'sawtooth', freq, freq, dur, vol, f);
    tone(t, 'triangle', freq * 0.5, freq * 0.5, dur * 0.92, vol * 0.7, musicDuck);
  }

  function stab(ctx: AudioContext, t: number, rootMidi: number, chord: readonly number[], dur: number, cutoff: number, vol: number) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.Q.value = 1.8;
    f.frequency.setValueAtTime(cutoff, t);
    f.frequency.exponentialRampToValueAtTime(220, t + dur);
    f.connect(musicDuck);
    f.connect(mDelay);
    f.connect(mVerbSend);
    for (let i = 0; i < chord.length; i++) {
      const freq = mf(rootMidi + chord[i]);
      tone(t, 'sawtooth', freq, freq * 0.996, dur, vol * 0.55, f, 0.008);
      tone(t, 'sawtooth', freq * 1.006, freq, dur, vol * 0.45, f, 0.008);
    }
  }

  function impact(t: number, heavy: boolean) {
    tone(t, 'sine', heavy ? 98 : 82, 28, heavy ? 0.72 : 0.48, heavy ? 0.48 : 0.32, music);
    noise(t, heavy ? 0.65 : 0.4, 'lowpass', heavy ? 2200 : 1200, 140, 0.7, heavy ? 0.22 : 0.14, mVerbSend, 0.006);
  }

  function setMusic(level: 0 | 1 | 2 | 3) { M.level = level; }

  function schedule() {
    if (!ctx || document.hidden || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (M.next < now) {
      const missed = Math.ceil((now - M.next) / STEP);
      M.step += missed;
      M.next += missed * STEP;
    }
    while (M.next < now + 0.14) {
      playStep(ctx, M.step, M.next);
      M.next += STEP;
      M.step++;
    }
  }

  function playStep(ctx: AudioContext, step: number, t: number) {
    const lv = M.level;
    const bar = Math.floor(step / 16);
    const barIdx = bar % PROG.length;
    const s = step % 16;
    const root = 45 + PROG[barIdx];
    const ch = CHORD[barIdx];

    // Escalation impact when entering combat or boss phase
    if (lv > M.lastLv && lv >= 2) {
      impact(t, lv >= 3);
      if (lv >= 3) clang(t, 220, 0.24);
    }
    M.lastLv = lv;

    if (bar !== M.bar) {
      M.bar = bar;
      M.pad.forEach((o, i) => {
        const n = root + ch[i % 3] + (i >= 3 ? 12 : 0) - 12;
        o.frequency.setTargetAtTime(mf(n), t, 0.22);
      });
      M.drone?.frequency.setTargetAtTime(mf(root - 12), t, 0.28);
      padFilter.frequency.setTargetAtTime(
        lv >= 3 ? 1180 : lv >= 2 ? 760 : lv === 1 ? 480 : 340,
        t,
        0.55,
      );
      padGain.gain.setTargetAtTime(lv >= 3 ? 0.56 : lv >= 2 ? 0.44 : lv === 1 ? 0.42 : 0.46, t, 0.5);
      droneGain.gain.setTargetAtTime(lv >= 3 ? 0.26 : lv >= 2 ? 0.2 : 0.17, t, 0.5);
    }

    // Level 0: menu / cold containment ambience with sparse radar pings
    if (lv === 0) {
      if (s === 0 && Math.random() < 0.65) {
        const sc = [0, 1, 3, 7, 8, 12, 13];
        const n = root + 24 + core.pick(sc);
        tone(t, 'sine', mf(n), mf(n), 1.4, 0.042, mDelay, 0.015);
        tone(t, 'sine', mf(n), mf(n), 1.4, 0.048, musicDuck, 0.015);
      }
      if (s === 10 && barIdx % 2 === 1 && Math.random() < 0.5) {
        clang(t, 165, 0.08);
      }
      return;
    }

    // Level 1: tense prep / heartbeat pulse and muted clockwork ostinato
    if (lv === 1) {
      if (s === 0 || s === 8) kick(t, s === 0 ? 0.34 : 0.26, false);
      if (s === 2 && barIdx % 2 === 1) kick(t, 0.2, false);
      if (s % 2 === 0) {
        const n = root - 12 + (s === 14 ? 1 : 0);
        bassHit(ctx, t, n, 0.16, s % 4 === 0 ? 520 : 340, 3.2, s % 4 === 0 ? 0.15 : 0.11);
      }
      if (s % 4 === 2) hat(t, false, 0.04);
      if (s === 12 && barIdx % 4 === 3) clang(t, 185, 0.1);
      return;
    }

    // Level 2 (Combat) & Level 3 (Boss): full driving industrial lockdown groove
    const boss = lv >= 3;
    const isTurn = barIdx === 3 || barIdx === 7;
    const oddBar = barIdx % 2 === 1;

    // Kick: pounding 4-on-the-floor + syncopated drive
    const doKick =
      s % 4 === 0 ||
      (oddBar && s === 14) ||
      (boss && isTurn && s === 15);
    if (doKick) {
      const accent = s === 0 || s === 8;
      kick(t, boss ? (accent ? 0.62 : 0.54) : (accent ? 0.56 : 0.48), boss || accent);
    }

    // Snare & turnaround fills
    if (s === 4 || s === 12) snare(t, boss ? 0.2 : 0.16);
    if (!boss && oddBar && (s === 7 || s === 15)) snare(t, 0.075, true);
    if (boss && isTurn && s >= 12) snare(t, 0.11 + (s - 12) * 0.032, s < 14);

    // Hi-hats: accented offbeat open hats + 16th-note pulse
    if (s % 2 === 1) {
      hat(t, false, s % 4 === 3 ? (boss ? 0.068 : 0.048) : (boss ? 0.046 : 0.034));
    } else if (s === 2 || s === 10 || (boss && s === 14)) {
      hat(t, true, boss ? 0.06 : 0.042);
    } else if (boss) {
      hat(t, false, 0.028);
    }

    // Bass: EBM / industrial 16th-note ostinato
    const pat = boss ? BASS_PAT_LV3 : BASS_PAT_LV2;
    const bv = pat[s];
    if (bv > 0) {
      const octaveUp = bv === 2;
      const tensionStep = isTurn && s >= 12 ? 1 : 0; // Phrygian b2 pull into Am
      const n = root - 12 + (octaveUp ? 12 : 0) + tensionStep;
      const cutoff = boss
        ? (octaveUp ? 2250 : s % 4 === 0 ? 1850 : 1250)
        : (octaveUp ? 1550 : s % 4 === 0 ? 1200 : 820);
      bassHit(ctx, t, n, STEP * (boss ? 1.15 : 1.3), cutoff, boss ? 6.8 : 5.2, boss ? 0.18 : 0.16);
    }

    // Industrial metallic clangs for mechanical dread
    if ((s === 0 && barIdx % 2 === 0) || (boss && s === 6 && oddBar)) {
      clang(t, boss ? (s === 0 ? 210 : 280) : 175, boss ? 0.18 : 0.12);
    }

    // Brassy dissonant power stabs (bar downbeats and boss offbeats)
    if (s === 0 && (boss || barIdx % 2 === 0)) {
      stab(ctx, t, root - 12, boss && isTurn ? [0, 7, 13] : [0, 7, 12], boss ? 0.6 : 0.45, boss ? 1850 : 1250, boss ? 0.075 : 0.048);
    } else if (boss && s === 10 && isTurn) {
      stab(ctx, t, root - 12, [0, 6, 12], 0.34, 1550, 0.062);
    }

    // Driving Phrygian synth ostinato arp synced into dotted-8th delay
    if (s % 2 === 0) {
      const seq = boss ? ARP_LV3 : ARP_LV2;
      const idx = (s / 2) % seq.length;
      let offset = seq[idx];
      if (ch[1] === 4 && offset === 3) offset = 4;
      const n = root + 12 + offset;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = boss ? 3.5 : 2.2;
      f.frequency.setValueAtTime(boss ? 2600 : 1750, t);
      f.frequency.exponentialRampToValueAtTime(480, t + 0.11);
      f.connect(musicDuck);
      f.connect(mDelay);
      tone(t, boss ? 'sawtooth' : 'square', mf(n), mf(n), 0.11, boss ? 0.032 : 0.024, f);
    }
  }

  return { listener, attach, init, setVolumes, play, siren: setSiren, setMusic };
})();
