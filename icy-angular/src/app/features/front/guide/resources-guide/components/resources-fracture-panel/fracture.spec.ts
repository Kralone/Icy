import { describe, expect, it } from 'vitest';
import {
  Fit, FractureGadget, FractureLaser, FractureModule,
  assess, effectiveResistance, fitState, gadgetsThatBreak, maxBreakableMass, maxResistanceAt, requiredPower
} from './fracture';
import { fractureChart, limitsAt, niceCeiling } from './fracture-chart';
import { FractureCatalog, defaultDraft, describeShips, lasersFor, newShip, normalizeDraft, presetById, resolveFit, withLaser } from './fracture-fit';
import { modifierEffects, moduleEffects, parseNumber } from './resources-fracture-panel.component';

// Valeurs du jeu (4.10.3) : puissances, emplacements et modificateurs des fiches.
const laser = (key: string, className: string, size: number, power: number, moduleSlots: number, modifiers = {}): FractureLaser =>
  ({ key, className, name: `${key} Mining Laser`, manufacturer: null, imageUrl: null, size, power, moduleSlots, optimalRange: 15, maxRange: 45, modifiers });
const module = (key: string, powerMultiplier: number, active: boolean, modifiers = {}): FractureModule =>
  ({ key, name: `${key} Module`, manufacturer: null, imageUrl: null, active, powerMultiplier, charges: active ? 5 : null, durationSeconds: active ? 15 : null, modifiers });
const gadget = (key: string, modifiers = {}): FractureGadget => ({ key, name: key, manufacturer: null, imageUrl: null, modifiers });

const HELIX_1 = laser('Helix I', 'Mining_Laser_THCN_Helix_S1', 1, 3900, 2, { resistance: -30, optimal_charge_window_size: -40 });
const ARBOR_1 = laser('Arbor MH1', 'Mining_Laser_GRIN_Arbor_S1', 1, 2340, 1, { resistance: 25, laser_instability: -35, optimal_charge_window_size: 40 });
const KLEIN_1 = laser('Klein-S1', 'Mining_Laser_SHIN_Klein_S1', 1, 3120, 0, { resistance: -45, laser_instability: 35 });
const PITMAN = laser('Pitman', 'Mining_Laser_DRAK_Golem_S1', 1, 3900, 2, { resistance: 25, laser_instability: 35 });
const ARBOR_2 = laser('Arbor MH2', 'Mining_Laser_GRIN_Arbor_S2', 2, 2900, 2, { resistance: 25, laser_instability: -35 });
const HELIX_2 = laser('Helix II', 'Mining_Laser_THCN_Helix_S2', 2, 4930, 3, { resistance: -30 });
const RIEGER_C3 = module('Rieger-C3', 1.25, false, { optimal_charge_window_size: -1 });
const SURGE = module('Surge', 1.5, true, { resistance: -15.5, laser_instability: 10 });
const BRANDT = module('Brandt', 1.35, true, { resistance: 15.5 });
const SABIR = gadget('Sabir', { resistance: -50, laser_instability: 15, optimal_charge_window_size: 50 });
const BOREMAX = gadget('BoreMax', { resistance: 10, laser_instability: -70 });

const CATALOG: FractureCatalog = {
  gameVersion: '4.10.3-LIVE.13165946',
  ships: [{ name: 'Prospector', manufacturer: 'MISC', imageUrl: 'prospector.jpg' }, { name: 'MOLE', manufacturer: 'Argo', imageUrl: null }],
  lasers: [HELIX_1, ARBOR_1, KLEIN_1, PITMAN, ARBOR_2, HELIX_2],
  modules: [RIEGER_C3, SURGE, BRANDT],
  gadgets: [SABIR, BOREMAX]
};

const prospector = (modules: (FractureModule | null)[] = [RIEGER_C3, RIEGER_C3], gadgetOnRock: FractureGadget | null = null): Fit =>
  ({ heads: [{ laser: HELIX_1, modules }], gadget: gadgetOnRock });

describe('fracture rule', () => {
  it('breaks five times the power at no resistance', () => {
    expect(maxBreakableMass(1890, 0)).toBeCloseTo(9450);
    expect(requiredPower(9450, 0)).toBeCloseTo(1890);
  });

  it('scales with what the resistance leaves through', () => {
    expect(maxBreakableMass(1000, 0.5)).toBeCloseTo(2500);
    expect(maxBreakableMass(1000, 1)).toBe(0);
    expect(requiredPower(1000, 1)).toBe(Infinity);
  });

  it('multiplies the rock resistance by the fit modifiers and clamps it', () => {
    expect(effectiveResistance(45, 0.7)).toBeCloseTo(0.315);
    expect(effectiveResistance(90, 1.25)).toBe(1);
    expect(effectiveResistance(-5, 1)).toBe(0);
  });
});

describe('fitState', () => {
  it('multiplies each head by its own modules and sums the heads', () => {
    const state = fitState({ heads: [{ laser: HELIX_1, modules: [RIEGER_C3, RIEGER_C3] }, { laser: ARBOR_1, modules: [RIEGER_C3] }], gadget: null }, false);

    expect(state.power).toBeCloseTo(3900 * 1.25 * 1.25 + 2340 * 1.25);
    expect(state.resistanceFactor).toBeCloseTo(0.7 * 1.25);
    expect(state.instabilityFactor).toBeCloseTo(0.65);
    expect(state.windowFactor).toBeCloseTo(0.6 * 0.99 * 0.99 * 1.4 * 0.99);
  });

  it('counts active modules only when they are switched on', () => {
    const fit = prospector([RIEGER_C3, SURGE]);

    expect(fitState(fit, false).power).toBeCloseTo(3900 * 1.25);
    expect(fitState(fit, false).resistanceFactor).toBeCloseTo(0.7);
    expect(fitState(fit, true).power).toBeCloseTo(3900 * 1.25 * 1.5);
    expect(fitState(fit, true).resistanceFactor).toBeCloseTo(0.7 * 0.845);
  });

  it('applies the gadget to the rock and ignores empty heads and slots', () => {
    const state = fitState({ heads: [{ laser: null, modules: [RIEGER_C3] }, { laser: HELIX_1, modules: [null, null] }], gadget: SABIR }, false);

    expect(state.power).toBe(3900);
    expect(state.resistanceFactor).toBeCloseTo(0.7 * 0.5);
    expect(state.windowFactor).toBeCloseTo(0.6 * 1.5);
  });
});

describe('assess', () => {
  it('finds the 15 000 kg rock at 45 % breakable by a Helix I with two Rieger-C3', () => {
    const result = assess({ mass: 15_000, resistance: 45 }, prospector());

    expect(result.status).toBe('breakable');
    expect(result.passive.power).toBeCloseTo(6093.75);
    expect(result.passive.effectiveResistance).toBeCloseTo(0.315);
    expect(result.passive.maxMass).toBeCloseTo(20_871.09, 1);
    expect(result.passive.usage).toBeCloseTo(0.7187, 3);
    expect(result.tight).toBe(false);
    expect(result.activeModules).toEqual([]);
  });

  it('flags a thin margin', () => {
    expect(assess({ mass: 19_000, resistance: 45 }, prospector()).tight).toBe(true);
  });

  it('names the active modules when the rock only breaks with them', () => {
    const result = assess({ mass: 22_000, resistance: 45 }, prospector([SURGE, SURGE]));

    expect(result.status).toBe('breakable-active');
    expect(result.passive.breakable).toBe(false);
    expect(result.decisive).toBe(result.boosted);
    expect(result.activeModules.map(item => item.key)).toEqual(['Surge']);
    expect(result.hasActiveModules).toBe(true);
  });

  it('refuses a rock the fit cannot charge, even at the limit', () => {
    const fit = prospector([null, null]);
    const limit = maxBreakableMass(3900, 0.7 * 0.5);

    expect(assess({ mass: limit, resistance: 50 }, fit).status).toBe('not-breakable');
    expect(assess({ mass: limit - 1, resistance: 50 }, fit).status).toBe('breakable');
    expect(assess({ mass: 60_000, resistance: 50 }, fit).decisive.usage).toBeGreaterThan(1);
  });

  it('reports a fit without any head', () => {
    const result = assess({ mass: 5_000, resistance: 10 }, { heads: [{ laser: null, modules: [] }], gadget: null });

    expect(result.status).toBe('no-fit');
    expect(result.passive.breakable).toBe(false);
    expect(result.passive.usage).toBe(Infinity);
  });

  it('lists the gadgets that would make the rock breakable', () => {
    const fit = prospector([null, null]);
    const rock = { mass: 15_000, resistance: 60 };

    expect(assess(rock, fit).status).toBe('not-breakable');
    expect(gadgetsThatBreak(rock, fit, [SABIR, BOREMAX]).map(hint => hint.gadget.key)).toEqual(['Sabir']);
    expect(gadgetsThatBreak(rock, { ...fit, gadget: SABIR }, [SABIR, BOREMAX])).toEqual([]);
  });

  it('gives the highest rock resistance a state still charges', () => {
    const state = fitState(prospector(), false);

    expect(maxResistanceAt(15_000, state)).toBeCloseTo(((1 - (15_000 * 0.2) / 6093.75) / 0.7) * 100);
    expect(maxResistanceAt(1_000, state)).toBe(100);
    expect(maxResistanceAt(40_000, state)).toBeNull();
  });
});

describe('fit drafts', () => {
  it('starts with a stock Prospector', () => {
    const draft = defaultDraft(CATALOG);

    expect(draft).toEqual({ ships: [{ preset: 'prospector', heads: [{ laser: 'Arbor MH1', modules: [null] }] }], gadget: null });
    expect(resolveFit(draft, CATALOG).heads[0].laser).toBe(ARBOR_1);
  });

  it('offers only the heads that fit the slot', () => {
    const prospectorSlot = presetById('prospector')!.heads[0];
    const golemSlot = presetById('golem')!.heads[0];
    const moleSlot = presetById('mole')!.heads[0];

    expect(lasersFor(prospectorSlot, CATALOG.lasers).map(item => item.key)).toEqual(['Arbor MH1', 'Klein-S1', 'Helix I']);
    expect(lasersFor(golemSlot, CATALOG.lasers).map(item => item.key)).toEqual(['Pitman']);
    expect(lasersFor(moleSlot, CATALOG.lasers).map(item => item.key)).toEqual(['Arbor MH2', 'Helix II']);
  });

  it('builds a MOLE with three stock heads and a Golem with its fixed head', () => {
    expect(newShip('mole', CATALOG)!.heads).toEqual(Array.from({ length: 3 }, () => ({ laser: 'Arbor MH2', modules: [null, null] })));
    expect(newShip('golem', CATALOG)!.heads).toEqual([{ laser: 'Pitman', modules: [null, null] }]);
    expect(newShip('arrastra', CATALOG)).toBeNull();
    expect(newShip('golem', { ...CATALOG, lasers: [HELIX_1] })!.heads).toEqual([{ laser: null, modules: [] }]);
  });

  it('drops the modules a smaller head cannot hold', () => {
    const head = { laser: 'Helix I', modules: ['Rieger-C3', 'Surge'] };

    expect(withLaser(head, ARBOR_1)).toEqual({ laser: 'Arbor MH1', modules: ['Rieger-C3'] });
    expect(withLaser(head, KLEIN_1)).toEqual({ laser: 'Klein-S1', modules: [] });
    expect(withLaser(head, null)).toEqual({ laser: null, modules: [] });
  });

  it('realigns a stored fit with the catalogue', () => {
    const draft = normalizeDraft({
      ships: [
        { preset: 'prospector', heads: [{ laser: 'Helix I', modules: ['Rieger-C3', 'Removed module', 'Surge'] }, { laser: 'Arbor MH1' }] },
        { preset: 'unknown-ship', heads: [] },
        { preset: 'mole', heads: [{ laser: 'Helix I', modules: [] }, null] },
        { preset: 'golem', heads: [{ laser: 'Helix I', modules: ['Brandt'] }] }
      ],
      gadget: 'Removed gadget'
    }, CATALOG);

    expect(draft).toEqual({
      ships: [
        { preset: 'prospector', heads: [{ laser: 'Helix I', modules: ['Rieger-C3', null] }] },
        { preset: 'mole', heads: [{ laser: null, modules: [] }, { laser: null, modules: [] }, { laser: null, modules: [] }] },
        { preset: 'golem', heads: [{ laser: 'Pitman', modules: ['Brandt', null] }] }
      ],
      gadget: null
    });
    expect(normalizeDraft('garbage', CATALOG)).toEqual({ ships: [], gadget: null });
    expect(normalizeDraft({ ships: Array.from({ length: 9 }, () => ({ preset: 'prospector', heads: [] })) }, CATALOG).ships).toHaveLength(4);
  });

  it('resolves every head of every ship and summarises the ships', () => {
    const draft = { ships: [newShip('prospector', CATALOG)!, newShip('prospector', CATALOG)!, newShip('mole', CATALOG)!], gadget: 'Sabir' };
    const fit = resolveFit(draft, CATALOG);

    expect(fit.heads).toHaveLength(5);
    expect(fit.gadget).toBe(SABIR);
    expect(fitState(fit, false).power).toBe(2 * 2340 + 3 * 2900);
    expect(describeShips(draft)).toBe('2 × Prospector, MOLE');
  });
});

describe('fractureChart', () => {
  const passive = fitState(prospector([RIEGER_C3, SURGE]), false);
  const boosted = fitState(prospector([RIEGER_C3, SURGE]), true);

  it('draws a straight limit from five times the power down to the highest resistance', () => {
    const chart = fractureChart({ passive, boosted: passive, rock: null })!;

    expect(chart.boosted).toBeNull();
    expect(chart.passive!.topMass).toBeCloseTo(3900 * 1.25 * 5);
    expect(chart.passive!.endResistance).toBe(100);
    expect(chart.massMax).toBe(25_000);
    expect(chart.passive!.line).toBe('M0,10 L1000,283');
    expect(chart.passive!.area.endsWith('L1000,400 L0,400 Z')).toBe(true);
    expect(chart.rock).toBeNull();
  });

  it('adds the active-modules limit only when it differs', () => {
    const chart = fractureChart({ passive, boosted, rock: { mass: 15_000, resistance: 45 } })!;

    expect(chart.boosted!.topMass).toBeCloseTo(3900 * 1.25 * 1.5 * 5);
    expect(chart.massMax).toBe(40_000);
    expect(chart.rock).toEqual({ x: 450, y: 250, clipped: false });
  });

  it('stops the limit where a resistance-raising head saturates', () => {
    const chart = fractureChart({ passive: fitState({ heads: [{ laser: ARBOR_1, modules: [null] }], gadget: null }, false), boosted, rock: null })!;

    expect(chart.passive!.endResistance).toBeCloseTo(80);
    expect(chart.passive!.line.endsWith('L800,400')).toBe(true);
  });

  it('keeps a heavy rock inside the frame and returns nothing without power', () => {
    const chart = fractureChart({ passive, boosted: passive, rock: { mass: 90_000, resistance: 120 } })!;

    expect(chart.massMax).toBe(100_000);
    expect(chart.rock).toMatchObject({ x: 1000, clipped: false });
    expect(fractureChart({ passive: fitState({ heads: [], gadget: null }, false), boosted: fitState({ heads: [], gadget: null }, true), rock: null })).toBeNull();
  });

  it('reads both limits at a resistance', () => {
    const limits = limitsAt(45, passive, boosted);

    expect(limits.passive).toBeCloseTo(maxBreakableMass(3900 * 1.25, 0.315));
    expect(limits.boosted).toBeCloseTo(maxBreakableMass(3900 * 1.25 * 1.5, 0.45 * 0.7 * 0.845));
  });

  it('rounds the mass axis up to a readable value', () => {
    expect(niceCeiling(20_871)).toBe(25_000);
    expect(niceCeiling(9_450)).toBe(10_000);
    expect(niceCeiling(10_000)).toBe(10_000);
    expect(niceCeiling(30_469)).toBe(32_000);
    expect(niceCeiling(137_785)).toBe(160_000);
    expect(niceCeiling(52_000)).toBe(60_000);
    expect(niceCeiling(0)).toBe(1);
  });
});

describe('display helpers', () => {
  it('reads what a player types', () => {
    expect(parseNumber('15 000', 0, 1e8)).toBe(15_000);
    expect(parseNumber('15000,5 kg', 0, 1e8)).toBe(15_000.5);
    expect(parseNumber('45 %', 0, 100)).toBe(45);
    expect(parseNumber('120', 0, 100)).toBeNull();
    expect(parseNumber('-5', 0, 100)).toBeNull();
    expect(parseNumber('lourd', 0, 1e8)).toBeNull();
    expect(parseNumber('', 0, 100)).toBeNull();
  });

  it('summarises what an item changes for the fracture', () => {
    expect(moduleEffects(SURGE)).toBe('puissance +50 %, résistance −15,5 %, instabilité +10 %');
    expect(moduleEffects(module('Torpid', 1, true, { shatter_damage: 40 }))).toBe('');
    expect(modifierEffects(SABIR.modifiers)).toBe('résistance −50 %, instabilité +15 %, fenêtre +50 %');
  });
});
