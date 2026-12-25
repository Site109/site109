import type { DifficultyKey, LeaderboardEntry, LeaderboardResponse } from '../account-contract';
import { CHANGELOG } from '../changelog';
import * as data from '../data';
import { portalAudio } from './audio';
import { DOSSIERS, PORTAL_TEXT } from './i18n';
import type { DossierEntry, PortalLang } from './i18n';
import { TacticalRadar } from './radar';
import { EntityScanner, WeaponBenchCanvas } from './scanners';

interface PortalStats {
  operatives: number;
  sorties: number;
  totalKills: number;
  maxWave: number;
  topScore: number;
}

const WEAPON_LABELS: Record<data.WeaponId, { zh: string; en: string }> = {
  p9: { zh: 'P-9 制式手枪', en: 'P-9 Service Pistol' },
  k17: { zh: 'K-17 突击步枪', en: 'K-17 Carbine' },
  b12: { zh: 'Breach-12 霰弹枪', en: 'Breach-12 Shotgun' },
  lmg: { zh: 'M-60 堡垒轻机枪', en: 'M-60 Bulwark' },
  tesla: { zh: '特斯拉电弧发射器', en: 'Tesla Emitter' },
  lance: { zh: '长枪电磁轨道炮', en: 'Lance Railgun' },
  viper: { zh: '蝰蛇-12 全自动霰弹枪', en: 'Viper-12 Auto Shotgun' },
  rpg: { zh: '破障火箭筒', en: 'Breach RPG' },
  vulcan: { zh: '火神加特林', en: 'Vulcan Rotary' },
};

const HARDWARE_LABELS = {
  zh: ['破片手雷', '自动机枪塔', 'SCP-500 万能药', 'SCP-018 弹力球', 'SCP-207 兴奋可乐', 'Z 战术姿态', 'V 集结信标'],
  en: ['Frag Grenade', 'Auto Sentry', 'SCP-500 Panacea', 'SCP-018 Super Ball', 'SCP-207 Stim Cola', 'Z Squad Posture', 'V Rally Beacon'],
};

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

const initialLang: PortalLang = (() => {
  try {
    const saved = localStorage.getItem('s109_portal_lang');
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {}
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
})();

let lang: PortalLang = initialLang;
let activeChannel = 0;
let breachMode = false;
let activeSpecimen: DossierEntry['id'] = 'scp173';
let activeWeapon: data.WeaponId = 'k17';
let lbMode: 'operation' | 'endless' = 'operation';
let lbDiff: DifficultyKey = 'euclid';
let cachedStats: PortalStats | null = null;
let cachedLeaderboard: LeaderboardEntry[] | null = null;
let lastPing = 'GRID 600 · 440 // READY';

const radar = new TacticalRadar(el<HTMLCanvasElement>('radar-canvas'), (x, y, sector) => {
  lastPing = `${PORTAL_TEXT[lang].ping_label} ${x}:${y} // ${sector}`;
  el('ping-readout').textContent = lastPing;
});
const entityScanner = new EntityScanner(el<HTMLCanvasElement>('specimen-canvas'));
const weaponBench = new WeaponBenchCanvas(el<HTMLCanvasElement>('weapon-canvas'));

function renderText(): void {
  const L = PORTAL_TEXT[lang];
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  document.documentElement.dataset.breach = String(breachMode);

  el('ui-brand').textContent = L.brand;
  el('ui-status-text').textContent = breachMode ? L.status_breach : L.status_contained;
  el('ping-readout').textContent = lastPing;
  el('btn-breach').textContent = breachMode ? L.breach_btn_on : L.breach_btn_off;
  el('btn-breach').dataset.active = String(breachMode);
  el('btn-audio').textContent = portalAudio.enabled ? L.audio_on : L.audio_off;
  el('btn-audio').dataset.active = String(portalAudio.enabled);
  el('btn-lang').textContent = L.lang_btn;
  el('ui-deploy-main').textContent = L.deploy_btn;
  el('ui-deploy-sub').textContent = L.deploy_sub;
  el<HTMLAnchorElement>('btn-deploy').href = location.hostname === 'site109.click' ? '/' : 'https://site109.click/';

  el('nav-01-name').textContent = L.nav_01_name;
  el('nav-02-name').textContent = L.nav_02_name;
  el('nav-03-name').textContent = L.nav_03_name;
  el('nav-04-name').textContent = L.nav_04_name;
  const appVer = typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.0-dev';
  el('version-pill').textContent = `v${appVer}`;
  el('ui-radar-hint').textContent = L.radar_hint;

  el('ui-hero-kicker').textContent = L.hero_kicker;
  el('ui-hero-l1').textContent = L.hero_title_line1;
  el('ui-hero-l2').textContent = L.hero_title_line2;
  el('ui-hero-lead').textContent = L.hero_lead;
  el('ui-redact-hint').textContent = L.redact_hint;

  const prose = el('redacted-prose');
  prose.replaceChildren(
    document.createTextNode(L.redact_1_pre),
    redactNode(L.redact_1_secret),
    document.createTextNode(L.redact_1_post),
    redactNode(L.redact_2_secret),
    document.createTextNode(L.redact_2_post),
    redactNode(L.redact_3_secret),
    document.createTextNode(L.redact_3_post),
  );

  el('ui-modes-title').textContent = L.modes_title;
  el('ui-mode-solo').textContent = L.mode_solo;
  el('ui-mode-solo-tag').textContent = L.mode_solo_tag;
  el('ui-mode-solo-d').textContent = L.mode_solo_desc;
  el('ui-mode-col').textContent = L.mode_col;
  el('ui-mode-col-tag').textContent = L.mode_col_tag;
  el('ui-mode-col-d').textContent = L.mode_col_desc;
  el('ui-mode-end').textContent = L.mode_end;
  el('ui-mode-end-tag').textContent = L.mode_end_tag;
  el('ui-mode-end-d').textContent = L.mode_end_desc;

  el('ui-optics-header').textContent = L.optics_header;
  el('ui-optics-protocol').textContent = L.optics_protocol;
  el('ui-bench-header').textContent = L.bench_header;
  el('btn-test-fire').textContent = L.bench_fire;
  el('ui-bench-items').textContent = L.bench_items;
  el('ui-bench-orders').textContent = L.bench_orders;
  el('ui-intel-header').textContent = L.intel_header;
  el('ui-lb-title').textContent = L.lb_title;
  el('lb-tab-op').textContent = L.lb_tab_op;
  el('lb-tab-end').textContent = L.lb_tab_end;
  el('ui-chronicle-title').textContent = L.chronicle_title;
  el('ui-footer-note').textContent = L.footer_note;
  el('ui-clearance').textContent = L.clearance;

  renderSpecimens();
  renderWeapons();
  renderMetrics();
  renderLeaderboard();
  renderChronicle();
}

function scrambleReveal(node: HTMLElement, target: string): void {
  const glyphs = '#X@%&01/\\';
  let frame = 0;
  const total = 8;
  const tick = () => {
    frame++;
    if (frame >= total) {
      node.textContent = target;
      return;
    }
    const cutoff = Math.floor((frame / total) * target.length);
    let out = target.slice(0, cutoff);
    for (let i = cutoff; i < target.length; i++) {
      out += target[i] === ' ' ? ' ' : glyphs[Math.floor(Math.random() * glyphs.length)];
    }
    node.textContent = out;
    requestAnimationFrame(tick);
  };
  tick();
}

function redactNode(text: string): HTMLElement {
  const span = document.createElement('span');
  span.className = 'redact-bar';
  span.textContent = text;
  const reveal = () => {
    if (!span.classList.contains('revealed')) {
      span.classList.add('revealed');
      scrambleReveal(span, text);
      portalAudio.playSwitch();
    }
  };
  span.addEventListener('pointerenter', reveal);
  span.addEventListener('click', () => {
    if (span.classList.contains('revealed')) span.classList.remove('revealed');
    else reveal();
  });
  return span;
}

function renderSpecimens(): void {
  const list = el('specimen-list');
  list.replaceChildren(...DOSSIERS.map(entry => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spec-btn' + (entry.id === activeSpecimen ? ' active' : '');
    btn.dataset.faction = entry.faction;
    const tag = document.createElement('span');
    tag.textContent = entry.code;
    const title = document.createElement('strong');
    title.textContent = entry.title[lang];
    btn.append(tag, title);
    btn.addEventListener('click', () => {
      activeSpecimen = entry.id;
      entityScanner.setSpecimen(entry.id);
      portalAudio.playSwitch();
      renderSpecimens();
    });
    return btn;
  }));

  const current = DOSSIERS.find(d => d.id === activeSpecimen) || DOSSIERS[0];
  el('spec-code').textContent = current.code;
  el('spec-threat').textContent = current.threat[lang];
  el('spec-title').textContent = `${current.code} · ${current.title[lang]}`;
  el('spec-role').textContent = current.role[lang];
  el('spec-protocol').textContent = current.protocol[lang];

  let hpText = '—';
  let spdText = '—';
  let metaText = '—';
  if (current.id === 'scp173' || current.id === 'scp049' || current.id === 'scp106') {
    hpText = `${data.anomalyMaxHealth(current.id, false)} / ${data.anomalyMaxHealth(current.id, true)}`;
    spdText = current.id === 'scp173' ? 'LEAP 74' : current.id === 'scp049' ? '142 - 172' : 'PHASE 122';
    metaText = current.id === 'scp173' ? '0.42x ARMOR' : current.id === 'scp049' ? '5.2s SURGE' : 'WALL PHASE';
  } else if (current.id === 'vanguard') {
    hpText = `${data.ALLY.vanguard.hp} + ${data.ALLY.vanguard.armor}`;
    spdText = `${data.ALLY.vanguard.speed}`;
    metaText = '28% FRONT';
  } else if (current.id === 'hunter') {
    hpText = `${data.ENEMY.shield.hp} / ${data.ENEMY.adept.hp}`;
    spdText = '1.08x ELITE';
    metaText = '4 / 7 SQUAD';
  } else if (current.id === 'exo') {
    hpText = `${data.ENEMY.exo.hp}`;
    spdText = `${data.ENEMY.exo.speed}`;
    metaText = '2x REAR CRIT';
  } else {
    hpText = `${data.ENEMY.archon.hp}`;
    spdText = `${data.ENEMY.archon.speed}`;
    metaText = 'WARD PYLONS';
  }

  const L = PORTAL_TEXT[lang];
  el('spec-stats').replaceChildren(
    statCell(L.optics_stat_hp, hpText),
    statCell(L.optics_stat_spd, spdText),
    statCell(L.optics_stat_meta, metaText),
  );
}

function statCell(label: string, val: string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'stat-cell';
  const s = document.createElement('span');
  s.textContent = label;
  const b = document.createElement('strong');
  b.textContent = val;
  box.append(s, b);
  return box;
}

function renderWeapons(): void {
  const rack = el('weapon-rack');
  rack.replaceChildren(...data.WEAPONS.map(w => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'wpn-btn' + (w.id === activeWeapon ? ' active' : '');
    const name = document.createElement('strong');
    name.textContent = WEAPON_LABELS[w.id][lang];
    const cost = document.createElement('span');
    cost.textContent = w.cost ? `${w.cost} CR` : 'STD';
    btn.append(name, cost);
    btn.addEventListener('click', () => {
      activeWeapon = w.id;
      weaponBench.setWeapon(w.id);
      portalAudio.playWeapon(w.id);
      renderWeapons();
    });
    return btn;
  }));

  const current = data.WEAPONS.find(w => w.id === activeWeapon) || data.WEAPONS[0];
  const L = PORTAL_TEXT[lang];
  const dmgText = current.pellets > 1 ? `${current.dmg} x ${current.pellets}` : String(current.dmg);
  const magText = current.regen ? `${current.mag} REGEN` : `${current.mag} / ${Number.isFinite(current.reserve) ? current.reserve : 'INF'}`;
  el('weapon-telemetry').replaceChildren(
    statCell(L.bench_dmg, dmgText),
    statCell(L.bench_rate, `${current.rate}/s`),
    statCell(L.bench_mag, magText),
  );

  el('hardware-chips').replaceChildren(...HARDWARE_LABELS[lang].map(label => {
    const chip = document.createElement('span');
    chip.className = 'hw-chip';
    chip.textContent = label;
    return chip;
  }));
}

function renderMetrics(): void {
  const L = PORTAL_TEXT[lang];
  const s = cachedStats;
  el('d1-metrics').replaceChildren(
    metricTile(L.metric_ops, s ? String(s.operatives) : '—'),
    metricTile(L.metric_sorties, s ? String(s.sorties) : '—'),
    metricTile(L.metric_kills, s ? s.totalKills.toLocaleString() : '—'),
    metricTile(L.metric_wave, s ? `W-${s.maxWave}` : '—'),
  );
}

function metricTile(label: string, val: string): HTMLElement {
  const tile = document.createElement('div');
  tile.className = 'metric-tile';
  const span = document.createElement('span');
  span.textContent = label;
  const strong = document.createElement('strong');
  strong.textContent = val;
  tile.append(span, strong);
  return tile;
}

function renderLeaderboard(): void {
  const box = el('lb-rows');
  const L = PORTAL_TEXT[lang];
  if (!cachedLeaderboard) {
    const msg = document.createElement('div');
    msg.className = 'lb-meta';
    msg.textContent = L.lb_loading;
    box.replaceChildren(msg);
    return;
  }
  if (!cachedLeaderboard.length) {
    const msg = document.createElement('div');
    msg.className = 'lb-meta';
    msg.textContent = L.lb_empty;
    box.replaceChildren(msg);
    return;
  }
  box.replaceChildren(...cachedLeaderboard.slice(0, 6).map(row => {
    const line = document.createElement('div');
    line.className = 'lb-row';
    const r = document.createElement('span'); r.className = 'lb-rank'; r.textContent = `#${row.rank}`;
    const u = document.createElement('span'); u.textContent = row.username;
    const v = document.createElement('span'); v.className = 'lb-ver'; v.textContent = row.version && row.version !== 'legacy' ? `v${row.version}` : '≤v0.6.1';
    const s = document.createElement('span'); s.className = 'lb-score'; s.textContent = row.score.toLocaleString();
    const m = document.createElement('span'); m.className = 'lb-meta'; m.textContent = `W${row.wave} · ${row.kills}K · ${row.accuracy}%`;
    line.append(r, u, v, s, m);
    return line;
  }));
}

function renderChronicle(): void {
  el('chronicle-list').replaceChildren(...CHANGELOG.slice(0, 4).map(entry => {
    const item = document.createElement('div');
    item.className = 'chronicle-entry';
    const head = document.createElement('div');
    head.className = 'chronicle-head';
    head.textContent = `v${entry.version} // ${entry.date}`;
    const title = document.createElement('strong');
    title.textContent = entry.title[lang];
    const body = document.createElement('p');
    body.textContent = entry.items[lang][0] || '';
    item.append(head, title, body);
    return item;
  }));
}

function switchChannel(idx: number): void {
  activeChannel = idx;
  document.querySelectorAll<HTMLButtonElement>('.dock-tab').forEach((btn, i) => {
    btn.classList.toggle('active', i === idx);
  });
  document.querySelectorAll<HTMLElement>('.panel').forEach((panel, i) => {
    const show = i === idx;
    panel.hidden = !show;
    panel.classList.toggle('active', show);
  });
  portalAudio.playSwitch();
  if (idx === 3) {
    void loadLiveStats();
    void loadLeaderboard();
  }
}

function toggleBreach(): void {
  breachMode = !breachMode;
  radar.setBreach(breachMode);
  portalAudio.playBreach(breachMode);
  renderText();
}

async function loadLiveStats(): Promise<void> {
  try {
    const res = await fetch('/api/portal/stats');
    if (!res.ok) return;
    cachedStats = await res.json() as PortalStats;
    renderMetrics();
  } catch {}
}

async function loadLeaderboard(): Promise<void> {
  cachedLeaderboard = null;
  renderLeaderboard();
  try {
    const res = await fetch(`/api/leaderboard?mode=${lbMode}&difficulty=${lbDiff}`);
    if (!res.ok) { cachedLeaderboard = []; renderLeaderboard(); return; }
    const dataJson = await res.json() as LeaderboardResponse;
    cachedLeaderboard = 'entries' in dataJson ? dataJson.entries : [];
  } catch {
    cachedLeaderboard = [];
  }
  renderLeaderboard();
}

// Event bindings.
document.querySelectorAll<HTMLButtonElement>('.dock-tab').forEach((btn, i) => {
  btn.addEventListener('click', () => switchChannel(i));
});

el('btn-breach').addEventListener('click', toggleBreach);

el('btn-audio').addEventListener('click', () => {
  portalAudio.toggle();
  renderText();
});

el('btn-lang').addEventListener('click', () => {
  lang = lang === 'zh' ? 'en' : 'zh';
  try { localStorage.setItem('s109_portal_lang', lang); } catch {}
  portalAudio.playSwitch();
  renderText();
});

el('btn-test-fire').addEventListener('click', () => {
  weaponBench.firePreview();
  portalAudio.playWeapon(activeWeapon);
});

el('scope-frame').addEventListener('pointermove', e => {
  entityScanner.aimAt(e.clientX, e.clientY);
});

document.querySelectorAll<HTMLButtonElement>('.lb-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    const mode = tab.dataset.mode;
    if (mode !== 'operation' && mode !== 'endless') return;
    lbMode = mode;
    document.querySelectorAll<HTMLButtonElement>('.lb-tab').forEach(t => t.classList.toggle('active', t === tab));
    portalAudio.playSwitch();
    void loadLeaderboard();
  });
});

document.querySelectorAll<HTMLButtonElement>('.lb-diff').forEach(tab => {
  tab.addEventListener('click', () => {
    const diff = tab.dataset.diff;
    if (diff !== 'safe' && diff !== 'euclid' && diff !== 'keter') return;
    lbDiff = diff;
    document.querySelectorAll<HTMLButtonElement>('.lb-diff').forEach(t => t.classList.toggle('active', t === tab));
    portalAudio.playSwitch();
    void loadLeaderboard();
  });
});

window.addEventListener('pointermove', e => {
  radar.setPointer(e.clientX, e.clientY);
});

el<HTMLCanvasElement>('radar-canvas').addEventListener('pointerdown', e => {
  radar.emitPing(e.clientX, e.clientY);
  portalAudio.playPing();
});

window.addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.key >= '1' && e.key <= '4') switchChannel(Number(e.key) - 1);
  else if (e.key === 'b' || e.key === 'B') toggleBreach();
  else if (e.key === 'm' || e.key === 'M') { portalAudio.toggle(); renderText(); }
  else if (e.code === 'Space' && activeChannel === 2) {
    e.preventDefault();
    weaponBench.firePreview();
    portalAudio.playWeapon(activeWeapon);
  }
});

window.addEventListener('resize', () => radar.resize());

// Initialize loop.
radar.resize();
switchChannel(0);
renderText();
void loadLiveStats();

let lastTs = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;
  radar.step(dt);
  if (activeChannel === 1) entityScanner.step(dt);
  if (activeChannel === 2) weaponBench.step(dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
