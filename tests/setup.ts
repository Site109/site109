import { vi } from 'vitest';

function createGradientMock() {
  return {
    addColorStop: vi.fn(),
  };
}

export function createCanvas2dMock() {
  const base: Record<string, unknown> = {
    canvas: { width: 300, height: 150 },
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: true,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    shadowBlur: 0,
    shadowColor: 'transparent',
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    translate: vi.fn(),
    transform: vi.fn(),
    setTransform: vi.fn(),
    resetTransform: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    ellipse: vi.fn(),
    rect: vi.fn(),
    roundRect: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    clip: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    drawImage: vi.fn(),
    setLineDash: vi.fn(),
    getLineDash: vi.fn(() => []),
    createRadialGradient: vi.fn(() => createGradientMock()),
    createLinearGradient: vi.fn(() => createGradientMock()),
    createPattern: vi.fn(() => ({})),
    measureText: vi.fn((text: string) => ({ width: String(text).length * 8 })),
    createImageData: vi.fn((w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    })),
    getImageData: vi.fn((_x: number, _y: number, w: number, h: number) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(w * h * 4),
    })),
    putImageData: vi.fn(),
  };
  return new Proxy(base, {
    get(target, prop) {
      if (typeof prop === 'string' && !(prop in target)) {
        target[prop] = vi.fn();
      }
      return target[prop as string];
    },
  }) as unknown as CanvasRenderingContext2D;
}

class MockAudioParam {
  value = 0;
  setValueAtTime = vi.fn(() => this);
  linearRampToValueAtTime = vi.fn(() => this);
  exponentialRampToValueAtTime = vi.fn(() => this);
  setTargetAtTime = vi.fn(() => this);
  cancelScheduledValues = vi.fn(() => this);
}

class MockAudioNode {
  constructor(readonly context: MockAudioContext) {}
  connect = vi.fn((dest: unknown) => dest);
  disconnect = vi.fn();
}

export class MockAudioContext {
  state: AudioContextState = 'running';
  private readonly startedAt = Date.now();
  get currentTime() {
    return (Date.now() - this.startedAt) / 1000;
  }
  sampleRate = 44100;
  destination = new MockAudioNode(this);
  listener = {};
  addEventListener = vi.fn();
  removeEventListener = vi.fn();
  resume = vi.fn(async () => { this.state = 'running'; });
  suspend = vi.fn(async () => { this.state = 'suspended'; });
  close = vi.fn(async () => { this.state = 'closed'; });

  createGain() {
    return Object.assign(new MockAudioNode(this), { gain: new MockAudioParam() });
  }
  createOscillator() {
    return Object.assign(new MockAudioNode(this), {
      type: 'sine',
      frequency: new MockAudioParam(),
      detune: new MockAudioParam(),
      start: vi.fn(),
      stop: vi.fn(),
    });
  }
  createBiquadFilter() {
    return Object.assign(new MockAudioNode(this), {
      type: 'lowpass',
      frequency: new MockAudioParam(),
      Q: new MockAudioParam(),
      gain: new MockAudioParam(),
    });
  }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    const channelData = new Float32Array(length);
    return {
      length,
      sampleRate,
      numberOfChannels: _channels,
      getChannelData: () => channelData,
    };
  }
  createBufferSource() {
    return Object.assign(new MockAudioNode(this), {
      buffer: null,
      loop: false,
      playbackRate: new MockAudioParam(),
      start: vi.fn(),
      stop: vi.fn(),
    });
  }
  createStereoPanner() {
    return Object.assign(new MockAudioNode(this), { pan: new MockAudioParam() });
  }
  createConvolver() {
    return Object.assign(new MockAudioNode(this), { buffer: null, normalize: true });
  }
  createDelay() {
    return Object.assign(new MockAudioNode(this), { delayTime: new MockAudioParam() });
  }
  createDynamicsCompressor() {
    return Object.assign(new MockAudioNode(this), {
      threshold: new MockAudioParam(),
      knee: new MockAudioParam(),
      ratio: new MockAudioParam(),
      attack: new MockAudioParam(),
      release: new MockAudioParam(),
    });
  }
}

const canvasContexts = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();

if (typeof HTMLCanvasElement !== 'undefined') {
  HTMLCanvasElement.prototype.getContext = function getContext(this: HTMLCanvasElement, kind: string) {
    if (kind !== '2d') return null;
    let cached = canvasContexts.get(this);
    if (!cached) {
      const mock = createCanvas2dMock() as unknown as Record<string, unknown>;
      mock.canvas = this;
      cached = mock as unknown as CanvasRenderingContext2D;
      canvasContexts.set(this, cached);
    }
    return cached;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;

  HTMLCanvasElement.prototype.toBlob = function toBlob(callback: BlobCallback, type = 'image/png') {
    callback(new Blob([new Uint8Array([137, 80, 78, 71])], { type }));
  };
}

if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'AudioContext', {
    configurable: true,
    writable: true,
    value: MockAudioContext,
  });
  Object.defineProperty(window, 'webkitAudioContext', {
    configurable: true,
    writable: true,
    value: MockAudioContext,
  });
  if (typeof window.matchMedia !== 'function') {
    window.matchMedia = vi.fn((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })) as unknown as typeof window.matchMedia;
  }
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
    } as unknown as typeof ResizeObserver;
  }
  if (!('inert' in HTMLElement.prototype)) {
    Object.defineProperty(HTMLElement.prototype, 'inert', {
      configurable: true,
      writable: true,
      value: false,
    });
  }
  if (typeof navigator !== 'undefined') {
    if (typeof navigator.getGamepads !== 'function') {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        writable: true,
        value: vi.fn(() => []),
      });
    }
    if (typeof navigator.vibrate !== 'function') {
      Object.defineProperty(navigator, 'vibrate', {
        configurable: true,
        writable: true,
        value: vi.fn(() => true),
      });
    }
  }
  if (typeof globalThis.Path2D === 'undefined') {
    globalThis.Path2D = class {
      moveTo = vi.fn();
      lineTo = vi.fn();
      closePath = vi.fn();
      arc = vi.fn();
      rect = vi.fn();
    } as unknown as typeof Path2D;
  }
  if (typeof URL.createObjectURL !== 'function') {
    URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  }
  if (typeof URL.revokeObjectURL !== 'function') {
    URL.revokeObjectURL = vi.fn();
  }
  if (typeof HTMLAnchorElement !== 'undefined') {
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function clickWithoutBlobNav(this: HTMLAnchorElement) {
      if (this.hasAttribute('download') || this.href.startsWith('blob:')) return;
      return origClick.call(this);
    };
  }
}
