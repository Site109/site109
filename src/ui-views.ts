import { CHANGELOG } from './changelog';
import * as core from './core';
import * as data from './data';
import * as translations from './i18n';

const t = translations.t;
const node = core.createEl;

export type ManualTab = 'controls' | 'hostiles' | 'anomalies';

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
  const currentVersion = typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.0-dev';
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
