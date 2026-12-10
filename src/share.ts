export interface SharePayload {
  title: string;
  text: string;
  url: string;
  file?: File | null;
}

export type ShareOutcome = 'native' | 'copied-card' | 'copied' | 'downloaded' | 'cancelled' | 'failed';

export interface ReportCardData {
  lang: 'en' | 'zh';
  outcome: 'win' | 'kia' | 'lost';
  resultTitle: string;
  modeTag: string;
  callsign: string;
  version: string;
  newBest: boolean;
  stats: readonly (readonly [string, string | number])[];
}

export function buildShareUrl(roomCode?: string): string {
  const url = new URL(location.origin + location.pathname);
  if (roomCode) url.searchParams.set('room', roomCode);
  return url.toString();
}

function drawFoundationMark(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.34, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);
    ctx.fillRect(-r * 0.14, -r * 1.02, r * 0.28, r * 0.26);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.42);
    ctx.lineTo(-r * 0.16, -r * 0.68);
    ctx.lineTo(r * 0.16, -r * 0.68);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]): void {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

export async function buildReportCardFile(data: ReportCardData): Promise<File | null> {
  if (typeof document === 'undefined') return null;
  const W = 1200;
  const H = 675;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const accent = data.outcome === 'win' ? '#7ee0a0' : data.outcome === 'lost' ? '#ff6a3d' : '#e9a23b';
  const uiFont = '"Chakra Petch", Inter, "PingFang SC", "Microsoft YaHei", sans-serif';
  const monoFont = '"IBM Plex Mono", ui-monospace, Consolas, "PingFang SC", monospace';

  // Flat base background
  ctx.fillStyle = '#0b0e11';
  ctx.fillRect(0, 0, W, H);

  // Outer panel surface
  ctx.fillStyle = '#12171d';
  roundRect(ctx, 40, 36, W - 80, H - 72, 16);
  ctx.fill();

  // Top accent indicator strip
  ctx.fillStyle = accent;
  roundRect(ctx, 40, 36, W - 80, 6, [16, 16, 0, 0]);
  ctx.fill();

  // Header brand + operative
  drawFoundationMark(ctx, 108, 106, 26, '#e9a23b');

  ctx.fillStyle = '#eceef0';
  ctx.font = `700 26px ${uiFont}`;
  ctx.fillText('SITE-109 LOCKDOWN', 150, 104);

  ctx.fillStyle = '#98a1ab';
  ctx.font = `600 16px ${monoFont}`;
  ctx.fillText(`${data.callsign} · v${data.version}`, 150, 130);

  // Mode & Difficulty badge on top-right
  ctx.font = `600 18px ${monoFont}`;
  const modeW = ctx.measureText(data.modeTag).width + 34;
  ctx.fillStyle = '#1a222b';
  roundRect(ctx, W - 84 - modeW, 82, modeW, 42, 8);
  ctx.fill();
  ctx.fillStyle = '#5cc6ff';
  ctx.fillText(data.modeTag, W - 84 - modeW + 17, 109);

  // Outcome headline
  ctx.fillStyle = accent;
  ctx.font = `800 54px ${uiFont}`;
  ctx.fillText(data.resultTitle, 84, 224);

  if (data.newBest) {
    const tag = data.lang === 'zh' ? '刷新个人纪录' : 'NEW RECORD';
    const titleW = ctx.measureText(data.resultTitle).width;
    const tagX = Math.min(W - 260, 84 + titleW + 24);
    ctx.font = `700 18px ${monoFont}`;
    const tagW = ctx.measureText(tag).width + 28;
    ctx.fillStyle = '#e9a23b28';
    roundRect(ctx, tagX, 186, tagW, 38, 6);
    ctx.fill();
    ctx.fillStyle = '#e9a23b';
    ctx.fillText(tag, tagX + 14, 211);
  }

  // 3x2 Stat blocks
  const cols = 3;
  const gapX = 18;
  const gapY = 18;
  const gridX = 84;
  const gridY = 264;
  const cardW = (W - 168 - gapX * (cols - 1)) / cols;
  const cardH = 126;

  data.stats.slice(0, 6).forEach(([label, val], idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = gridX + col * (cardW + gapX);
    const y = gridY + row * (cardH + gapY);

    ctx.fillStyle = '#181f28';
    roundRect(ctx, x, y, cardW, cardH, 10);
    ctx.fill();

    if (idx === 0) {
      ctx.fillStyle = '#e9a23b';
      roundRect(ctx, x, y + 18, 4, cardH - 36, 2);
      ctx.fill();
    }

    ctx.fillStyle = '#98a1ab';
    ctx.font = `600 17px ${monoFont}`;
    ctx.fillText(label, x + 24, y + 44);

    ctx.fillStyle = idx === 0 ? '#e9a23b' : '#eceef0';
    ctx.font = `700 38px ${monoFont}`;
    ctx.fillText(String(val), x + 24, y + 98);
  });

  // Footer strip
  ctx.fillStyle = '#141a21';
  roundRect(ctx, 40, H - 96, W - 80, 60, [0, 0, 16, 16]);
  ctx.fill();

  ctx.fillStyle = '#98a1ab';
  ctx.font = `500 17px ${monoFont}`;
  ctx.fillText('SCP-173 · SCP-049 · SCP-106  |  SECURE CONTAIN PROTECT', 84, H - 59);

  ctx.fillStyle = '#eceef0';
  ctx.font = `600 18px ${monoFont}`;
  const hostText = location.host || 'site109.click';
  const hostW = ctx.measureText(hostText).width;
  ctx.fillText(hostText, W - 84 - hostW, H - 59);

  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return null;
  return new File([blob], `site109-report-v${data.version}.png`, { type: 'image/png' });
}

function downloadFile(file: File): void {
  const href = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = href;
  link.download = file.name;
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(href);
    link.remove();
  }, 1500);
}

export async function dispatchShare(payload: SharePayload): Promise<ShareOutcome> {
  const nav = navigator as Navigator & {
    canShare?: (data?: ShareData) => boolean;
    share?: (data?: ShareData) => Promise<void>;
  };

  if (typeof nav.share === 'function') {
    const shareData: ShareData = {
      title: payload.title,
      text: payload.text,
      url: payload.url,
    };
    if (payload.file && typeof nav.canShare === 'function' && nav.canShare({ files: [payload.file] })) {
      shareData.files = [payload.file];
    }
    try {
      await nav.share(shareData);
      return 'native';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
      // Fall through to clipboard + download fallback
    }
  }

  let savedFile = false;
  if (payload.file) {
    try {
      downloadFile(payload.file);
      savedFile = true;
    } catch {
      savedFile = false;
    }
  }

  let copied = false;
  if (navigator.clipboard?.writeText) {
    try {
      const fullText = payload.text.includes(payload.url)
        ? payload.text
        : `${payload.text}\n${payload.url}`;
      await navigator.clipboard.writeText(fullText);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (savedFile && copied) return 'copied-card';
  if (copied) return 'copied';
  if (savedFile) return 'downloaded';
  return 'failed';
}
