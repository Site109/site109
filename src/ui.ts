import { mountAccount } from './account';
import { sanitizeCheckpoint, toGameMode } from './account-contract';
import type { GameMode, RunCheckpoint } from './account-contract';
import { mountAnnouncements } from './announcements';
import { mountProposals } from './proposals';
import { CAMPAIGN_ENDINGS, DOSSIER_FRAGMENTS, loadDossier } from './campaign';
import { audio } from './audio';
import { CoopClient } from './coop';
import { COOP_MAX_PLAYERS, normalizeRoomCode, sanitizeCallsign } from './coop-protocol';
import type { CoopDifficulty, CoopRoomState, CoopRoomSummary } from './coop-protocol';
import * as core from './core';
import type { Language } from './core';
import * as data from './data';
import type { DifficultyId, ItemId, ShopCategory } from './data';
import { fx as effects } from './fx';
import { Operation } from './game';
import * as translations from './i18n';
import type { InputSnapshot, InputState } from './input';
import { mountLandscape } from './landscape';
import { clearSaveSlot, getActiveSlotIndex, loadSaveSlots, setActiveSlotIndex, writeSaveSlot } from './saves';
import { mountLeaderboard } from './leaderboard';
import { map as siteMap } from './map';
import type { MapId } from './map';
import type { createRenderer } from './render';
import { type RuntimeSession, type Screen } from './session';
import { buildReportCardFile, buildShareUrl, dispatchShare } from './share';
import { renderChangelogView, renderManualView, renderStatsGrid } from './ui-views';
import { COOP_DIFF_KEY, COOP_PHASE_KEY, renderCoopPanel } from './ui-coop';
import type { ManualTab } from './ui-views';

const APP_VERSION = typeof __APP_VERSION__ === 'string' && __APP_VERSION__ ? __APP_VERSION__ : '0.0.0-dev';

interface SpecialElements {
  'set-language': HTMLSelectElement;
  safe: HTMLInputElement; euclid: HTMLInputElement; keter: HTMLInputElement;
  'mode-campaign': HTMLInputElement; 'mode-solo': HTMLInputElement; 'mode-collective': HTMLInputElement;
  'map-site109': HTMLInputElement; 'map-outskirts': HTMLInputElement;
  'coop-name': HTMLInputElement; 'coop-code': HTMLInputElement;
  'coop-public': HTMLInputElement; 'coop-endless': HTMLInputElement;
  'coop-room-public': HTMLInputElement; 'coop-room-endless': HTMLInputElement;
}


export function mountUi(session: RuntimeSession, controls: InputState, renderer: ReturnType<typeof createRenderer>, signal: AbortSignal) {
  const elCache = new Map<string, HTMLElement>();
  function $<Id extends string>(id: Id): Id extends keyof SpecialElements ? SpecialElements[Id] : HTMLElement {
    let el = elCache.get(id);
    if (!el) {
      el = core.byId(id);
      elCache.set(id, el);
    }
    return el as Id extends keyof SpecialElements ? SpecialElements[Id] : HTMLElement;
  }
  const on = (id: string, fn: () => void) => $(id).addEventListener('click', fn, { signal });
  const t = translations.t;
  const screens = Array.from(document.querySelectorAll<HTMLElement>('.screen'));
  const hudOrderButtons = Array.from($('hud-orders').querySelectorAll<HTMLButtonElement>('[data-order]'));
  const hudContainmentLabel = $('hud-containment').querySelector<HTMLElement>('.hud-label');
  const meter = (el: HTMLElement, value: number) => {
    const width = core.clamp(value * 100, 0, 100).toFixed(1) + '%';
    if (el.style.width !== width) el.style.width = width;
  };
  const text = (id: string, value: string | number) => {
    const el = $(id);
    const content = String(value);
    if (el.textContent !== content) el.textContent = content;
  };
  const touchButtons = Array.from(document.querySelectorAll<HTMLElement>('#touch [data-tb]'));
  const touchButton = (name: string) => touchButtons.find(b => b.dataset.tb === name);
  const dashButton = touchButton('dash'), reloadButton = touchButton('reload'), useButton = touchButton('use'), swapButton = touchButton('swap');
  const fill = (el: HTMLElement | undefined, value: number) => {
    const level = core.clamp(value, 0, 1).toFixed(2);
    if (el && el.style.getPropertyValue('--fill') !== level) el.style.setProperty('--fill', level);
  };
  let run: Operation | null = null;
  let selectedMap: MapId = core.store.get('map', 'site109') === 'outskirts' ? 'outskirts' : 'site109';
  let selectedEndless = false, selectedCollective = false, selectedCampaign = false, settingsFrom: 'menu' | 'pause' = 'menu', leaderboardFrom: 'menu' | 'report' = 'menu';
  let lastHudMapId: MapId = siteMap.mapId;
  let changelogFrom: 'menu' | 'settings' = 'menu';
  let activeRunId: string | null = null;
  let activeWaveToken: string | null = null;
  let runNonce = 0;
  let runChain: Promise<void> = Promise.resolve();
  let armoryTimer: number | undefined;
  let lobbyShareTimer: number | undefined;
  signal.addEventListener('abort', () => {
    if (lobbyShareTimer !== undefined) window.clearTimeout(lobbyShareTimer);
  }, { once: true });
  let manualTab: ManualTab = 'controls', category: ShopCategory = 'weapons';
  let checkpoint: RunCheckpoint | null = sanitizeCheckpoint(core.store.get('checkpoint', null));
  const record: Record<string, number> = {};
  const savedRecords = core.store.get('records', null);
  if (savedRecords && typeof savedRecords === 'object') {
    for (const [key, value] of Object.entries(savedRecords) as [string, unknown][]) {
      if (typeof value === 'number' && Number.isFinite(value)) record[key] = value;
    }
  }
  let newBest = false;
  let lastNotes = '', lastItems = '', lastHints = '', lastRadio = '', lastSlots = '';
  const coop = new CoopClient();
  let coopDiff: CoopDifficulty = 'euclid';
  let coopRooms: CoopRoomSummary[] = [];
  const defaultCallsign = (): string => {
    const saved = core.store.get('coopCallsign', '');
    return (typeof saved === 'string' && saved.trim())
      ? saved
      : (account.username || ('Agent-' + String(Math.floor(1000 + Math.random() * 9000))));
  };
  const selectRecord = (endless: boolean, collective: boolean, difficulty: DifficultyId) =>
    `${toGameMode(endless, collective)}_${difficulty}`;

  function saveCheckpointLocal(cp: RunCheckpoint | null, syncSlot = true) {
    checkpoint = cp;
    if (cp) {
      core.store.set('checkpoint', cp);
      if (syncSlot) writeSaveSlot(getActiveSlotIndex(), cp);
    } else {
      core.store.remove('checkpoint');
      if (syncSlot) clearSaveSlot(getActiveSlotIndex());
    }
  }

  function renderSavesPanel() {
    const list = document.getElementById('saves-list');
    if (!list) return;
    const slots = loadSaveSlots();
    const activeIdx = getActiveSlotIndex();
    list.replaceChildren(...slots.map((slot) => {
      const card = core.createEl('div', undefined, 'save-slot-card');
      card.dataset.active = String(slot.index === activeIdx);
      const head = core.createEl('div', undefined, 'save-slot-head');
      head.append(core.createEl('span', t('save_slot_n', { n: slot.index + 1 }), 'save-slot-title'));
      if (slot.index === activeIdx) {
        const pill = core.createEl('span', t('save_slot_active'), 'status-pill');
        pill.dataset.state = 'ready';
        head.append(pill);
      }
      card.append(head);
      const cp = slot.checkpoint;
      if (cp) {
        const modeLabel = t('lb_' + toGameMode(cp.endless, Boolean(cp.collective)));
        const diffLabel = t('diff_' + cp.difficulty);
        const mapLabel = (cp as RunCheckpoint & { mapId?: string }).mapId === 'outskirts' ? t('map_outskirts') : t('map_site109');
        const info = core.createEl('p', t('save_slot_summary', {
          w: cp.wave + 1, mode: modeLabel, diff: diffLabel, score: core.fmt(cp.score),
        }) + ' · ' + mapLabel, 'save-slot-meta');
        card.append(info);
      } else {
        card.append(core.createEl('p', t('save_slot_empty'), 'save-slot-empty'));
      }
      const actions = core.createEl('div', undefined, 'save-slot-actions');
      if (cp) {
        const loadBtn = core.createEl('button', t('save_slot_load'), 'secondary');
        loadBtn.type = 'button';
        loadBtn.addEventListener('click', () => {
          setActiveSlotIndex(slot.index);
          saveCheckpointLocal(cp, false);
          refresh();
          resumeSavedRun();
        });
        actions.append(loadBtn);
      }
      if (checkpoint) {
        const storeBtn = core.createEl('button', t('save_slot_store'), 'flat');
        storeBtn.type = 'button';
        storeBtn.addEventListener('click', () => {
          writeSaveSlot(slot.index, checkpoint);
          setActiveSlotIndex(slot.index);
          renderSavesPanel();
        });
        actions.append(storeBtn);
      }
      if (cp) {
        const delBtn = core.createEl('button', t('save_slot_delete'), 'flat');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () => {
          clearSaveSlot(slot.index);
          if (slot.index === getActiveSlotIndex()) {
            saveCheckpointLocal(null, false);
            refresh();
          }
          renderSavesPanel();
        });
        actions.append(delBtn);
      }
      card.append(actions);
      return card;
    }));
  }

  function syncSettingInputs() {
    document.querySelectorAll<HTMLInputElement>('[data-setting]').forEach(input => {
      const key = input.dataset.setting;
      if (key === 'dmgNums' || key === 'hints' || key === 'rumble' || key === 'cleanHud' || key === 'lowPerf') {
        input.checked = core.settings[key];
      } else if (key === 'master' || key === 'music' || key === 'sfx' || key === 'shake') {
        input.value = String(core.settings[key]);
      }
    });
    document.body.classList.toggle('clean-hud', core.settings.cleanHud);
  document.body.classList.toggle('low-perf', core.settings.lowPerf);
    audio.setVolumes();
  }

  function node<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, value?: string | number | null, className?: string) {
    const el = document.createElement(tag);
    if (value != null) el.textContent = String(value);
    if (className) el.className = className;
    return el;
  }

  function show(state: Screen, focus?: string) {
    const from = session.state;
    session.state = state;
    document.body.classList.toggle('playing', state === 'play');
    const menuBackground = ['brief', 'coop', 'manual', 'settings', 'about', 'touchFire', 'saves', 'credits', 'account', 'leaderboard', 'changelog', 'announcements'].includes(state)
      && !(state === 'settings' && settingsFrom === 'pause')
      && !(state === 'about' && settingsFrom === 'pause')
      && !(state === 'leaderboard' && leaderboardFrom === 'report')
      && !(state === 'changelog' && changelogFrom === 'settings' && settingsFrom === 'pause');
    const active = state === 'play' ? null : $(state);
    for (const screen of screens) {
      screen.hidden = screen !== active && !(screen.id === 'menu' && menuBackground);
      screen.inert = screen !== active;
    }
    $('hud').hidden = !run || state === 'menu' || state === 'start';
    $('pause-open').tabIndex = state === 'play' ? 0 : -1;
    const inCoopRun = !!(run?.coop?.connected || run?.coop?.reconnecting);
    $('pause-coop-leave').hidden = !inCoopRun;
    $('abandon').hidden = inCoopRun;
    if (state === 'play') {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      if (from === 'pause' && run) {
        audio.setMusic(run.def.boss ? 3 : 2);
        audio.siren(siteMap.mapId !== 'outskirts' && run.cells.some(c => c.charge));
      }
    } else {
      controls.resetTouch();
      if (state === 'pause') {
        audio.setMusic(1);
        audio.siren(false);
      }
      const target = focus ? $(focus) : active?.querySelector('button');
      target?.focus({ preventScroll: true });
    }
    refresh();
  }

  function refresh() {
    translations.applyI18n();
    const dismissLabel = t('dismiss');
    for (const id of ['account-guide-dismiss', 'update-dismiss', 'updated-dismiss', 'landscape-dismiss', 'install-dismiss', 'hud-rotate-dismiss']) {
      $(id).setAttribute('aria-label', dismissLabel);
    }
    text('language', core.settings.lang === 'zh' ? 'English' : '简体中文');
    text('start-language', core.settings.lang === 'zh' ? 'English' : '简体中文');
    const appVersion = 'v' + APP_VERSION;
    text('start-version', appVersion);
    text('lobby-version', appVersion);
    $('set-language').value = core.settings.lang;
    const tfSel = document.getElementById('set-touch-fire') as HTMLSelectElement | null;
    if (tfSel) tfSel.value = core.settings.touchFireMode;
    document.body.dataset.touchFire = core.settings.touchFireMode;
    document.querySelectorAll<HTMLButtonElement>('[data-tf-pick]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.tfPick === core.settings.touchFireMode));
    });
    const difficulty = data.DIFFS[core.settings.difficulty] || data.DIFFS[1];
    $(difficulty.id).checked = true;
    text('difficulty-description', t('diff_' + difficulty.id + '_d'));
    $(selectedMap === 'outskirts' ? 'map-outskirts' : 'map-site109').checked = true;
    text('map-description', t(selectedMap === 'outskirts' ? 'map_outskirts_d' : 'map_site109_d'));
    $(selectedCampaign ? 'mode-campaign' : selectedCollective ? 'mode-collective' : 'mode-solo').checked = true;
    text('mode-description', t(selectedCampaign ? 'mode_campaign_d' : selectedCollective ? 'mode_collective_d' : 'mode_solo_d'));
    const best = Math.max(
      record[selectRecord(false, selectedCollective, difficulty.id)] || 0,
      record[selectRecord(true, selectedCollective, difficulty.id)] || 0,
    );
    text('best', best ? core.fmt(best) : t('best_none'));
    text('lobby-operator-name', account.username || t('lobby_guest'));
    text('lobby-account-btn', t(account.username ? 'lobby_account_manage' : 'lobby_account_signin'));
    $('lobby-account-btn').hidden = !account.online;
    const activeModeTitle = t(selectedCampaign ? 'mode_campaign' : selectedCollective ? 'mode_collective' : 'mode_solo');
    text('lobby-best-scope', `${activeModeTitle} · ${t('diff_' + difficulty.id)}`);
    text('lobby-title', `${activeModeTitle} · ${t('diff_' + difficulty.id)}`);
    const isOutskirtsLobby = selectedMap === 'outskirts';
    text('lobby-stage-desc', t(selectedCampaign
      ? 'lobby_mode_campaign_note'
      : isOutskirtsLobby
        ? (selectedCollective ? 'lobby_outskirts_mode_collective_note' : 'lobby_outskirts_mode_solo_note')
        : (selectedCollective ? 'lobby_mode_collective_note' : 'lobby_mode_solo_note')));
    text('lobby-cells-label', t(isOutskirtsLobby ? 'lobby_outskirts_label' : 'hud_cells'));
    text('lobby-cells-list', t(isOutskirtsLobby ? 'lobby_outskirts_value' : 'lobby_cells_list'));
    text('lobby-stage-waves', t('lobby_waves_10'));
    text('lobby-stage-threat', t(`lobby_${difficulty.id}_mul`));
    const startResume = $('start-resume-badge');
    startResume.hidden = !checkpoint;
    if (checkpoint) text('start-resume-badge', t('start_resume_ready', { n: checkpoint.wave + 1 }));
    const resumeBtn = $('resume-run');
    resumeBtn.hidden = !checkpoint;
    if (checkpoint) {
      const modeLabel = t('lb_' + toGameMode(checkpoint.endless, Boolean(checkpoint.collective)));
      const diffLabel = t('diff_' + checkpoint.difficulty);
      text('resume-run', `${t('menu_resume', { n: checkpoint.wave + 1 })} · ${modeLabel} · ${diffLabel}`);
    }
    document.title = t('title_site') + ' ' + t('title_main');
    if (session.state === 'brief') {
      if (selectedCampaign) {
        text('brief-title', t('brief_cmp_tag'));
        text('brief-id', t('brief_cmp_id'));
        text('brief-p1', t('brief_cmp_p1'));
        text('brief-p2', t('brief_cmp_p2'));
        text('brief-mode', t('brief_cmp_p3'));
        text('brief-objective', t('brief_cmp_o1'));
        text('brief-o2', t('brief_cmp_o2'));
        text('brief-o3', t('brief_cmp_o3'));
      } else {
        const out = selectedMap === 'outskirts';
        text('brief-title', t(out ? 'brief_outskirts_tag' : 'brief_tag'));
        text('brief-id', t(out ? 'brief_outskirts_id' : 'brief_id'));
        text('brief-p1', t(out ? 'brief_outskirts_p1' : 'brief_p1'));
        text('brief-p2', t(out ? 'brief_outskirts_p2' : 'brief_p2'));
        const briefBodyKey = out
          ? (selectedCollective ? (selectedEndless ? 'brief_outskirts_p3ce' : 'brief_outskirts_p3c') : (selectedEndless ? 'brief_outskirts_p3e' : 'brief_outskirts_p3'))
          : (selectedCollective ? (selectedEndless ? 'brief_p3ce' : 'brief_p3c') : (selectedEndless ? 'brief_p3e' : 'brief_p3'));
        text('brief-mode', t(briefBodyKey));
        const objKey = out
          ? (selectedEndless ? 'brief_outskirts_o1e' : 'brief_outskirts_o1')
          : (selectedEndless ? 'brief_o1e' : 'brief_o1');
        text('brief-objective', t(objKey));
        text('brief-o2', t(out ? 'brief_outskirts_o2' : 'brief_o2'));
        text('brief-o3', t(out ? 'brief_outskirts_o3' : 'brief_o3'));
      }
    }
    if (session.state === 'manual') drawManual();
    if (session.state === 'changelog') drawChangelog();
    if (session.state === 'announcements') announcements.render();
    if (session.state === 'armory') drawArmory();
    if (session.state === 'report') drawReport();
    if (session.state === 'coop') drawCoop();
    if (session.state === 'dossier') renderDossier();
    if (session.state === 'leaderboard') leaderboard.draw();
    if (session.state === 'account') account.refreshProfile();
    if (run) updateHud();
  }

  function launch(endless: boolean) {
    audio.init();
    selectedEndless = endless;
    show('brief', 'deploy');
  }

  type CoopStatusKey = 'coop_status_creating' | 'coop_status_joining' | 'coop_status_full_or_failed' | 'coop_status_bad_code' | 'coop_copied' | 'coop_became_host' | 'coop_invite_shared' | 'coop_invite_copied' | 'coop_invite_failed';

  function setCoopStatus(key: CoopStatusKey | null, state: 'busy' | 'ok' | 'err' = 'busy') {
    const el = $('coop-status');
    el.hidden = !key;
    if (!key) return;
    el.dataset.state = state;
    el.textContent = t(key);
  }

  function currentCoopName() {
    const clean = sanitizeCallsign($('coop-name').value || defaultCallsign());
    $('coop-name').value = clean;
    core.store.set('coopCallsign', clean);
    return clean;
  }

  async function refreshCoopRooms() {
    coopRooms = await coop.listRooms();
    if (session.state === 'coop') drawCoop();
  }

  function launchCoopRun(room: CoopRoomState) {
    audio.init();
    if (armoryTimer !== undefined) { window.clearTimeout(armoryTimer); armoryTimer = undefined; }
    saveCheckpointLocal(null, false);
    runNonce++;
    activeRunId = null;
    activeWaveToken = null;
    const diffIdx = Math.max(0, data.DIFFS.findIndex(d => d.id === room.difficulty));
    const op = new Operation(room.endless, diffIdx, undefined, undefined, false);
    op.attachCoop(coop);
    run = op;
    renderer.snap(op.player);
    show('play');
  }

  async function joinCoopCode(rawCode: string) {
    const code = normalizeRoomCode(rawCode);
    if (code.length < 4) {
      setCoopStatus('coop_status_bad_code', 'err');
      return;
    }
    setCoopStatus('coop_status_joining', 'busy');
    const ok = await coop.connect(code, currentCoopName());
    if (!ok) {
      setCoopStatus('coop_status_full_or_failed', 'err');
      return;
    }
    setCoopStatus(null);
    drawCoop();
  }

  function drawCoop() {
    renderCoopPanel({
      coopDiff,
      connected: coop.connected,
      room: coop.room,
      selfId: coop.selfId,
      isHost: coop.isHost,
      rtt: coop.rtt,
      coopRooms,
      signal,
      getEl: $,
      setText: text,
      onJoinCode: code => { void joinCoopCode(code); },
    });
  }

  coop.handlers.onError = () => {
    if (session.state === 'coop') setCoopStatus('coop_status_full_or_failed', 'err');
  };
  let wasCoopReconnecting = false;
  coop.handlers.onReconnect = (attempt, max) => {
    wasCoopReconnecting = true;
    if (session.state === 'coop') {
      const el = $('coop-status');
      el.hidden = false;
      el.dataset.state = 'busy';
      el.textContent = t('coop_reconnecting', { n: attempt, m: max });
    } else if (run) {
      run.notify('coop_reconnecting', { n: attempt, m: max }, 'danger');
    }
  };
  coop.handlers.onUiRoom = (state, connected) => {
    if (connected && state) {
      if (wasCoopReconnecting) {
        wasCoopReconnecting = false;
        run?.notify('coop_reconnected', {}, 'info');
      }
      if (state.phase === 'combat' && ((!run && session.state === 'coop') || (session.state === 'report' && state.wave === 1 && run?.phase === 'finished'))) {
        launchCoopRun(state);
        return;
      }
      if (state.phase === 'armory' && !run && session.state === 'coop') {
        launchCoopRun(state);
        show('armory', 'next');
        return;
      }
    }
    if (session.state === 'coop') drawCoop();
    if (session.state === 'armory' && run?.coop?.connected) drawArmory();
    if (session.state === 'report' && run?.coop?.connected) drawReport();
    if (run && session.state === 'play') updateHud();
  };

  function renderDossier() {
    const state = loadDossier();
    text('dossier-summary', t('dossier_summary', {
      f: state.fragments.length,
      ft: DOSSIER_FRAGMENTS.length,
      e: state.endings.length,
      et: CAMPAIGN_ENDINGS.length,
    }));
    const fragWrap = $('dossier-fragments');
    fragWrap.replaceChildren(...DOSSIER_FRAGMENTS.map(id => {
      const unlocked = state.fragments.includes(id);
      const card = node('div', null, 'save-slot-card');
      card.dataset.empty = String(!unlocked);
      const head = node('div', null, 'save-slot-head');
      head.append(node('strong', t(unlocked ? `dossier_${id}_t` : 'dossier_locked')));
      head.append(node('span', t(unlocked ? 'dossier_tag_intel' : 'dossier_tag_sealed'), 'save-slot-badge'));
      const desc = node('p', t(unlocked ? `dossier_${id}_d` : 'dossier_frag_hint'), 'save-slot-meta');
      card.append(head, desc);
      return card;
    }));
    const endWrap = $('dossier-endings');
    endWrap.replaceChildren(...CAMPAIGN_ENDINGS.map(id => {
      const unlocked = state.endings.includes(id);
      const card = node('div', null, 'save-slot-card');
      card.dataset.empty = String(!unlocked);
      const head = node('div', null, 'save-slot-head');
      head.append(node('strong', t(unlocked ? `cmp_end_${id}` : 'dossier_locked')));
      head.append(node('span', t('dossier_tag_ending'), 'save-slot-badge'));
      const desc = node('p', t(unlocked ? `cmp_end_${id}_d` : 'dossier_end_hint'), 'save-slot-meta');
      card.append(head, desc);
      return card;
    }));
  }

  function deploy() {
    audio.init();
    if (armoryTimer !== undefined) { window.clearTimeout(armoryTimer); armoryTimer = undefined; }
    saveCheckpointLocal(null, false);
    const myNonce = ++runNonce;
    activeRunId = null;
    activeWaveToken = null;
    const isCampaign = selectedCampaign;
    siteMap.setMap(isCampaign ? 'outskirts' : selectedMap);
    lastHudMapId = siteMap.mapId;
    const waitServerArm = !isCampaign && account.username !== null;
    run = new Operation(
      isCampaign ? false : selectedEndless,
      core.settings.difficulty,
      undefined,
      waitServerArm ? false : undefined,
      isCampaign ? false : selectedCollective,
      waitServerArm ? false : undefined,
      isCampaign,
    );
    renderer.snap(run.player);
    show('play');
    if (!isCampaign && account.username !== null && !account.suspended) {
      const mode = toGameMode(selectedEndless, selectedCollective);
      const diff = (data.DIFFS[core.settings.difficulty] || data.DIFFS[1]).id;
      runChain = runChain.then(async () => {
        if (signal.aborted || myNonce !== runNonce) return;
        const res = await account.startRun(mode, diff);
        if (signal.aborted || myNonce !== runNonce || !res || 'error' in res) return;
        activeRunId = res.runId;
        activeWaveToken = res.waveToken;
        if (run) {
          run.runId = res.runId;
          if (run.wave === 1) {
            run.setReinforceArmed(res.reinforceArmed);
            if (typeof res.airdropArmed === 'boolean') run.setAirdropArmed(res.airdropArmed);
          }
        }
      });
    } else {
      runChain = Promise.resolve();
    }
  }

  function openRestoredArmory(cp: RunCheckpoint) {
    audio.init();
    const diffIndex = Math.max(0, data.DIFFS.findIndex(d => d.id === cp.difficulty));
    run = new Operation(cp.endless, diffIndex, cp, undefined, Boolean(cp.collective));
    renderer.snap(run.player);
    audio.siren(false);
    audio.setMusic(1);
    category = 'weapons';
    show('armory', 'next');
  }

  function resumeSavedRun() {
    if (!checkpoint) return;
    if (account.username !== null && checkpoint.runId) {
      const targetRunId = checkpoint.runId;
      void account.resumeRun(targetRunId).then(res => {
        if (signal.aborted) return;
        if (!res || 'error' in res) {
          const { sig: _sig, runId: _runId, ...offlineCp } = checkpoint!;
          openRestoredArmory(offlineCp);
          return;
        }
        runNonce++;
        activeRunId = res.checkpoint.runId ?? targetRunId;
        activeWaveToken = res.waveToken;
        runChain = Promise.resolve();
        saveCheckpointLocal(res.checkpoint);
        openRestoredArmory(res.checkpoint);
      });
      return;
    }
    openRestoredArmory(checkpoint);
  }

  function returnToMenu() {
    if (armoryTimer !== undefined) { window.clearTimeout(armoryTimer); armoryTimer = undefined; }
    if (coop.connected) coop.disconnect();
    runNonce++;
    activeRunId = null;
    activeWaveToken = null;
    run = null;
    siteMap.reset();
    effects.reset();
    audio.siren(false);
    audio.setMusic(0);
    show('menu', 'begin');
  }

  function next() {
    if (!run) return;
    if (armoryTimer !== undefined) { window.clearTimeout(armoryTimer); armoryTimer = undefined; }
    if (run.coop?.connected && run.coop.room) {
      if (session.state === 'report') {
        if (!run.coop.isHost) return;
        run.endless = true;
        run.player.hp = Math.min(run.healthLimit, run.player.hp + 24);
        run.player.armor = Math.min(run.armorLimit, run.player.armor + 18);
        run.resupply(0.35);
        run.coop.nextWave(true);
        run.nextWave();
        show('play');
        return;
      }
      if (!run.coop.isHost) {
        const self = run.coop.room.members.find(m => m.id === run?.coop?.selfId);
        run.coop.setReady(!(self?.ready));
        drawArmory();
        return;
      }
      run.coop.nextWave();
      run.nextWave();
      show('play');
      return;
    }
    const myNonce = runNonce;
    if (session.state === 'report') {
      run.endless = true;
      run.player.hp = Math.min(run.healthLimit, run.player.hp + 24);
      run.player.armor = Math.min(run.armorLimit, run.player.armor + 18);
      run.resupply(0.35);
      run.nextWave();
      show('play');
      if (account.username !== null) {
        runChain = runChain.then(async () => {
          if (signal.aborted || myNonce !== runNonce || !activeRunId || !activeWaveToken) return;
          const res = await account.continueRun({ runId: activeRunId, waveToken: activeWaveToken });
          if (signal.aborted || myNonce !== runNonce || !res || 'error' in res) return;
          activeWaveToken = res.waveToken;
          run?.setReinforceArmed(res.reinforceArmed);
          if (typeof res.airdropArmed === 'boolean') run?.setAirdropArmed(res.airdropArmed);
        });
      }
      return;
    }
    if (armoryTimer !== undefined) { window.clearTimeout(armoryTimer); armoryTimer = undefined; }
    const preWaveCp = run.toCheckpoint();
    run.nextWave();
    show('play');
    if (account.username !== null) {
      runChain = runChain.then(async () => {
        if (signal.aborted || myNonce !== runNonce || !activeRunId || !activeWaveToken) return;
        const res = await account.advanceWave({ runId: activeRunId, waveToken: activeWaveToken, checkpoint: preWaveCp });
        if (signal.aborted || myNonce !== runNonce || !res) return;
        if ('error' in res) {
          activeRunId = null;
          activeWaveToken = null;
          saveCheckpointLocal(null);
          return;
        }
        activeWaveToken = res.waveToken;
        saveCheckpointLocal(res.checkpoint);
        run?.setReinforceArmed(res.reinforceArmed);
        if (typeof res.airdropArmed === 'boolean') run?.setAirdropArmed(res.airdropArmed);
      });
    }
  }

  function setLanguage(lang: Language) {
    core.settings.lang = lang;
    core.saveSettings();
    syncSettingsToCloud();
    refresh();
  }

  function tabs<K extends string>(id: string, entries: readonly (readonly [K, string])[], active: K, select: (key: K) => void) {
    core.renderTabStrip($(id), entries.map(([key, title]) => [key, t(title)] as const), active, select);
  }

  const drawManual = () => renderManualView($('manual-tabs'), $('manual-content'), manualTab, key => {
    manualTab = key;
    drawManual();
  });

  const drawChangelog = () => renderChangelogView($('changelog-current'), $('changelog-list'));
  const updateAnnouncementsBadge = () => {
    const count = announcements.unreadCount();
    const badge = $('announcements-badge');
    badge.hidden = count === 0;
    badge.textContent = count > 9 ? '9+' : String(count);
  };
  const announcements = mountAnnouncements($('announcements-list'), $('announcements-status'), updateAnnouncementsBadge);
  const proposals = mountProposals($('proposals-list'), $('proposals-status'), $('proposals-compose'), () => account.username !== null);

  const stats = (id: string, values: readonly (readonly [string, number | string])[]) => renderStatsGrid($(id), values);

  function drawArmory() {
    const current = run;
    if (!current) return;
    text('arm-cleared', t('arm_cleared', { n: current.wave }));
    text('arm-credits', core.fmt(current.credits));
    const shots = current.shots - current.waveShots;
    const isOutskirtsArm = siteMap.mapId === 'outskirts';
    const armStatRows: [string, number | string][] = [
      ['arm_kills', current.kills - current.waveKills], ['arm_acc', (shots ? Math.round((current.hits - current.waveHits) / shots * 100) : 0) + '%'],
      ['arm_bonus', '+' + core.fmt(current.bonus)],
    ];
    armStatRows.push([isOutskirtsArm ? 'arm_points' : 'arm_cells', current.intact + ' / 3']);
    stats('arm-stats', armStatRows);
    tabs('arm-tabs', data.SHOP_CATS.map(key => [key, 'cat_' + key] as const), category, key => { category = key; drawArmory(); });
    const loadout = $('arm-loadout');
    const tags = current.player.arms.flatMap((arm, i) => arm.owned ? [node('span', t('wpn_' + data.WEAPONS[i].id), 'loadout-tag')] : []);
    loadout.replaceChildren(
      node('span', t('arm_loadout'), 'loadout-label'),
      ...tags,
      node('span', `${t('hud_hp')} ${Math.ceil(current.player.hp)}/${current.healthLimit}  ${t('hud_armor')} ${Math.ceil(current.player.armor)}/${current.armorLimit}`, 'loadout-vitals'),
    );
    const shelf = $('arm-items');
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && shelf.contains(active) ? active.dataset.buy : null;
    shelf.replaceChildren(...data.SHOP.filter(e => e.cat === category && !(isOutskirtsArm && e.kind === 'repair')).map(entry => {
      const article = node('article');
      const title = t('sh_' + entry.id);
      const label = entry.kind === 'repair' ? t('sh_r_d', { s: current.cells[entry.cell].scp }) : t('sh_' + entry.id + '_d');
      const cost = current.price(entry);
      const availability = cost === null
        ? t(entry.kind === 'weapon' ? 'arm_owned' : entry.kind === 'upgrade' ? 'arm_maxed' : 'arm_full')
        : core.fmt(cost);
      const detail = entry.kind === 'upgrade' ? t('arm_lv', { n: current.up[entry.up] }) :
        entry.kind === 'item' ? current.inventory[entry.item] + ' / ' + entry.max :
        entry.kind === 'repair' ? current.cells[entry.cell].hp + '%' : '';
      const description = node('div');
      description.append(node('h3', title), node('p', label));
      const buy = node('button', availability, 'secondary');
      buy.type = 'button';
      buy.disabled = cost === null || current.credits < cost;
      buy.dataset.buy = entry.id;
      buy.setAttribute('aria-label', cost === null ? title + ' ' + availability : t('arm_purchase', { item: title }) + ' ' + availability);
      buy.addEventListener('click', () => {
        if (current.buy(entry)) {
          const cp = current.toCheckpoint();
          saveCheckpointLocal(cp);
          if (account.username !== null) {
            const myNonce = runNonce;
            if (armoryTimer !== undefined) window.clearTimeout(armoryTimer);
            armoryTimer = window.setTimeout(() => {
              armoryTimer = undefined;
              runChain = runChain.then(async () => {
                if (signal.aborted || myNonce !== runNonce || !activeRunId || !activeWaveToken) return;
                const res = await account.saveArmory({ runId: activeRunId, waveToken: activeWaveToken, checkpoint: cp });
                if (signal.aborted || myNonce !== runNonce || !res || 'error' in res) return;
                saveCheckpointLocal(res.checkpoint);
              });
            }, 400);
          }
          drawArmory();
          updateHud();
        }
      });
      const footer = node('footer');
      if (entry.kind === 'upgrade') {
        const level = current.up[entry.up];
        const pips = node('div', null, 'up-pips');
        pips.setAttribute('aria-label', detail);
        for (let idx = 0; idx < entry.costs.length; idx++) {
          const pip = node('i');
          if (idx < level) pip.className = 'on';
          pips.append(pip);
        }
        footer.append(pips, buy);
      } else {
        footer.append(node('span', detail), buy);
      }
      article.append(description, footer);
      return article;
    }));
    if (focused) {
      const target = Array.from(shelf.querySelectorAll('button')).find(button => button.dataset.buy === focused && !button.disabled);
      (target || $('arm-tabs').querySelector<HTMLElement>('[aria-pressed="true"]'))?.focus({ preventScroll: true });
    }
    const isCoop = !!(current.coop?.connected && current.coop.room);
    $('arm-menu').hidden = isCoop;
    const armCoop = $('arm-coop-status');
    armCoop.hidden = !isCoop;
    if (isCoop && current.coop?.room) {
      const members = current.coop.room.members;
      const readyCount = members.filter(m => m.ready || m.id === current.coop?.room?.hostId).length;
      const allReady = readyCount >= members.length;
      armCoop.dataset.ready = String(allReady);
      if (current.coop.isHost) {
        text('arm-coop-status', t(allReady ? 'coop_armory_all_ready' : 'coop_armory_wait', { ready: readyCount, total: members.length }));
        text('next', t('arm_next'));
      } else {
        const self = members.find(m => m.id === current.coop?.selfId);
        text('arm-coop-status', t('coop_armory_ready', { ready: readyCount, total: members.length }));
        text('next', t(self?.ready ? 'coop_unready_btn' : 'coop_ready_btn'));
      }
    } else {
      armCoop.dataset.ready = 'false';
      text('next', t('arm_next'));
    }
  }

  function drawReport() {
    const current = run;
    if (!current) return;
    if (current.campaign && current.campaignEnding) {
      text('result', t('cmp_end_' + current.campaignEnding));
      text('result-story', t('cmp_end_' + current.campaignEnding + '_d'));
      $('result-endless').hidden = true;
      $('report-share-msg').hidden = true;
      $('new-record').hidden = true;
      $('continue').hidden = true;
      $('retry').hidden = false;
      $('report-leaderboard').hidden = true;
      stats('result-stats', [
        ['end_score', core.fmt(current.score)],
        ['cmp_act_label', `ACT ${current.campaignAct}`],
        ['end_kills', current.kills],
        ['end_acc', current.accuracy + '%'],
        ['end_cells', current.intact + ' / 3'],
        ['end_time', core.fmtTime(current.time)],
      ]);
      return;
    }
    const isOutskirtsEnd = siteMap.mapId === 'outskirts';
    text('result', t(isOutskirtsEnd && current.result === 'win'
      ? 'end_outskirts_win'
      : isOutskirtsEnd && current.result === 'lost'
        ? 'end_outskirts_lost'
        : 'end_' + current.result));
    text('result-story', t(isOutskirtsEnd
      ? (current.result === 'win' ? 'end_outskirts_win_d' : current.result === 'lost' ? 'end_outskirts_lost_d' : 'end_outskirts_kia_d')
      : (current.result === 'win' && current.intact < 3 ? 'end_partial' : 'end_' + current.result + '_d')));
    $('result-endless').hidden = !current.endless;
    text('result-endless', current.endless ? t('end_endless_d', { n: current.wave }) : '');
    $('report-share-msg').hidden = true;
    const isCoop = !!(current.coop?.connected);
    $('new-record').hidden = !newBest;
    $('continue').hidden = current.result !== 'win' || current.endless || (isCoop && !current.coop?.isHost);
    $('retry').hidden = isCoop && !current.coop?.isHost;
    $('report-leaderboard').hidden = !account.online || current.collective || isCoop;
    const endRows: [string, number | string][] = [
      ['end_score', core.fmt(current.score)], ['end_wave', current.wave], ['end_kills', current.kills],
      ['end_acc', current.accuracy + '%'],
    ];
    endRows.push([isOutskirtsEnd ? 'end_points' : 'end_cells', current.intact + ' / 3']);
    endRows.push(['end_time', core.fmtTime(current.time)]);
    stats('result-stats', endRows);
  }

  const monitors = siteMap.cells.map(cell => {
    const block = node('div', null, 'cell-monitor');
    const readout = node('span', cell.label + '  ' + cell.scp);
    const bar = node('div', null, 'meter'), fill = node('i');
    bar.append(fill);
    block.append(readout, bar);
    $('hud-cells').append(block);
    return { block, readout, fill };
  });

  function updateHud() {
    const s = run;
    if (!s) return;
    if (siteMap.mapId !== lastHudMapId) {
      lastHudMapId = siteMap.mapId;
      renderer.snap(s.player);
    }
    const p = s.player, weapon = data.WEAPONS[p.weapon], arm = p.arms[p.weapon];
    text('hud-wave', s.campaign ? `ACT ${s.campaignAct}` : (s.endless ? core.pad(s.wave) : core.pad(s.wave) + ' / ' + data.FINAL_WAVE));
    $('hud-allies-wrap').hidden = !s.collective;
    $('hud-orders').hidden = !s.collective;
    if (s.collective) {
      text('hud-allies', core.pad(s.allies.filter(a => !a.dead).length));
      for (const btn of hudOrderButtons) btn.setAttribute('aria-pressed', String(btn.dataset.order === s.squadOrder));
    }
    text('hud-hostiles', core.pad(s.hostiles));
    text('hud-credits', core.fmt(s.credits));
    text('hud-score', core.fmt(s.score));
    const hudCoopEl = $('hud-coop');
    const inCoopHud = !!(s.coop && (s.coop.connected && s.coop.room || s.coop.reconnecting));
    hudCoopEl.hidden = !inCoopHud;
    if (inCoopHud && s.coop) {
      if (s.coop.reconnecting) {
        hudCoopEl.dataset.state = 'reconnecting';
        text('hud-coop-info', t('coop_reconnecting', { n: '...', m: 3 }));
      } else if (s.coop.room) {
        hudCoopEl.dataset.state = 'ready';
        text('hud-coop-info', `BETA · ${s.coop.room.code} · ${s.coop.room.members.length}/4 · ${s.coop.rtt || '--'}ms`);
      }
    }
    const comboWrap = $('hud-combo-wrap');
    comboWrap.hidden = s.mult <= 1;
    if (s.mult > 1) {
      text('hud-combo', 'x' + s.mult.toFixed(1) + '  ' + s.combo);
      meter($('combo-meter'), s.comboT / 3.2);
    }
    const slots = p.arms.map((a, i) => (a.owned ? (i === p.weapon ? 2 : 1) : 0)).join('');
    if (slots !== lastSlots) {
      lastSlots = slots;
      $('slots').replaceChildren(...p.arms.map((a, i) => {
        const el = node('span', String(i + 1));
        el.dataset.state = a.owned ? (i === p.weapon ? 'on' : 'owned') : 'none';
        return el;
      }));
    }
    const isOutskirtsHud = siteMap.mapId === 'outskirts';
    $('hud-containment').hidden = false;
    const labelEl = hudContainmentLabel;
    if (labelEl) {
      const desired = t(isOutskirtsHud ? 'hud_points' : 'hud_cells');
      if (labelEl.textContent !== desired) labelEl.textContent = desired;
    }
    for (const [i, c] of s.cells.entries()) {
      const { block, readout, fill } = monitors[i];
      const value = isOutskirtsHud
        ? `PT ${c.label}  ${Math.ceil(c.hp)}%`
        : (c.charge ? c.label + ' ' + c.charge.fuse.toFixed(1) : c.label + '  ' + c.scp);
      if (readout.textContent !== value) readout.textContent = value;
      block.dataset.state = isOutskirtsHud
        ? (c.hp <= 0 ? 'breach' : c.hp < 100 ? 'alert' : 'intact')
        : (c.charge ? 'alert' : c.hp > 0 ? 'intact' : 'breach');
      block.setAttribute('aria-label', (isOutskirtsHud ? t('hud_points') : t('cell')) + ' ' + c.label + ' ' + (c.hp ? Math.ceil(c.hp) + '%' : t('hud_breached')));
      meter(fill, c.hp / 100);
    }
    const boss = s.enemies.find(e => e.boss && !e.dead);
    $('boss').hidden = !boss;
    if (boss) {
      text('boss-name', t('boss_' + boss.type));
      meter($('boss-meter'), boss.hp / boss.max);
    }
    $('banner').hidden = session.state !== 'play' || !s.banner || s.banner.until <= s.time;
    $('banner').classList.toggle('end', !!(s.banner && s.banner.end));
    $('banner').classList.toggle('clear', !!(s.banner && s.banner.title === 'wave_clear'));
    $('banner').classList.toggle('reinforce', !!(s.banner && s.banner.title === 'reinforce_title'));
    $('banner').classList.toggle('airdrop', !!(s.banner && s.banner.title === 'airdrop_title'));
    $('banner').classList.toggle('hunter', !!(s.banner && s.banner.title === 'hunter_title'));
    if (!$('banner').hidden && s.banner) {
      text('banner-title', t(s.banner.title, s.banner.vars));
      text('banner-sub', t(s.banner.subtitle, s.banner.vars));
    }

    text('hp-value', Math.ceil(p.hp));
    text('armor-value', Math.ceil(p.armor));
    meter($('hp-meter'), p.hp / s.healthLimit);
    meter($('armor-meter'), p.armor / s.armorLimit);
    const vitalsEl = $('hud-vitals');
    vitalsEl.dataset.low = String(p.hp > 0 && p.hp < s.healthLimit * 0.3);
    vitalsEl.dataset.hurt = String(p.hit > 0.25);
    const colaActive = p.cola > 0;
    $('buff-cola').hidden = !colaActive;
    if (colaActive) text('buff-cola', 'SCP-207  ' + p.cola.toFixed(1) + 's');
    const dashReady = 1 - p.dash / (2.9 * (1 - 0.25 * s.up.dash));
    const reloaded = arm.reload ? 1 - arm.reload / (weapon.reload * (1 - s.up.reload * 0.14)) : 0;
    meter($('dash-meter'), dashReady);
    $('hud-dash').dataset.ready = String(p.dash <= 0);
    text('dash-status', p.dash <= 0 ? t('dash_ready') : p.dash.toFixed(1) + 's');
    text('active-weapon', t('wpn_' + weapon.id));
    text('mag', core.pad(Math.floor(arm.mag)));
    text('reserve', weapon.regen ? '/ ' + weapon.mag : Number.isFinite(arm.reserve) ? '/ ' + arm.reserve : '/ ∞');
    text('weapon-status', arm.reload ? t('hud_reloading') : weapon.regen && arm.mag < 1 ? t('hud_charge') :
      !arm.mag && !arm.reserve ? t('hud_noammo') : '');
    const roundsEl = $('mag').parentElement;
    if (roundsEl) {
      roundsEl.dataset.state = arm.reload ? 'reload' : arm.mag < 1 ? 'empty' : (!weapon.regen && arm.mag <= weapon.mag * 0.25) ? 'low' : 'ok';
    }
    meter($('weapon-meter'), arm.reload ? reloaded : arm.mag / weapon.mag);

    const notes = s.notes.map(n => [t(n.key, n.vars), n.tone]);
    let cache = JSON.stringify(notes);
    if (cache !== lastNotes) {
      lastNotes = cache;
      $('notifications').replaceChildren(...notes.map(([value, tone]) => {
        const line = node('div', value);
        line.dataset.tone = tone;
        return line;
      }));
    }
    const pad = controls.usingPad, touch = controls.touch;
    const caps: Record<ItemId, string> = { frag: pad ? 'LT' : 'G', scp500: pad ? 'Y' : 'Q', scp018: pad ? '◀' : 'F', scp207: pad ? '▶' : 'C', sentry: pad ? '▼' : 'X' };
    const items = (Object.entries(s.inventory) as [ItemId, number][]).map(([key, n]) => [key, t('it_' + key), n] as const);
    cache = JSON.stringify(items) + pad + touch + (p.cola > 0);
    if (cache !== lastItems) {
      lastItems = cache;
      $('items').replaceChildren(...items.map(([key, label, count]) => {
        const chip = node('span', null, 'item-chip');
        if (!count) chip.dataset.empty = '';
        if (key === 'scp207' && p.cola > 0) chip.dataset.active = '';
        if (!touch) chip.append(node('kbd', caps[key]));
        chip.append(document.createTextNode(label), node('b', String(count)));
        return chip;
      }));
    }

    // Touch buttons carry their own counts, cooldown and reload progress, and light up when Use applies.
    if (touch) {
      for (const button of touchButtons) {
        const item = button.dataset.item as ItemId | undefined;
        if (!item) continue;
        const count = String(s.inventory[item]), badge = button.querySelector('b');
        if (badge && badge.textContent !== count) badge.textContent = count;
        button.toggleAttribute('data-empty', !s.inventory[item]);
      }
      fill(dashButton, dashReady);
      dashButton?.toggleAttribute('data-ready', !p.dash);
      const canReload = !weapon.regen && !arm.reload && arm.mag < weapon.mag && arm.reserve > 0;
      fill(reloadButton, reloaded);
      reloadButton?.toggleAttribute('data-idle', !canReload && !arm.reload);
      reloadButton?.toggleAttribute('data-live', canReload && arm.mag <= weapon.mag * 0.25);
      useButton?.toggleAttribute('data-live', !!s.interaction && s.interaction.key !== 'alert_ammo_cd');
      swapButton?.toggleAttribute('data-idle', p.arms.filter(a => a.owned).length < 2);
    }

    const msg = s.message && s.message.until > s.time ? s.message : null;
    $('radio').hidden = !msg;
    if (msg) {
      const from = t(msg.from), value = t(msg.key, msg.vars);
      if (value !== lastRadio) {
        lastRadio = value;
        text('radio-from', from);
        text('radio-message', value);
      }
    }

    const interaction = s.interaction;
    $('interaction').hidden = !interaction || session.state !== 'play';
    if (interaction) {
      let key = interaction.key;
      if (controls.touch || controls.usingPad) {
        const device = controls.touch ? 'touch' : 'pad';
        if (key === 'w_defuse') key = device + '_defuse';
        if (key === 'w_recontain') key = device + '_recontain';
        if (key === 'w_ammo') key = device + '_resupply';
        if (key === 'w_revive') key = device + '_revive';
      }
      text('interaction-label', t(key));
      meter($('interaction-meter'), interaction.progress);
    }

    const hints = !core.settings.hints || s.wave > 2 || s.waveTime >= 21 ? [] : controls.usingPad
      ? [['LS', 'hint_move'], ['RS / RT', 'hint_aim'], ['A', 'hint_dash_short'], ['X', 'hint_reload']]
      : s.wave === 1 ? [['WASD', 'hint_move'], ['LMB', 'hint_aim'], ['Space', 'hint_dash_short'], ['R', 'hint_reload']]
        : [['E', 'hint_defuse'], ['G', 'hint_grenade'], ['Q', 'hint_item']];
    cache = JSON.stringify(hints) + core.settings.lang;
    if (cache !== lastHints) {
      lastHints = cache;
      $('hints').replaceChildren(...hints.map(([key, hint]) => {
        const el = node('span');
        el.append(node('kbd', key), document.createTextNode(t(hint)));
        return el;
      }));
    }
  }

  const account = mountAccount({
    open: focus => show('account', focus),
    getRecords: () => ({ ...record }),
    applyCloudSave(data) {
      for (const key of Object.keys(record)) delete record[key];
      Object.assign(record, data.records);
      core.store.set('records', record);
      if (data.settings) {
        core.applySettings(data.settings);
        syncSettingInputs();
      }
      if (data.checkpoint !== undefined) saveCheckpointLocal(data.checkpoint);
    },
    getCheckpoint: () => checkpoint,
    resumeCheckpoint: resumeSavedRun,
    refreshUi: refresh,
    onApiReady() {
      $('leaderboard-open').hidden = false;
      $('report-leaderboard').hidden = false;
      $('lobby-account-btn').hidden = false;
    },
  }, signal);

  const leaderboard = mountLeaderboard(() => account.username, signal);
  $('coop-name').value = defaultCallsign();

  function syncSettingsToCloud() {
    core.store.set('settingsAt', Date.now());
    account.syncSettings(core.cloudSettingsSnapshot());
  }

  let touchFireFrom: 'menu' | 'settings' = 'menu';
  let tfHits = 0;
  let tfTargetTimer = 0;
  const openTouchFireGuide = (from: 'menu' | 'settings') => {
    touchFireFrom = from;
    tfHits = 0;
    const countEl = document.getElementById('tf-hit-count');
    if (countEl) countEl.textContent = '0';
    document.querySelectorAll<HTMLButtonElement>('[data-tf-pick]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.tfPick === core.settings.touchFireMode));
    });
    show('touchFire');
  };
  const registerTestShot = () => {
    audio.init();
    audio.play('hitmarker', { ui: true, p: 1 });
    tfHits++;
    const countEl = document.getElementById('tf-hit-count');
    if (countEl) countEl.textContent = String(tfHits);
    const target = document.getElementById('tf-target');
    if (target) {
      target.classList.add('hit');
      window.clearTimeout(tfTargetTimer);
      tfTargetTimer = window.setTimeout(() => target.classList.remove('hit'), 110);
    }
  };
  const tfDemoFire = document.getElementById('tf-demo-fire');
  if (tfDemoFire) {
    let demoFireIv = 0;
    const startFire = (e: Event) => {
      e.preventDefault();
      tfDemoFire.classList.add('down');
      registerTestShot();
      window.clearInterval(demoFireIv);
      demoFireIv = window.setInterval(registerTestShot, 175);
    };
    const stopFire = () => {
      tfDemoFire.classList.remove('down');
      window.clearInterval(demoFireIv);
      demoFireIv = 0;
    };
    tfDemoFire.addEventListener('pointerdown', startFire, { signal });
    window.addEventListener('pointerup', stopFire, { signal });
    window.addEventListener('pointercancel', stopFire, { signal });
  }
  const tfDemoStick = document.getElementById('tf-demo-stick');
  const tfDemoKnob = document.getElementById('tf-demo-knob');
  if (tfDemoStick && tfDemoKnob) {
    let stickOrigin: { x: number; y: number; id: number } | null = null;
    let stickFireIv = 0;
    const stopStick = () => {
      stickOrigin = null;
      tfDemoStick.classList.remove('firing');
      tfDemoKnob.style.transform = '';
      window.clearInterval(stickFireIv);
      stickFireIv = 0;
    };
    tfDemoStick.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      tfDemoStick.setPointerCapture?.(e.pointerId);
      const rect = tfDemoStick.getBoundingClientRect();
      stickOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, id: e.pointerId };
    }, { signal });
    tfDemoStick.addEventListener('pointermove', (e) => {
      if (!stickOrigin || stickOrigin.id !== e.pointerId) return;
      let dx = e.clientX - stickOrigin.x, dy = e.clientY - stickOrigin.y;
      const m = Math.hypot(dx, dy);
      if (m > 24) { dx *= 24 / m; dy *= 24 / m; }
      tfDemoKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      const active = m > 16;
      tfDemoStick.classList.toggle('firing', active);
      if (active && !stickFireIv) {
        registerTestShot();
        stickFireIv = window.setInterval(registerTestShot, 175);
      } else if (!active && stickFireIv) {
        window.clearInterval(stickFireIv);
        stickFireIv = 0;
      }
    }, { signal });
    tfDemoStick.addEventListener('pointerup', stopStick, { signal });
    tfDemoStick.addEventListener('pointercancel', stopStick, { signal });
  }
  document.querySelectorAll<HTMLButtonElement>('[data-tf-pick]').forEach(btn => btn.addEventListener('click', () => {
    const mode = btn.dataset.tfPick;
    if (mode !== 'stick' && mode !== 'button' && mode !== 'both') return;
    core.settings.touchFireMode = mode;
    core.saveSettings();
    core.store.set('touchFireOnboarded', true);
    document.body.dataset.touchFire = mode;
    syncSettingsToCloud();
    refresh();
    show(touchFireFrom === 'settings' ? 'settings' : 'menu', touchFireFrom === 'settings' ? 'settings-touch-fire-test' : 'begin');
  }, { signal }));
  const setTouchFireSel = document.getElementById('set-touch-fire') as HTMLSelectElement | null;
  if (setTouchFireSel) {
    setTouchFireSel.addEventListener('change', () => {
      const mode = setTouchFireSel.value;
      if (mode !== 'stick' && mode !== 'button' && mode !== 'both') return;
      core.settings.touchFireMode = mode;
      core.saveSettings();
      core.store.set('touchFireOnboarded', true);
      document.body.dataset.touchFire = mode;
      syncSettingsToCloud();
    }, { signal });
  }
  on('settings-touch-fire-test', () => openTouchFireGuide('settings'));

  on('enter-lobby', () => {
    audio.init();
    const isTouchEnv = controls.touch || window.matchMedia('(pointer: coarse)').matches;
    if (isTouchEnv && !core.store.get<boolean>('touchFireOnboarded', false)) {
      openTouchFireGuide('menu');
      return;
    }
    show('menu', 'begin');
    void announcements.load().then(() => {
      if (session.state === 'menu' && announcements.shouldAutoOpen()) {
        announcements.render();
        announcements.markAllRead();
        show('announcements');
      }
    });
  });
  on('start-open', () => show('start', 'enter-lobby'));
  on('start-language', () => setLanguage(core.settings.lang === 'zh' ? 'en' : 'zh'));
  on('lobby-account-btn', () => $('account-open').click());
  on('begin', () => launch(false));
  on('endless', () => launch(true));
  on('resume-run', resumeSavedRun);
  on('language', () => setLanguage(core.settings.lang === 'zh' ? 'en' : 'zh'));
  on('brief-back', returnToMenu);
  on('deploy', deploy);
  on('manual-open', () => show('manual'));
  on('leaderboard-open', () => {
    leaderboardFrom = 'menu';
    const diff = data.DIFFS[core.settings.difficulty] || data.DIFFS[1];
    leaderboard.setFilter(toGameMode(false, selectedCollective), diff.id);
    show('leaderboard');
    leaderboard.load();
  });
  on('settings-open', () => { settingsFrom = 'menu'; show('settings', 'master'); });
  on('settings-about', () => {
    $('about-version').textContent = 'v' + APP_VERSION;
    show('about');
  });
  on('changelog-open', () => { changelogFrom = 'menu'; show('changelog'); });
  on('announcements-open', () => {
    announcements.render();
    show('announcements');
    void announcements.load().then(() => {
      announcements.markAllRead();
      if (session.state === 'announcements') announcements.render();
    });
  });
  on('announcements-refresh', () => {
    void announcements.load(true).then(() => {
      announcements.markAllRead();
      if (session.state === 'announcements') announcements.render();
    });
  });
  on('proposals-open', () => {
    proposals.render();
    show('proposals');
    void proposals.load();
  });
  on('proposals-refresh', () => { void proposals.load(); });
  on('proposals-new', () => { proposals.toggleComposer(); });
  on('saves-open', () => { renderSavesPanel(); show('saves'); });
  on('dossier-open', () => { renderDossier(); show('dossier'); });
  on('credits-open', () => show('credits'));
  on('pause-open', () => show('pause', 'resume'));
  on('resume', () => show('play'));
  on('abandon', returnToMenu);
  on('pause-settings', () => { settingsFrom = 'pause'; show('settings', 'master'); });
  on('arm-menu', () => {
    if (armoryTimer !== undefined) { window.clearTimeout(armoryTimer); armoryTimer = undefined; }
    if (run) {
      const cp = run.toCheckpoint();
      saveCheckpointLocal(cp);
      if (account.username !== null) {
        const runIdSnapshot = activeRunId;
        const tokenSnapshot = activeWaveToken;
        runChain = runChain.then(async () => {
          if (signal.aborted || !runIdSnapshot || !tokenSnapshot) return;
          const res = await account.saveArmory({ runId: runIdSnapshot, waveToken: tokenSnapshot, checkpoint: cp });
          if (signal.aborted || !res || 'error' in res) return;
          saveCheckpointLocal(res.checkpoint);
          refresh();
        });
      }
    }
    returnToMenu();
  });
  on('next', next);
  on('retry', () => {
    if (!run) return;
    if (run.coop?.connected && run.coop.isHost) {
      run.coop.startMatch();
      return;
    }
    selectedEndless = run.endless;
    selectedCollective = run.collective;
    selectedCampaign = run.campaign;
    deploy();
  });
  on('continue', next);
  on('report-menu', returnToMenu);
  on('coop-open', () => {
    if (!$('coop-name').value.trim()) $('coop-name').value = defaultCallsign();
    setCoopStatus(null);
    show('coop', coop.connected ? 'coop-leave' : 'coop-create');
    if (!coop.connected) void refreshCoopRooms();
  });
  on('coop-refresh', () => { void refreshCoopRooms(); });
  document.querySelectorAll<HTMLButtonElement>('#coop-diff-tabs [data-coop-diff]').forEach(btn => {
    btn.addEventListener('click', () => {
      const diff = btn.dataset.coopDiff;
      if (diff === 'safe' || diff === 'euclid' || diff === 'keter') {
        coopDiff = diff;
        drawCoop();
      }
    }, { signal });
  });
  on('coop-create', async () => {
    audio.init();
    setCoopStatus('coop_status_creating', 'busy');
    const code = await coop.createRoom({
      difficulty: coopDiff,
      endless: $('coop-endless').checked,
      isPublic: $('coop-public').checked,
    });
    if (!code) {
      setCoopStatus('coop_status_full_or_failed', 'err');
      return;
    }
    await joinCoopCode(code);
  });
  on('coop-join', () => {
    audio.init();
    void joinCoopCode($('coop-code').value);
  });
  $('coop-code').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      audio.init();
      void joinCoopCode($('coop-code').value);
    }
  }, { signal });
  $('coop-name').addEventListener('change', () => { currentCoopName(); }, { signal });
  document.querySelectorAll<HTMLButtonElement>('#coop-room-diff-tabs [data-coop-room-diff]').forEach(btn => {
    btn.addEventListener('click', () => {
      const diff = btn.dataset.coopRoomDiff;
      if (coop.isHost && (diff === 'safe' || diff === 'euclid' || diff === 'keter')) {
        coop.updateConfig({ difficulty: diff });
      }
    }, { signal });
  });
  $('coop-room-endless').addEventListener('change', () => {
    if (coop.isHost) coop.updateConfig({ endless: $('coop-room-endless').checked });
  }, { signal });
  $('coop-room-public').addEventListener('change', () => {
    if (coop.isHost) coop.updateConfig({ isPublic: $('coop-room-public').checked });
  }, { signal });
  on('coop-copy', async () => {
    if (!coop.room) return;
    try {
      await navigator.clipboard.writeText(coop.room.code);
      setCoopStatus('coop_copied', 'ok');
    } catch {
      setCoopStatus(null);
    }
  });
  on('coop-share', async () => {
    const room = coop.room;
    if (!room) return;
    const diffLabel = t(COOP_DIFF_KEY[room.difficulty]);
    const endlessTag = room.endless ? ' · ' + t('menu_endless') : '';
    const url = buildShareUrl(room.code);
    const outcome = await dispatchShare({
      title: `${t('title_site')} ${t('title_main')}`,
      text: t('coop_invite_text', {
        code: room.code,
        diff: diffLabel,
        endless: endlessTag,
        players: room.members.length,
        max: COOP_MAX_PLAYERS,
      }),
      url,
    });
    if (outcome === 'native') setCoopStatus('coop_invite_shared', 'ok');
    else if (outcome === 'copied') setCoopStatus('coop_invite_copied', 'ok');
    else if (outcome !== 'cancelled') setCoopStatus('coop_invite_failed', 'err');
  });
  on('lobby-share', async () => {
    const diff = data.DIFFS[core.settings.difficulty] || data.DIFFS[1];
    const best = Math.max(
      record[selectRecord(false, selectedCollective, diff.id)] || 0,
      record[selectRecord(true, selectedCollective, diff.id)] || 0,
    );
    const outcome = await dispatchShare({
      title: `${t('title_site')} ${t('title_main')}`,
      text: best > 0 ? t('lobby_share_text', { score: core.fmt(best) }) : t('lobby_share_plain'),
      url: buildShareUrl(),
    });
    if (outcome === 'native' || outcome === 'copied') {
      text('lobby-share', t(outcome === 'native' ? 'lobby_share_done' : 'lobby_share_copied'));
      if (lobbyShareTimer !== undefined) window.clearTimeout(lobbyShareTimer);
      lobbyShareTimer = window.setTimeout(() => {
        lobbyShareTimer = undefined;
        text('lobby-share', t('lobby_share'));
      }, 2000);
    }
  });
  on('report-share', async () => {
    const current = run;
    if (!current) return;
    const outcomeKind = current.result ?? 'kia';
    const resultTitle = t('end_' + outcomeKind);
    const modeLabel = current.coop?.connected
      ? t('menu_coop')
      : t('lb_' + toGameMode(current.endless, current.collective));
    const modeTag = `${modeLabel} · ${t('diff_' + current.diff.id)}`;
    const appVersion = APP_VERSION;
    const statRows: readonly (readonly [string, string | number])[] = [
      [t('end_score'), core.fmt(current.score)],
      [t('end_wave'), current.wave],
      [t('end_kills'), current.kills],
      [t('end_acc'), current.accuracy + '%'],
      [t('end_cells'), current.intact + ' / 3'],
      [t('end_time'), core.fmtTime(current.time)],
    ];
    const file = await buildReportCardFile({
      lang: core.settings.lang === 'zh' ? 'zh' : 'en',
      outcome: outcomeKind,
      resultTitle,
      modeTag,
      callsign: account.username || currentCoopName(),
      version: appVersion,
      newBest,
      stats: statRows,
    });
    const outcome = await dispatchShare({
      title: `${t('title_site')} ${t('title_main')}`,
      text: t('report_share_text', {
        result: resultTitle,
        mode: modeTag,
        wave: current.wave,
        score: core.fmt(current.score),
        kills: current.kills,
        acc: current.accuracy,
      }),
      url: buildShareUrl(),
      file,
    });
    if (outcome === 'cancelled') return;
    const msgEl = $('report-share-msg');
    msgEl.hidden = false;
    msgEl.dataset.state = outcome === 'failed' ? 'err' : 'ok';
    const msgKey = outcome === 'native' ? 'report_share_shared'
      : outcome === 'copied-card' ? 'report_share_card_copied'
      : outcome === 'copied' ? 'report_share_copied'
      : outcome === 'downloaded' ? 'report_share_downloaded'
      : 'report_share_failed';
    text('report-share-msg', t(msgKey));
  });
  on('coop-leave', () => {
    coop.disconnect();
    setCoopStatus(null);
    drawCoop();
    void refreshCoopRooms();
  });
  on('coop-ready', () => {
    if (!coop.room) return;
    const self = coop.room.members.find(m => m.id === coop.selfId);
    coop.setReady(!(self?.ready));
  });
  on('coop-start', () => {
    if (coop.isHost) coop.startMatch();
  });
  on('pause-coop-leave', returnToMenu);
  on('report-leaderboard', () => {
    leaderboardFrom = 'report';
    const mode = run ? toGameMode(run.endless, run.collective) : toGameMode(false, selectedCollective);
    const diff = run?.diff.id ?? (data.DIFFS[core.settings.difficulty] || data.DIFFS[1]).id;
    leaderboard.setFilter(mode, diff);
    show('leaderboard');
    leaderboard.load();
  });
  const syncLandscapeLabels = (enabled: boolean) => {
    const key = enabled ? 'rotate_exit' : 'rotate_enter';
    for (const id of ['landscape-toggle', 'hud-rotate-label', 'settings-landscape']) {
      const node = document.getElementById(id);
      if (node) translations.setI18nText(node, key);
    }
  };
  const landscape = mountLandscape(signal, syncLandscapeLabels);
  on('landscape-toggle', () => { void landscape.toggle(); });
  on('hud-rotate-toggle', () => { void landscape.toggle(); });
  on('settings-landscape', () => { void landscape.toggle(); });
  on('landscape-dismiss', () => { $('landscape-guide').hidden = true; });
  on('hud-rotate-dismiss', () => { $('hud-rotate').hidden = true; });
  function closeOverlay(id: Screen) {
    if (id === 'coop' && !run && coop.connected) coop.disconnect();
    if (id === 'settings' && settingsFrom === 'pause') show('pause', 'pause-settings');
    else if (id === 'leaderboard' && leaderboardFrom === 'report') show('report', 'report-leaderboard');
    else if (id === 'about') show('settings', 'settings-about');
    else if (id === 'saves') show('menu', 'saves-open');
    else if (id === 'touchFire') {
      core.store.set('touchFireOnboarded', true);
      show(touchFireFrom === 'settings' ? 'settings' : 'menu', touchFireFrom === 'settings' ? 'settings-touch-fire-test' : 'begin');
    }
    else if (id === 'changelog' && changelogFrom === 'settings') show('settings', 'settings-changelog');
    else show('menu', id === 'brief' ? 'begin' : id + '-open');
  }
  document.querySelectorAll<HTMLButtonElement>('[data-close]').forEach(button => button.addEventListener('click', () => {
    const id = button.dataset.close;
    if (id === 'settings' || id === 'about' || id === 'touchFire' || id === 'saves' || id === 'dossier' || id === 'credits' || id === 'manual' || id === 'brief' || id === 'account' || id === 'leaderboard' || id === 'changelog' || id === 'announcements' || id === 'proposals' || id === 'coop') closeOverlay(id);
  }, { signal }));
  document.querySelectorAll<HTMLButtonElement>('#hud-orders [data-order]').forEach(btn => btn.addEventListener('click', () => {
    const order = btn.dataset.order;
    if (run && (order === 'auto' || order === 'defend' || order === 'assault')) run.setSquadOrder(order);
    btn.blur();
  }, { signal }));
  on('order-beacon', () => {
    if (run) {
      const p = run.player;
      run.placeRallyBeacon(p.x + Math.cos(p.angle) * 140, p.y + Math.sin(p.angle) * 140);
    }
    $('order-beacon').blur();
  });
  document.querySelectorAll<HTMLInputElement>('input[name=battle-map]').forEach(input => input.addEventListener('change', () => {
    selectedMap = input.value === 'outskirts' ? 'outskirts' : 'site109';
    core.store.set('map', selectedMap);
    siteMap.setMap(selectedMap);
    refresh();
  }, { signal }));
  document.querySelectorAll<HTMLInputElement>('input[name=combat-mode]').forEach(input => input.addEventListener('change', () => {
    selectedCampaign = input.value === 'campaign';
    selectedCollective = input.value === 'collective';
    refresh();
  }, { signal }));
  document.querySelectorAll<HTMLInputElement>('input[name=difficulty]').forEach(input => input.addEventListener('change', () => {
    core.settings.difficulty = Number(input.value);
    core.saveSettings();
    syncSettingsToCloud();
    refresh();
  }, { signal }));
  document.body.classList.toggle('clean-hud', core.settings.cleanHud);
  document.body.classList.toggle('low-perf', core.settings.lowPerf);
  document.querySelectorAll<HTMLInputElement>('[data-setting]').forEach(input => {
    const key = input.dataset.setting;
    if (key === 'dmgNums' || key === 'hints' || key === 'rumble' || key === 'cleanHud' || key === 'lowPerf') {
      input.checked = core.settings[key];
      input.addEventListener('input', () => {
        core.settings[key] = input.checked;
        if (key === 'cleanHud') document.body.classList.toggle('clean-hud', input.checked);
        if (key === 'lowPerf') { document.body.classList.toggle('low-perf', input.checked); window.dispatchEvent(new Event('resize')); }
        core.saveSettings();
        syncSettingsToCloud();
      }, { signal });
    } else if (key === 'master' || key === 'music' || key === 'sfx' || key === 'shake') {
      input.value = String(core.settings[key]);
      input.addEventListener('input', () => {
        core.settings[key] = Number(input.value);
        core.saveSettings();
        syncSettingsToCloud();
        audio.setVolumes();
      }, { signal });
    }
  });
  $('set-language').addEventListener('change', () => {
    const value = $('set-language').value;
    if (value === 'en' || value === 'zh') setLanguage(value);
  }, { signal });
  document.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('.ui-layer button')) {
      audio.play('ui', { ui: true });
    }
  }, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && session.state === 'play') show('pause', 'resume');
  }, { signal });
  window.addEventListener('blur', () => { if (session.state === 'play') show('pause', 'resume'); }, { signal });

  function pauseOrBack() {
    const state = session.state;
    if (state === 'play') show('pause', 'resume');
    else if (state === 'pause') show('play');
    else if (state === 'brief' || state === 'settings' || state === 'about' || state === 'touchFire' || state === 'saves' || state === 'credits' || state === 'manual' || state === 'account' || state === 'leaderboard' || state === 'changelog' || state === 'announcements' || state === 'proposals' || state === 'coop') closeOverlay(state);
  }

  // Inputs handle their own arrow keys and still allow Escape to close the current screen.
  document.addEventListener('keydown', event => {
    if (event.code === 'Escape' && event.target instanceof Element && event.target.matches('input, select')) pauseOrBack();
  }, { signal });

  function gamepadMenu(input: InputSnapshot) {
    const active = document.getElementById(session.state);
    if (!active) return;
    const buttons = Array.from(active.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, a[href]'))
      .filter(el => !el.hidden && (el.offsetWidth > 0 || el.offsetHeight > 0));
    if (!buttons.length) return;
    const focused = document.activeElement;
    const index = focused instanceof HTMLElement ? buttons.indexOf(focused) : -1;
    if (input.menuMove) buttons[(index + buttons.length + input.menuMove + (index < 0 && input.menuMove < 0 ? 1 : 0)) % buttons.length].focus();
    else if (input.menuSelect) (buttons[index] || buttons[0]).click();
    else if (input.menuBack) pauseOrBack();
  }

  function update(dt: number, input: InputSnapshot) {
    if (input.pause) pauseOrBack();
    else if (session.state !== 'play' && (input.menuMove || input.menuSelect || input.menuBack)) gamepadMenu(input);
    if (run) {
      if (run.coop?.connected && (session.state === 'armory' || session.state === 'report') && run.phase === 'combat') {
        show('play');
        return;
      }
      const coopLive = !!(run.coop?.connected && (session.state === 'play' || session.state === 'pause'));
      if (coopLive || (session.state === 'play' && !input.pause)) {
        const effectiveInput: InputSnapshot = session.state === 'play' && !input.pause
          ? input
          : {
            mx: 0, my: 0, aimX: input.aimX, aimY: input.aimY, crossX: input.crossX, crossY: input.crossY,
            fire: false, firePressed: false, grenade: false, dash: false, reload: false,
            interact: false, interactPressed: false, heal: false, ball: false, cola: false, sentry: false,
            weapon: -1, weaponDelta: 0, pause: false,
          };
        run.update(dt, effectiveInput);
        if (run.phase === 'armory') {
          if (!run.coop?.connected) {
            const cp = run.toCheckpoint();
            saveCheckpointLocal(cp);
            if (account.username !== null) {
              const myNonce = runNonce;
              const wavePayload = {
                wave: run.wave,
                score: Math.floor(run.score),
                credits: Math.floor(run.credits),
                kills: run.kills,
                shots: run.shots,
                hits: run.hits,
                time: Math.round(run.time * 100) / 100,
                waveTime: Math.round(run.waveTime * 100) / 100,
                waveKills: run.kills - run.waveKills,
                waveShots: run.shots - run.waveShots,
                waveHits: run.hits - run.waveHits,
                cells: run.cells.map(c => Math.floor(c.hp)),
                reinforced: run.waveReinforced,
                airdropped: run.waveAirdropped,
                checkpoint: cp,
                tamperFlags: run.guard.listFlags,
              };
              runChain = runChain.then(async () => {
                if (signal.aborted || myNonce !== runNonce || !activeRunId || !activeWaveToken) return;
                const res = await account.reportWave({ runId: activeRunId, waveToken: activeWaveToken, ...wavePayload });
                if (signal.aborted || myNonce !== runNonce || !res) return;
                if ('error' in res) {
                  activeRunId = null;
                  activeWaveToken = null;
                  saveCheckpointLocal(null);
                  return;
                }
                activeWaveToken = res.waveToken;
                if (res.checkpoint) saveCheckpointLocal(res.checkpoint);
              });
            }
          }
          category = 'weapons';
          show('armory', 'next');
        } else if (run.phase === 'finished') {
          if (armoryTimer !== undefined) { window.clearTimeout(armoryTimer); armoryTimer = undefined; }
          if (run.coop?.connected) {
            newBest = false;
            $('new-record').hidden = true;
            $('report-rank').hidden = false;
            text('report-rank', t('coop_report_unranked'));
            show('report', run.coop.isHost ? 'retry' : 'report-menu');
            return;
          }
          saveCheckpointLocal(null);
          const key = selectRecord(run.endless, run.collective, run.diff.id);
          const isCollective = run.collective;
          const rankEl = $('report-rank');
          rankEl.hidden = !isCollective;
          if (isCollective) text('report-rank', t('report_unranked_collective'));
          if (account.online && account.username !== null) {
            const myNonce = runNonce;
            const finishPayload = {
              mode: toGameMode(run.endless, run.collective) as GameMode,
              difficulty: run.diff.id,
              wave: run.wave,
              score: Math.floor(run.score),
              credits: Math.floor(run.credits),
              kills: run.kills,
              shots: run.shots,
              hits: run.hits,
              accuracy: run.accuracy,
              intact: run.intact,
              time: Math.round(run.time * 100) / 100,
              waveTime: Math.round(run.waveTime * 100) / 100,
              cells: run.cells.map(c => Math.floor(c.hp)),
              reinforced: run.waveReinforced,
              airdropped: run.waveAirdropped,
              outcome: run.result ?? 'kia',
              tamperFlags: run.guard.listFlags,
            };
            newBest = !run.guard.tampered && run.score > (record[key] || 0);
            runChain = runChain.then(async () => {
              if (signal.aborted || myNonce !== runNonce) return;
              if (!activeRunId || !activeWaveToken) {
                if (account.suspended) {
                  rankEl.hidden = false;
                  text('report-rank', t('report_suspended'));
                }
                return;
              }
              const res = await account.finishRun({ runId: activeRunId, waveToken: activeWaveToken, ...finishPayload });
              if (signal.aborted || myNonce !== runNonce || !res) return;
              if ('error' in res) {
                activeRunId = null;
                activeWaveToken = null;
                newBest = false;
                $('new-record').hidden = true;
                rankEl.hidden = false;
                text('report-rank', t(res.error === 'account_suspended' ? 'report_suspended' : 'report_cheat_rejected'));
                return;
              }
              for (const k of Object.keys(record)) delete record[k];
              Object.assign(record, res.records);
              core.store.set('records', record);
              newBest = res.recordUpdated;
              $('new-record').hidden = !newBest;
              refresh();
              if (res.leaderboard) {
                rankEl.hidden = false;
                text('report-rank', t(res.leaderboard.improved ? 'report_ranked_best' : 'report_ranked', { rank: res.leaderboard.entry.rank }));
              } else if (res.versionOutdated && !isCollective) {
                rankEl.hidden = false;
                text('report-rank', t('report_outdated_version'));
              }
            });
          } else {
            newBest = !run.guard.tampered && run.score > (record[key] || 0);
            if (newBest) {
              record[key] = Math.floor(run.score);
              core.store.set('records', record);
            }
            if (account.online && !isCollective) {
              rankEl.hidden = false;
              text('report-rank', t('report_guest_rank'));
            }
          }
          show('report', 'retry');
        } else updateHud();
      }
    }
  }

  const roomParam = new URLSearchParams(location.search).get('room');
  const initialRoom = roomParam ? normalizeRoomCode(roomParam) : '';
  if (initialRoom.length >= 4) {
    try {
      window.history.replaceState(null, '', location.pathname + location.hash);
    } catch { /* ignore */ }
    $('coop-code').value = initialRoom;
    setCoopStatus(null);
    show('coop', 'coop-leave');
    void joinCoopCode(initialRoom);
  } else {
    show('start', 'enter-lobby');
  }
  return {
    update,
    openChangelog: () => {
      changelogFrom = session.state === 'settings' ? 'settings' : 'menu';
      show('changelog');
    },
    get run() { return run; },
  };
}
