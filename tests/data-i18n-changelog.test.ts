import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHANGELOG } from '../src/changelog';
import { settings } from '../src/core';
import {
  ALLY,
  buildWave,
  CELLS,
  COLLECTIVE_ENEMY_MUL,
  DIFFS,
  ENEMY,
  FINAL_WAVE,
  SHOP,
  SHOP_CATS,
  WEAPONS,
  WAVES,
  airdropCount,
  outskirtsApcCount,
  reinforcementCount,
  waveUnitCount,
} from '../src/data';
import { applyI18n, setI18nText, STR, t } from '../src/i18n';

describe('game balance data & wave generator', () => {
  it('defines consistent difficulties, weapons, enemies, allies, cells and shop entries', () => {
    expect(DIFFS.map(d => d.id)).toEqual(['safe', 'euclid', 'keter']);
    expect(WEAPONS).toHaveLength(9);
    expect(CELLS).toHaveLength(3);
    expect(WAVES).toHaveLength(FINAL_WAVE);
    expect(SHOP.length).toBeGreaterThan(10);
    expect(Object.keys(ENEMY)).toContain('archon');
    expect(Object.keys(ENEMY)).toContain('apc');
    expect(outskirtsApcCount(2)).toBe(0);
    expect(outskirtsApcCount(3)).toBe(1);
    expect(outskirtsApcCount(5)).toBe(2);
    expect(outskirtsApcCount(7)).toBe(3);
    expect(Object.keys(ALLY)).toEqual(['rifleman', 'vanguard', 'medic', 'marksman']);
    expect(SHOP_CATS).toEqual(['weapons', 'supply', 'anomalous', 'upgrades', 'site']);
  });

  it('builds progressive standard, collective, and endless waves including 4-way S spawns', () => {
    expect(buildWave(1, false, false).spawns).toEqual(['N']);
    expect(buildWave(2, false, false).spawns).toEqual(['N', 'W']);
    expect(buildWave(3, false, false).spawns).toEqual(['N', 'W', 'E']);
    expect(buildWave(6, false, false).spawns).toEqual(['N', 'W', 'E', 'S']);
    expect(buildWave(10, false, false).boss).toBe('archon');

    expect(buildWave(1, false, true).spawns).toEqual(['N', 'W']);
    expect(buildWave(2, false, true).spawns).toEqual(['N', 'W', 'E']);
    expect(buildWave(3, false, true).spawns).toEqual(['N', 'W', 'E', 'S']);

    const w12 = buildWave(12, true, false);
    const w15 = buildWave(15, true, true);
    expect(w12.spawns).toEqual(['N', 'W', 'E', 'S']);
    expect(w12.boss).toBeUndefined();
    expect(w15.boss).toBe('exo');
    expect(buildWave(20, true, false).boss).toBe('archon');

    const soloSum = Object.values(w12.units).reduce((a, b) => a + (b ?? 0), 0);
    const colSum = Object.values(buildWave(12, true, true).units).reduce((a, b) => a + (b ?? 0), 0);
    expect(colSum).toBeGreaterThan(soloSum);

    expect(waveUnitCount(4, 1.0, false)).toBe(4);
    expect(waveUnitCount(4, 1.0, true)).toBe(Math.round(4 * COLLECTIVE_ENEMY_MUL));
    expect(reinforcementCount(5, 1, false)).toBeGreaterThan(0);
    expect(airdropCount(5, 1)).toBeGreaterThan(0);
  });
});

describe('i18n parity & DOM application', () => {
  it('keeps complete key & interpolation parity between en and zh', () => {
    const enKeys = Object.keys(STR.en).sort();
    const zhKeys = Object.keys(STR.zh).sort();
    expect(zhKeys).toEqual(enKeys);

    const varPattern = /\{[a-zA-Z0-9_]+\}/g;
    for (const key of enKeys) {
      expect(STR.en[key].trim().length, `empty en key: ${key}`).toBeGreaterThan(0);
      expect(STR.zh[key].trim().length, `empty zh key: ${key}`).toBeGreaterThan(0);
      const enVars = (STR.en[key].match(varPattern) ?? []).sort();
      const zhVars = (STR.zh[key].match(varPattern) ?? []).sort();
      expect(zhVars, `mismatched vars on ${key}`).toEqual(enVars);
    }
  });

  it('interpolates variables, falls back cleanly, and applies DOM i18n text', () => {
    settings.lang = 'zh';
    expect(t('wave_title', { n: 4 })).toBe('第 4 波');
    expect(t('missing_i18n_key')).toBe('missing_i18n_key');

    document.body.innerHTML = `
      <span id="lbl" data-i18n="menu_start"></span>
      <input id="inp" data-i18n-placeholder="coop_code_placeholder">
      <div id="dyn"></div>
    `;
    applyI18n();
    expect(document.getElementById('lbl')!.textContent).toBe(STR.zh.menu_start);
    expect((document.getElementById('inp') as HTMLInputElement).placeholder).toBe(STR.zh.coop_code_placeholder);
    expect(document.documentElement.lang).toBe('zh-CN');

    setI18nText(document.getElementById('dyn')!, 'arm_wave_n', { n: 7 });
    expect(document.getElementById('dyn')!.textContent).toContain('7');

    settings.lang = 'en';
    applyI18n();
    expect(document.documentElement.lang).toBe('en');
  });
});

describe('changelog & package version consistency', () => {
  it('matches package.json version and orders bilingual changelog entries newest-first', () => {
    const pkg = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8')) as { version: string };
    const lock = JSON.parse(readFileSync(resolve(process.cwd(), 'package-lock.json'), 'utf8')) as {
      version: string;
      packages?: Record<string, { version?: string }>;
    };
    expect(CHANGELOG.length).toBeGreaterThan(10);
    expect(CHANGELOG[0].version).toBe(pkg.version);
    expect(lock.version).toBe(pkg.version);
    expect(lock.packages?.['']?.version).toBe(pkg.version);

    for (const entry of CHANGELOG) {
      expect(entry.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.title.en.length).toBeGreaterThan(0);
      expect(entry.title.zh.length).toBeGreaterThan(0);
      expect(entry.items.en.length).toBeGreaterThan(0);
      expect(entry.items.zh.length).toBeGreaterThan(0);
    }
  });
});
