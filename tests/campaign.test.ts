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
});
