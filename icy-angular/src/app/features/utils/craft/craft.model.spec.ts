import { CraftCatalogDto } from '../../../core/services/craft/craft.service';
import {
  buildCraftCatalog,
  craftStats,
  defaultIncluded,
  effectMultiplier,
  filterBlueprints,
  formatDuration,
  formatPercentChange,
  materialHue,
  materialTotals,
  miningPlaces,
  resolveList,
  totalCraftSeconds,
  typeLabel
} from './craft.model';

/** Extrait fidèle aux données du jeu (5.0) : canon Omnisky III, jambes Aztalan à pièces au choix. */
const DTO: CraftCatalogDto = {
  gameVersion: '5.0.0-LIVE.13486822',
  updatedAt: '2026-12-28T05:30:00Z',
  materials: [
    { id: 'agricium', name: 'Agricium', kind: 'resource', catalogEntryId: 77 },
    { id: 'hadanite', name: 'Hadanite', kind: 'item' },
    { id: 'dolivine', name: 'Dolivine', kind: 'item' },
    { id: 'taranite', name: 'Taranite', kind: 'resource' },
    { id: 'aslarite', name: 'Aslarite', kind: 'resource' },
    { id: 'lindinium', name: 'Lindinium', kind: 'resource' }
  ],
  effects: [
    { key: 'health_maxhealth', label: 'Integrity', better: 'higher', curve: [[0, 1000, 0.9, 1.1]] },
    { key: 'weapon_damage', label: 'Impact Force', better: 'higher', curve: [[0, 1000, 0.95, 1.05]] },
    { key: 'armor_temperaturemax', label: 'Max Temp', better: 'higher', curve: [[0, 500, 0.8, 1], [501, 1000, 1, 1.2]] },
    { key: 'weapon_recoil_kick', label: 'Recoil Kick', better: 'lower', curve: [[0, 1000, 1.1, 0.9]] }
  ],
  missions: [{ title: 'Tactical Strike Group Needed', scope: 'Assassination' }],
  blueprints: [
    {
      id: 'omnisky', name: 'Omnisky III Cannon', type: 'WeaponGun', subType: 'Gun', craftSeconds: 540, knownByDefault: false,
      slots: [
        { name: 'Frame', material: 0, scu: 0.36, minQuality: 1, effects: [0] },
        { name: 'Emitter', material: 1, quantity: 7, minQuality: 1, effects: [1] },
        { name: 'Aperture Iris', material: 2, quantity: 7, minQuality: 1, effects: [1] }
      ],
      dismantle: [{ material: 'Agricium', scu: 0.18 }],
      sources: [{ mission: 0, chance: 1 }]
    },
    {
      id: 'aztalan', name: 'Aztalan Legs', type: 'Char_Armor_Legs', subType: 'Heavy', craftSeconds: 210, knownByDefault: false,
      slots: [
        { name: 'Segment Paneling', material: 3, scu: 0.03, minQuality: 0, effects: [], choiceKey: 'ASPECTS', choiceRequired: 2 },
        { name: 'Insulative Liner', material: 4, scu: 0.02, minQuality: 600, effects: [2], choiceKey: 'ASPECTS', choiceRequired: 2 },
        { name: 'Panel Covering', material: 5, scu: 0.03, minQuality: 0, effects: [], choiceKey: 'ASPECTS', choiceRequired: 2, selected: false }
      ],
      dismantle: [],
      sources: []
    },
    { id: 'pistol', name: 'S-38 Pistol', type: 'WeaponPersonal', subType: 'Small', knownByDefault: true, slots: [], dismantle: [], sources: [] }
  ]
};

describe('craft model', () => {
  const catalog = buildCraftCatalog(DTO);
  const [cannon, legs, pistol] = catalog.blueprints;

  it('résout les indices et classe les plans', () => {
    expect(cannon.category).toBe('ship-weapon');
    expect(cannon.typeLabel).toBe('Arme de vaisseau');
    expect(cannon.slots.map((slot) => slot.material.name)).toEqual(['Agricium', 'Hadanite', 'Dolivine']);
    expect(cannon.slots[0].effects[0].label).toBe('Intégrité');
    expect(cannon.sources).toEqual([{ title: 'Tactical Strike Group Needed', scope: 'Assassinat', chance: 1 }]);
    expect([cannon.sourceKind, legs.sourceKind, pistol.sourceKind]).toEqual(['mission', 'unknown', 'default']);
    expect(legs.typeLabel).toBe('Jambes, armure lourde');
    expect(typeLabel('WeaponPersonal', 'Small')).toBe('Arme de poing');
    expect(typeLabel('SomethingNew')).toBe('Objet');
  });

  it('filtre par famille, matériau, obtention et texte sans accents', () => {
    const base = { category: 'all' as const, query: '', materialId: '', source: 'all' as const };
    expect(filterBlueprints(catalog.blueprints, { ...base, category: 'armor' })).toEqual([legs]);
    expect(filterBlueprints(catalog.blueprints, { ...base, materialId: 'hadanite' })).toEqual([cannon]);
    expect(filterBlueprints(catalog.blueprints, { ...base, source: 'unknown' })).toEqual([legs]);
    expect(filterBlueprints(catalog.blueprints, { ...base, query: 'tactical STRIKE' })).toEqual([cannon]);
    expect(filterBlueprints(catalog.blueprints, { ...base, query: 'aslarite jambes' })).toEqual([legs]);
    expect(filterBlueprints(catalog.blueprints, { ...base, query: 'introuvable' })).toEqual([]);
  });

  it('interpole la qualité sur une courbe simple ou en deux tronçons', () => {
    expect(effectMultiplier(DTO.effects[0], 0)).toBeCloseTo(0.9);
    expect(effectMultiplier(DTO.effects[0], 500)).toBeCloseTo(1);
    expect(effectMultiplier(DTO.effects[0], 1000)).toBeCloseTo(1.1);
    expect(effectMultiplier(DTO.effects[2], 250)).toBeCloseTo(0.9);
    expect(effectMultiplier(DTO.effects[2], 500)).toBeCloseTo(1);
    expect(effectMultiplier(DTO.effects[2], 750)).toBeCloseTo(1.1, 2);
    expect(effectMultiplier(DTO.effects[2], 1000)).toBeCloseTo(1.2);
  });

  it('multiplie les effets des pièces qui agissent sur la même statistique', () => {
    const stats = craftStats(cannon.slots, [1000, 1000, 1000], [true, true, true]);
    expect(stats.map((stat) => stat.label)).toEqual(['Intégrité', 'Force d’impact']);
    expect(stats[0].multiplier).toBeCloseTo(1.1);
    expect(stats[1].multiplier).toBeCloseTo(1.05 * 1.05);
    expect(stats.every((stat) => stat.tone === 'better')).toBe(true);
    expect(craftStats(cannon.slots, [500, 0, 0], [true, true, true])[1].tone).toBe('worse');
    expect(craftStats(cannon.slots, [500, 500, 500], [true, true, true]).every((stat) => stat.tone === 'neutral')).toBe(true);
    // Une pièce écartée d'un choix ne compte pas.
    expect(craftStats(legs.slots, [500, 1000, 500], [true, false, true])).toEqual([]);
  });

  it('juge un effet « plus bas = mieux » dans le bon sens', () => {
    const [stat] = craftStats([{ ...cannon.slots[0], effects: [{ ...DTO.effects[3], unreliable: false }] }], [1000], [true]);
    expect(stat.multiplier).toBeCloseTo(0.9);
    expect(stat.tone).toBe('better');
  });

  it('signale un multiplicateur incohérent au lieu de le compter', () => {
    const odd = buildCraftCatalog({
      ...DTO,
      effects: [{ key: 'armor_damagemitigation', label: 'Damage Mitigation', better: 'lower', curve: [[0, 1000, 9, 1.1]] }],
      blueprints: [{ ...DTO.blueprints[0], slots: [{ name: 'Segment Paneling', material: 3, scu: 0.03, minQuality: 0, effects: [0] }] }]
    }).blueprints[0];
    expect(odd.slots[0].effects[0].unreliable).toBe(true);
    expect(craftStats(odd.slots, [500], [true])).toEqual([]);
    expect(cannon.slots[0].effects[0].unreliable).toBe(false);
  });

  it('formate les écarts et les durées', () => {
    expect(formatPercentChange(1.1025)).toBe('+10,3 %');
    expect(formatPercentChange(0.9)).toBe('−10,0 %');
    expect(formatPercentChange(1)).toBe('0 %');
    expect(formatDuration(540)).toBe('9 min');
    expect(formatDuration(210)).toBe('3 min 30 s');
    expect(formatDuration(9060)).toBe('2 h 31 min');
    expect(formatDuration(null)).toBe('Non renseignée');
  });

  it('additionne les matériaux de la liste sans compter les pièces non retenues', () => {
    expect(defaultIncluded(legs.slots)).toEqual([true, true, false]);
    const lines = resolveList([{ id: 'omnisky', count: 2 }, { id: 'aztalan', count: 3 }, { id: 'supprime', count: 1 }], catalog.blueprints);
    expect(lines.map((line) => [line.blueprint.name, line.count])).toEqual([['Omnisky III Cannon', 2], ['Aztalan Legs', 3]]);
    const totals = materialTotals(lines);
    expect(totals.map((total) => [total.material.name, total.scu, total.quantity])).toEqual([
      ['Agricium', 0.72, 0], ['Taranite', 0.09, 0], ['Aslarite', 0.06, 0], ['Dolivine', 0, 14], ['Hadanite', 0, 14]
    ]);
    expect(totals.find((total) => total.material.name === 'Aslarite')).toMatchObject({ minQuality: 600, fromChoice: true });
    expect(totals.find((total) => total.material.name === 'Agricium')).toMatchObject({ minQuality: 1, fromChoice: false });
    expect(totalCraftSeconds(lines)).toBe(2 * 540 + 3 * 210);
    expect(totalCraftSeconds(resolveList([{ id: 'pistol', count: 1 }], catalog.blueprints))).toBeNull();
  });

  it('classe les lieux de minage par chance d’apparition', () => {
    const locations = [
      { locationCode: 'ABERDEEN', systemName: 'Stanton', ores: [{ oreCode: 'Agricium', catalogEntryId: 77, probability: 0.06 }] },
      { locationCode: 'HUR-L1', systemName: 'Stanton', ores: [{ oreCode: 'Agricium (Ore)', catalogEntryId: null, probability: 0.2 }] },
      { locationCode: 'DAYMAR', systemName: null, ores: [{ oreCode: 'Agricium', catalogEntryId: 77, probability: null }] },
      { locationCode: 'YELA', systemName: 'Stanton', ores: [{ oreCode: 'Gold', catalogEntryId: 5, probability: 0.5 }] }
    ];
    const places = miningPlaces(DTO.materials[0], locations, (code) => code.toLowerCase());
    expect(places).toEqual([
      { label: 'hur-l1', system: 'Stanton', probability: 0.2 },
      { label: 'aberdeen', system: 'Stanton', probability: 0.06 },
      { label: 'daymar', system: null, probability: null }
    ]);
    expect(miningPlaces(DTO.materials[1], locations, (code) => code)).toEqual([]);
  });

  it('donne à chaque matériau une teinte stable, connue pour les métaux courants', () => {
    expect(materialHue('Gold')).toBe(46);
    expect(materialHue('Iron (Ore)')).toBe(materialHue('iron'));
    expect(materialHue('Riccite')).toBe(materialHue('Riccite'));
    expect(materialHue('Riccite')).toBeGreaterThanOrEqual(0);
    expect(materialHue('Riccite')).toBeLessThan(360);
    expect(materialHue('Riccite')).not.toBe(materialHue('Stileron'));
  });
});
