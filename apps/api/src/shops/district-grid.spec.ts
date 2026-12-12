import { describe, expect, it } from 'vitest';
import { districtGrid, priceOfDistrict } from './district-grid.js';

const zone = (over: Partial<Parameters<typeof districtGrid>[0][number]>) => ({
  districts: [] as string[],
  restOfCity: false,
  city: 'YAOUNDE' as const,
  delay: 'NEXT_DAY' as const,
  feeXaf: 1000,
  ...over,
});

describe('districtGrid', () => {
  it('lists every named district with its zone fee and delay, sorted by name without accents', () => {
    const grid = districtGrid([
      zone({ id: 'z1', districts: ['Nlongkak', 'Bastos'], feeXaf: 1000 }),
      zone({ id: 'z2', districts: ['Étoa-Meki'], delay: 'SAME_DAY', feeXaf: 500 }),
      zone({ id: 'z3', restOfCity: true, delay: 'WITHIN_48H', feeXaf: 2000 }),
    ]);
    expect(grid.districts).toEqual([
      { district: 'Bastos', city: 'YAOUNDE', zoneId: 'z1', delay: 'NEXT_DAY', feeXaf: 1000 },
      { district: 'Étoa-Meki', city: 'YAOUNDE', zoneId: 'z2', delay: 'SAME_DAY', feeXaf: 500 },
      { district: 'Nlongkak', city: 'YAOUNDE', zoneId: 'z1', delay: 'NEXT_DAY', feeXaf: 1000 },
    ]);
    expect(grid.rests).toEqual([{ city: 'YAOUNDE', zoneId: 'z3', delay: 'WITHIN_48H', feeXaf: 2000 }]);
  });

  it('a one-district zone is a district with its own price; no zone is an empty grid', () => {
    const grid = districtGrid([zone({ districts: ['Bastos'], feeXaf: 800 }), zone({ districts: ['Odza'], feeXaf: 1500 })]);
    expect(grid.districts.map((d) => [d.district, d.feeXaf])).toEqual([
      ['Bastos', 800],
      ['Odza', 1500],
    ]);
    expect(grid.districts[0]).not.toHaveProperty('zoneId');
    expect(districtGrid([])).toEqual({ districts: [], rests: [] });
  });

  it('a shop whose only zone is the rest of its city has no named district', () => {
    expect(districtGrid([zone({ restOfCity: true, feeXaf: 2000 })])).toEqual({
      districts: [],
      rests: [{ city: 'YAOUNDE', delay: 'NEXT_DAY', feeXaf: 2000 }],
    });
  });
});

describe('priceOfDistrict', () => {
  const grid = districtGrid([
    zone({ id: 'z1', districts: ['Nlongkak', 'Bastos'], feeXaf: 1000 }),
    zone({ id: 'z3', restOfCity: true, feeXaf: 2000 }),
  ]);
  it('a named district answers its zone, without case or accents', () => {
    expect(priceOfDistrict(grid, 'YAOUNDE', ' nlongkak ')).toMatchObject({ zoneId: 'z1', feeXaf: 1000 });
  });
  it('an unnamed district answers the rest of its city, or null when there is none', () => {
    expect(priceOfDistrict(grid, 'YAOUNDE', 'Mvog-Mbi')).toMatchObject({ zoneId: 'z3', feeXaf: 2000 });
    expect(priceOfDistrict(grid, 'DOUALA', 'Akwa')).toBeNull();
    expect(priceOfDistrict(districtGrid([zone({ districts: ['Bastos'] })]), 'YAOUNDE', 'Odza')).toBeNull();
  });
});
