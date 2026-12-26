import { sanitizeCheckpoint } from './account-contract';
import type { RunCheckpoint } from './account-contract';
import * as core from './core';

export const SAVE_SLOT_COUNT = 3;

export interface SaveSlot {
  index: number;
  checkpoint: RunCheckpoint | null;
}

const SLOTS_KEY = 'saveSlots';
const ACTIVE_KEY = 'activeSaveSlot';

export function getActiveSlotIndex(): number {
  const raw = core.store.get<number>(ACTIVE_KEY, 0);
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw < SAVE_SLOT_COUNT) return raw;
  return 0;
}

export function setActiveSlotIndex(index: number): void {
  const clamped = core.clamp(Math.floor(index), 0, SAVE_SLOT_COUNT - 1);
  core.store.set(ACTIVE_KEY, clamped);
}

export function loadSaveSlots(): SaveSlot[] {
  const raw = core.store.get<unknown>(SLOTS_KEY, null);
  const parsed: (RunCheckpoint | null)[] = Array.from({ length: SAVE_SLOT_COUNT }, (_, i) => {
    if (!Array.isArray(raw)) return null;
    return sanitizeCheckpoint(raw[i]);
  });
  // Seamless migration from legacy single checkpoint into slot 0
  if (parsed.every(item => item === null)) {
    const legacy = sanitizeCheckpoint(core.store.get<unknown>('checkpoint', null));
    if (legacy) {
      parsed[0] = legacy;
      core.store.set(SLOTS_KEY, parsed);
    }
  }
  return parsed.map((checkpoint, index) => ({ index, checkpoint }));
}

export function writeSaveSlot(index: number, cp: RunCheckpoint | null): SaveSlot[] {
  const clamped = core.clamp(Math.floor(index), 0, SAVE_SLOT_COUNT - 1);
  const slots = loadSaveSlots().map(s => s.checkpoint);
  slots[clamped] = cp ? sanitizeCheckpoint(cp) : null;
  core.store.set(SLOTS_KEY, slots);
  return slots.map((checkpoint, i) => ({ index: i, checkpoint }));
}

export function clearSaveSlot(index: number): SaveSlot[] {
  return writeSaveSlot(index, null);
}
