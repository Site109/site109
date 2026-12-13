import { CHANGELOG } from './changelog';
import * as core from './core';
import * as data from './data';
import type { SiteMap } from './map';
import * as translations from './i18n';

const t = translations.t;
const node = core.createEl;

export type ManualTab = 'controls' | 'hostiles' | 'anomalies';

/** Deployment overview shares the radar floor and the collision map's wall outlines. */
export function renderFacilityPlan(canvas: HTMLCanvasElement, site: SiteMap) {
  if (!site.miniCanvas) return;
  const g = core.canvasContext(canvas);
  const scale = canvas.width / site.pw;
  g.save();
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.drawImage(site.miniCanvas, 0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = '#82bfde';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = 'source-over';
  g.scale(scale, scale);
  g.strokeStyle = '#90c4dcab';
  g.lineWidth = 1.5 / scale;
  g.beginPath();
  for (const [axis, edge, start, end] of site.wallEdges) {
    if (axis === 'h') { g.moveTo(start, edge); g.lineTo(end, edge); }
    else { g.moveTo(edge, start); g.lineTo(edge, end); }
  }
  g.stroke();
  g.fillStyle = '#ff784d';
  for (const entries of Object.values(site.entries)) {
    for (const point of entries) {
      core.circle(g, point.x, point.y, 5 / scale);
      g.fill();
    }
  }
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 192px monospace';
  for (const cell of site.cells) {
    g.fillStyle = '#86dfab';
    g.fillRect(cell.x - 134, cell.y - 128, 268, 256);
    g.fillStyle = '#122922';
    g.fillText(cell.label, cell.x, cell.y + 10);
  }
  g.fillStyle = '#ffc461';
  g.strokeStyle = '#ffc461';
  core.circle(g, site.start.x, site.start.y, 47); g.fill();
  core.circle(g, site.start.x, site.start.y, 90); g.stroke();
  g.restore();
}

export function renderStatsGrid(container: HTMLElement, values: readonly (readonly [string, number | string])[]): void {
  container.replaceChildren(...values.map(([name, value]) => {
    const block = node('div');
    block.append(node('span', t(name)), node('strong', value));
    return block;
  }));
}

export function renderManualView(
  tabsEl: HTMLElement,
  contentEl: HTMLElement,
  activeTab: ManualTab,
  onSelectTab: (tab: ManualTab) => void,
): void {
  core.renderTabStrip(
    tabsEl,
    (['controls', 'hostiles', 'anomalies'] as const).map(key => [key, t('man_' + key)] as const),
    activeTab,
    onSelectTab,
  );
  contentEl.replaceChildren();
  if (activeTab === 'controls') {
    const keys = [
      ['move', 'W A S D'], ['aim', core.settings.lang === 'zh' ? '鼠标与左键' : 'Mouse and left click'],
      ['dash', 'Space'], ['reload', 'R'], ['weapons', '1–6'], ['grenade', 'G'], ['interact', 'E'],
      ['items', 'Q / F / C'], ['sentry', 'X'], ['pause', 'Esc / P'],
    ];
    const dl = node('dl', null, 'control-list');
    for (const [key, keycap] of keys) dl.append(node('dt', t('k_' + key)), node('dd', keycap));
    contentEl.append(dl, node('p', t('man_tip'), 'manual-tip'), node('h3', t('man_devices')),
      node('p', t('man_pad')), node('p', t('man_touch')));
    return;
  }
  const cards = node('div', null, 'manual-cards');
  const keys = activeTab === 'hostiles'
    ? Object.keys(data.ENEMY).filter(key => key !== 'pylon' && key !== 'zombie').map(key => 'h_' + key)
    : ['173', '049', '106', '500', '018', '207'].map(key => 'an_' + key);
  for (const key of keys) {
    const article = node('article', null, 'manual-card');
    const alias = translations.STR.en[key + '_n'] ? '  ' + t(key + '_n') : '';
    article.append(node('h3', t(key) + alias), node('p', t(key + '_d')));
    cards.append(article);
  }
  contentEl.append(cards);
}

export function renderChangelogView(currentEl: HTMLElement, listEl: HTMLElement): void {
  const lang = core.settings.lang === 'zh' ? 'zh' : 'en';
  const currentVersion = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.2.0';
  currentEl.textContent = t('cl_current', { v: currentVersion });
  listEl.replaceChildren(...CHANGELOG.map((entry, idx) => {
    const card = node('article', null, 'changelog-entry');
    if (idx === 0) card.dataset.latest = 'true';
    const head = node('div', null, 'changelog-head');
    const ver = node('strong', 'v' + entry.version);
    if (idx === 0) ver.append(node('span', t('cl_latest'), 'changelog-tag'));
    head.append(ver, node('span', entry.date));
    const title = node('p', entry.title[lang], 'changelog-title');
    const list = node('ul');
    for (const item of entry.items[lang]) list.append(node('li', item));
    card.append(head, title, list);
    return card;
  }));
}
