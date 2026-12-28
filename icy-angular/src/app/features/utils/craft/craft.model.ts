import {
  CraftBlueprintDto,
  CraftCatalogDto,
  CraftEffectDto,
  CraftMaterialDto
} from '../../../core/services/craft/craft.service';

export type CraftCategoryId = 'armor' | 'fps' | 'ship-weapon' | 'component' | 'industry' | 'other';
export type CraftSourceFilter = 'all' | 'default' | 'mission' | 'unknown';
export type CraftSourceKind = Exclude<CraftSourceFilter, 'all'>;

export interface CraftCategory {
  id: CraftCategoryId;
  label: string;
}

export const CRAFT_CATEGORIES: CraftCategory[] = [
  { id: 'armor', label: 'Armures' },
  { id: 'fps', label: 'Armes FPS' },
  { id: 'ship-weapon', label: 'Armes de vaisseau' },
  { id: 'component', label: 'Composants' },
  { id: 'industry', label: 'Minage et salvage' },
  { id: 'other', label: 'Autres' }
];

/** Types d'objet du jeu, rangés par famille et nommés comme dans le catalogue du site. */
const TYPES: Record<string, { category: CraftCategoryId; label: string }> = {
  Char_Armor_Helmet: { category: 'armor', label: 'Casque' },
  Char_Armor_Torso: { category: 'armor', label: 'Torse' },
  Char_Armor_Arms: { category: 'armor', label: 'Bras' },
  Char_Armor_Legs: { category: 'armor', label: 'Jambes' },
  Char_Armor_Backpack: { category: 'armor', label: 'Sac à dos' },
  Char_Armor_Undersuit: { category: 'armor', label: 'Sous-combinaison' },
  WeaponPersonal: { category: 'fps', label: 'Arme' },
  WeaponAttachment: { category: 'fps', label: 'Accessoire d’arme' },
  WeaponGun: { category: 'ship-weapon', label: 'Arme de vaisseau' },
  PowerPlant: { category: 'component', label: 'Centrale énergétique' },
  Cooler: { category: 'component', label: 'Refroidisseur' },
  Shield: { category: 'component', label: 'Bouclier' },
  Radar: { category: 'component', label: 'Radar' },
  QuantumDrive: { category: 'component', label: 'Moteur quantique' },
  WeaponMining: { category: 'industry', label: 'Tête de minage' },
  MiningModifier: { category: 'industry', label: 'Module de minage' },
  SalvageHead: { category: 'industry', label: 'Tête de salvage' },
  SalvageModifier: { category: 'industry', label: 'Module de salvage' },
  TractorBeam: { category: 'industry', label: 'Rayon tracteur' },
  DockingCollar: { category: 'other', label: 'Collier d’amarrage' },
  Gadget: { category: 'other', label: 'Gadget' },
  Container: { category: 'other', label: 'Conteneur' },
  Cargo: { category: 'other', label: 'Cargo' }
};

const SUB_TYPES: Record<string, Record<string, string>> = {
  armor: { Light: 'légère', Medium: 'moyenne', Heavy: 'lourde' },
  WeaponPersonal: { Small: 'de poing', Medium: 'moyenne', Large: 'lourde', Knife: 'blanche', Gadget: 'gadget' },
  WeaponAttachment: { Magazine: 'chargeur', IronSight: 'viseur', Barrel: 'canon', BottomAttachment: 'sous le canon' }
};

/** Statistiques modifiées par la qualité, traduites. Un libellé inconnu garde le nom du jeu. */
const EFFECT_LABELS: Record<string, string> = {
  'Integrity': 'Intégrité',
  'Damage Mitigation': 'Atténuation des dégâts',
  'Max Temp': 'Température max.',
  'Min Temp': 'Température min.',
  'Impact Force': 'Force d’impact',
  'Laser Power': 'Puissance du laser',
  'Max. Shield Strength': 'Résistance max. du bouclier',
  'Recoil Smoothness': 'Régularité du recul',
  'Recoil Handling': 'Maîtrise du recul',
  'Recoil Kick': 'Coup de recul',
  'Min. Assist Distance': 'Distance min. d’assistance',
  'Max. Assist Distance': 'Distance max. d’assistance',
  'Quantum Speed': 'Vitesse quantique',
  'Quantum Fuel Burn': 'Consommation quantique',
  'Fire Rate': 'Cadence de tir',
  'Full Strength Dist.': 'Portée à pleine force',
  'Max. Distance': 'Portée max.',
  'Radius': 'Rayon',
  'Speed': 'Vitesse',
  'Beam Force': 'Force du rayon',
  'Max. Volume': 'Volume max.',
  'Efficiency': 'Efficacité',
  'Radiation Dissipation': 'Dissipation des radiations'
};

const MISSION_SCOPES: Record<string, string> = {
  'Assassination': 'Assassinat',
  'Bounty Hunter': 'Chasse à la prime',
  'Security': 'Sécurité',
  'Mining': 'Minage',
  'Hauling': 'Transport',
  'Investigation': 'Enquête',
  'Salvage': 'Salvage',
  'Recovery': 'Récupération'
};

export interface CraftEffect {
  key: string;
  label: string;
  better: 'higher' | 'lower' | 'neutral';
  curve: number[][];
  /**
   * Vrai quand le jeu donne un multiplicateur hors de toute proportion (×9 pour trois plans en 5.0, contre ×0,6 à ×1,4
   * partout ailleurs) : la valeur est signalée, jamais convertie en pourcentage ni comptée dans le résultat.
   */
  unreliable: boolean;
}

const PLAUSIBLE_MULTIPLIER = { min: 0.2, max: 3 };

export function isUnreliableCurve(curve: readonly number[][]): boolean {
  return curve.some((segment) => [segment[2], segment[3]].some((value) =>
    !(value >= PLAUSIBLE_MULTIPLIER.min && value <= PLAUSIBLE_MULTIPLIER.max)));
}

export interface CraftSlot {
  /** Pièce de l'objet (« Frame », « Emitter ») : nom du jeu, non traduit. */
  name: string;
  material: CraftMaterialDto;
  scu: number | null;
  quantity: number | null;
  minQuality: number;
  effects: CraftEffect[];
  /** Renseigné quand la pièce fait partie d'un choix (« 2 pièces sur 3 »). */
  choiceKey: string | null;
  choiceRequired: number | null;
  /** Pièce retenue par défaut dans un choix ; toujours vrai hors choix. */
  selected: boolean;
}

export interface CraftSource {
  title: string;
  scope: string | null;
  chance: number | null;
}

export interface CraftBlueprint {
  id: string;
  name: string;
  category: CraftCategoryId;
  typeLabel: string;
  manufacturer: string | null;
  size: string | null;
  imageUrl: string | null;
  craftSeconds: number | null;
  sourceKind: CraftSourceKind;
  slots: CraftSlot[];
  dismantle: Array<{ material: string; scu: number }>;
  sources: CraftSource[];
  /** Texte de recherche sans accents ni majuscules : nom, type, matériaux, missions. */
  haystack: string;
}

export interface CraftCatalog {
  gameVersion: string | null;
  updatedAt: string | null;
  materials: CraftMaterialDto[];
  blueprints: CraftBlueprint[];
}

export function normalizeText(value: string): string {
  return (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

/** Teinte des matériaux dont la couleur est évidente (métaux et minéraux réels, minerais les plus connus du jeu). */
const MATERIAL_HUES: Record<string, number> = {
  gold: 46, copper: 24, iron: 12, tin: 205, aluminum: 195, silicon: 222, titanium: 182, tungsten: 245,
  quartz: 300, corundum: 350, beryl: 160, 'pressurized ice': 190, quantainium: 270, hadanite: 325, dolivine: 95
};

/**
 * Teinte (0 à 359) qui sert à reconnaître un matériau d'une ligne à l'autre.
 * C'est un repère visuel stable tiré du nom, pas une donnée du jeu.
 */
export function materialHue(name: string): number {
  const key = normalizeText(name).replace(/\s*\((ore|raw|pure)\)$/, '');
  if (key in MATERIAL_HUES) return MATERIAL_HUES[key];
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return hash % 360;
}

export function typeLabel(type?: string | null, subType?: string | null): string {
  const known = type ? TYPES[type] : undefined;
  if (!known) return type?.startsWith('Char_Clothing') ? 'Vêtement' : 'Objet';
  const detail = subType ? (SUB_TYPES[type!] ?? (known.category === 'armor' ? SUB_TYPES['armor'] : undefined))?.[subType] : undefined;
  if (!detail) return known.label;
  return known.category === 'armor' ? `${known.label}, armure ${detail}` : `${known.label} ${detail}`.replace('Accessoire d’arme ', 'Accessoire d’arme, ');
}

export function categoryOf(type?: string | null): CraftCategoryId {
  if (type && TYPES[type]) return TYPES[type].category;
  return type?.startsWith('Char_Clothing') ? 'armor' : 'other';
}

export function effectLabel(label: string): string {
  return EFFECT_LABELS[label] ?? label;
}

export function missionScopeLabel(scope?: string | null): string | null {
  if (!scope || scope === 'Other') return null;
  return MISSION_SCOPES[scope] ?? scope;
}

/** Remplace les indices de la réponse par les matériaux, effets et missions qu'ils désignent. */
export function buildCraftCatalog(dto: CraftCatalogDto): CraftCatalog {
  const effects: CraftEffect[] = (dto.effects ?? []).map((effect: CraftEffectDto) =>
    ({ ...effect, label: effectLabel(effect.label), unreliable: isUnreliableCurve(effect.curve) }));
  const blueprints = (dto.blueprints ?? []).map((plan: CraftBlueprintDto): CraftBlueprint => {
    const slots = (plan.slots ?? []).flatMap((slot): CraftSlot[] => {
      const material = dto.materials[slot.material];
      if (!material) return [];
      return [{
        name: slot.name ?? material.name,
        material,
        scu: slot.scu ?? null,
        quantity: slot.quantity ?? null,
        minQuality: slot.minQuality ?? 0,
        effects: (slot.effects ?? []).map((index) => effects[index]).filter(Boolean),
        choiceKey: slot.choiceKey ?? null,
        choiceRequired: slot.choiceRequired ?? null,
        selected: slot.selected !== false
      }];
    });
    const sources = (plan.sources ?? []).flatMap((source): CraftSource[] => {
      const mission = dto.missions[source.mission];
      return mission ? [{ title: mission.title, scope: missionScopeLabel(mission.scope), chance: source.chance ?? null }] : [];
    });
    const label = typeLabel(plan.type, plan.subType);
    return {
      id: plan.id,
      name: plan.name,
      category: categoryOf(plan.type),
      typeLabel: label,
      manufacturer: plan.manufacturer ?? null,
      size: plan.size ?? null,
      imageUrl: plan.imageUrl ?? null,
      craftSeconds: plan.craftSeconds ?? null,
      sourceKind: plan.knownByDefault ? 'default' : sources.length ? 'mission' : 'unknown',
      slots,
      dismantle: plan.dismantle ?? [],
      sources,
      haystack: normalizeText([plan.name, label, plan.manufacturer ?? '',
        ...slots.map((slot) => slot.material.name), ...sources.map((source) => source.title)].join(' | '))
    };
  });
  return { gameVersion: dto.gameVersion ?? null, updatedAt: dto.updatedAt ?? null, materials: dto.materials ?? [], blueprints };
}

export interface CraftFilters {
  category: CraftCategoryId | 'all';
  query: string;
  materialId: string;
  source: CraftSourceFilter;
}

export function filterBlueprints(blueprints: readonly CraftBlueprint[], filters: CraftFilters): CraftBlueprint[] {
  const words = normalizeText(filters.query).split(/\s+/).filter(Boolean);
  return blueprints.filter((plan) =>
    (filters.category === 'all' || plan.category === filters.category)
    && (filters.source === 'all' || plan.sourceKind === filters.source)
    && (!filters.materialId || plan.slots.some((slot) => slot.material.id === filters.materialId))
    && words.every((word) => plan.haystack.includes(word)));
}

/** Multiplicateur appliqué à une statistique pour une qualité de matériau donnée (0 à 1000). */
export function effectMultiplier(effect: Pick<CraftEffect, 'curve'>, quality: number): number {
  const curve = effect.curve;
  if (!curve.length) return 1;
  let segment = curve[0];
  for (const candidate of curve) {
    if (quality >= candidate[0]) segment = candidate;
  }
  const [from, to, start, end] = segment;
  if (to <= from) return end;
  const ratio = Math.min(1, Math.max(0, (quality - from) / (to - from)));
  return start + (end - start) * ratio;
}

export interface CraftStatResult {
  key: string;
  label: string;
  /** Produit des multiplicateurs de toutes les pièces qui agissent sur cette statistique. */
  multiplier: number;
  tone: 'better' | 'worse' | 'neutral';
}

export function toneOf(better: CraftEffect['better'], multiplier: number): CraftStatResult['tone'] {
  if (better === 'neutral' || Math.abs(multiplier - 1) < 0.0005) return 'neutral';
  return (multiplier > 1) === (better === 'higher') ? 'better' : 'worse';
}

/**
 * Effet cumulé des qualités choisies, statistique par statistique. Les multiplicateurs de plusieurs pièces
 * se multiplient entre eux, comme dans le simulateur de la source des données (Star Citizen Wiki).
 */
export function craftStats(slots: readonly CraftSlot[], qualities: readonly number[], included: readonly boolean[]): CraftStatResult[] {
  const stats = new Map<string, CraftStatResult & { better: CraftEffect['better'] }>();
  slots.forEach((slot, index) => {
    if (!included[index]) return;
    for (const effect of slot.effects) {
      if (effect.unreliable) continue;
      const current = stats.get(effect.key);
      const value = effectMultiplier(effect, qualities[index]);
      if (current) current.multiplier *= value;
      else stats.set(effect.key, { key: effect.key, label: effect.label, multiplier: value, tone: 'neutral', better: effect.better });
    }
  });
  return [...stats.values()].map(({ better, ...stat }) => ({ ...stat, tone: toneOf(better, stat.multiplier) }));
}

export function formatPercentChange(multiplier: number): string {
  const percent = (multiplier - 1) * 100;
  if (Math.abs(percent) < 0.05) return '0 %';
  const digits = Math.abs(percent) >= 100 ? 0 : 1;
  return `${percent > 0 ? '+' : '−'}${Math.abs(percent).toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })} %`;
}

export function formatDuration(seconds: number | null): string {
  if (seconds == null || seconds < 0) return 'Non renseignée';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const parts = [hours ? `${hours} h` : '', minutes ? `${minutes} min` : '', rest && !hours ? `${rest} s` : ''].filter(Boolean);
  return parts.length ? parts.join(' ') : '0 s';
}

export function formatScu(value: number): string {
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} SCU`;
}

export function formatAmount(slot: Pick<CraftSlot, 'scu' | 'quantity'>): string {
  if (slot.scu != null) return formatScu(slot.scu);
  return slot.quantity != null ? `× ${slot.quantity}` : 'Quantité non renseignée';
}

/** Pièces retenues par défaut : toutes hors choix, celles marquées par le jeu dans un choix. */
export function defaultIncluded(slots: readonly CraftSlot[]): boolean[] {
  return slots.map((slot) => slot.selected);
}

export interface CraftListEntry {
  id: string;
  count: number;
}

export interface CraftListLine {
  blueprint: CraftBlueprint;
  count: number;
}

export interface CraftMaterialTotal {
  material: CraftMaterialDto;
  scu: number;
  quantity: number;
  /** Plus haute qualité minimale exigée parmi les plans de la liste. */
  minQuality: number;
  /** Vrai si la quantité dépend d'un choix de pièces : seules les pièces retenues par défaut sont comptées. */
  fromChoice: boolean;
}

export function resolveList(entries: readonly CraftListEntry[], blueprints: readonly CraftBlueprint[]): CraftListLine[] {
  const byId = new Map(blueprints.map((plan) => [plan.id, plan]));
  return entries.flatMap((entry) => {
    const blueprint = byId.get(entry.id);
    return blueprint && entry.count > 0 ? [{ blueprint, count: Math.min(999, Math.floor(entry.count)) }] : [];
  });
}

/** Matériaux à réunir pour toute la liste, minerais (SCU) d'abord puis objets, du plus gros besoin au plus petit. */
export function materialTotals(lines: readonly CraftListLine[]): CraftMaterialTotal[] {
  const totals = new Map<string, CraftMaterialTotal>();
  for (const line of lines) {
    for (const slot of line.blueprint.slots) {
      if (!slot.selected) continue;
      const total = totals.get(slot.material.id)
        ?? { material: slot.material, scu: 0, quantity: 0, minQuality: 0, fromChoice: false };
      total.scu += (slot.scu ?? 0) * line.count;
      total.quantity += (slot.quantity ?? 0) * line.count;
      total.minQuality = Math.max(total.minQuality, slot.minQuality);
      total.fromChoice ||= slot.choiceKey != null;
      totals.set(slot.material.id, total);
    }
  }
  return [...totals.values()]
    .map((total) => ({ ...total, scu: Math.round(total.scu * 1000) / 1000 }))
    .sort((left, right) => (right.scu - left.scu) || (right.quantity - left.quantity) || left.material.name.localeCompare(right.material.name));
}

export function totalCraftSeconds(lines: readonly CraftListLine[]): number | null {
  if (lines.some((line) => line.blueprint.craftSeconds == null)) return null;
  return lines.reduce((sum, line) => sum + (line.blueprint.craftSeconds ?? 0) * line.count, 0);
}

export interface CraftMiningPlace {
  label: string;
  system: string | null;
  /** Chance d'apparition lue dans les fichiers du jeu ; null si elle n'est pas renseignée. */
  probability: number | null;
}

interface OreLocationLike {
  locationCode: string;
  systemName?: string | null;
  ores: Array<{ oreCode: string; catalogEntryId?: number | null; probability: number | null }>;
}

/** Lieux où miner un matériau, du plus probable au moins probable. */
export function miningPlaces(
  material: Pick<CraftMaterialDto, 'name' | 'catalogEntryId'>,
  locations: readonly OreLocationLike[],
  placeLabel: (code: string) => string
): CraftMiningPlace[] {
  // Le minerai brut porte un suffixe dans le jeu (« Iron (Ore) », « Bexalite (Raw) ») ; le plan cite le matériau sans suffixe.
  const bare = (value: string) => normalizeText(value).replace(/\s*\((ore|raw)\)$/, '');
  const name = bare(material.name);
  const places: CraftMiningPlace[] = [];
  for (const location of locations) {
    const ore = location.ores.find((candidate) =>
      (material.catalogEntryId != null && candidate.catalogEntryId === material.catalogEntryId)
      || bare(candidate.oreCode) === name);
    if (ore) places.push({ label: placeLabel(location.locationCode), system: location.systemName?.replace(/\s+System$/i, '') || null, probability: ore.probability });
  }
  return places.sort((left, right) => (right.probability ?? -1) - (left.probability ?? -1) || left.label.localeCompare(right.label));
}
