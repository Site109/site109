import { canvasContext, circle, drawHazardStripes, seeded, TAU } from './core';

type Paint = string | CanvasGradient;
export const PLATE_RADIUS = 142;
export const SEAL_RADIUS = 76;
export const LAMP_RADIUS = 117;

/** Recessed steel deck around the atrium seal. Keep individual fasteners and wear
 * in a single cached stamp so the close-up and the playable floor agree. */
export function makeDeck() {
  const canvas = document.createElement('canvas');
  const size = PLATE_RADIUS * 2;
  canvas.width = canvas.height = size * 3;
  const g = canvasContext(canvas);
  g.setTransform(3, 0, 0, 3, canvas.width / 2, canvas.height / 2);
  const disk = (r: number, color: Paint) => {
    g.fillStyle = color;
    circle(g, 0, 0, r);
    g.fill();
  };
  const arc = (r: number, w: number, color: Paint, a = 0, b = TAU) => {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.beginPath();
    g.arc(0, 0, r, a, b);
    g.stroke();
  };
  const repeat = (n: number, draw: (i: number) => void) => {
    g.save();
    for (let i = 0; i < n; i++) {
      draw(i);
      g.rotate(TAU / n);
    }
    g.restore();
  };
  const steel = g.createLinearGradient(-80, -110, 66, 112);
  steel.addColorStop(0, '#9daab0');
  steel.addColorStop(.26, '#455058');
  steel.addColorStop(.54, '#242b30');
  steel.addColorStop(.82, '#59616a');
  steel.addColorStop(1, '#1b2227');
  const bolt = (x: number, y: number) => {
    g.fillStyle = '#090d11';
    circle(g, x, y, 1.65); g.fill();
    g.fillStyle = '#616970';
    circle(g, x, y - .25, 1.1); g.fill();
    g.fillStyle = '#adb6b9';
    g.fillRect(x - .75, y - 1.1, 1.4, .4);
  };

  disk(141, '#0b1014');
  arc(140, 1, steel);
  arc(136, 5, '#313b42');
  arc(132, .65, '#adb6bb');
  repeat(144, i => {
    g.fillStyle = i % 6 === 0 ? '#d2c8a6' : '#91989b';
    g.fillRect(133, -.36, i % 6 === 0 ? 5 : 2.5, .72);
  });
  // Segmented outer race and diagonal safety paint
  repeat(12, i => {
    arc(117, 24, steel, .012, .512);
    arc(127, .6, '#ced9df77', .016, .508);
    arc(109, 1, '#07090b99', .02, .5);
    g.save();
    g.rotate(TAU / 24);
    bolt(124, -25); bolt(124, 25);
    bolt(111, -23); bolt(111, 23);
    if (i % 3 === 1) {
      g.fillStyle = '#12181c'; g.fillRect(110, -21, 14, 42);
      for (let j = -19; j < 20; j += 3) {
        g.fillStyle = '#080b0e'; g.fillRect(111, j, 11, 1.9);
        g.fillStyle = '#687077'; g.fillRect(111, j + 1.9, 11, .5);
      }
    } else {
      g.rotate(Math.PI / 2);
      drawHazardStripes(g, -19, -122, 38, 9, '#15191c', '#d29136', 8, 4);
    }
    g.restore();
  });
  repeat(4, () => {
    g.fillStyle = '#06090d';
    g.fillRect(103, -13, 32, 26);
    g.fillStyle = steel;
    g.fillRect(105, -12, 28, 23);
    g.fillStyle = '#11161a';
    g.fillRect(108, -9, 22, 17);
    g.fillStyle = '#8b969c';
    g.fillRect(109, -8, 19, 1);
    g.fillStyle = '#af3528';
    g.fillRect(LAMP_RADIUS - 2, -6, 4, 12);
    bolt(126, 0);
  });
  arc(100, 4, steel);
  arc(96, 1, '#77848c');
  repeat(36, () => {
    g.fillStyle = '#505961';
    g.fillRect(91, -1.6, 4, 3.2);
  });
  disk(90, steel);
  disk(88, '#141a20');
  const face = g.createRadialGradient(-38, -63, 0, 0, 0, 90);
  face.addColorStop(0, '#56626b');
  face.addColorStop(.6, '#323b41');
  face.addColorStop(1, '#21282f');
  disk(86, face);
  arc(81, .55, '#0c1116');
  repeat(12, () => bolt(83.5, 0));

  const rand = seeded(831);
  // Brushed grain and nicks are deterministic across floor invalidations
  for (let i = 0; i < 3400; i++) {
    const x = rand() * size - PLATE_RADIUS, y = rand() * size - PLATE_RADIUS;
    if (x * x + y * y > 138 * 138) continue;
    g.fillStyle = rand() < .6 ? '#050a1038' : '#d9e4ed20';
    g.fillRect(x, y, .25 + rand() ** 5 * 4, .18 + rand() * .56);
  }
  return canvas;
}

/** Cable trenches and service panels are baked into the ordinary floor chunks. */
export function paintApron(g: CanvasRenderingContext2D, x: number, y: number) {
  g.save();
  g.translate(x, y);
  for (const side of [-1, 1]) {
    g.save();
    g.scale(side, 1);
    for (const sign of [-1, 1]) {
      g.save();
      g.scale(1, sign);
      g.rotate(Math.PI / 4);
      g.fillStyle = '#11161ae6'; g.fillRect(116, -22, 171, 44);
      g.fillStyle = '#818b90'; g.fillRect(121, -22, 165, 1);
      g.fillStyle = '#495057'; g.fillRect(121, 20, 165, 2);
      for (let i = 0; i < 27; i++) {
        const u = 148 + i * 5;
        g.fillStyle = '#343b41'; g.fillRect(u, -19, 2.4, 37);
        g.fillStyle = '#6b7377'; g.fillRect(u, -19, .7, 37);
      }
      g.fillStyle = '#070b10aa'; g.fillRect(148, -2, 134, 3);
      for (const v of [-27, 24]) {
        g.fillStyle = '#cd953d8a'; g.fillRect(148, v, 128, 2);
      }
      g.restore();
    }
    g.fillStyle = '#161c22'; g.fillRect(129, -14, 118, 28);
    for (let j = -10; j < 12; j += 6) {
      g.fillStyle = '#070a0e'; g.fillRect(140, j, 102, 5);
      g.fillStyle = j === -4 ? '#883c2d' : '#454b52'; g.fillRect(140, j, 102, 3);
      g.fillStyle = '#ffffff35'; g.fillRect(140, j, 102, .85);
    }
    for (let u = 150; u < 245; u += 34) {
      g.fillStyle = '#272f35'; g.fillRect(u, -15, 6, 30);
      g.fillStyle = '#737f87'; g.fillRect(u, -15, 1, 30);
    }
    g.restore();
  }
  g.restore();
}
