import * as core from './core';
import type { Point } from './core';
import type { MapId } from './map-const';
import type { Outcome } from './simulation';

export type CampaignAct = 1 | 2 | 3;
export type CampaignEnding = 'total_containment' | 'scorched_compensation' | 'grey_protocol' | 'site_lost';

export interface CampaignNode extends Point {
  id: 'relay' | 'lz02' | 'aa01' | 'anchor';
  label: string;
  code: string;
  done: boolean;
  progress: number;
  duration: number;
  triggered?: boolean;
}

export interface BlackBox extends Point {
  id: string;
  mapId: MapId;
  collected: boolean;
}

export interface DossierState {
  fragments: string[];
  endings: CampaignEnding[];
}

export const DOSSIER_FRAGMENTS: readonly string[] = [
  'box_ru_fall',
  'box_sweep_order',
  'box_sweep_log',
  'box_dual_key',
];

export const CAMPAIGN_ENDINGS: readonly CampaignEnding[] = [
  'total_containment',
  'scorched_compensation',
  'grey_protocol',
  'site_lost',
];

const DOSSIER_KEY = 'dossier';

export function buildOutskirtsNodes(tile: number): CampaignNode[] {
  return [
    { id: 'relay', label: 'A', code: 'RELAY', x: 88 * tile, y: 24 * tile, done: false, progress: 0, duration: 2.2 },
    { id: 'lz02', label: 'B', code: 'LZ-02', x: 139 * tile, y: 16 * tile, done: false, progress: 0, duration: 2.8 },
    { id: 'aa01', label: 'C', code: 'AA-01', x: 132 * tile, y: 108 * tile, done: false, progress: 0, duration: 2.4 },
  ];
}

export function buildSiteAnchorNode(tile: number): CampaignNode[] {
  return [
    { id: 'anchor', label: 'P', code: 'ANCHOR', x: 48 * tile, y: 31 * tile, done: false, progress: 0, duration: 2.2 },
  ];
}

export function buildBlackBoxes(mapId: MapId, tile: number): BlackBox[] {
  if (mapId === 'outskirts') {
    return [
      { id: 'box_ru_fall', mapId: 'outskirts', x: 93 * tile, y: 27 * tile, collected: false },
      { id: 'box_sweep_order', mapId: 'outskirts', x: 64 * tile, y: 96 * tile, collected: false },
    ];
  }
  return [
    { id: 'box_sweep_log', mapId: 'site109', x: 24 * tile, y: 27 * tile, collected: false },
    { id: 'box_dual_key', mapId: 'site109', x: 72 * tile, y: 27 * tile, collected: false },
  ];
}

export function resolveCampaignEnding(
  outcome: Outcome,
  intact: number,
  flags: ReadonlySet<string>,
  anomalyGocKills: number,
): CampaignEnding {
  if (outcome !== 'win' || intact <= 0) return 'site_lost';
  const breached = flags.has('breach_occurred');
  const recontained = flags.has('recontained');
  const cellLost = flags.has('cell_lost');
  if (breached && recontained && anomalyGocKills >= 3) return 'grey_protocol';
  if (intact >= 3 && !breached && !cellLost) return 'total_containment';
  return 'scorched_compensation';
}

export function loadDossier(): DossierState {
  const raw = core.store.get<Partial<DossierState> | null>(DOSSIER_KEY, null);
  const fragments = Array.isArray(raw?.fragments)
    ? raw.fragments.filter((id): id is string => typeof id === 'string' && DOSSIER_FRAGMENTS.includes(id))
    : [];
  const endings = Array.isArray(raw?.endings)
    ? raw.endings.filter((id): id is CampaignEnding => typeof id === 'string' && (CAMPAIGN_ENDINGS as readonly string[]).includes(id))
    : [];
  return { fragments: Array.from(new Set(fragments)), endings: Array.from(new Set(endings)) };
}

export function saveDossier(state: DossierState): void {
  core.store.set(DOSSIER_KEY, {
    fragments: Array.from(new Set(state.fragments)),
    endings: Array.from(new Set(state.endings)),
  });
}

export function unlockFragment(id: string): boolean {
  if (!DOSSIER_FRAGMENTS.includes(id)) return false;
  const state = loadDossier();
  if (state.fragments.includes(id)) return false;
  state.fragments.push(id);
  saveDossier(state);
  return true;
}

export function unlockEnding(ending: CampaignEnding): boolean {
  if (!CAMPAIGN_ENDINGS.includes(ending)) return false;
  const state = loadDossier();
  if (state.endings.includes(ending)) return false;
  state.endings.push(ending);
  saveDossier(state);
  return true;
}
