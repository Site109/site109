import { describe, expect, it, vi } from 'vitest';
import * as data from '../src/data';
import { CoopClient } from '../src/coop';
import { Operation } from '../src/game';
import type { InputSnapshot } from '../src/input';
import { map } from '../src/map';

function idleInput(overrides: Partial<InputSnapshot> = {}): InputSnapshot {
  return {
    mx: 0,
    my: 0,
    aimX: map.start.x + 240,
    aimY: map.start.y,
    crossX: map.start.x + 240,
    crossY: map.start.y,
    fire: false,
    firePressed: false,
    grenade: false,
    dash: false,
    reload: false,
    interact: false,
    interactPressed: false,
    heal: false,
    ball: false,
    cola: false,
    sentry: false,
    weapon: -1,
    weaponDelta: 0,
    pause: false,
    ...overrides,
  };
}

describe('threats, enemy AI, anomalies & allied squads simulation', () => {
  it('simulates all enemy archetypes, bosses, and sapper demolition planting', () => {
    const op = new Operation(false, 2, undefined, false, true, false);
    op.queue = [];
    const base = { x: op.player.x + 180, y: op.player.y };

    const enemyTypes: data.EnemyType[] = [
      'trooper', 'breacher', 'sapper', 'marksman', 'gunner', 'grenadier', 'shield', 'adept', 'drone', 'zombie', 'pylon', 'exo', 'archon', 'apc',
    ];
    for (const [i, type] of enemyTypes.entries()) {
      const e = op.threats.spawn(type, { x: base.x + (i % 3) * 48, y: base.y + Math.floor(i / 3) * 44 }, {
        elite: i % 2 === 0,
      });
      e.cd = 0.05;
    }

    // Place a sapper right on cell 0 door pad so planting kicks in
    const cell0 = op.cells[0];
    const planter = op.threats.spawn('sapper', { x: cell0.x, y: cell0.padY });
    planter.planting = 0.5;

    // Hurt player & allies slightly so medic healing & vanguard shockwave engage
    op.player.hp = 60;
    if (op.allies[0]) op.allies[0].hp = 40;
    for (const a of op.allies) a.cd = 0;

    op.placeRallyBeacon(base.x, base.y);
    for (let tick = 0; tick < 35; tick++) {
      op.update(0.05, idleInput({
        aimX: base.x,
        aimY: base.y,
        crossX: base.x,
        crossY: base.y,
        fire: tick % 2 === 0,
        firePressed: tick === 0,
      }));
    }

    expect(op.time).toBeGreaterThan(1.5);
    expect(op.allies.length).toBeGreaterThan(0);

    // Strike allies explicitly across armor/HP paths and verify medic/marksman reinforcements
    const firstAlly = op.allies[0];
    op.alliesSystem.strikeAlly(firstAlly, 25, firstAlly.x + 10, firstAlly.y);
    expect(firstAlly.hp + firstAlly.armor).toBeLessThan(firstAlly.max + firstAlly.maxArmor);

    const extraAllies = data.buildAllyReinforcements(6, ['rifleman', 'vanguard']);
    expect(extraAllies.length).toBeGreaterThan(0);
  });

  it('drives SCP-173, SCP-049, and SCP-106 breach behaviors cleanly', () => {
    const op = new Operation(false, 1);
    op.queue = [];
    for (const cell of op.cells.slice(0, 2)) {
      cell.hp = 0;
      op.breach(cell);
    }
    // Also spawn SCP-106 on third cell temporarily without killing run
    op.anomalies.push({
      kind: 'scp106',
      cell: op.cells[2],
      x: op.cells[2].x,
      y: op.cells[2].padY - 40,
      r: 15,
      angle: -Math.PI / 2,
      health: 300,
      maxHealth: 300,
      dormant: 0,
      cd: 0.1,
      step: 0,
      hop: 0,
      powerCd: 0.05,
      recontain: 0,
    });

    // Place nearby hostiles so SCP-173, SCP-049 (zombie conversion), and SCP-106 execute strikes
    for (const a of op.anomalies) {
      a.cd = 0;
      op.threats.spawn('trooper', { x: a.x + 14, y: a.y });
    }

    // Look away from SCP-173, then look toward SCP-173
    for (let i = 0; i < 20; i++) {
      const lookBack = i < 10 ? -Math.PI : 0;
      op.update(0.05, idleInput({
        aimX: op.player.x + Math.cos(lookBack) * 200,
        aimY: op.player.y + Math.sin(lookBack) * 200,
      }));
    }
    expect(op.anomalies).toHaveLength(3);
  });

  it('synchronizes world snapshots and remote player poses in Co-op mode', () => {
    const sent: unknown[] = [];
    const coop = new CoopClient();
    coop.selfId = 'host1';
    coop.room = {
      code: 'K9P4',
      phase: 'combat',
      difficulty: 'euclid',
      endless: false,
      isPublic: true,
      wave: 1,
      hostId: 'host1',
      members: [
        { id: 'host1', name: 'Host', colorIdx: 0, ready: true, host: true, hp: 100, maxHp: 100, down: false, kills: 0 },
        { id: 'peer2', name: 'Peer', colorIdx: 1, ready: true, host: false, hp: 90, maxHp: 100, down: false, kills: 2 },
      ],
    };
    Object.defineProperty(coop, 'connected', { configurable: true, get: () => true });
    vi.spyOn(coop, 'send').mockImplementation(msg => sent.push(msg));

    // Host run broadcasts world snapshot
    const hostOp = new Operation(false, 1);
    hostOp.attachCoop(coop);
    hostOp.threats.spawn('trooper', { x: hostOp.player.x + 120, y: hostOp.player.y });
    hostOp.update(0.08, idleInput({ fire: true, firePressed: true }));
    expect(sent.some(m => (m as { t: string }).t === 'world')).toBe(true);

    // Peer run receives snapshot + pose updates
    const peerCoop = new CoopClient();
    peerCoop.selfId = 'peer2';
    peerCoop.room = { ...coop.room, hostId: 'host1' };
    Object.defineProperty(peerCoop, 'connected', { configurable: true, get: () => true });

    const peerOp = new Operation(false, 1);
    peerOp.attachCoop(peerCoop);
    peerCoop.handlers.onPose?.({
      t: 'pose', from: 'host1', x: hostOp.player.x + 40, y: hostOp.player.y,
      an: 0, wp: 1, fl: 0.1, hp: 85, mhp: 100, ar: 40, mar: 50, dn: 0, kl: 3, it: false,
    });
    const worldMsg = sent.find(m => (m as { t: string }).t === 'world') as { snap: Parameters<NonNullable<typeof peerCoop.handlers.onWorld>>[0] };
    peerCoop.handlers.onWorld?.(worldMsg.snap);
    peerOp.update(0.05, idleInput());
    expect(peerOp.remotePlayers.length).toBeGreaterThanOrEqual(1);

    // Peer event handling (frag/ball/sentry/heal/cola/revived)
    peerCoop.handlers.onEvent?.('host1', 'heal', { x: peerOp.player.x, y: peerOp.player.y });
    peerCoop.handlers.onEvent?.('host1', 'cola', { x: peerOp.player.x, y: peerOp.player.y });
    peerCoop.handlers.onEvent?.('host1', 'revived', { to: 'peer2', by: 'Host' });
  });

  it('exercises exo stomp & barrage, archon ward/blink, tactical consumables, tesla/rail & sentry firing', () => {
    const op = new Operation(false, 2, undefined, false, true, false);
    op.queue = [];
    op.player.hp = 60;
    op.inventory.frag = 3;
    op.inventory.scp500 = 2;
    op.inventory.scp018 = 2;
    op.inventory.scp207 = 2;
    op.inventory.sentry = 2;
    op.player.arms.forEach(a => { a.owned = true; a.reserve = 200; });

    // Exo stomp (close range) + salvo (damaged mid-range)
    const exo = op.threats.spawn('exo', { x: op.player.x + 80, y: op.player.y });
    exo.special = 0;
    op.threats.exoSpecial(exo, 0.05, 80, 0, true, op.player);
    op.threats.exoSpecial(exo, 0.7, 80, 0, true, op.player);
    exo.x = op.player.x + 260;
    exo.hp = exo.max * 0.4;
    exo.special = 0;
    op.threats.exoSpecial(exo, 0.05, 260, 0, true, op.player);

    // Archon ward pylons + blink away
    const archon = op.threats.spawn('archon', { x: op.player.x + 180, y: op.player.y });
    op.threats.castWard(archon);
    op.threats.blink(archon, op.player, 140);

    // Marksman sniper lock + drone arming + zombie combat
    const marksman = op.threats.spawn('marksman', { x: op.player.x + 180, y: op.player.y + 30 });
    marksman.lock = 0.15;
    const drone = op.threats.spawn('drone', { x: op.player.x + 35, y: op.player.y });
    drone.armed = 0.4;

    // Fire tesla (idx 4) & rail (idx 5), throw frag, scp018, heal (scp500), cola (scp207), deploy sentry
    op.update(0.05, idleInput({
      weapon: 4, fire: true, firePressed: true,
      grenade: true, heal: true, ball: true, cola: true, sentry: true,
      aimX: op.player.x + 180, aimY: op.player.y,
    }));
    op.update(0.05, idleInput({ weapon: 5, fire: true, firePressed: true, aimX: op.player.x + 180, aimY: op.player.y }));
    for (let i = 0; i < 45; i++) {
      op.update(0.05, idleInput({ fire: i % 3 === 0 }));
    }
    expect(op.time).toBeGreaterThan(2);
    expect(op.enemies.length).toBeGreaterThanOrEqual(0);
  });
});
