import { COOP_COLORS } from './coop-protocol';
import type { CoopDifficulty, CoopRoomState, CoopRoomSummary } from './coop-protocol';
import * as core from './core';
import * as translations from './i18n';

const t = translations.t;
const node = core.createEl;

export const COOP_PHASE_KEY = {
  lobby: 'coop_phase_lobby',
  combat: 'coop_phase_combat',
  armory: 'coop_phase_armory',
  ended: 'coop_phase_ended',
} as const;

export const COOP_DIFF_KEY = {
  safe: 'diff_safe',
  euclid: 'diff_euclid',
  keter: 'diff_keter',
} as const;

export interface CoopPanelContext {
  coopDiff: CoopDifficulty;
  connected: boolean;
  room: CoopRoomState | null;
  selfId: string;
  isHost: boolean;
  rtt: number;
  coopRooms: readonly CoopRoomSummary[];
  signal: AbortSignal;
  getEl: (id: string) => HTMLElement;
  setText: (id: string, value: string | number) => void;
  onJoinCode: (code: string) => void;
}

export function renderCoopPanel(ctx: CoopPanelContext): void {
  const { getEl, setText } = ctx;
  document.querySelectorAll<HTMLButtonElement>('#coop-diff-tabs [data-coop-diff]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.coopDiff === ctx.coopDiff));
  });
  const inRoom = !!(ctx.connected && ctx.room);
  getEl('coop-setup').hidden = inRoom;
  getEl('coop-room').hidden = !inRoom;
  if (inRoom && ctx.room) {
    const room = ctx.room;
    setText('coop-room-code', room.code);
    const rttEl = getEl('coop-rtt');
    rttEl.textContent = ctx.rtt ? `${ctx.rtt} ms · DO` : 'DO';
    rttEl.dataset.state = ctx.rtt > 160 ? 'busy' : 'ready';
    const self = room.members.find(m => m.id === ctx.selfId);
    const isHost = ctx.isHost;
    getEl('coop-ready').hidden = isHost || room.phase !== 'lobby';
    getEl('coop-start').hidden = !isHost || room.phase !== 'lobby';
    setText('coop-ready', t(self?.ready ? 'coop_unready_btn' : 'coop_ready_btn'));
    const hostCfg = getEl('coop-room-host-cfg');
    hostCfg.hidden = !isHost || room.phase !== 'lobby';
    if (!hostCfg.hidden) {
      document.querySelectorAll<HTMLButtonElement>('#coop-room-diff-tabs [data-coop-room-diff]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.coopRoomDiff === room.difficulty));
      });
      (getEl('coop-room-endless') as HTMLInputElement).checked = room.endless;
      (getEl('coop-room-public') as HTMLInputElement).checked = room.isPublic;
    }
    const cfgParts = [
      t(COOP_DIFF_KEY[room.difficulty]),
      room.endless ? t('menu_endless') : t('menu_start'),
      t(room.isPublic ? 'coop_public' : 'coop_private_tag'),
      t(COOP_PHASE_KEY[room.phase], { w: room.wave }),
    ];
    setText('coop-room-cfg-text', cfgParts.join(' · '));
    const readyCount = room.members.filter(m => m.ready || m.id === room.hostId).length;
    const allReady = readyCount >= room.members.length;
    const summaryEl = getEl('coop-room-summary');
    summaryEl.dataset.ready = String(allReady);
    summaryEl.textContent = t(allReady ? 'coop_lobby_all_ready' : 'coop_lobby_wait', { ready: readyCount, total: room.members.length });
    getEl('coop-members').replaceChildren(...room.members.map(m => {
      const card = node('div', null, 'coop-member-card');
      if (m.id === ctx.selfId) card.dataset.self = 'true';
      const swatch = node('i', null, 'coop-member-dot');
      swatch.style.background = COOP_COLORS[m.colorIdx % COOP_COLORS.length];
      const info = node('div', null, 'coop-member-info');
      const nameRow = node('strong', m.name);
      const sub = m.id === room.hostId
        ? t('coop_host_tag')
        : m.down
          ? t('coop_down_tag')
          : m.ready ? t('coop_ready_tag') : t('coop_wait_tag');
      const badge = node('span', sub, 'coop-member-tag');
      badge.dataset.state = m.id === room.hostId ? 'host' : m.down ? 'down' : m.ready ? 'ready' : 'wait';
      info.append(nameRow, badge);
      card.append(swatch, info);
      return card;
    }));
    return;
  }
  const list = getEl('coop-rooms');
  if (!ctx.coopRooms.length) {
    list.replaceChildren(node('p', t('coop_rooms_empty'), 'coop-empty'));
    return;
  }
  list.replaceChildren(...ctx.coopRooms.map(r => {
    const row = node('div', null, 'coop-room-row');
    const left = node('div', null, 'coop-room-info');
    const title = node('strong', `${r.code} · ${r.host}`);
    const phaseLabel = t(COOP_PHASE_KEY[r.phase], { w: r.wave });
    const diffLabel = t(COOP_DIFF_KEY[r.difficulty]);
    const meta = node('span', `${diffLabel}${r.endless ? ' · ' + t('menu_endless') : ''} · ${phaseLabel} · ${r.players}/${r.max}`);
    left.append(title, meta);
    const joinBtn = node('button', t('coop_join_btn'), 'secondary');
    joinBtn.type = 'button';
    joinBtn.disabled = r.players >= r.max;
    joinBtn.addEventListener('click', () => { ctx.onJoinCode(r.code); }, { signal: ctx.signal });
    row.append(left, joinBtn);
    return row;
  }));
}
