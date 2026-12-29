import { AllySystem } from './allies';
import { CombatSystem } from './combat';
import { EnemyTactics } from './enemy-ai';
import { absorbArmor } from './tactics-shared';
import { airdropSpot, entryDefense, findWeakestDefenseZones, inCellBounds } from './game-spatial';
import { ThreatSystem } from './threats';
import type { RunCheckpoint } from './account-contract';
import { RunGuard } from './anticheat';
import { audio } from './audio';
import {
  buildBlackBoxes,
  buildOutskirtsNodes,
  buildSiteAnchorNode,
  resolveCampaignEnding,
  unlockEnding,
  unlockFragment,
} from './campaign';
import type { BlackBox, CampaignAct, CampaignEnding, CampaignNode } from './campaign';
import type { CoopClient } from './coop';
import type { CoopRoomState, CoopWorldSnapshot } from './coop-protocol';
import * as core from './core';
import type { Point } from './core';
import * as data from './data';
import type { Difficulty, EnemyType, EntrySide, ItemId, ShopEntry, UpgradeId, Wave, Weapon } from './data';
import { fx as effects } from './fx';
import { haptics } from './haptics';
import * as translations from './i18n';
import type { InputSnapshot } from './input';
import { map as siteMap } from './map';
import type { AirdropZone, Ally, Anomaly, Arm, Banner, Contact, ContainmentCell, Device, Drop, Effect, EffectSpec, Enemy, GroundMark, Interaction, Locker, Note, Outcome, Phase, Player, Projectile, RadioLine, RallyBeacon, RemotePlayer, SquadOrder, Threat, TranslationVars } from './simulation';

export class Operation {
  readonly combat = new CombatSystem(this);
  readonly tactics = new EnemyTactics(this);
  readonly threats = new ThreatSystem(this);
  readonly alliesSystem = new AllySystem(this);
  readonly diff: Difficulty;
  readonly cells: ContainmentCell[];
  readonly lockers: Locker[];
  readonly up: Record<UpgradeId, number>;
  readonly inventory: Record<ItemId, number>;
  readonly player: Player;
  readonly guard: RunGuard;
  campaignAct: CampaignAct = 1;
  storyFlags = new Set<string>();
  anomalyGocKills = 0;
  campaignNodes: CampaignNode[] = [];
  blackBoxes: BlackBox[] = [];
  campaignEnding: CampaignEnding | null = null;
  campaignTransition = 0;
  private campaignExoSpawned = false;
  allies: Ally[] = [];
  squadOrder: SquadOrder = 'auto';
  rallyBeacon: RallyBeacon | null = null;
  enemies: Enemy[] = [];
  anomalies: Anomaly[] = [];
  projectiles: Projectile[] = [];
  devices: Device[] = [];
  drops: Drop[] = [];
  effects: Effect[] = [];
  marks: GroundMark[] = [];
  notes: Note[] = [];
  radioQueue: RadioLine[] = [];
  wave = 0;
  score = 0;
  credits = 200;
  time = 0;
  kills = 0;
  shots = 0;
  hits = 0;
  shake = 0;
  combo = 0;
  comboT = 0;
  best = 0;
  alarm = 0;
  kickX = 0;
  kickY = 0;
  hitstop = 0;
  hitstopCd = 0;
  ending = 0;
  result: Outcome | null = null;
  phase: Phase = 'combat';
  clearIn = 0;
  waveTime = 0;
  enemyNoise: Contact | null = null;
  grenadeScanAt = 0;
  grenadeThreats: Threat[] = [];
  waveKills = 0;
  waveShots = 0;
  waveHits = 0;
  waveReinforced = false;
  waveAirdropped = false;
  runId?: string;
  def: Wave = data.WAVES[0];
  queue: EnemyType[] = [];
  reinforceQueue: EnemyType[] = [];
  airdropQueue: { type: EnemyType; zone: Point }[] = [];
  airdropZones: AirdropZone[] = [];
  spawnIn = 0;
  private reinforceIn = 0;
  private reinforceArmed = false;
  private reinforceDelay = 0;
  private reinforceThreshold = 0;
  private airdropIn = 0;
  private airdropArmed = false;
  private airdropDelay = 0;
  private airdropThreshold = 0;
  private airdropTelegraph = 0;
  private invasionSide: EntrySide | null = null;
  private invasionUntil = 0;
  banner?: Banner;
  message?: RadioLine & { until: number };
  interaction: Interaction | null = null;
  beatT = 0;
  bonus = 0;
  restored = 0;
  killMarker = 0;
  hitMarker = 0;
  hitMarkerKind: 'normal' | 'crit' | 'shield' | 'kill' = 'normal';
  private walkX = 0;
  private walkY = 0;
  private dashBuffer = 0;
  private fireBuffer = 0;
  private aimHold = 0;
  private dryFireAt = 0;
  coop?: CoopClient;
  remotePlayers: RemotePlayer[] = [];
  down = false;
  private reviveProgress = new Map<string, number>();
  private poseAt = 0;
  private worldAt = 0;
  private peerHostiles = 0;
  private enemySeq = 1;
  private enemyIds = new WeakMap<Enemy, number>();
  private peerEnemyById = new Map<number, Enemy>();

  constructor(
    public endless: boolean,
    difficulty: number,
    saved?: RunCheckpoint,
    initialReinforceArmed?: boolean,
    public collective = false,
    initialAirdropArmed?: boolean,
    public campaign = false,
  ) {
    siteMap.reset();
    effects.reset();
    this.diff = data.DIFFS[difficulty] || data.DIFFS[1];
    this.lockers = siteMap.lockers.map(locker => ({ ...locker, cd: 0 }));
    if (saved) {
      this.applySavedScalars(saved);
      this.up = { ...saved.up };
      this.inventory = { ...saved.inventory };
      this.guard = new RunGuard(this.score, this.credits, this.kills, this.up);
      this.cells = siteMap.cells.map((cell, i) => ({ ...cell, hp: saved.cells[i] ?? 100, charge: null }));
      this.player = this.buildSavedPlayer(saved);
      this.restoreSavedWorld(saved);
      return;
    }
    this.cells = siteMap.cells.map(cell => ({ ...cell, hp: 100, charge: null }));
    this.up = { dmg: 0, reload: 0, hp: 0, armor: 0, dash: 0, ammo: 0 };
    this.inventory = { frag: 3, scp500: 1, scp018: 0, scp207: 0, sentry: 0 };
    this.guard = new RunGuard(this.score, this.credits, this.kills, this.up);
    this.player = {
      ...siteMap.start, r: 13, angle: -Math.PI / 2, aim: -Math.PI / 2, hp: 100, armor: 50, weapon: 1, kick: 0, bloom: 0,
      arms: data.WEAPONS.map((w, i) => ({ owned: i < 2, mag: w.mag, reserve: w.reserve, cd: 0, reload: 0 })),
      dash: 0, dashTime: 0, dashAngle: 0, invulnerable: 0, cola: 0, step: 0, flash: 0, hit: 0,
    };
    if (this.campaign) {
      this.setupCampaignAct(1);
      return;
    }
    if (this.collective) this.alliesSystem.deployInitialSquad();
    this.nextWave(initialReinforceArmed, initialAirdropArmed);
  }

  private applySavedScalars(saved: RunCheckpoint) {
    this.runId = saved.runId;
    this.endless = saved.endless;
    this.collective = Boolean(saved.collective);
    this.wave = saved.wave;
    this.score = saved.score;
    this.credits = saved.credits;
    this.time = saved.time;
    this.kills = saved.kills;
    this.shots = saved.shots;
    this.hits = saved.hits;
    this.best = saved.best;
    this.bonus = saved.bonus;
    this.restored = saved.restored;
    this.waveKills = saved.waveKills;
    this.waveShots = saved.waveShots;
    this.waveHits = saved.waveHits;
    this.def = data.buildWave(this.wave, this.endless, this.collective);
  }

  private buildSavedPlayer(saved: RunCheckpoint): Player {
    return {
      x: saved.player.x, y: saved.player.y, r: 13, angle: saved.player.angle, aim: saved.player.angle,
      hp: core.clamp(saved.player.hp, 1, this.healthLimit),
      armor: core.clamp(saved.player.armor, 0, this.armorLimit),
      weapon: saved.player.weapon, kick: 0, bloom: 0,
      arms: data.WEAPONS.map((w, i) => {
        const sa = saved.player.arms[i];
        const limit = this.reserveLimit(i);
        return {
          owned: sa?.owned ?? (i < 2),
          mag: sa ? core.clamp(sa.mag, 0, w.mag) : w.mag,
          reserve: !Number.isFinite(w.reserve) ? Infinity : sa ? core.clamp(sa.reserve < 0 ? limit : sa.reserve, 0, limit) : w.reserve,
          cd: 0,
          reload: 0,
        };
      }),
      dash: 0, dashTime: 0, dashAngle: 0, invulnerable: 0, cola: saved.player.cola,
      step: 0, flash: 0, hit: 0, warned: saved.player.warned,
    };
  }

  private restoreSavedWorld(saved: RunCheckpoint) {
    for (const c of this.cells) {
      if (c.hp > 0) continue;
      siteMap.setDoor(c.index, false);
      const a = saved.anomalies.find(entry => entry.cell === c.index);
      const maxHealth = data.anomalyMaxHealth(c.anomaly, this.collective);
      this.anomalies.push(a ? {
        kind: c.anomaly, cell: c, x: a.x, y: a.y, r: 15, angle: a.angle,
        health: Math.max(1, a.health), maxHealth, dormant: a.dormant, cd: a.cd, step: 0, hop: 0, powerCd: 2.2,
      } : {
        kind: c.anomaly, cell: c, x: c.x, y: c.y, r: 15, angle: -Math.PI / 2,
        health: maxHealth, maxHealth, dormant: 0, cd: 0.7, step: 0, hop: 0, powerCd: 2.2,
      });
    }
    this.devices = saved.devices.map(d => ({
      type: 'sentry', x: d.x, y: d.y, angle: d.angle, life: d.life, duration: d.duration, cd: 0,
    }));
    if (this.collective) {
      this.alliesSystem.deployInitialSquad();
      const extraWaves = Math.min(3, Math.floor(this.wave / 2));
      for (let w = 0; w < extraWaves; w++) this.alliesSystem.reinforceAfterWave(w + 1);
    }
    this.phase = 'armory';
  }

  toCheckpoint(): RunCheckpoint {
    return {
      version: 1,
      runId: this.runId,
      endless: this.endless,
      collective: this.collective,
      difficulty: this.diff.id,
      wave: this.wave,
      score: Math.floor(this.score),
      credits: Math.floor(this.credits),
      time: Math.round(this.time * 100) / 100,
      kills: this.kills,
      shots: this.shots,
      hits: this.hits,
      best: this.best,
      bonus: Math.floor(this.bonus),
      restored: Math.round(this.restored * 100) / 100,
      waveKills: this.waveKills,
      waveShots: this.waveShots,
      waveHits: this.waveHits,
      up: { ...this.up },
      inventory: { ...this.inventory },
      player: {
        x: Math.round(this.player.x * 10) / 10,
        y: Math.round(this.player.y * 10) / 10,
        angle: Math.round(this.player.angle * 1000) / 1000,
        hp: Math.round(this.player.hp * 100) / 100,
        armor: Math.round(this.player.armor * 100) / 100,
        weapon: this.player.weapon,
        cola: Math.round(this.player.cola * 100) / 100,
        warned: !!this.player.warned,
        arms: this.player.arms.map(arm => ({
          owned: arm.owned,
          mag: Math.round(arm.mag * 100) / 100,
          reserve: Number.isFinite(arm.reserve) ? Math.floor(arm.reserve) : -1,
        })),
      },
      cells: this.cells.map(c => Math.floor(c.hp)),
      anomalies: this.anomalies.map(a => ({
        cell: a.cell.index,
        x: Math.round(a.x * 10) / 10,
        y: Math.round(a.y * 10) / 10,
        angle: Math.round(a.angle * 1000) / 1000,
        health: Math.round(a.health * 10) / 10,
        dormant: Math.round(a.dormant * 100) / 100,
        cd: Math.round(a.cd * 100) / 100,
      })),
      devices: this.devices.filter((d): d is Extract<Device, { type: 'sentry' }> => d.type === 'sentry').map(d => ({
        x: Math.round(d.x * 10) / 10,
        y: Math.round(d.y * 10) / 10,
        angle: Math.round(d.angle * 1000) / 1000,
        life: Math.round(d.life * 100) / 100,
        duration: d.duration,
      })),
      updatedAt: Date.now(),
    };
  }

  get isCoopHost(): boolean { return !!this.coop?.isHost; }
  get isCoopPeer(): boolean { return !!this.coop && !this.coop.isHost; }
  get healthLimit() { return 100 + 20 * this.up.hp; }
  get armorLimit() { return 50 + 25 * this.up.armor; }
  get intact() { return this.cells.filter(c => c.hp > 0).length; }
  get accuracy() { return this.shots ? Math.round(this.hits / this.shots * 100) : 0; }
  get hostiles() { return this.isCoopPeer ? this.peerHostiles : this.queue.length + this.reinforceQueue.length + this.airdropQueue.length + this.enemies.filter(e => !e.dead).length; }
  get mult() { return 1 + Math.min(3, Math.floor(this.combo / 5) * 0.5); }

  reserveLimit(i: number) { return Math.round(data.WEAPONS[i].reserve * (1 + this.up.ammo * 0.25)); }

  attachCoop(coop: CoopClient) {
    this.coop = coop;
    if (coop.isHost && coop.room && coop.room.members.length > 1) {
      // Scale initial wave slightly for multi-agent coop lobbies created before wave 1 started.
      const extra = Math.max(0, Math.round(this.queue.length * 0.35 * (coop.room.members.length - 1)));
      const pool = Object.keys(this.def.units) as EnemyType[];
      for (let i = 0; i < extra && pool.length; i++) this.queue.push(core.pick(pool));
    }
    this.syncCoopMembers(coop.room);
    coop.handlers.onRoom = (room) => {
      if (!room) {
        this.coop = undefined;
        this.remotePlayers = [];
        return;
      }
      this.syncCoopMembers(room);
    };
    coop.handlers.onNotice = (key, vars) => this.notify(key, vars, 'info');
    coop.handlers.onPose = (msg) => {
      const r = this.remotePlayers.find(x => x.id === msg.from);
      if (!r) return;
      r.tx = msg.x; r.ty = msg.y; r.ta = msg.an;
      r.weapon = msg.wp; r.flash = Math.max(r.flash, msg.fl);
      r.hp = msg.hp; r.maxHp = msg.mhp; r.armor = msg.ar; r.maxArmor = msg.mar;
      r.down = msg.dn > 0; r.kills = msg.kl; r.interact = msg.it;
      if (core.dist2(r.x, r.y, r.tx, r.ty) > 160 ** 2) { r.x = r.tx; r.y = r.ty; }
    };
    coop.handlers.onEvent = (from, k, d) => {
      this.handleCoopEvent(from, k, d);
    };
    coop.handlers.onWorld = (snap) => {
      if (this.isCoopPeer) this.applyCoopSnapshot(snap);
    };
  }

  private syncCoopMembers(room: CoopRoomState | null) {
    if (!room || !this.coop) { this.remotePlayers = []; return; }
    const selfId = this.coop.selfId;
    const prev = new Map(this.remotePlayers.map(r => [r.id, r]));
    const nextList = room.members.filter(m => m.id !== selfId);
    const joinedNew = nextList.some(m => !prev.has(m.id));
    this.remotePlayers = nextList.map((m, idx) => {
      const ex = prev.get(m.id);
      if (ex) { ex.name = m.name; ex.colorIdx = m.colorIdx; ex.down = m.down; return ex; }
      const offset = (idx + 1) * 34;
      const sx = siteMap.start.x + ((idx % 2 === 0 ? 1 : -1) * offset);
      const sy = siteMap.start.y + (idx >= 2 ? 26 : 0);
      return {
        id: m.id, name: m.name, colorIdx: m.colorIdx,
        x: sx, y: sy, r: 13, angle: -Math.PI / 2, tx: sx, ty: sy, ta: -Math.PI / 2,
        weapon: 1, hp: m.hp, maxHp: m.maxHp, armor: 50, maxArmor: 50,
        down: m.down, step: 0, flash: 0, hit: 0, kills: m.kills,
      };
    });
    if (joinedNew && this.isCoopHost) this.broadcastWorld(true);
  }

  private handleCoopEvent(from: string, k: string, d: Record<string, unknown>) {
    if (k === 'shot') {
      const x = Number(d.x) || 0, y = Number(d.y) || 0, a = Number(d.a) || 0;
      const w = Number(d.w) || 1, dmgLv = Number(d.d) || 0, bloom = Number(d.b) || 0;
      const r = this.remotePlayers.find(p => p.id === from);
      if (r) r.flash = 0.08;
      this.combat.fireAsRemote(from, x, y, a, w, dmgLv, bloom, this.isCoopPeer);
      return;
    }
    if (k === 'heal') {
      const x = Number(d.x) || 0, y = Number(d.y) || 0;
      this.fx(x, y, { type: 'ring', radius: 75, color: '#7ee0a0', duration: 0.48, bright: true });
      effects.light(x, y, 200, '#7ee0a0', 0.6, 1);
      audio.play('pill', { x, y });
      return;
    }
    if (k === 'cola') {
      const x = Number(d.x) || 0, y = Number(d.y) || 0;
      this.fx(x, y, { type: 'ring', radius: 60, color: '#ff4a57', duration: 0.4, bright: true });
      audio.play('can', { x, y });
      return;
    }
    if (k === 'dmg') {
      if (this.isCoopPeer) this.damage(Number(d.amt) || 0, Number(d.x) || 0, Number(d.y) || 0, true);
      return;
    }
    if (k === 'credit') {
      const c = Number(d.c) || 0;
      const kill = Number(d.kill) || 0;
      if (c > 0) this.credits = this.guard.addCredits(c);
      if (kill > 0) {
        this.kills = this.guard.addKill();
        this.combo++;
        this.comboT = 4.0;
        this.best = Math.max(this.best, this.combo);
        this.killMarker = this.time + 0.2;
        this.hitMarker = this.time + 0.2;
        this.hitMarkerKind = 'kill';
        audio.play('hitmarker', { ui: true, p: 3 });
      }
      return;
    }
    if (k === 'revived') {
      if (this.down) {
        this.down = false;
        this.player.hp = Math.max(1, Math.round(this.healthLimit * 0.55));
        this.player.armor = Math.min(this.armorLimit, Math.max(this.player.armor, 20));
        this.player.invulnerable = 1.6;
        this.notify('coop_revived');
        audio.play('pill', { ui: true });
      }
      return;
    }
    if (k === 'frag' || k === 'ball') {
      this.devices.push({
        type: k === 'frag' ? 'frag' : 'scp018', x: Number(d.x) || 0, y: Number(d.y) || 0, vx: Number(d.vx) || 0, vy: Number(d.vy) || 0,
        life: k === 'frag' ? 0.88 : 7.5, duration: k === 'frag' ? 0.88 : 7.5, bounce: 0, contacts: new Map(), age: 0, r: 5,
      });
      audio.play('throw', { x: Number(d.x) || 0, y: Number(d.y) || 0 });
      return;
    }
    if (k === 'sentry') {
      const sx = Number(d.x) || 0, sy = Number(d.y) || 0;
      this.devices.push({ type: 'sentry', x: sx, y: sy, angle: Number(d.a) || 0, life: 24, duration: 24, cd: 0 });
      audio.play('deploy', { x: sx, y: sy });
      return;
    }
    if (k === 'boom') {
      if (this.isCoopPeer) {
        const bx = Number(d.x) || 0, by = Number(d.y) || 0, br = Number(d.r) || 120;
        const dist = core.dist(bx, by, this.player.x, this.player.y);
        this.shake = Math.max(this.shake, Math.min(1, 0.9 / (1 + dist / 380)));
        this.fx(bx, by, { type: 'ring', radius: br * 1.1, color: '#ffb070', bright: true, duration: 0.45 });
        effects.explosion(bx, by, br * 0.55);
        audio.play(br > 80 ? 'explosion' : 'smallboom', { x: bx, y: by });
      }
      return;
    }
    if (k === 'note') {
      if (this.isCoopPeer && typeof d.k === 'string') {
        this.notify(d.k, (d.v as TranslationVars) || {}, (d.tone as string) || 'info');
      }
      return;
    }
    if (this.isCoopHost) {
      if (k === 'pickup') {
        const px = Number(d.x) || 0, py = Number(d.y) || 0, kd = String(d.kd || '');
        let bestIdx = -1, bestD2 = 96 ** 2;
        for (let i = 0; i < this.drops.length; i++) {
          const drop = this.drops[i];
          if (kd && drop.kind !== kd) continue;
          const d2 = core.dist2(px, py, drop.x, drop.y);
          if (d2 < bestD2) { bestD2 = d2; bestIdx = i; }
        }
        if (bestIdx !== -1) {
          this.drops.splice(bestIdx, 1);
          this.broadcastWorld(true);
        }
      } else if (k === 'repair') {
        const ci = Number(d.cell);
        const cell = this.cells[ci];
        if (cell) {
          if (!cell.hp) {
            this.anomalies = this.anomalies.filter(a => a.cell.index !== cell.index);
            this.enemies = this.enemies.filter(e => e.type !== 'zombie' || e.from !== cell.index);
            siteMap.setDoor(cell.index, true);
            this.evacuateCell(cell);
            this.notify('alert_recontain', { s: cell.scp });
          }
          cell.hp = Math.min(100, cell.hp + 50);
          this.broadcastWorld(true);
        }
      }
    }
  }

  addKillGain(scorePts: number, creditReward: number, killerId?: string) {
    this.score = this.guard.addScore(scorePts);
    if (killerId && this.coop?.connected) {
      const assist = Math.max(4, Math.round(creditReward * 0.45));
      this.credits = this.guard.addCredits(assist);
      this.coop.sendEvent('credit', { c: creditReward, kill: 1 }, killerId);
      return;
    }
    this.kills = this.guard.addKill();
    this.credits = this.guard.addCredits(creditReward);
    if (this.coop?.connected && this.remotePlayers.length) {
      this.coop.sendEvent('credit', { c: Math.max(4, Math.round(creditReward * 0.45)), kill: 0 });
    }
  }

  nextWave(serverReinforceArmed?: boolean, serverAirdropArmed?: boolean) {
    this.wave++;
    this.phase = 'combat';
    this.clearIn = 0;
    this.waveTime = 0;
    this.enemyNoise = null;
    this.marks.length = 0;
    this.waveKills = this.kills;
    this.waveShots = this.shots;
    this.waveHits = this.hits;
    this.waveReinforced = false;
    this.waveAirdropped = false;
    this.down = false;
    if (this.player.hp <= 0) this.player.hp = Math.round(this.healthLimit * 0.55);
    this.player.invulnerable = 1;
    this.drops.length = 0;
    this.lockers.forEach(l => { l.cd = 0; });
    this.def = data.buildWave(this.wave, this.endless, this.collective);
    this.queue = [];
    for (const [type, count] of Object.entries(this.def.units) as [EnemyType, number][]) {
      const mult = this.coop?.connected ? 1 + 0.35 * this.remotePlayers.length : 1;
      for (let n = 0; n < Math.round(data.waveUnitCount(count, this.diff.count, this.collective) * mult); n++) this.queue.push(type);
    }
    for (let i = this.queue.length - 1; i > 0; i--) {
      const n = core.randi(0, i);
      [this.queue[i], this.queue[n]] = [this.queue[n], this.queue[i]];
    }
    if (this.def.boss) this.queue.splice(2, 0, this.def.boss);
    if (this.collective && this.wave > 1) this.alliesSystem.pulseArrivalGlow();
    this.reinforceQueue = [];
    this.reinforceIn = 0;
    const chance = data.reinforceChance(this.wave, this.diff.id);
    this.reinforceArmed = typeof serverReinforceArmed === 'boolean' ? serverReinforceArmed : core.chance(chance);
    this.reinforceDelay = core.rand(6.5, 11);
    this.reinforceThreshold = Math.max(2, Math.ceil(this.queue.length * 0.35));
    this.airdropQueue = [];
    this.airdropZones = [];
    this.airdropIn = 0;
    this.airdropTelegraph = 0;
    this.airdropArmed = this.collective
      ? (typeof serverAirdropArmed === 'boolean' ? serverAirdropArmed : core.chance(data.airdropChance(this.wave, this.diff.id)))
      : false;
    this.airdropDelay = core.rand(5.0, 9.5);
    this.airdropThreshold = Math.max(4, Math.ceil(this.queue.length * 0.5));
    this.invasionSide = null;
    this.invasionUntil = 0;
    this.spawnIn = 2.6;
    this.banner = { title: this.wave === data.FINAL_WAVE && !this.endless ? 'wave_final' : 'wave_title',
      subtitle: 'wave_sub_' + (this.wave <= 10 ? this.wave : 'x'), vars: { n: this.wave }, until: this.time + 3.1 };
    this.radio('c_site', this.wave <= 10 ? 'com_' + this.wave + 'a' : 'wave_sub_x');
    const intercept = 'com_' + this.wave + 'b';
    if (translations.STR.en[intercept]) this.radio('c_goc', intercept, {}, 4.8);
    audio.play('horn', { ui: true });
    audio.setMusic(this.def.boss ? 3 : 2);
    if (this.isCoopHost) this.broadcastWorld(true);
  }

  radio(from: string, key: string, vars: TranslationVars = {}, delay = 0) {
    const outKey = 'out_' + key;
    const resolved = siteMap.mapId === 'outskirts' && translations.STR.en[outKey] ? outKey : key;
    this.radioQueue.push({ from, key: resolved, vars, at: this.time + delay });
  }

  notify(key: string, vars: TranslationVars = {}, tone = 'info') {
    this.notes.push({ key, vars, tone, until: this.time + 4 });
    if (this.notes.length > 3) this.notes.shift();
  }

  fx(x: number, y: number, options: EffectSpec) {
    const duration = options.duration ?? 0.3;
    this.effects.push({ ...options, x, y, life: duration, duration });
  }


  damage(amount: number, x: number, y: number, rawAmount = false) {
    const p = this.player;
    if (this.phase !== 'combat' || this.result || p.invulnerable > 0 || p.hp <= 0 || this.down) return;
    if (!rawAmount) amount *= this.diff.dmg;
    const { nextArmor, absorbed, remaining, broke } = absorbArmor(p.armor, amount);
    p.armor = nextArmor;
    p.hp = Math.max(0, p.hp - remaining);
    p.invulnerable = 0.21;
    p.hit = 0.45;
    p.hurtAngle = Math.atan2(y - p.y, x - p.x);
    this.shake = Math.max(this.shake, Math.min(0.75, 0.3 + amount / 80));
    const away = p.hurtAngle + Math.PI;
    if (absorbed) effects.sparks(p.x, p.y, '#8ec8ff', 6, 220, away, 0.8);
    if (broke) {
      effects.sparks(p.x, p.y, '#8ec8ff', 14, 300);
      this.fx(p.x, p.y, { type: 'ring', radius: 46, color: '#8ec8ff', duration: 0.32, bright: true });
      audio.play('shield');
    }
    if (remaining > 0.5) effects.blood(p.x, p.y, away, Math.min(12, 3 + remaining / 4));
    audio.play('hurt');
    haptics.pulse(Math.min(1, 0.45 + amount / 90), 0.4, 180);
    if (!p.hp) {
      effects.blood(p.x, p.y, away, 22, '#8e1f1c', 260);
      effects.pool(p.x, p.y, 22);
      if (this.coop?.connected && this.remotePlayers.length) {
        this.down = true;
        this.notify('coop_you_down', {}, 'danger');
      } else {
        this.finish('kia');
      }
    }
    else if (p.hp < 30 && !p.warned) {
      p.warned = true;
      this.notify('alert_lowhp', {}, 'danger');
      this.radio('c_site', 'com_lowhp');
    }
  }

  damageRemote(r: RemotePlayer, amount: number, x: number, y: number) {
    if (!this.isCoopHost || r.down || r.hp <= 0) return;
    r.hit = 0.25;
    effects.blood(r.x, r.y, Math.atan2(r.y - y, r.x - x), 4);
    this.coop?.sendEvent('dmg', { amt: Math.round(amount * this.diff.dmg * 10) / 10, x: Math.round(x), y: Math.round(y) }, r.id);
  }

  finish(result: Outcome) {
    if (this.result) return;
    this.result = result;
    if (this.campaign) {
      this.campaignEnding = resolveCampaignEnding(result, this.intact, this.storyFlags, this.anomalyGocKills);
      unlockEnding(this.campaignEnding);
    }
    this.ending = result === 'win' ? 1.6 : 2.1;
    this.banner = {
      title: this.campaign && this.campaignEnding ? 'cmp_end_' + this.campaignEnding : 'end_' + result,
      subtitle: this.campaign && this.campaignEnding ? 'cmp_end_' + this.campaignEnding + '_d' : 'end_' + result + '_d',
      vars: {},
      until: this.time + 9,
      end: true,
    };
    audio.siren(false);
    audio.setMusic(0);
    audio.play(result === 'win' ? 'victory' : 'gameover', { ui: true });
  }

  setupCampaignAct(act: CampaignAct) {
    this.campaignAct = act;
    this.wave = act;
    this.phase = 'combat';
    this.clearIn = 0;
    this.waveTime = 0;
    this.campaignTransition = 0;
    this.projectiles.length = 0;
    this.enemies.length = 0;
    this.anomalies.length = 0;
    this.drops.length = 0;
    this.marks.length = 0;
    this.queue.length = 0;
    this.reinforceQueue.length = 0;
    this.airdropQueue.length = 0;
    this.airdropZones.length = 0;
    this.reinforceArmed = false;
    this.airdropArmed = false;
    const T = siteMap.tile;
    if (act === 1) {
      siteMap.setMap('outskirts');
      siteMap.reset();
      this.cells.length = 0;
      this.cells.push(...siteMap.cells.map(c => ({ ...c, hp: 100, charge: null })));
      this.lockers.length = 0;
      this.lockers.push(...siteMap.lockers.map(l => ({ ...l, cd: 0 })));
      this.player.x = siteMap.start.x;
      this.player.y = siteMap.start.y;
      this.campaignNodes = buildOutskirtsNodes(T);
      this.blackBoxes = buildBlackBoxes('outskirts', T);
      this.def = { units: { trooper: 4, breacher: 2, marksman: 1 }, spawns: ['N', 'E', 'S'], hpMul: 1 };
      // Quiet opening: scattered low-alert patrols near each perimeter node
      const patrols: Array<[EnemyType, number, number]> = [
        ['trooper', 84 * T, 22 * T], ['trooper', 91 * T, 26 * T], ['marksman', 96 * T, 20 * T],
        ['trooper', 135 * T, 14 * T], ['breacher', 143 * T, 18 * T],
        ['trooper', 128 * T, 105 * T], ['gunner', 136 * T, 110 * T],
      ];
      for (const [tp, x, y] of patrols) this.threats.spawn(tp, { x, y }, { grace: 1.2 });
      this.banner = { title: 'cmp_act1_title', subtitle: 'cmp_act1_sub', vars: {}, until: this.time + 3.4 };
      this.radio('c_site', 'cmp_act1_open');
      audio.setMusic(1);
      return;
    }
    if (act === 2) {
      siteMap.setMap('site109');
      siteMap.reset();
      this.cells.length = 0;
      this.cells.push(...siteMap.cells.map(c => ({ ...c, hp: 100, charge: null })));
      this.lockers.length = 0;
      this.lockers.push(...siteMap.lockers.map(l => ({ ...l, cd: 0 })));
      this.player.x = siteMap.start.x;
      this.player.y = siteMap.start.y;
      this.player.hp = Math.min(this.healthLimit, this.player.hp + 40);
      this.player.armor = Math.min(this.armorLimit, this.player.armor + 35);
      this.resupply(0.6);
      this.credits = this.guard.addCredits(260);
      this.campaignNodes = buildSiteAnchorNode(T);
      this.blackBoxes = buildBlackBoxes('site109', T);
      this.campaignExoSpawned = false;
      this.def = { units: { trooper: 4, sapper: 2, shield: 1 }, spawns: ['N', 'W', 'E'], hpMul: 1.05 };
      const scouts: Array<[EnemyType, number, number]> = [
        ['trooper', 30 * T, 28 * T], ['trooper', 66 * T, 28 * T],
        ['sapper', 32 * T, 46 * T], ['shield', 56 * T, 46 * T],
      ];
      for (const [tp, x, y] of scouts) this.threats.spawn(tp, { x, y }, { grace: 1.2 });
      this.banner = { title: 'cmp_act2_title', subtitle: 'cmp_act2_sub', vars: {}, until: this.time + 3.4 };
      this.radio('c_site', 'cmp_act2_open');
      this.storyFlags.add('act2_entered');
      audio.play('horn', { ui: true });
      audio.setMusic(2);
      return;
    }
    // Act III: Type-Blue Reckoning (high-pressure lockdown + Archon finale)
    this.campaignNodes = [];
    this.def = {
      units: { adept: 4, grenadier: 3, drone: 6, shield: 2, marksman: 2, sapper: 2 },
      spawns: ['N', 'W', 'E', 'S'],
      boss: 'archon',
      elite: 0.2,
      hpMul: 1.15,
    };
    this.queue = ['adept', 'drone', 'drone', 'grenadier', 'shield', 'adept', 'marksman', 'sapper', 'drone', 'drone', 'grenadier', 'adept'];
    this.spawnIn = 2.0;
    const archonSpot = core.pick(siteMap.entries.N);
    this.threats.spawn('archon', archonSpot, { grace: 0.9 });
    this.banner = { title: 'cmp_act3_title', subtitle: 'cmp_act3_sub', vars: {}, until: this.time + 3.6 };
    this.radio('c_o5', 'cmp_act3_o5');
    this.radio('c_goc', 'cmp_act3_goc', {}, 4.2);
    this.storyFlags.add('act3_entered');
    audio.play('horn', { ui: true, p: 0.86 });
    audio.setMusic(3);
  }

  onCampaignBossKilled(kind: 'exo' | 'archon') {
    if (kind === 'exo' && !this.storyFlags.has('exo_down')) {
      this.storyFlags.add('exo_down');
      this.credits = this.guard.addCredits(320);
      this.radio('c_site', 'cmp_exo_down');
      this.radio('c_goc', 'cmp_exo_orders', {}, 3.8);
      if (this.campaignAct === 2) {
        this.campaignTransition = 3.2;
      }
    } else if (kind === 'archon' && !this.storyFlags.has('archon_down')) {
      this.storyFlags.add('archon_down');
      this.radio('c_site', 'cmp_archon_down');
      this.queue.length = 0;
    }
  }

  private completeCampaignNode(node: CampaignNode) {
    node.done = true;
    node.progress = node.duration;
    this.credits = this.guard.addCredits(140);
    this.score = this.guard.addScore(Math.round(400 * this.diff.score));
    this.fx(node.x, node.y, { type: 'ring', color: '#5effc8', radius: 135, duration: 0.75, bright: true });
    effects.sparks(node.x, node.y, '#5effc8', 18, 260);
    audio.play('defuse', node);
    if (node.id === 'relay') {
      this.storyFlags.add('act1_relay');
      this.notify('cmp_node_relay_done');
      this.radio('c_site', 'cmp_relay_online');
      this.radio('c_goc', 'cmp_ru_revealed', {}, 4.0);
    } else if (node.id === 'lz02') {
      this.storyFlags.add('act1_lz02');
      this.notify('cmp_node_lz02_done');
      this.radio('c_site', 'cmp_lz02_done');
    } else if (node.id === 'aa01') {
      this.storyFlags.add('act1_aa01');
      this.notify('cmp_node_aa01_done');
      this.radio('c_site', 'cmp_aa01_done');
    } else if (node.id === 'anchor') {
      this.storyFlags.add('anchor_online');
      this.notify('cmp_node_anchor_done');
      this.radio('c_site', 'cmp_anchor_online');
      if (!this.campaignExoSpawned) {
        this.campaignExoSpawned = true;
        const spot = core.pick(siteMap.entries.N);
        this.threats.spawn('exo', spot, { grace: 0.9 });
        this.queue.push('sapper', 'shield', 'trooper', 'sapper', 'breacher', 'marksman');
        this.spawnIn = 1.6;
        this.radio('c_goc', 'cmp_exo_inbound', {}, 2.6);
        audio.play('horn', { ui: true, p: 0.9 });
        audio.setMusic(3);
      }
    }
    if (this.campaignAct === 1 && this.campaignNodes.every(n => n.done)) {
      this.storyFlags.add('act1_cleared');
      this.banner = { title: 'cmp_act1_clear', subtitle: 'cmp_act1_clear_sub', vars: {}, until: this.time + 3.0 };
      this.campaignTransition = 2.6;
    }
  }

  clearWave() {
    this.projectiles.length = 0;
    this.reinforceQueue.length = 0;
    this.reinforceArmed = false;
    this.airdropQueue.length = 0;
    this.airdropZones.length = 0;
    this.airdropArmed = false;
    this.devices = this.devices.filter(d => d.type !== 'frag');
    this.marks.length = 0;
    this.rallyBeacon = null;
    for (const a of this.anomalies) a.allyRecontaining = false;
    const cellBonus = this.intact * 32;
    const cellScore = this.intact * 130;
    const bonus = Math.round((145 + this.wave * 29 + cellBonus) * this.diff.reward);
    this.credits = this.guard.addCredits(bonus);
    this.score = this.guard.addScore(Math.round((350 + cellScore) * this.diff.score));
    if (!this.endless && this.wave === data.FINAL_WAVE) {
      this.finish('win');
      return;
    }
    this.bonus = bonus;
    this.down = false;
    this.restored = Math.min(this.healthLimit - this.player.hp, 24);
    this.player.hp += this.restored;
    this.player.armor = Math.min(this.armorLimit, this.player.armor + 18);
    this.resupply(0.35);
    if (this.collective) this.alliesSystem.reinforceAfterWave(this.wave);
    this.phase = 'armory';
    audio.siren(false);
    audio.setMusic(1);
    audio.play('ding', { ui: true });
    if (this.isCoopHost) this.broadcastWorld(true);
  }

  resupply(fraction: number) {
    this.player.arms.forEach((slot, i) => {
      if (slot.owned && Number.isFinite(slot.reserve)) {
        const limit = this.reserveLimit(i);
        slot.reserve = Math.min(limit, slot.reserve + Math.ceil(limit * fraction));
      }
    });
  }

  price(entry: ShopEntry) {
    if (entry.kind === 'upgrade') return entry.costs[this.up[entry.up]] ?? null;
    if (entry.kind === 'weapon' && this.player.arms[entry.wpn].owned) return null;
    if (entry.kind === 'item' && this.inventory[entry.item] >= entry.max) return null;
    if (entry.kind === 'repair' && this.cells[entry.cell].hp === 100) return null;
    if (entry.kind === 'heal' && this.player.hp === this.healthLimit) return null;
    if (entry.kind === 'armor' && this.player.armor === this.armorLimit) return null;
    if (entry.kind === 'ammo' && !this.player.arms.some((a, i) => a.owned && a.reserve < this.reserveLimit(i))) return null;
    return entry.cost;
  }

  buy(entry: ShopEntry) {
    const cost = this.price(entry);
    if (this.phase !== 'armory' || cost === null || cost > this.credits) return false;
    this.credits = this.guard.addCredits(-cost);
    const p = this.player;
    switch (entry.kind) {
      case 'weapon':
        p.arms[entry.wpn].owned = true;
        p.arms[entry.wpn].reserve = this.reserveLimit(entry.wpn);
        p.weapon = entry.wpn;
        break;
      case 'item': this.inventory[entry.item]++; break;
      case 'heal': p.hp = this.healthLimit; break;
      case 'armor': p.armor = this.armorLimit; break;
      case 'ammo': this.resupply(1); break;
      case 'upgrade':
        this.up[entry.up]++;
        this.guard.setUpgrades(this.up);
        if (entry.up === 'hp') p.hp += 20;
        if (entry.up === 'armor') p.armor += 25;
        if (entry.up === 'ammo') this.resupply(0.2);
        break;
      case 'repair': {
        const c = this.cells[entry.cell];
        if (!c.hp) {
          this.anomalies = this.anomalies.filter(a => a.cell.index !== c.index);
          this.enemies = this.enemies.filter(e => e.type !== 'zombie' || e.from !== c.index);
          siteMap.setDoor(c.index, true);
          this.evacuateCell(c);
          this.notify('alert_recontain', { s: c.scp });
        }
        c.hp = Math.min(100, c.hp + 50);
        if (this.isCoopPeer) this.coop?.sendEvent('repair', { cell: entry.cell });
        else if (this.isCoopHost) this.broadcastWorld(true);
        break;
      }
    }
    audio.play('buy', { ui: true });
    return true;
  }

  update(dt: number, input: InputSnapshot) {
    this.guard.audit(this);
    this.hitstopCd = Math.max(0, this.hitstopCd - dt);
    if (this.hitstop > 0) { this.hitstop -= dt; return; }
    if (this.ending > 0) {
      this.ending -= dt;
      dt *= 0.35;
      if (this.ending <= 0) { this.phase = 'finished'; return; }
    }
    this.time += dt;
    this.waveTime += dt;
    this.stepEffectsAndAudio(dt);
    this.stepRemotePlayers(dt);
    const p = this.player;
    if (p.hp > 0 && !this.down) this.updatePlayer(dt, input);
    if (this.collective && p.hp > 0 && !this.down) {
      if (input.orderNext) this.cycleSquadOrder();
      if (input.orderRally) this.placeRallyBeacon(input.aimX, input.aimY);
    }
    this.broadcastPose(input);
    if (this.isCoopPeer) {
      this.stepCoopPeerEntities(dt);
      if (!this.result) this.updateInteract(dt, input);
      if (this.phase === 'combat') {
        this.combat.updateProjectiles(dt);
        this.combat.updateDevices(dt);
        this.combat.updateDrops(dt);
      }
      return;
    }
    if (this.phase !== 'combat') {
      if (!this.result) this.updateInteract(dt, input);
      if (this.isCoopHost) this.broadcastWorld();
      return;
    }

    this.stepWaveSpawners(dt);
    this.tactics.updateEnemyIntelligence();
    if (this.collective) this.alliesSystem.update(dt);
    if (!this.result) this.updateInteract(dt, input);
    for (const e of this.enemies) if (!e.dead) this.threats.updateEnemy(e, dt);
    for (const a of this.anomalies) this.threats.updateAnomaly(a, dt);
    this.combat.updateProjectiles(dt);
    this.combat.updateDevices(dt);
    this.combat.updateDrops(dt);
    this.enemies = this.enemies.filter(e => !e.dead);
    this.ejectTrappedUnits();
    if (siteMap.mapId === 'outskirts' && !this.result && !this.campaign) this.stepCapturePoints(dt);
    if (this.isCoopHost && this.down && !this.remotePlayers.some(r => !r.down && r.hp > 0)) {
      this.finish('kia');
    }
    if (this.campaign && !this.result && this.campaignTransition > 0) {
      this.campaignTransition -= dt;
      if (this.campaignTransition <= 0) {
        if (this.campaignAct === 1) this.setupCampaignAct(2);
        else if (this.campaignAct === 2) this.setupCampaignAct(3);
      }
    }
    if (this.campaign) {
      if (this.campaignAct === 3 && this.storyFlags.has('archon_down') && !this.hostiles && !this.result) {
        this.finish('win');
      }
    } else {
      this.checkWaveClear(dt);
    }
    if (this.isCoopHost) this.broadcastWorld();
  }

  private stepCoopPeerEntities(dt: number) {
    const smooth = 1 - Math.exp(-16 * dt);
    for (const e of this.enemies) {
      e.hit = Math.max(0, e.hit - dt);
      if (e.tx === undefined || e.ty === undefined) continue;
      const d = Math.hypot(e.tx - e.x, e.ty - e.y);
      if (d > 160) {
        e.x = e.tx; e.y = e.ty;
      } else {
        e.x += (e.tx - e.x) * smooth;
        e.y += (e.ty - e.y) * smooth;
        if (d > 1.2) e.step += Math.min(0.6, d * 0.045);
      }
      if (e.ta !== undefined) e.angle += core.angDiff(e.angle, e.ta) * smooth;
    }
    for (const a of this.anomalies) {
      if (a.tx === undefined || a.ty === undefined) continue;
      const d = Math.hypot(a.tx - a.x, a.ty - a.y);
      if (d > 160) {
        a.x = a.tx; a.y = a.ty;
      } else {
        a.x += (a.tx - a.x) * smooth;
        a.y += (a.ty - a.y) * smooth;
        if (d > 1.2) a.step += Math.min(0.5, d * 0.04);
      }
      if (a.ta !== undefined) a.angle += core.angDiff(a.angle, a.ta) * smooth;
    }
  }

  private stepRemotePlayers(dt: number) {
    const smooth = 1 - Math.exp(-18 * dt);
    for (const r of this.remotePlayers) {
      const distMoved = Math.hypot(r.tx - r.x, r.ty - r.y);
      r.x += (r.tx - r.x) * smooth;
      r.y += (r.ty - r.y) * smooth;
      r.angle += core.angDiff(r.angle, r.ta) * smooth;
      if (distMoved > 2) r.step += Math.min(1.2, distMoved * 0.08);
      r.flash = Math.max(0, r.flash - dt);
      r.hit = Math.max(0, r.hit - dt);
    }
  }

  private broadcastPose(input: InputSnapshot) {
    if (!this.coop?.connected || this.time - this.poseAt < 0.045) return;
    this.poseAt = this.time;
    const p = this.player;
    this.coop.send({
      t: 'pose',
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      an: Math.round(p.angle * 1000) / 1000,
      wp: p.weapon,
      fl: Math.round(p.flash * 100) / 100,
      hp: Math.round(p.hp),
      mhp: this.healthLimit,
      ar: Math.round(p.armor),
      mar: this.armorLimit,
      dn: this.down ? 1 : 0,
      kl: this.kills,
      it: !!input.interact && !this.down,
    });
  }

  private enemyNetId(e: Enemy): number {
    let id = this.enemyIds.get(e);
    if (!id) {
      id = this.enemySeq++;
      this.enemyIds.set(e, id);
    }
    return id;
  }

  private broadcastWorld(force = false) {
    if (!this.coop?.connected || (!force && this.time - this.worldAt < 0.06)) return;
    this.worldAt = this.time;
    const snap: CoopWorldSnapshot = {
      w: this.wave,
      tm: Math.round(this.time * 10) / 10,
      wt: Math.round(this.waveTime * 10) / 10,
      al: Math.round(this.alarm * 100) / 100,
      hs: this.hostiles,
      sc: Math.floor(this.score),
      ph: this.phase,
      rs: this.result,
      bn: this.banner && this.banner.until > this.time
        ? {
          title: this.banner.title,
          subtitle: this.banner.subtitle,
          vars: this.banner.vars,
          rem: Math.max(0.1, Math.round((this.banner.until - this.time) * 10) / 10),
          end: this.banner.end,
        }
        : null,
      cl: this.cells.map(c => ({
        hp: Math.round(c.hp),
        ch: c.charge ? { x: Math.round(c.charge.x), y: Math.round(c.charge.y), fu: Math.round(c.charge.fuse * 10) / 10, pr: Math.round(c.charge.progress * 100) / 100 } : null,
      })),
      en: this.enemies.map(e => ({
        id: this.enemyNetId(e), tp: e.type, x: Math.round(e.x), y: Math.round(e.y), an: Math.round(e.angle * 100) / 100,
        hp: Math.round(e.hp), mx: Math.round(e.max), lk: Math.round(e.lock * 100) / 100, la: Math.round(e.lockAngle * 100) / 100,
        wd: e.warded ? 1 : 0, el: e.elite ? 1 : 0, hn: e.hunter ? 1 : 0, pl: Math.round(e.planting * 100) / 100,
      })),
      an: this.anomalies.map(a => ({
        ci: a.cell.index, kd: a.kind, x: Math.round(a.x), y: Math.round(a.y), an: Math.round(a.angle * 100) / 100,
        hp: Math.round(a.health), mx: Math.round(a.maxHealth), dm: Math.round(a.dormant * 10) / 10, rc: Math.round((a.recontain || 0) * 100) / 100,
      })),
      dv: this.devices.map(d => d.type === 'sentry'
        ? { tp: 'sentry', x: Math.round(d.x), y: Math.round(d.y), an: Math.round(d.angle * 100) / 100, lf: Math.round(d.life * 10) / 10, dr: d.duration }
        : { tp: d.type, x: Math.round(d.x), y: Math.round(d.y), lf: Math.round(d.life * 100) / 100, dr: d.duration }),
      dr: this.drops.map(d => ({ x: Math.round(d.x), y: Math.round(d.y), kd: d.kind, lf: Math.round(d.life) })),
      pl: [{
        id: this.coop.selfId,
        x: Math.round(this.player.x * 10) / 10,
        y: Math.round(this.player.y * 10) / 10,
        an: Math.round(this.player.angle * 1000) / 1000,
        wp: this.player.weapon,
        fl: Math.round(this.player.flash * 100) / 100,
        hp: Math.round(this.player.hp),
        mhp: this.healthLimit,
        ar: Math.round(this.player.armor),
        mar: this.armorLimit,
        dn: this.down ? 1 : 0,
        kl: this.kills,
      }],
    };
    this.coop.send({ t: 'world', snap });
  }

  private applyCoopSnapshot(snap: CoopWorldSnapshot) {
    this.score = snap.sc;
    this.alarm = snap.al;
    this.peerHostiles = snap.hs;
    this.banner = snap.bn
      ? { title: snap.bn.title, subtitle: snap.bn.subtitle, vars: snap.bn.vars, until: this.time + snap.bn.rem, end: snap.bn.end }
      : undefined;
    if (snap.rs && !this.result) {
      this.finish(snap.rs);
    } else if (snap.ph === 'armory' && this.phase === 'combat') {
      this.bonus = Math.round((145 + snap.w * 29 + this.intact * 32) * this.diff.reward);
      this.credits = this.guard.addCredits(this.bonus);
      this.down = false;
      this.restored = Math.min(this.healthLimit - this.player.hp, 24);
      this.player.hp = Math.max(Math.round(this.healthLimit * 0.55), this.player.hp + this.restored);
      this.player.armor = Math.min(this.armorLimit, this.player.armor + 18);
      this.resupply(0.35);
      this.phase = 'armory';
      audio.siren(false);
      audio.setMusic(1);
      audio.play('ding', { ui: true });
    } else if (snap.ph === 'combat' && (snap.w > this.wave || this.phase === 'armory')) {
      this.wave = snap.w;
      this.def = data.buildWave(this.wave, this.endless, this.collective);
      this.phase = 'combat';
      this.down = false;
      this.player.hp = Math.max(this.player.hp, Math.round(this.healthLimit * 0.55));
      this.player.invulnerable = 1.2;
      this.projectiles.length = 0;
      audio.play('horn', { ui: true });
      audio.setMusic(this.def.boss ? 3 : 2);
    }
    this.wave = snap.w;
    for (const [i, sc] of snap.cl.entries()) {
      const cell = this.cells[i];
      if (!cell) continue;
      const openDoor = sc.hp > 0;
      if ((cell.hp > 0) !== openDoor) siteMap.setDoor(cell.index, openDoor);
      cell.hp = sc.hp;
      cell.charge = sc.ch ? { x: sc.ch.x, y: sc.ch.y, fuse: sc.ch.fu, max: 18, progress: sc.ch.pr, nextBeep: 0 } : null;
    }
    const nextEnemyMap = new Map<number, Enemy>();
    const nextEnemies: Enemy[] = [];
    for (const se of snap.en) {
      const prev = this.peerEnemyById.get(se.id);
      const def = data.ENEMY[se.tp as EnemyType];
      const e: Enemy = prev || {
        type: se.tp as EnemyType, x: se.x, y: se.y, r: def?.r || 13, angle: se.an,
        hp: se.hp, max: se.mx, speed: def?.speed || 110, cd: 0, grace: 0,
        boss: !!def?.boss, wards: 0, ward: 0, hit: 0, step: 0, swing: 0,
        lock: se.lk, lockAngle: se.la, planting: se.pl, armed: 0, stomp: 0,
      };
      e.tx = se.x;
      e.ty = se.y;
      e.ta = se.an;
      if (!prev) { e.x = se.x; e.y = se.y; e.angle = se.an; }
      if (se.hp < e.hp) e.hit = 0.1;
      e.hp = se.hp; e.max = se.mx; e.lock = se.lk; e.lockAngle = se.la;
      e.warded = !!se.wd; e.elite = !!se.el; e.hunter = !!se.hn; e.planting = se.pl;
      nextEnemyMap.set(se.id, e);
      nextEnemies.push(e);
    }
    this.peerEnemyById = nextEnemyMap;
    this.enemies = nextEnemies;
    const prevAnoms = new Map(this.anomalies.map(a => [a.cell.index, a]));
    this.anomalies = snap.an.map(sa => {
      const prevA = prevAnoms.get(sa.ci);
      const a: Anomaly = prevA || {
        kind: sa.kd as Anomaly['kind'], cell: this.cells[sa.ci] || this.cells[0],
        x: sa.x, y: sa.y, r: 15, angle: sa.an, health: sa.hp, maxHealth: sa.mx,
        dormant: sa.dm, cd: 0, step: 0, hop: 0, recontain: sa.rc,
      };
      a.tx = sa.x; a.ty = sa.y; a.ta = sa.an;
      if (!prevA) { a.x = sa.x; a.y = sa.y; a.angle = sa.an; }
      a.health = sa.hp; a.maxHealth = sa.mx; a.dormant = sa.dm; a.recontain = sa.rc;
      return a;
    });
    const prevThrown = this.devices.filter(d => d.type !== 'sentry');
    this.devices = snap.dv.map(sd => {
      if (sd.tp === 'sentry') {
        return { type: 'sentry', x: sd.x, y: sd.y, angle: sd.an || 0, life: sd.lf, duration: sd.dr, cd: 0 };
      }
      const match = prevThrown.find(d => d.type === sd.tp && core.dist2(d.x, d.y, sd.x, sd.y) < 160 ** 2);
      if (match) {
        match.x += (sd.x - match.x) * 0.35;
        match.y += (sd.y - match.y) * 0.35;
        match.life = sd.lf;
        return match;
      }
      return { type: sd.tp, x: sd.x, y: sd.y, vx: 0, vy: 0, life: sd.lf, duration: sd.dr, bounce: 0, contacts: new Map(), age: 0, r: 5 };
    });
    this.drops = snap.dr.map(d => ({ x: d.x, y: d.y, kind: d.kd, life: d.lf }));
    for (const sp of snap.pl) {
      const r = this.remotePlayers.find(x => x.id === sp.id);
      if (!r) continue;
      r.tx = sp.x; r.ty = sp.y; r.ta = sp.an;
      r.weapon = sp.wp; r.flash = Math.max(r.flash, sp.fl);
      r.hp = sp.hp; r.maxHp = sp.mhp; r.armor = sp.ar; r.maxArmor = sp.mar;
      r.down = sp.dn > 0; r.kills = sp.kl;
    }
  }

  private stepEffectsAndAudio(dt: number) {
    const p = this.player;
    const settle = Math.exp(-19 * dt);
    this.kickX *= settle;
    this.kickY *= settle;
    this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 0;
    const danger = this.cells.some(c => c.charge) || this.anomalies.some(a => !(a.dormant > 0));
    this.alarm = core.approach(this.alarm, danger ? 1 : 0, dt * 0.8);
    effects.update(dt);
    for (const f of this.effects) {
      f.life -= dt;
      if ('vx' in f) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        if (f.type === 'number') {
          const damp = Math.exp(-3.4 * dt);
          f.vx *= damp;
          f.vy *= damp;
        }
      }
    }
    this.effects = this.effects.filter(f => f.life > 0);
    for (const m of this.marks) m.life -= dt;
    this.marks = this.marks.filter(m => m.life > 0);
    for (const z of this.airdropZones) z.life -= dt;
    this.airdropZones = this.airdropZones.filter(z => z.life > 0);
    if (this.rallyBeacon && (this.rallyBeacon.life -= dt) <= 0) this.rallyBeacon = null;
    audio.listener.x = p.x;
    audio.listener.y = p.y;
    this.shake = Math.max(0, this.shake - dt * 0.85);
    const radio = this.radioQueue.findIndex(line => line.at <= this.time);
    if ((!this.message || this.message.until <= this.time) && radio !== -1) {
      this.message = { ...this.radioQueue.splice(radio, 1)[0], until: this.time + 4.5 };
      audio.play('radio', { ui: true });
    }
    this.notes = this.notes.filter(n => n.until > this.time);
    if (p.hp > 0 && p.hp < this.healthLimit * 0.3 && !this.result) {
      this.beatT = (this.beatT || 0) - dt;
      if (this.beatT <= 0) { this.beatT = 0.95; audio.play('heartbeat', { ui: true, vol: 0.8 }); }
    }
  }

  private stepWaveSpawners(dt: number) {
    this.spawnIn -= dt;
    const activeCap = this.collective ? 68 : 32;
    if (!this.result && this.spawnIn <= 0 && this.queue.length && this.enemies.length < activeCap) {
      const type = this.queue.shift()!;
      this.threats.spawn(type, this.pickInvasionPoint(this.def.spawns), {
        elite: !data.ENEMY[type].boss && core.chance(this.def.elite || 0),
      });
      this.spawnIn = this.collective
        ? Math.max(0.16, 0.42 - this.wave * 0.02)
        : Math.max(0.35, 1.04 - this.wave * 0.052);
    }
    if (!this.result && this.reinforceArmed && !this.clearIn && this.waveTime >= this.reinforceDelay &&
      (this.queue.length <= this.reinforceThreshold || this.hostiles <= 4)) {
      this.triggerReinforcements();
    }
    this.reinforceIn -= dt;
    const reinforceCap = this.collective ? 80 : 38;
    if (!this.result && this.reinforceIn <= 0 && this.reinforceQueue.length && this.enemies.length < reinforceCap) {
      const type = this.reinforceQueue.shift()!;
      const point = this.pickInvasionPoint(['N', 'W', 'E']);
      this.threats.spawn(type, point, {
        elite: !data.ENEMY[type].boss && core.chance((this.def.elite || 0) + 0.12),
      });
      effects.sparks(point.x, point.y, '#5cc6ff', 10, 220);
      this.reinforceIn = this.collective
        ? Math.max(0.12, 0.25 - this.wave * 0.01)
        : Math.max(0.24, 0.52 - this.wave * 0.022);
    }
    if (!this.result && this.collective && this.airdropArmed && !this.clearIn && this.waveTime >= this.airdropDelay &&
      (this.queue.length <= this.airdropThreshold || this.hostiles <= 12)) {
      this.triggerStrategicAirdrop();
    }
    if (this.airdropTelegraph > 0) this.airdropTelegraph = Math.max(0, this.airdropTelegraph - dt);
    else {
      this.airdropIn -= dt;
      if (!this.result && this.airdropIn <= 0 && this.airdropQueue.length && this.enemies.length < 94) {
        const dropCount = Math.min(2, this.airdropQueue.length);
        for (let i = 0; i < dropCount; i++) {
          const item = this.airdropQueue.shift()!;
          const pt = airdropSpot(this, item.zone);
          this.threats.spawn(item.type, pt, {
            elite: !data.ENEMY[item.type].boss && core.chance((this.def.elite || 0) + 0.16),
            grace: 0.72,
          });
          this.fx(pt.x, pt.y, { type: 'ring', radius: 48, color: '#ff7048', duration: 0.42, bright: true });
          this.fx(pt.x, pt.y, { type: 'ring', radius: 32, color: '#5cc6ff', duration: 0.34 });
          effects.dust(pt.x, pt.y, 6, '#5c646d');
          effects.sparks(pt.x, pt.y, '#ff9a5c', 12, 260);
          effects.light(pt.x, pt.y, 135, '#ff6e48', 0.35, 0.9);
          audio.play('clang', { x: pt.x, y: pt.y, vol: 0.38 });
        }
        this.shake = Math.max(this.shake, 0.22);
        this.airdropIn = 0.095;
      }
    }
  }

  private checkWaveClear(dt: number) {
    if (!this.result && !this.hostiles && !this.cells.some(c => c.charge)) {
      if (!this.clearIn) {
        this.clearIn = 1.9;
        if (this.endless || this.wave !== data.FINAL_WAVE) {
          this.banner = { title: 'wave_clear', subtitle: 'wave_clear_sub', vars: {}, until: this.time + 1.8 };
          this.radio('c_site', 'com_clear');
        }
        audio.setMusic(1);
      } else if ((this.clearIn -= dt) <= 0) this.clearWave();
    } else this.clearIn = 0;
  }

  setSquadOrder(order: SquadOrder) {
    if (!this.collective || this.squadOrder === order) return;
    this.squadOrder = order;
    this.alliesSystem.pokeThink();
    this.notify('order_' + order + '_note');
    audio.play('ui', { ui: true });
  }

  cycleSquadOrder() {
    const orders: readonly SquadOrder[] = ['auto', 'defend', 'assault'];
    this.setSquadOrder(orders[(orders.indexOf(this.squadOrder) + 1) % orders.length]);
  }

  placeRallyBeacon(x: number, y: number) {
    if (!this.collective) return;
    const spot = siteMap.open(x, y, 16)
      ? { x, y }
      : siteMap.randomFloorNear(x, y, 0, 120, true) || siteMap.collide(x, y, 14);
    this.rallyBeacon = { x: spot.x, y: spot.y, life: 10, max: 10 };
    this.alliesSystem.pokeThink();
    this.fx(spot.x, spot.y, { type: 'ring', radius: 74, color: '#5effc8', duration: 0.5, bright: true });
    effects.light(spot.x, spot.y, 130, '#5effc8', 0.45, 0.85);
    this.notify('order_beacon_note');
    audio.play('ding', { x: spot.x, y: spot.y, ui: true });
  }

  setReinforceArmed(armed: boolean) {
    if (!this.waveReinforced && this.waveTime < this.reinforceDelay) {
      this.reinforceArmed = armed;
    }
  }

  setAirdropArmed(armed: boolean) {
    if (this.collective && !this.waveAirdropped && this.waveTime < this.airdropDelay) {
      this.airdropArmed = armed;
    }
  }

  private pickInvasionPoint(sides: readonly EntrySide[]): Point {
    if (!this.collective || sides.length < 2) return core.pick(siteMap.entries[core.pick(sides)]);
    const scored = sides.map(side => ({ side, defense: entryDefense(this, side) }));
    let best = scored[0].defense;
    for (const row of scored) if (row.defense < best) best = row.defense;
    const held = this.invasionSide && this.invasionUntil > this.time
      ? scored.find(row => row.side === this.invasionSide)
      : undefined;
    // Stay with the current push unless another breach is clearly softer.
    const side = held && held.defense <= best + 0.7
      ? held.side
      : core.pick(scored.filter(row => row.defense <= best + 0.35)).side;
    if (side !== this.invasionSide || this.invasionUntil <= this.time) {
      this.invasionSide = side;
      this.invasionUntil = this.time + 6.5;
    }
    return core.pick(siteMap.entries[side]);
  }

  private evacuateCell(c: ContainmentCell) {
    const exitSpot = (r: number) => {
      const candidate = siteMap.randomFloorNear(c.x, c.padY - 44, 0, 88, true) || { x: c.x, y: c.padY - 32 };
      const clean = inCellBounds(this.cells, candidate.x, candidate.y, 0.25) ? { x: c.x, y: c.padY - 36 } : candidate;
      return siteMap.collide(clean.x, clean.y, r);
    };
    for (const e of this.enemies) {
      if (e.dead || e.type === 'drone' || e.type === 'zombie') continue;
      if (inCellBounds(this.cells, e.x, e.y, 0.2)?.index === c.index) {
        const pt = exitSpot(e.r);
        e.x = pt.x; e.y = pt.y;
      }
    }
    for (const a of this.allies) {
      if (!a.dead && inCellBounds(this.cells, a.x, a.y, 0.2)?.index === c.index) {
        const pt = exitSpot(a.r);
        a.x = pt.x; a.y = pt.y;
      }
    }
    if (this.player.hp > 0 && inCellBounds(this.cells, this.player.x, this.player.y, 0.15)?.index === c.index) {
      const pt = exitSpot(this.player.r);
      this.player.x = pt.x; this.player.y = pt.y;
    }
  }

  private ejectTrappedUnits() {
    for (const c of this.cells) {
      if (siteMap.doorOpen[c.index]) continue;
      for (const e of this.enemies) {
        if (e.dead || e.type === 'drone' || e.type === 'zombie') continue;
        if (inCellBounds(this.cells, e.x, e.y, 0.15)?.index === c.index) {
          const pt = siteMap.collide(c.x, c.padY - 36, e.r);
          e.x = pt.x; e.y = pt.y;
        }
      }
    }
  }

  triggerStrategicAirdrop() {
    this.airdropArmed = false;
    this.waveAirdropped = true;
    const zones = findWeakestDefenseZones(this);
    const units = data.buildStrategicAirdrop(this.wave, this.diff.count);
    this.airdropQueue = units.map((type, idx) => ({ type, zone: zones[idx % zones.length] }));
    this.airdropZones = zones.map(z => ({ x: z.x, y: z.y, radius: 135, life: 1.8, max: 1.8 }));
    this.airdropTelegraph = 1.8;
    this.airdropIn = 0.05;
    this.banner = { title: 'airdrop_title', subtitle: 'airdrop_sub', vars: { n: units.length }, until: this.time + 2.8 };
    this.notify('alert_airdrop', { n: units.length }, 'danger');
    this.radio('c_goc', 'com_airdrop_goc');
    this.radio('c_site', 'com_airdrop_site', {}, 3.2);
    audio.play('horn', { ui: true, p: 0.92 });
  }

  triggerReinforcements() {
    this.reinforceArmed = false;
    this.waveReinforced = true;
    const extra = data.buildReinforcements(this.wave, this.diff.count, this.collective);
    this.reinforceQueue.push(...extra);
    this.reinforceIn = 0.5;
    this.banner = { title: 'reinforce_title', subtitle: 'reinforce_sub', vars: { n: extra.length }, until: this.time + 2.6 };
    this.notify('alert_reinforce', { n: extra.length }, 'danger');
    this.radio('c_goc', 'com_reinforce_goc');
    this.radio('c_site', 'com_reinforce_site', {}, 3.6);
    audio.play('horn', { ui: true, p: 1.15 });
  }

  updatePlayer(dt: number, input: InputSnapshot) {
    const p = this.player;
    this.stepPlayerTimers(p, dt, input);
    this.stepPlayerMovement(p, dt, input);
    this.stepPlayerCombat(p, input);
  }

  private stepPlayerTimers(p: Player, dt: number, input: InputSnapshot): void {
    p.aim = Math.atan2(input.aimY - p.y, input.aimX - p.x);
    if (input.padAim) p.aim = this.combat.assist(p.aim);
    // The body faces the aim while aiming, shooting, or throwing, otherwise it smoothly turns toward the walk direction
    if (input.aiming || input.fire || input.firePressed || this.fireBuffer || input.grenade || input.ball || input.sentry) this.aimHold = 0.35;
    else this.aimHold = Math.max(0, this.aimHold - dt);
    if (this.aimHold) p.angle = p.aim;
    else {
      const walk = p.dashTime ? p.dashAngle : Math.hypot(input.mx, input.my) > 0.05 ? Math.atan2(input.my, input.mx) : null;
      if (walk !== null) p.angle += core.angDiff(p.angle, walk) * (1 - Math.exp(-dt * 22));
    }
    for (const timer of ['dash', 'dashTime', 'invulnerable', 'cola', 'flash', 'hit'] as const) p[timer] = Math.max(0, p[timer] - dt);
    p.kick = Math.max(0, p.kick - dt * 10);
    p.crossKick = Math.max(0, (p.crossKick || 0) - dt * 6.5);
    p.dryFire = Math.max(0, (p.dryFire || 0) - dt * 5.5);
    p.bloom = Math.max(0, p.bloom - dt * 0.38);
    for (const [i, arm] of p.arms.entries()) {
      if (!arm.owned) continue;
      const w = data.WEAPONS[i];
      arm.cd = Math.max(0, arm.cd - dt);
      if (w.regen && !arm.cd) arm.mag = Math.min(w.mag, arm.mag + w.regen * dt);
      if (arm.reload && (arm.reload -= dt) <= 0) {
        const fill = Math.min(w.mag - arm.mag, arm.reserve);
        arm.mag += fill;
        arm.reserve -= fill;
        arm.reload = 0;
        if (i === p.weapon) audio.play('reloadEnd');
      }
    }
    if (input.weapon >= 0 && p.arms[input.weapon]?.owned) this.equip(input.weapon);
    if (input.weaponDelta) {
      const equipped = p.arms.flatMap((arm, i) => arm.owned ? [i] : []);
      this.equip(equipped[(equipped.indexOf(p.weapon) + input.weaponDelta + equipped.length) % equipped.length]);
    }
    this.dashBuffer = input.dash ? 0.18 : Math.max(0, this.dashBuffer - dt);
    this.fireBuffer = input.firePressed ? 0.18 : Math.max(0, this.fireBuffer - dt);
  }

  private stepPlayerMovement(p: Player, dt: number, input: InputSnapshot) {
    const x = p.x, y = p.y;
    const move = Math.hypot(input.mx, input.my), norm = Math.max(1, move);
    const w = data.WEAPONS[p.weapon];
    if (this.dashBuffer && !p.dash) {
      this.dashBuffer = 0;
      haptics.pulse(0, 0.3, 80);
      p.dash = 2.9 * (1 - 0.25 * this.up.dash);
      p.dashTime = 0.17;
      p.invulnerable = Math.max(p.invulnerable, 0.23);
      p.dashAngle = move > 0.05 ? Math.atan2(input.my, input.mx) : p.angle;
      this.shake = Math.max(this.shake, 0.14);
      this.kickX += Math.cos(p.dashAngle) * 5;
      this.kickY += Math.sin(p.dashAngle) * 5;
      effects.dust(p.x, p.y, 7);
      audio.play('dash');
    }
    const speed = 232 * (w.moveMul || 1) * (p.cola ? 1.38 : 1);
    if (p.dashTime) {
      this.fx(p.x, p.y, { type: 'afterimage', angle: p.angle, duration: 0.16 });
      const stepX = Math.cos(p.dashAngle) * 665 * dt, stepY = Math.sin(p.dashAngle) * 665 * dt;
      siteMap.move(p, stepX, stepY);
      this.cornerSlide(p, x, y, stepX, stepY);
      this.walkX = Math.cos(p.dashAngle) * speed;
      this.walkY = Math.sin(p.dashAngle) * speed;
    } else {
      // A brief ramp gives the operative some weight without dulling direction changes.
      const blend = 1 - Math.exp(-(move > 0.05 ? 36 : 48) * dt);
      this.walkX += (input.mx / norm * speed - this.walkX) * blend;
      this.walkY += (input.my / norm * speed - this.walkY) * blend;
      const stepX = this.walkX * dt, stepY = this.walkY * dt;
      if (siteMap.move(p, stepX, stepY) && dt > 0) {
        this.cornerSlide(p, x, y, stepX, stepY);
        this.walkX = (p.x - x) / dt;
        this.walkY = (p.y - y) / dt;
      }
    }
    p.vx = dt > 0 ? (p.x - x) / dt : 0;
    p.vy = dt > 0 ? (p.y - y) / dt : 0;
    p.step += Math.min(1, Math.hypot(this.walkX, this.walkY) / speed) * dt * 12;
    if (move > 0.2) p.bloom = Math.min(0.09, p.bloom + dt * 0.05);
  }

  /* Nudge past doorway and pillar lips on both axial and diagonal clips when one flank is clear */
  private cornerSlide(p: Player, prevX: number, prevY: number, stepX: number, stepY: number) {
    const req = Math.hypot(stepX, stepY);
    if (req < 0.05 || Math.hypot(p.x - prevX, p.y - prevY) >= req * 0.45) return;
    const probe = 10;
    const tryX = Math.abs(stepX) >= Math.abs(stepY) * 0.6;
    const tryY = Math.abs(stepY) >= Math.abs(stepX) * 0.6;
    if (tryX && Math.abs(stepX) > 0.02) {
      const sx = p.x + Math.sign(stepX) * probe;
      const openDown = siteMap.open(sx, p.y + probe, p.r);
      const openUp = siteMap.open(sx, p.y - probe, p.r);
      if (openDown !== openUp) { siteMap.move(p, 0, (openDown ? 1 : -1) * req * 0.78); return; }
    }
    if (tryY && Math.abs(stepY) > 0.02) {
      const sy = p.y + Math.sign(stepY) * probe;
      const openRight = siteMap.open(p.x + probe, sy, p.r);
      const openLeft = siteMap.open(p.x - probe, sy, p.r);
      if (openRight !== openLeft) siteMap.move(p, (openRight ? 1 : -1) * req * 0.78, 0);
    }
  }

  private stepPlayerCombat(p: Player, input: InputSnapshot) {
    const w = data.WEAPONS[p.weapon], arm = p.arms[p.weapon];
    const manualFire = !!(input.fire || this.fireBuffer);
    if (input.reload) this.reload(w, arm);
    // Allow instant fire-cancel during tactical reload on manual fire input when rounds remain.
    if (manualFire && arm.reload && arm.mag >= 1) arm.reload = 0;
    if (manualFire && !arm.cd && !arm.reload && !p.dashTime) {
      this.fireBuffer = 0;
      if (arm.mag >= 1) {
        this.combat.fire(w, arm);
        if (arm.mag < 1) this.reload(w, arm);
      } else if (!w.regen && arm.reserve) this.reload(w, arm);
      else if (manualFire && this.time >= this.dryFireAt) {
        this.dryFireAt = this.time + 0.25;
        p.dryFire = 1;
        audio.play('empty');
      }
    }
    this.combat.useItems(input);
  }

  equip(i: number) {
    if (i === this.player.weapon) return;
    this.player.weapon = i;
    this.fireBuffer = 0;
    audio.play('swap');
  }

  reload(w: Weapon, arm: Arm) {
    if (arm.reload || w.regen || arm.mag === w.mag || !arm.reserve) return;
    arm.reload = w.reload * (1 - this.up.reload * 0.14);
    audio.play('reload');
  }

  updateInteract(dt: number, input: InputSnapshot) {
    const p = this.player;
    this.interaction = null;
    const isPeer = this.isCoopPeer;
    const activePeers = this.remotePlayers.filter(r => !r.down && r.hp > 0 && r.interact);
    const near = (point: Point, r: number) => core.dist2(p.x, p.y, point.x, point.y) < r * r && siteMap.trace(p.x, p.y, point.x, point.y) === 1;
    const remoteInteracting = (point: Point, r: number) => activePeers.some(rm => core.dist2(rm.x, rm.y, point.x, point.y) < r * r && siteMap.trace(rm.x, rm.y, point.x, point.y) === 1);

    // Revive downed co-op teammates
    if (!this.down && this.coop?.connected) {
      for (const rm of this.remotePlayers) {
        if (!rm.down) { this.reviveProgress.delete(rm.id); continue; }
        if (near(rm, 64)) {
          const cur = (this.reviveProgress.get(rm.id) || 0) + (input.interact ? dt : -dt * 0.5);
          const nextProg = Math.max(0, cur);
          this.reviveProgress.set(rm.id, nextProg);
          this.interaction = { key: 'w_revive', progress: Math.min(1, nextProg / 1.45) };
          if (nextProg >= 1.45) {
            this.reviveProgress.delete(rm.id);
            rm.down = false;
            rm.hp = Math.max(1, Math.round(rm.maxHp * 0.55));
            this.coop.sendEvent('revived', {}, rm.id);
            this.notify('coop_revived_ally', { name: rm.name });
            audio.play('pill', rm);
          }
          break;
        }
      }
    }

    for (const c of this.cells) {
      const charge = c.charge;
      if (!charge) continue;
      const localNear = !this.down && near(charge, 68);
      const anyUsing = (localNear && input.interact) || (!isPeer && remoteInteracting(charge, 68));
      if (!isPeer) {
        if (anyUsing) charge.progress += dt;
        else if (!charge.allyDefusing && !localNear) charge.progress = 0;
        else if (!charge.allyDefusing) charge.progress = Math.max(0, charge.progress - dt * 0.5);
        if (charge.progress >= 1.55) {
          c.charge = null;
          this.credits = this.guard.addCredits(70);
          this.score = this.guard.addScore(Math.round(300 * this.diff.score));
          this.notify('alert_defused');
          audio.play('defuse', charge);
          if (this.isCoopHost && this.remotePlayers.length) {
            this.coop?.sendEvent('credit', { c: 45, kill: 0 });
            this.coop?.sendEvent('note', { k: 'alert_defused' });
          }
          continue;
        }
        if (siteMap.mapId === 'outskirts') { c.charge = null; continue; }
        charge.fuse -= dt;
        if (charge.fuse <= 0) {
          c.charge = null;
          this.combat.explode(charge.x, charge.y, 94, 56, 'hostile');
          c.hp = Math.max(0, c.hp - this.diff.charge);
          if (c.hp) this.notify('alert_cellhit', { c: c.label }, 'danger');
          else this.breach(c);
          continue;
        }
      }
      if (localNear && !this.interaction) {
        this.interaction = { key: 'w_defuse', progress: charge.progress / 1.55 };
      }
      if (this.time >= charge.nextBeep) {
        audio.play('beep', charge);
        charge.nextBeep = this.time + (charge.fuse < 4 ? 0.28 : 0.85);
      }
    }
    audio.siren(this.cells.some(c => c.charge));
    for (let i = this.anomalies.length - 1; i >= 0; i--) {
      const a = this.anomalies[i];
      if (!(a.dormant > 0)) { a.recontain = 0; continue; }
      const localNear = !this.down && !this.interaction && near(a, 78);
      const anyUsing = (localNear && input.interact) || (!isPeer && remoteInteracting(a, 78));
      if (!isPeer) {
        if (anyUsing) a.recontain = (a.recontain || 0) + dt;
        else if (!a.allyRecontaining) a.recontain = Math.max(0, (a.recontain || 0) - dt * 0.45);
        if ((a.recontain || 0) >= 1.8) {
          this.recontainAnomaly(a, true);
          continue;
        }
      }
      if (localNear) {
        this.interaction = { key: 'w_recontain', progress: Math.min(1, (a.recontain || 0) / 1.8) };
      }
    }
    for (const box of this.blackBoxes) {
      if (box.collected || this.down || this.interaction || !near(box, 68)) continue;
      this.interaction = { key: 'cmp_box_prompt', progress: 0 };
      if (input.interactPressed) {
        box.collected = true;
        this.credits = this.guard.addCredits(75);
        unlockFragment(box.id);
        this.storyFlags.add('box_' + box.id);
        this.notify('cmp_box_found');
        this.fx(box.x, box.y, { type: 'ring', color: '#ffd166', radius: 72, duration: 0.45, bright: true });
        audio.play('pickup', box);
      }
    }
    for (const node of this.campaignNodes) {
      if (node.done || this.down || this.interaction || !near(node, 96)) continue;
      if (input.interact) {
        if (node.id === 'lz02' && !node.triggered) {
          node.triggered = true;
          this.threats.spawn('trooper', core.pick(siteMap.entries.E), { grace: 0.6 });
          this.threats.spawn('breacher', core.pick(siteMap.entries.E), { grace: 0.6 });
          this.notify('cmp_lz02_counter', {}, 'danger');
        }
        node.progress = Math.min(node.duration, node.progress + dt);
      } else {
        node.progress = Math.max(0, node.progress - dt * 0.35);
      }
      this.interaction = { key: 'cmp_node_interact', progress: node.progress / node.duration };
      if (node.progress >= node.duration) {
        this.completeCampaignNode(node);
        break;
      }
    }
    for (const locker of this.lockers) {
      locker.cd = Math.max(0, locker.cd - dt);
      if (this.down || this.interaction || !near(locker, 68)) continue;
      this.interaction = { key: locker.cd > 0 ? 'alert_ammo_cd' : 'w_ammo', progress: locker.cd ? 1 - locker.cd / 24 : 0 };
      if (!locker.cd && input.interactPressed) {
        locker.cd = 24;
        this.resupply(0.65);
        this.player.armor = Math.min(this.armorLimit, this.player.armor + 10);
        this.notify('alert_ammo');
        audio.play('pickup', locker);
      }
    }
  }

  recontainAnomaly(a: Anomaly, byPlayer: boolean) {
    const c = a.cell;
    if (this.campaign) {
      this.storyFlags.add('recontained');
      this.radio('c_site', 'cmp_recontained');
    }
    this.anomalies = this.anomalies.filter(item => item !== a);
    this.enemies = this.enemies.filter(e => e.type !== 'zombie' || e.from !== c.index);
    siteMap.setDoor(c.index, true);
    this.evacuateCell(c);
    c.hp = Math.max(c.hp, 40);
    const dy = c.doorRow * siteMap.tile + 16;
    this.fx(a.x, a.y, { type: 'ring', color: '#7ee0a0', radius: 130, duration: 0.75, bright: true });
    this.fx(c.x, dy, { type: 'ring', color: '#c38bff', radius: 110, duration: 0.65 });
    effects.sparks(a.x, a.y, '#7ee0a0', 18, 280);
    effects.light(a.x, a.y, 210, '#7ee0a0', 0.45, 0.9);
    audio.play('defuse', a);
    this.notify(byPlayer ? 'alert_recontain' : 'alert_ally_recontain', { s: c.scp });
    if (byPlayer) {
      this.credits = this.guard.addCredits(110);
      this.score = this.guard.addScore(Math.round(450 * this.diff.score));
      if (this.isCoopHost && this.remotePlayers.length) {
        this.coop?.sendEvent('credit', { c: 65, kill: 0 });
        this.coop?.sendEvent('note', { k: 'alert_recontain', v: { s: c.scp } });
      }
    }
  }

  deployHunterSquad(cell: ContainmentCell) {
    const sides: readonly EntrySide[] = ['N', 'W', 'E', 'S'];
    const ordered = [...sides].sort((a, b) => {
      const pa = siteMap.entries[a][0];
      const pb = siteMap.entries[b][0];
      return core.dist2(pa.x, pa.y, cell.x, cell.y) - core.dist2(pb.x, pb.y, cell.x, cell.y);
    });
    const units: EnemyType[] = this.collective
      ? ['shield', 'shield', 'adept', 'marksman', 'marksman', 'breacher', 'trooper']
      : ['shield', 'adept', 'marksman', 'breacher'];
    units.forEach((type, idx) => {
      const pts = siteMap.entries[ordered[idx % 2]];
      const pt = pts[idx % pts.length];
      this.threats.spawn(type, pt, { elite: true, hunter: true, grace: 0.65 });
      effects.sparks(pt.x, pt.y, '#7ce0ff', 10, 220);
      this.fx(pt.x, pt.y, { type: 'ring', radius: 52, color: '#7ce0ff', duration: 0.5, bright: true });
    });
    this.banner = { title: 'hunter_title', subtitle: 'hunter_sub', vars: { s: cell.scp, n: units.length }, until: this.time + 2.8 };
    this.notify('alert_hunter', { s: cell.scp, n: units.length }, 'danger');
    this.radio('c_goc', 'com_hunter_goc', { s: cell.scp }, 1.6);
    this.radio('c_site', 'com_hunter_site', { s: cell.scp }, 4.6);
    audio.play('horn', { ui: true, p: 1.05 });
  }

  private stepCapturePoints(dt: number) {
    const r2 = 135 * 135;
    for (const c of this.cells) {
      let hostiles = 0;
      for (const e of this.enemies) {
        if (!e.dead && core.dist2(e.x, e.y, c.x, c.padY) <= r2) hostiles++;
      }
      let defenders = this.player.hp > 0 && core.dist2(this.player.x, this.player.y, c.x, c.padY) <= r2 ? 1 : 0;
      for (const a of this.allies) {
        if (!a.dead && core.dist2(a.x, a.y, c.x, c.padY) <= r2) defenders++;
      }
      const prev = c.hp;
      if (hostiles > 0 && defenders === 0 && c.hp > 0) {
        const rate = 5.5 + Math.min(3, hostiles - 1) * 2.5;
        c.hp = Math.max(0, c.hp - rate * dt);
        if (prev >= 100 && c.hp < 100) {
          this.notify('alert_point_attack', { c: c.label }, 'danger');
        }
        if (prev > 0 && c.hp === 0) {
          this.notify('alert_point_lost', { c: c.label }, 'danger');
          this.fx(c.x, c.padY, { type: 'ring', color: '#ff5a3c', radius: 155, duration: 0.9, bright: true });
          audio.play('clang', { x: c.x, y: c.padY });
          if (!this.intact) {
            this.finish('lost');
            return;
          }
        }
      } else if (defenders > 0 && hostiles === 0 && c.hp < 100) {
        c.hp = Math.min(100, c.hp + (12 + Math.min(2, defenders - 1) * 4) * dt);
        if (prev < 100 && c.hp === 100) {
          this.credits = this.guard.addCredits(60);
          this.score = this.guard.addScore(120);
          this.notify('alert_point_secured', { c: c.label }, 'info');
          this.fx(c.x, c.padY, { type: 'ring', color: '#5fd9a6', radius: 145, duration: 0.7, bright: true });
        }
      }
    }
  }

  breach(cell: ContainmentCell) {
    if (siteMap.mapId === 'outskirts') return;
    if (this.campaign) {
      this.storyFlags.add('breach_occurred');
      if (this.intact === 1) this.storyFlags.add('cell_lost');
    }
    this.notify('alert_breach', { s: cell.scp }, 'danger');
    this.radio('c_site', 'com_' + cell.scp);
    if (this.intact === 1) this.radio('c_o5', 'com_lost2');
    siteMap.setDoor(cell.index, false);
    const maxHealth = data.anomalyMaxHealth(cell.anomaly, this.collective);
    this.anomalies.push({ kind: cell.anomaly, cell, x: cell.x, y: cell.y, r: 15, angle: -Math.PI / 2,
      health: maxHealth, maxHealth, dormant: 0, cd: 0.7, step: 0, hop: 0, powerCd: 2.2, recontain: 0 });
    const dy = cell.doorRow * siteMap.tile + 16;
    effects.debris(cell.x, dy, 26, '#3d4550', 420);
    effects.dust(cell.x, dy, 14, '#6d7278');
    effects.light(cell.x, dy, 320, '#ff7a3d', 0.8, 1.2);
    this.shake = Math.max(this.shake, 0.8);
    haptics.pulse(0.8, 0.5, 400);
    audio.play('clang', { x: cell.x, y: dy });
    this.fx(cell.x, dy, { type: 'ring', color: '#ff7a3d', radius: 170, duration: 1.1, bright: true });
    if (!this.intact) this.finish('lost');
    else this.deployHunterSquad(cell);
  }
}
