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
  QuantumDrive: { category: 'component', label: 'Moteur quantum' },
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

/** Mots anglais du jeu ajoutés au texte de recherche d'un type, pour que « shield » et « bouclier » donnent le même résultat. */
const TYPE_KEYWORDS: Record<string, string> = {
  Char_Armor_Helmet: 'helmet armor',
  Char_Armor_Torso: 'core torso armor',
  Char_Armor_Arms: 'arms armor',
  Char_Armor_Legs: 'legs armor',
  Char_Armor_Backpack: 'backpack armor',
  Char_Armor_Undersuit: 'undersuit armor combinaison',
  WeaponPersonal: 'weapon fps',
  WeaponAttachment: 'weapon attachment',
  WeaponGun: 'ship weapon',
  PowerPlant: 'power plant',
  Cooler: 'cooler',
  Shield: 'shield',
  Radar: 'radar',
  QuantumDrive: 'quantum drive quantique',
  WeaponMining: 'mining laser head',
  MiningModifier: 'mining module',
  SalvageHead: 'salvage head',
  SalvageModifier: 'salvage module',
  TractorBeam: 'tractor beam'
};

/** Mots français qu'un joueur tape, et le mot anglais que porte le nom de l'objet dans le jeu. */
const SEARCH_ALIASES: Record<string, string[]> = {
  fusil: ['rifle', 'shotgun'],
  pompe: ['shotgun'],
  precision: ['sniper'],
  pistolet: ['pistol'],
  mitraillette: ['smg'],
  mitrailleuse: ['lmg', 'hmg'],
  couteau: ['knife'],
  arbalete: ['crossbow'],
  grenades: ['grenade'],
  canon: ['cannon'],
  repetition: ['repeater'],
  quantique: ['quantum'],
  bouclier: ['shield'],
  refroidisseur: ['cooler'],
  centrale: ['power plant'],
  armure: ['armor'],
  minage: ['mining'],
  prime: ['bounty']
};

const STOP_WORDS = new Set(['a', 'au', 'aux', 'd', 'de', 'des', 'du', 'en', 'et', 'l', 'la', 'le', 'les']);

/**
 * Statistiques modifiées par la qualité, nommées d'après ce qu'elles changent dans le jeu (clé de la propriété
 * entre parenthèses) plutôt que traduites mot à mot. Un libellé inconnu garde le nom du jeu.
 */
const EFFECT_LABELS: Record<string, string> = {
  // health_maxhealth : points de vie de l'objet.
  'Integrity': 'Points de vie',
  'Damage Mitigation': 'Atténuation des dégâts',
  // armor_temperaturemax et armor_temperaturemin : températures extrêmes que l'armure supporte.
  'Max Temp': 'Résistance à la chaleur',
  'Min Temp': 'Résistance au froid',
  // weapon_damage : le jeu l'appelle « Impact Force ».
  'Impact Force': 'Dégâts',
  'Laser Power': 'Puissance du laser',
  // shield_maxhealth : points de vie du bouclier, pas sa résistance par type de dégâts.
  'Max. Shield Strength': 'Points de bouclier',
  'Recoil Smoothness': 'Régularité du recul',
  'Recoil Handling': 'Maîtrise du recul',
  'Recoil Kick': 'Coup de recul',
  // radar_minaimassistdistance et radar_maxaimassistdistance.
  'Min. Assist Distance': 'Assistance à la visée : distance min.',
  'Max. Assist Distance': 'Assistance à la visée : distance max.',
  'Quantum Speed': 'Vitesse quantum',
  'Quantum Fuel Burn': 'Consommation quantum',
  'Coolant Rating': 'Capacité de refroidissement',
  'Fire Rate': 'Cadence de tir',
  'Full Strength Dist.': 'Portée à pleine force',
  'Max. Distance': 'Portée max.',
  // weapon_hullscraping_* : modules de raclage de coque, avec les mots de leur fiche en jeu.
  'Radius': 'Rayon d’extraction',
  'Speed': 'Vitesse d’extraction',
  'Beam Force': 'Force du rayon',
  'Max. Volume': 'Volume max.',
  'Efficiency': 'Efficacité d’extraction',
  'Radiation Dissipation': 'Dissipation des radiations'
};

/**
 * Le jeu range les contrats par filière de réputation. La filière « Assassination » est celle des contrats
 * de mercenariat (défense, attaque, élimination) : c'est sous ce nom que le jeu les présente.
 */
const MISSION_SCOPES: Record<string, string> = {
  'Assassination': 'Mercenariat',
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

export interface CraftTitlePart {
  text: string;
  /** Vrai pour un passage que le jeu remplit au lancement de la mission (lieu, cible) : le plan ne dit pas lequel. */
  variable: boolean;
}

export interface CraftSource {
  title: string;
  parts: CraftTitlePart[];
  scope: string | null;
  /** Donneur de la mission ; null quand les données du jeu ne le nomment pas. */
  giver: string | null;
  /** Systèmes où la mission est proposée ; vide quand les données du jeu ne le disent pas. */
  systems: string[];
  chance: number | null;
}

const TITLE_TOKENS: Record<string, string> = {
  targetname: 'cible',
  location: 'lieu',
  nearbylocation: 'lieu',
  defendlocationwrapperlocation: 'lieu',
  ship: 'vaisseau',
  contractor: 'commanditaire'
};

/**
 * Découpe un titre de mission tel que le jeu le stocke : « Defend [Location] From Mercs » garde son texte,
 * et le passage entre crochets devient un mot neutre (« lieu »), sans deviner sa valeur.
 */
export function missionTitleParts(title: string): CraftTitlePart[] {
  if (/^<=.*=>$/.test(title.trim())) return [{ text: 'Mission sans nom dans les données du jeu', variable: true }];
  const parts: CraftTitlePart[] = [];
  let last = 0;
  for (const match of title.matchAll(/\[([^\]|]+)(?:\|[^\]]*)?\]/g)) {
    if (match.index > last) parts.push({ text: title.slice(last, match.index), variable: false });
    parts.push({ text: TITLE_TOKENS[match[1].trim().toLowerCase()] ?? '…', variable: true });
    last = match.index + match[0].length;
  }
  if (last < title.length) parts.push({ text: title.slice(last), variable: false });
  return parts;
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
  /** Texte de recherche sans accents ni majuscules : nom, type en français et en anglais, matériaux, missions, donneurs, systèmes. */
  haystack: string;
  /** Même texte sans espaces ni ponctuation : « p4ar » y trouve « P4-AR ». */
  compact: string;
  /** Identique pour deux plans de même type et de même recette (pièces, quantités, effets, durée). */
  recipeId: number;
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

const RECOIL_KEYS = ['weapon_recoil_smoothness', 'weapon_recoil_handling', 'weapon_recoil_kick'];

/**
 * Le jeu découpe le recul en trois propriétés qui, dans chaque pièce de chaque plan, varient ensemble et d'autant.
 * Elles ne font alors qu'une ligne « Recul ». Si un plan les fait un jour diverger, il garde ses trois lignes.
 */
export function mergeRecoilEffects(slots: CraftSlot[]): CraftSlot[] {
  const groups = slots.map((slot) => slot.effects.filter((effect) => RECOIL_KEYS.includes(effect.key)));
  const identical = (group: CraftEffect[]) => new Set(group.map((effect) => effect.key)).size === RECOIL_KEYS.length
    && group.length === RECOIL_KEYS.length
    && group.every((effect) => effect.better === group[0].better && JSON.stringify(effect.curve) === JSON.stringify(group[0].curve));
  if (groups.every((group) => !group.length) || !groups.every((group) => !group.length || identical(group))) return slots;
  return slots.map((slot, index) => {
    const [first, ...others] = groups[index];
    if (!first) return slot;
    const merged: CraftEffect = { ...first, key: 'weapon_recoil', label: 'Recul' };
    return { ...slot, effects: slot.effects.filter((effect) => !others.includes(effect)).map((effect) => effect === first ? merged : effect) };
  });
}

export function missionScopeLabel(scope?: string | null): string | null {
  if (!scope || scope === 'Other') return null;
  return MISSION_SCOPES[scope] ?? scope;
}

/** Remplace les indices de la réponse par les matériaux, effets et missions qu'ils désignent. */
export function buildCraftCatalog(dto: CraftCatalogDto): CraftCatalog {
  const effects: CraftEffect[] = (dto.effects ?? []).map((effect: CraftEffectDto) =>
    ({ ...effect, label: effectLabel(effect.label), unreliable: isUnreliableCurve(effect.curve) }));
  const recipeIds = new Map<string, number>();
  const blueprints = (dto.blueprints ?? []).map((plan: CraftBlueprintDto): CraftBlueprint => {
    const slots = mergeRecoilEffects((plan.slots ?? []).flatMap((slot): CraftSlot[] => {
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
    }));
    const sources = (plan.sources ?? []).flatMap((source): CraftSource[] => {
      const mission = dto.missions[source.mission];
      return mission ? [{
        title: mission.title, parts: missionTitleParts(mission.title), scope: missionScopeLabel(mission.scope),
        giver: mission.giver ?? null, systems: mission.systems ?? [], chance: source.chance ?? null
      }] : [];
    });
    const scopes = (plan.sources ?? []).map((source) => dto.missions[source.mission]?.scope ?? '').filter((scope) => scope !== 'Other');
    const recipe = JSON.stringify([plan.type, plan.subType, plan.manufacturer, plan.craftSeconds, plan.slots, plan.dismantle]);
    if (!recipeIds.has(recipe)) recipeIds.set(recipe, recipeIds.size);
    const label = typeLabel(plan.type, plan.subType);
    const haystack = normalizeText([plan.name, label, TYPE_KEYWORDS[plan.type ?? ''] ?? '', plan.manufacturer ?? '',
      ...slots.map((slot) => slot.material.name), ...sources.map((source) => source.title),
      ...new Set(scopes), ...new Set(sources.flatMap((source) => [source.scope ?? '', source.giver ?? '', ...source.systems]))].join(' | '));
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
      haystack,
      compact: haystack.replace(/[^a-z0-9]/g, ''),
      recipeId: recipeIds.get(recipe)!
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

/**
 * Mots d'une recherche, chacun avec ses équivalents : le mot tapé, sa forme sans ponctuation s'il porte un chiffre
 * (référence d'arme), et le mot anglais du jeu pour un mot français courant (« fusil » trouve « Rifle »).
 */
export function searchTerms(query: string): Array<{ words: string[]; compact: string | null }> {
  const all = normalizeText(query).split(/\s+/).filter(Boolean);
  const kept = all.filter((word) => !STOP_WORDS.has(word.replace(/[^a-z0-9]/g, '')));
  return (kept.length ? kept : all).map((word) => {
    const bare = word.replace(/[^a-z0-9]/g, '');
    const aliases = bare.length >= 4
      ? Object.entries(SEARCH_ALIASES).filter(([french]) => french.startsWith(bare)).flatMap(([, english]) => english)
      : [];
    return { words: [word, ...aliases], compact: /\d/.test(bare) ? bare : null };
  });
}

export function filterBlueprints(blueprints: readonly CraftBlueprint[], filters: CraftFilters): CraftBlueprint[] {
  const terms = searchTerms(filters.query);
  return blueprints.filter((plan) =>
    (filters.category === 'all' || plan.category === filters.category)
    && (filters.source === 'all' || plan.sourceKind === filters.source)
    && (!filters.materialId || plan.slots.some((slot) => slot.material.id === filters.materialId))
    && terms.every((term) => term.words.some((word) => plan.haystack.includes(word))
      || (term.compact !== null && plan.compact.includes(term.compact))));
}

export type CraftSort = 'name' | 'duration';

/** Un objet et ses variantes (coloris, éditions) : même type, même recette, même nom de base. */
export interface CraftGroup {
  key: string;
  name: string;
  variants: CraftBlueprint[];
  /** Ce qui distingue chaque variante dans son nom ; vide pour le modèle de base. */
  labels: string[];
}

const withoutNickname = (name: string) => name.replace(/"[^"]*"/g, ' ').trim().split(/\s+/);

/**
 * Regroupe les variantes d'un objet : « A03 "Canuto" Sniper Rifle » et « ORC-mkV Core Aqua » rejoignent leur modèle.
 * Deux objets différents qui partagent une recette (deux casques de marques distinctes) restent sur deux lignes.
 */
export function groupBlueprints(blueprints: readonly CraftBlueprint[], sort: CraftSort = 'name'): CraftGroup[] {
  const byKey = new Map<string, CraftBlueprint[]>();
  for (const plan of blueprints) {
    const key = `${plan.recipeId}|${withoutNickname(plan.name).slice(0, 2).join(' ').toLowerCase()}`;
    const group = byKey.get(key);
    if (group) group.push(plan); else byKey.set(key, [plan]);
  }
  const groups = [...byKey.entries()].map(([key, variants]): CraftGroup => {
    if (variants.length === 1) return { key, name: variants[0].name, variants, labels: [''] };
    const words = variants.map((plan) => withoutNickname(plan.name));
    let shared = 0;
    while (shared < words[0].length && words.every((list) => list[shared] === words[0][shared])) shared++;
    const labels = variants.map((plan, index) => {
      const nickname = [...plan.name.matchAll(/"([^"]*)"/g)].map((match) => match[1]);
      return [...nickname, ...words[index].slice(shared)].join(' ').replace(/^\((.*)\)$/, '$1');
    });
    const order = variants.map((_, index) => index)
      .sort((left, right) => labels[left].localeCompare(labels[right], 'fr', { numeric: true }));
    return { key, name: words[0].slice(0, shared).join(' '), variants: order.map((index) => variants[index]), labels: order.map((index) => labels[index]) };
  });
  return groups.sort((left, right) =>
    (sort === 'duration' ? (left.variants[0].craftSeconds ?? Infinity) - (right.variants[0].craftSeconds ?? Infinity) : 0)
    || left.name.localeCompare(right.name, 'fr', { numeric: true }));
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
  /** Pièces comptées, une par pièce du plan : le choix fait dans la fiche pour un plan à pièces au choix. */
  included: boolean[];
}

/** Choix de pièces par plan, pour les seuls plans où il diffère du choix par défaut du jeu. */
export type CraftChoices = Readonly<Record<string, boolean[]>>;

export function includedFor(plan: CraftBlueprint, choices: CraftChoices): boolean[] {
  const chosen = choices[plan.id];
  return chosen?.length === plan.slots.length ? chosen : defaultIncluded(plan.slots);
}

export interface CraftMaterialTotal {
  material: CraftMaterialDto;
  scu: number;
  quantity: number;
  /** Plus haute qualité minimale exigée parmi les plans de la liste. */
  minQuality: number;
  /** Vrai si une pièce comptée n'a pas de quantité dans les données du jeu : le total affiché est un minimum. */
  incomplete: boolean;
}

export function resolveList(entries: readonly CraftListEntry[], blueprints: readonly CraftBlueprint[], choices: CraftChoices = {}): CraftListLine[] {
  const byId = new Map(blueprints.map((plan) => [plan.id, plan]));
  return entries.flatMap((entry) => {
    const blueprint = byId.get(entry.id);
    return blueprint && entry.count > 0
      ? [{ blueprint, count: Math.min(999, Math.floor(entry.count)), included: includedFor(blueprint, choices) }]
      : [];
  });
}

/** Matériaux à réunir pour toute la liste, minerais (SCU) d'abord puis objets, du plus gros besoin au plus petit. */
export function materialTotals(lines: readonly CraftListLine[]): CraftMaterialTotal[] {
  const totals = new Map<string, CraftMaterialTotal>();
  for (const line of lines) {
    for (const [index, slot] of line.blueprint.slots.entries()) {
      if (!line.included[index]) continue;
      const total = totals.get(slot.material.id)
        ?? { material: slot.material, scu: 0, quantity: 0, minQuality: 0, incomplete: false };
      total.scu += (slot.scu ?? 0) * line.count;
      total.quantity += (slot.quantity ?? 0) * line.count;
      total.minQuality = Math.max(total.minQuality, slot.minQuality);
      total.incomplete ||= slot.scu == null && slot.quantity == null;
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
