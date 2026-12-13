import { Fit, FitHead, FractureGadget, FractureLaser, FractureModule } from './fracture';

/** Ce que le catalogue fournit au calculateur. */
export interface FractureCatalog {
  gameVersion: string | null;
  ships: { name: string; manufacturer: string | null; imageUrl: string | null }[];
  lasers: FractureLaser[];
  modules: FractureModule[];
  gadgets: FractureGadget[];
}

export interface PresetHead {
  /** Taille de l'emplacement : seules les têtes de cette taille s'y montent. */
  size: number;
  /** Tête de série, proposée à l'ajout du vaisseau. */
  defaultLaserClass: string;
  /** Tête propre au vaisseau, qui ne se remplace pas. */
  fixed?: boolean;
}

/** Vaisseau de minage dont les emplacements de têtes sont connus. */
export interface ShipPreset {
  id: string;
  label: string;
  /** Reconnaît le vaisseau dans le catalogue, pour reprendre son image. */
  match: RegExp;
  heads: PresetHead[];
}

export const SHIP_PRESETS: readonly ShipPreset[] = [
  { id: 'prospector', label: 'Prospector', match: /prospector/i, heads: [{ size: 1, defaultLaserClass: 'Mining_Laser_GRIN_Arbor_S1' }] },
  { id: 'golem', label: 'Golem', match: /golem/i, heads: [{ size: 1, defaultLaserClass: 'Mining_Laser_DRAK_Golem_S1', fixed: true }] },
  {
    id: 'mole', label: 'MOLE', match: /\bmole\b/i,
    heads: [1, 2, 3].map(() => ({ size: 2, defaultLaserClass: 'Mining_Laser_GRIN_Arbor_S2' }))
  }
];

/** Têtes livrées avec un vaisseau précis : elles ne sont proposées que sur lui. */
const VEHICLE_BOUND_LASER_CLASSES: readonly string[] = ['Mining_Laser_DRAK_Golem_S1', 'Mining_Laser_GAMA_Hyun_S1'];

export const MAX_SHIPS = 4;

/** Fit tel qu'il est saisi et enregistré : l'équipement est désigné par sa clé du catalogue. */
export interface HeadDraft { laser: string | null; modules: (string | null)[]; }
export interface ShipDraft { preset: string; heads: HeadDraft[]; }
export interface FitDraft { ships: ShipDraft[]; gadget: string | null; }

export function presetById(id: string): ShipPreset | undefined {
  return SHIP_PRESETS.find(preset => preset.id === id);
}

/** Têtes qui se montent sur cet emplacement, de la moins à la plus puissante. */
export function lasersFor(head: PresetHead, lasers: FractureLaser[]): FractureLaser[] {
  const fitting = head.fixed
    ? lasers.filter(laser => laser.className === head.defaultLaserClass)
    : lasers.filter(laser => laser.size === head.size && !VEHICLE_BOUND_LASER_CLASSES.includes(laser.className ?? ''));
  return [...fitting].sort((a, b) => a.power - b.power || a.name.localeCompare(b.name, 'fr'));
}

/** Vaisseau ajouté au fit avec ses têtes de série, sans module. */
export function newShip(presetId: string, catalog: FractureCatalog): ShipDraft | null {
  const preset = presetById(presetId);
  if (!preset) return null;
  return {
    preset: preset.id,
    heads: preset.heads.map(head => {
      const options = lasersFor(head, catalog.lasers);
      const laser = options.find(option => option.className === head.defaultLaserClass) ?? (head.fixed ? undefined : options[0]);
      return { laser: laser?.key ?? null, modules: Array.from({ length: laser?.moduleSlots ?? 0 }, () => null) };
    })
  };
}

export function defaultDraft(catalog: FractureCatalog): FitDraft {
  const ship = newShip('prospector', catalog);
  return { ships: ship ? [ship] : [], gadget: null };
}

/**
 * Remet un fit lu (enregistré, ou gardé par le navigateur) en accord avec le catalogue du jour :
 * vaisseau inconnu retiré, tête ou module disparu vidé, nombre de modules ramené aux emplacements de la tête.
 */
export function normalizeDraft(raw: unknown, catalog: FractureCatalog): FitDraft {
  const source = (raw && typeof raw === 'object' ? raw : {}) as { ships?: unknown; gadget?: unknown };
  const ships: ShipDraft[] = [];
  for (const entry of Array.isArray(source.ships) ? source.ships.slice(0, MAX_SHIPS) : []) {
    const ship = (entry && typeof entry === 'object' ? entry : {}) as { preset?: unknown; heads?: unknown };
    const preset = typeof ship.preset === 'string' ? presetById(ship.preset) : undefined;
    if (!preset) continue;
    const rawHeads = Array.isArray(ship.heads) ? ship.heads : [];
    ships.push({
      preset: preset.id,
      heads: preset.heads.map((slot, index) => {
        const head = (rawHeads[index] && typeof rawHeads[index] === 'object' ? rawHeads[index] : {}) as { laser?: unknown; modules?: unknown };
        const options = lasersFor(slot, catalog.lasers);
        const laser = slot.fixed ? options[0] : options.find(option => option.key === head.laser);
        const rawModules = Array.isArray(head.modules) ? head.modules : [];
        return {
          laser: laser?.key ?? null,
          modules: Array.from({ length: laser?.moduleSlots ?? 0 }, (_, slotIndex) => {
            const key = rawModules[slotIndex];
            return typeof key === 'string' && catalog.modules.some(module => module.key === key) ? key : null;
          })
        };
      })
    });
  }
  const gadget = typeof source.gadget === 'string' && catalog.gadgets.some(item => item.key === source.gadget) ? source.gadget : null;
  return { ships, gadget };
}

/** Change la tête d'un emplacement ; les modules en trop pour la nouvelle tête sont retirés. */
export function withLaser(head: HeadDraft, laser: FractureLaser | null): HeadDraft {
  return { laser: laser?.key ?? null, modules: Array.from({ length: laser?.moduleSlots ?? 0 }, (_, index) => head.modules[index] ?? null) };
}

/** Le fit prêt pour le calcul : toutes les têtes de tous les vaisseaux, avec leur équipement résolu. */
export function resolveFit(draft: FitDraft, catalog: FractureCatalog): Fit {
  const lasers = new Map(catalog.lasers.map(laser => [laser.key, laser]));
  const modules = new Map(catalog.modules.map(module => [module.key, module]));
  const heads: FitHead[] = draft.ships.flatMap(ship => ship.heads.map(head => ({
    laser: head.laser ? lasers.get(head.laser) ?? null : null,
    modules: head.modules.map(key => (key ? modules.get(key) ?? null : null))
  })));
  return { heads, gadget: draft.gadget ? catalog.gadgets.find(gadget => gadget.key === draft.gadget) ?? null : null };
}

/**
 * Nom de chaque tête du fit, dans l'ordre de `resolveFit` : « tête 2 » sur un MOLE seul,
 * « Prospector n° 2 » ou « MOLE, tête 1 » quand plusieurs vaisseaux tirent. Vide s'il n'y a qu'une tête.
 */
export function headLabels(draft: FitDraft): string[] {
  const total = draft.ships.reduce((count, ship) => count + ship.heads.length, 0);
  const seen = new Map<string, number>();
  return draft.ships.flatMap(ship => {
    const rank = (seen.get(ship.preset) ?? 0) + 1;
    seen.set(ship.preset, rank);
    const twins = draft.ships.filter(other => other.preset === ship.preset).length > 1;
    const name = `${presetById(ship.preset)?.label ?? ship.preset}${twins ? ` n° ${rank}` : ''}`;
    return ship.heads.map((_, index) => {
      if (total <= 1) return '';
      const head = ship.heads.length > 1 ? `tête ${index + 1}` : '';
      return draft.ships.length > 1 ? [name, head].filter(Boolean).join(', ') : head;
    });
  });
}

/** « 2 × Prospector, MOLE » : résumé d'un fit pour une liste. */
export function describeShips(draft: FitDraft): string {
  const counts = new Map<string, number>();
  for (const ship of draft.ships) counts.set(ship.preset, (counts.get(ship.preset) ?? 0) + 1);
  return [...counts].map(([id, count]) => `${count > 1 ? `${count} × ` : ''}${presetById(id)?.label ?? id}`).join(', ');
}
