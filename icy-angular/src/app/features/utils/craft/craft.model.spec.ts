import { CraftCatalogDto } from '../../../core/services/craft/craft.service';
import {
  buildCraftCatalog,
  craftStats,
  defaultIncluded,
  effectMultiplier,
  filterBlueprints,
  formatDuration,
  formatPercentChange,
  groupBlueprints,
  materialTotals,
  mergeRecoilEffects,
  miningPlaces,
  missionTitleParts,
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
  missions: [{ title: 'Tactical Strike Group Needed', scope: 'Assassination', giver: 'Foxwell Enforcement', systems: ['Stanton', 'Pyro'] }],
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
    expect(cannon.slots[0].effects[0].label).toBe('Points de vie');
    expect(cannon.sources).toEqual([{
      title: 'Tactical Strike Group Needed', parts: [{ text: 'Tactical Strike Group Needed', variable: false }], scope: 'Mercenariat',
      giver: 'Foxwell Enforcement', systems: ['Stanton', 'Pyro'], chance: 1
    }]);
    // Une mission sans donneur ni système connus reste citée, sans valeur inventée.
    const bare = buildCraftCatalog({ ...DTO, missions: [{ title: 'Salvaged Quantum Drive Pick-Up', scope: 'Hauling' }] }).blueprints[0].sources[0];
    expect([bare.giver, bare.systems, bare.scope]).toEqual([null, [], 'Transport']);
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

  it('trouve un objet en français comme en anglais, avec ou sans tiret', () => {
    const base = { category: 'all' as const, query: '', materialId: '', source: 'all' as const };
    const found = (query: string) => filterBlueprints(catalog.blueprints, { ...base, query }).map((plan) => plan.id);
    expect(found('pistolet')).toEqual(['pistol']);
    expect(found('pistol')).toEqual(['pistol']);
    expect(found('s38')).toEqual(['pistol']);
    expect(found('S-38')).toEqual(['pistol']);
    expect(found('canon')).toEqual(['omnisky']);
    expect(found('mercenariat')).toEqual(['omnisky']);
    expect(found('assassination')).toEqual(['omnisky']);
    expect(found('foxwell')).toEqual(['omnisky']);
    expect(found('pyro')).toEqual(['omnisky']);
    expect(found('armure de jambes')).toEqual(['aztalan']);
    expect(found('legs')).toEqual(['aztalan']);
    const drive = buildCraftCatalog({ ...DTO, blueprints: [{ ...DTO.blueprints[2], id: 'drive', name: 'Atlas', type: 'QuantumDrive', subType: undefined }] });
    expect(drive.blueprints[0].typeLabel).toBe('Moteur quantum');
    for (const query of ['quantum', 'quantique', 'moteur quant']) {
      expect(filterBlueprints(drive.blueprints, { ...base, query }).length).toBe(1);
    }
  });

  it('regroupe les variantes d’un objet et laisse séparés deux objets de même recette', () => {
    const variant = (id: string, name: string) => ({ ...DTO.blueprints[2], id, name });
    const plans = buildCraftCatalog({
      ...DTO,
      blueprints: [
        variant('a', 'A03 Sniper Rifle'), variant('b', 'A03 "Canuto" Sniper Rifle'), variant('c', 'Coda Pistol (Modified)'),
        variant('d', 'Coda Pistol'), variant('e', 'Arclight Pistol'), { ...DTO.blueprints[0], id: 'f', name: 'A03 Sniper Rifle Mount' }
      ]
    }).blueprints;
    const groups = groupBlueprints(plans);
    expect(groups.map((group) => [group.name, group.variants.map((plan) => plan.id), group.labels])).toEqual([
      ['A03 Sniper Rifle', ['a', 'b'], ['', 'Canuto']],
      ['A03 Sniper Rifle Mount', ['f'], ['']],
      ['Arclight Pistol', ['e'], ['']],
      ['Coda Pistol', ['d', 'c'], ['', 'Modified']]
    ]);
    expect(groupBlueprints(plans, 'duration')[0].name).toBe('A03 Sniper Rifle Mount');
  });

  it('rend neutres les passages variables d’un titre de mission', () => {
    expect(missionTitleParts('Defend [Location] From Mercs')).toEqual([
      { text: 'Defend ', variable: false }, { text: 'lieu', variable: true }, { text: ' From Mercs', variable: false }
    ]);
    expect(missionTitleParts('Wanted: [TargetName|Last]')).toEqual([{ text: 'Wanted: ', variable: false }, { text: 'cible', variable: true }]);
    expect(missionTitleParts('Recover [Inconnu]')[1]).toEqual({ text: '…', variable: true });
    expect(missionTitleParts('<= UNINITIALIZED =>')).toEqual([{ text: 'Mission sans nom dans les données du jeu', variable: true }]);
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
    expect(stats.map((stat) => stat.label)).toEqual(['Points de vie', 'Dégâts']);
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
    expect(totals.find((total) => total.material.name === 'Aslarite')).toMatchObject({ minQuality: 600 });
    expect(totals.find((total) => total.material.name === 'Agricium')).toMatchObject({ minQuality: 1, incomplete: false });
    // Une pièce sans quantité dans les données rend le total incomplet au lieu de compter zéro.
    const unknown = { ...cannon, slots: [cannon.slots[0], { ...cannon.slots[0], scu: null }, { ...cannon.slots[1], quantity: null }] };
    expect(materialTotals([{ blueprint: unknown, count: 2, included: [true, true, true] }])
      .map((total) => [total.material.name, total.scu, total.quantity, total.incomplete]))
      .toEqual([['Agricium', 0.72, 0, true], ['Hadanite', 0, 0, true]]);
    // Le choix fait dans la fiche remplace le choix par défaut : la troisième pièce à la place de la deuxième.
    const chosen = materialTotals(resolveList([{ id: 'aztalan', count: 3 }], catalog.blueprints, { aztalan: [true, false, true] }));
    expect(chosen.map((total) => [total.material.name, total.scu])).toEqual([['Lindinium', 0.09], ['Taranite', 0.09]]);
    expect(totalCraftSeconds(lines)).toBe(2 * 540 + 3 * 210);
    expect(totalCraftSeconds(resolveList([{ id: 'pistol', count: 1 }], catalog.blueprints))).toBeNull();
  });

  it('réunit les trois propriétés de recul en une ligne quand elles varient ensemble', () => {
    const recoil = (key: string, curve: number[][]) => ({ key: `weapon_recoil_${key}`, label: key, better: 'lower' as const, curve, unreliable: false });
    const damage = { key: 'weapon_damage', label: 'Dégâts', better: 'higher' as const, curve: [[0, 1000, 0.9, 1.1]], unreliable: false };
    const together = [recoil('smoothness', [[0, 1000, 1.2, 0.8]]), recoil('handling', [[0, 1000, 1.2, 0.8]]), recoil('kick', [[0, 1000, 1.2, 0.8]])];
    const frame = { ...cannon.slots[0], effects: [damage, ...together] };
    const stock = { ...cannon.slots[0], effects: together };
    const merged = mergeRecoilEffects([frame, stock, { ...cannon.slots[0], effects: [damage] }]);
    expect(merged.map((slot) => slot.effects.map((effect) => effect.label))).toEqual([['Dégâts', 'Recul'], ['Recul'], ['Dégâts']]);
    const stats = craftStats(merged, [1000, 1000, 500], [true, true, true]);
    expect(stats.map((stat) => [stat.label, stat.tone])).toEqual([['Dégâts', 'better'], ['Recul', 'better']]);
    expect(stats[1].multiplier).toBeCloseTo(0.8 * 0.8);
    // Une pièce où elles divergent : le plan garde ses trois lignes partout.
    const apart = [recoil('smoothness', [[0, 1000, 1.2, 0.8]]), recoil('handling', [[0, 1000, 1.4, 0.6]]), recoil('kick', [[0, 1000, 1.2, 0.8]])];
    const kept = mergeRecoilEffects([frame, { ...stock, effects: apart }]);
    expect(kept.map((slot) => slot.effects.length)).toEqual([4, 3]);
    // Une seule des trois propriétés : rien à réunir.
    expect(mergeRecoilEffects([{ ...stock, effects: [together[2]] }])[0].effects[0].key).toBe('weapon_recoil_kick');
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
});
