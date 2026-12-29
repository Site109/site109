import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildBlackBoxes,
  buildOutskirtsNodes,
  buildSiteAnchorNode,
  loadDossier,
  resolveCampaignEnding,
  unlockEnding,
  unlockFragment,
} from '../src/campaign';
import { Operation } from '../src/game';
import { createInput } from '../src/input';
import type { InputSnapshot } from '../src/input';
import { map } from '../src/map';
import { createRenderer } from '../src/render';
import type { RuntimeSession } from '../src/session';
import { mountUi } from '../src/ui';
import { mountHtmlFixture } from './helpers/dom-fixture';

function makeInput(overrides: Partial<InputSnapshot> = {}): InputSnapshot {
  return {
    mx: 0,
    my: 0,
    aimX: map.start.x + 200,
    aimY: map.start.y,
    crossX: map.start.x + 200,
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

describe('campaign helpers and dossier storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('builds outskirts and site109 objective nodes and black boxes', () => {
    const nodes = buildOutskirtsNodes(32);
    expect(nodes.map(n => n.id)).toEqual(['relay', 'lz02', 'aa01']);
    expect(buildSiteAnchorNode(32)[0].id).toBe('anchor');
    expect(buildBlackBoxes('outskirts', 32).length).toBe(2);
    expect(buildBlackBoxes('site109', 32).length).toBe(2);
  });

  it('resolves all four campaign endings accurately', () => {
    expect(resolveCampaignEnding('kia', 3, new Set(), 0)).toBe('site_lost');
    expect(resolveCampaignEnding('win', 0, new Set(), 0)).toBe('site_lost');
    expect(resolveCampaignEnding('win', 3, new Set(), 0)).toBe('total_containment');
    expect(resolveCampaignEnding('win', 2, new Set(['breach_occurred', 'cell_lost']), 0)).toBe('scorched_compensation');
    expect(resolveCampaignEnding('win', 3, new Set(['breach_occurred', 'recontained']), 4)).toBe('grey_protocol');
  });

  it('persists unlocked dossier fragments and endings uniquely', () => {
    expect(unlockFragment('box_ru_fall')).toBe(true);
    expect(unlockFragment('box_ru_fall')).toBe(false);
    expect(unlockFragment('unknown_fragment')).toBe(false);
    expect(unlockEnding('total_containment')).toBe(true);
    expect(unlockEnding('total_containment')).toBe(false);
    const state = loadDossier();
    expect(state.fragments).toEqual(['box_ru_fall']);
    expect(state.endings).toEqual(['total_containment']);
  });

  it('runs the three-act campaign spine from Act I outskirts through Act III Archon victory', () => {
    const run = new Operation(false, 1, undefined, false, false, false, true);
    expect(run.campaign).toBe(true);
    expect(run.campaignAct).toBe(1);
    expect(map.mapId).toBe('outskirts');
    expect(run.campaignNodes.length).toBe(3);
    expect(run.blackBoxes.length).toBe(2);

    // Collect a field black box
    const box = run.blackBoxes[0];
    run.player.x = box.x;
    run.player.y = box.y;
    run.updateInteract(0.1, makeInput({ interactPressed: true }));
    expect(box.collected).toBe(true);
    expect(loadDossier().fragments).toContain(box.id);

    // Activate all three Act I perimeter nodes
    for (const node of run.campaignNodes) {
      run.player.x = node.x;
      run.player.y = node.y;
      run.updateInteract(node.duration + 0.1, makeInput({ interact: true }));
      expect(node.done).toBe(true);
    }
    expect(run.storyFlags.has('act1_cleared')).toBe(true);

    // Transition to Act II (site109)
    run.setupCampaignAct(2);
    expect(run.campaignAct).toBe(2);
    expect(map.mapId).toBe('site109');
    expect(run.campaignNodes[0].id).toBe('anchor');

    // Activate reality anchor -> spawns Exo
    const anchor = run.campaignNodes[0];
    run.player.x = anchor.x;
    run.player.y = anchor.y;
    run.updateInteract(anchor.duration + 0.1, makeInput({ interact: true }));
    expect(run.storyFlags.has('anchor_online')).toBe(true);
    expect(run.enemies.some(e => e.type === 'exo')).toBe(true);

    // Kill Exo -> sets exo_down and schedules Act III transition
    run.onCampaignBossKilled('exo');
    expect(run.storyFlags.has('exo_down')).toBe(true);

    // Advance into Act III -> spawns Archon
    run.setupCampaignAct(3);
    expect(run.campaignAct).toBe(3);
    expect(run.storyFlags.has('act3_entered')).toBe(true);
    expect(run.enemies.some(e => e.type === 'archon')).toBe(true);

    // Trigger breach + recontainment + Archon kill -> victory ending
    run.breach(run.cells[0]);
    expect(run.storyFlags.has('breach_occurred')).toBe(true);
    const anom = run.anomalies[0];
    run.anomalyGocKills = 3;
    run.recontainAnomaly(anom, true);
    expect(run.storyFlags.has('recontained')).toBe(true);

    run.onCampaignBossKilled('archon');
    expect(run.storyFlags.has('archon_down')).toBe(true);
    run.finish('win');
    expect(run.campaignEnding).toBe('grey_protocol');
    expect(loadDossier().endings).toContain('grey_protocol');
  });

  it('exercises campaign UI mode selection, dossier drawer, briefing, HUD, and render', () => {
    mountHtmlFixture();
    unlockFragment('box_ru_fall');
    unlockEnding('total_containment');
    const ac = new AbortController();
    const session: RuntimeSession = { state: 'start' };
    const canvas = document.getElementById('arena') as HTMLCanvasElement;
    const radar = document.getElementById('radar') as HTMLCanvasElement;
    const controls = createInput(canvas, ac.signal);
    const renderer = createRenderer(canvas, radar, session, controls, ac.signal);
    mountUi(session, controls, renderer, ac.signal);

    // Navigate to lobby and open Dossier drawer
    (document.getElementById('enter-lobby') as HTMLButtonElement).click();
    (document.getElementById('dossier-open') as HTMLButtonElement).click();
    expect(session.state).toBe('dossier');
    expect(document.getElementById('dossier-fragments')?.children.length).toBe(4);
    expect(document.getElementById('dossier-endings')?.children.length).toBe(4);
    (document.querySelector('[data-close="dossier"]') as HTMLButtonElement).click();

    // Select Campaign mode -> brief -> deploy -> render campaign frame
    const modeRadio = document.getElementById('mode-campaign') as HTMLInputElement;
    modeRadio.checked = true;
    modeRadio.dispatchEvent(new Event('change'));
    (document.getElementById('begin') as HTMLButtonElement).click();
    expect(session.state).toBe('brief');
    (document.getElementById('deploy') as HTMLButtonElement).click();
    expect(session.state).toBe('play');

    const op = new Operation(false, 1, undefined, false, false, false, true);
    op.campaignNodes[0].progress = 0.8;
    renderer.frame(op, controls.poll(400, 300, (x, y) => ({ x, y })), 0.016);
    // Cover campaign update transition & Act II anchor rendering
    op.campaignTransition = 0.05;
    op.update(0.1, makeInput());
    expect(op.campaignAct).toBe(2);
    renderer.frame(op, controls.poll(400, 300, (x, y) => ({ x, y })), 0.016);
    // Cover Act II -> Act III update transition and Archon victory check
    op.onCampaignBossKilled('exo');
    op.campaignTransition = 0.05;
    op.update(0.1, makeInput());
    expect(op.campaignAct).toBe(3);
    op.queue.length = 0;
    op.enemies.length = 0;
    op.onCampaignBossKilled('archon');
    op.update(0.1, makeInput());
    expect(op.result).toBe('win');
    // Cover Chinese localization refresh & saves drawer branches
    (document.getElementById('language') as HTMLButtonElement).click();
    (document.getElementById('saves-open') as HTMLButtonElement).click();
    expect(session.state).toBe('saves');
    (document.querySelector('[data-close="saves"]') as HTMLButtonElement).click();
    (document.getElementById('language') as HTMLButtonElement).click();
    ac.abort();
  });
});
