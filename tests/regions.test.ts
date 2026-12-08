import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { UZBEKISTAN_REGIONS, getRegionSpec } from '../src/data/regions.ts';
import type { UzbekistanRegionId } from '../src/types/messenger.ts';

const EXPECTED_REGIONS: UzbekistanRegionId[] = [
  'standard',
  'andijon',
  'buxoro',
  'fargona',
  'jizzax',
  'namangan',
  'navoiy',
  'qashqadaryo',
  'samarqand',
  'sirdaryo',
  'surxondaryo',
  'toshkent_vil',
  'xorazm',
  'qoraqalpogiston',
  'toshkent_shahar',
];

describe('Uzbekistan 14 regions & Light Mode design tokens', () => {
  it('defines standard plus all 14 official regions of Uzbekistan uniquely', () => {
    const ids = UZBEKISTAN_REGIONS.map((r) => r.id);
    expect(ids).toHaveLength(15);
    expect(new Set(ids).size).toBe(15);

    for (const expectedId of EXPECTED_REGIONS) {
      expect(ids).toContain(expectedId);
    }

    const landmarks = UZBEKISTAN_REGIONS.map((r) => r.landmark);
    expect(new Set(landmarks).size).toBe(15);
  });

  it('assigns unique local images on disk without duplicate URLs', () => {
    const imageRegions = UZBEKISTAN_REGIONS.filter((r) => r.kind === 'image');
    const urls = imageRegions.map((r) => r.imageUrl);
    expect(urls.every((u) => typeof u === 'string' && u.length > 0)).toBe(true);
    expect(new Set(urls).size).toBe(imageRegions.length);

    for (const url of urls) {
      const diskPath = path.resolve(process.cwd(), url!.replace(/^\//, ''));
      expect(fs.existsSync(diskPath)).toBe(true);
    }
  });

  it('falls back gracefully to standard for unknown or empty region ids', () => {
    expect(getRegionSpec(undefined).id).toBe('standard');
    expect(getRegionSpec(null).id).toBe('standard');
    expect(getRegionSpec('unknown_region').id).toBe('standard');
    expect(getRegionSpec('samarqand').id).toBe('samarqand');
  });

  it('includes every Light Mode Design Token in src/index.css', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    const requiredTokens = [
      '#F5F6FA',
      '#ECEFF7',
      '#FFFFFF',
      '#E9EDF6',
      '#5578FF',
      '#9B79F7',
      '#20263A',
      '#737D94',
      '#DCE2EF',
      '#E4E9F5',
    ];
    for (const hex of requiredTokens) {
      expect(css).toContain(hex);
    }
  });
});
