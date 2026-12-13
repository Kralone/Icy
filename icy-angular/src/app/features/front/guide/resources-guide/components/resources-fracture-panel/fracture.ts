/**
 * Fracture d'un caillou au minage vaisseau : le fit peut-il le charger ?
 *
 * Règle du jeu (constantes de `MiningGlobalParamsShip`, formule relevée dans le client 4.10) :
 *   puissance      = somme, par tête, de (puissance de la tête × multiplicateurs de ses modules)
 *   résistance eff. = résistance du caillou × produit des (1 + modificateur / 100), bornée entre 0 et 1
 *   masse max      = (1 − résistance eff.) × puissance ÷ decayPerMass
 * Le caillou se charge si sa masse est sous la masse max ; au-delà il perd sa charge plus vite qu'il ne la reçoit.
 * Les modificateurs de toutes les têtes qui tirent sur le caillou et du gadget posé dessus se multiplient.
 * Un module actif n'aide pas toujours : s'il augmente la résistance ou baisse la puissance, il peut valoir mieux
 * le laisser éteint. Le verdict retient donc la meilleure combinaison de modules actifs pour le caillou.
 * Le calcul vaut à portée optimale : au-delà, la puissance d'une tête baisse jusqu'à zéro à sa portée maximale.
 */

/** Charge perdue par seconde et par kilo de caillou (`decayPerMass`, minage vaisseau). */
export const SHIP_DECAY_PER_MASS = 0.2;

/** Au-delà de cette part de puissance utilisée, la charge monte très lentement. */
export const TIGHT_MARGIN_USAGE = 0.85;

/** Modificateurs en pourcentage, tels que le jeu les affiche (−30 = −30 %). Absent = pas d'effet. */
export interface FractureModifiers {
  resistance?: number | null;
  laser_instability?: number | null;
  optimal_charge_window_size?: number | null;
  [key: string]: number | null | undefined;
}

export interface FractureLaser {
  key: string;
  className: string | null;
  name: string;
  manufacturer: string | null;
  imageUrl: string | null;
  size: number;
  /** Puissance de fracture à pleine puissance. */
  power: number;
  moduleSlots: number;
  optimalRange: number | null;
  maxRange: number | null;
  modifiers: FractureModifiers;
}

export interface FractureModule {
  key: string;
  name: string;
  manufacturer: string | null;
  imageUrl: string | null;
  /** Module actif : son effet ne dure que `durationSeconds` après activation, `charges` fois. */
  active: boolean;
  /** Multiplicateur de la puissance de fracture (1,25 = +25 %). */
  powerMultiplier: number;
  charges: number | null;
  durationSeconds: number | null;
  modifiers: FractureModifiers;
}

export interface FractureGadget {
  key: string;
  name: string;
  manufacturer: string | null;
  imageUrl: string | null;
  modifiers: FractureModifiers;
}

/** Une tête équipée de ses modules ; un emplacement vide vaut `null`. */
export interface FitHead {
  laser: FractureLaser | null;
  modules: (FractureModule | null)[];
}

export interface Fit {
  heads: FitHead[];
  gadget: FractureGadget | null;
}

export interface Rock {
  /** Masse lue au scanner, en kg. */
  mass: number;
  /** Résistance lue au scanner, en pourcentage (0 à 100). */
  resistance: number;
}

/** Ce que le fit oppose au caillou dans un état donné (modules actifs éteints ou allumés). */
export interface FitState {
  power: number;
  /** Facteur appliqué à la résistance du caillou (0,7 = −30 %). */
  resistanceFactor: number;
  /** Facteur appliqué à l'instabilité (information, hors calcul de fracture). */
  instabilityFactor: number;
  /** Facteur appliqué à la taille de la fenêtre optimale (information, hors calcul de fracture). */
  windowFactor: number;
}

/** Un module actif à son emplacement : `headIndex` désigne la tête dans `fit.heads`, `slotIndex` son emplacement. */
export interface ModuleUse {
  headIndex: number;
  slotIndex: number;
  module: FractureModule;
}

/** État du fit avec certains modules actifs allumés (`on`), les autres restant éteints. */
export interface ActiveState extends FitState {
  on: ModuleUse[];
}

export interface FractureOutcome extends FitState {
  /** Résistance du caillou une fois le fit appliqué, de 0 à 1. */
  effectiveResistance: number;
  /** Masse la plus lourde que le fit charge à cette résistance, en kg. */
  maxMass: number;
  /** Puissance qu'il faut pour ce caillou ; `Infinity` si la résistance effective atteint 100 %. */
  requiredPower: number;
  /** Part de la puissance disponible que ce caillou demande (0,72 = 72 %) ; `Infinity` sans puissance. */
  usage: number;
  breakable: boolean;
}

export type FractureStatus = 'no-fit' | 'breakable' | 'breakable-active' | 'not-breakable';

export interface FractureAssessment {
  status: FractureStatus;
  /** Modules passifs seuls. */
  passive: FractureOutcome;
  /** Meilleure combinaison de modules actifs pour ce caillou : celle qui charge la masse la plus lourde. */
  boosted: FractureOutcome;
  /** L'état qui porte le verdict : passif si cela suffit, sinon la meilleure combinaison de modules actifs. */
  decisive: FractureOutcome;
  /** Le fit contient au moins un module actif. */
  hasActiveModules: boolean;
  /** Modules actifs à allumer quand le verdict en dépend. */
  toActivate: ModuleUse[];
  /** Modules actifs à laisser éteints dans ce cas : allumés, ils feraient perdre plus qu'ils n'apportent. */
  toKeepOff: ModuleUse[];
  /** Marge faible : le caillou se charge, mais lentement. */
  tight: boolean;
}

const factor = (percent: number | null | undefined): number =>
  typeof percent === 'number' && Number.isFinite(percent) ? Math.max(0, 1 + percent / 100) : 1;

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Têtes réellement équipées d'un laser ; les autres ne comptent pas. */
export function equippedHeads(fit: Fit): FitHead[] {
  return fit.heads.filter(head => head.laser !== null);
}

/** Modules d'une tête pris en compte : tous, ou seulement les passifs. */
function countedModules(head: FitHead, withActiveModules: boolean): FractureModule[] {
  return head.modules.filter((module): module is FractureModule => module !== null && (withActiveModules || !module.active));
}

export function fitState(fit: Fit, withActiveModules: boolean): FitState {
  let power = 0;
  let resistanceFactor = 1;
  let instabilityFactor = 1;
  let windowFactor = 1;
  const apply = (modifiers: FractureModifiers) => {
    resistanceFactor *= factor(modifiers.resistance);
    instabilityFactor *= factor(modifiers.laser_instability);
    windowFactor *= factor(modifiers.optimal_charge_window_size);
  };
  for (const head of equippedHeads(fit)) {
    const modules = countedModules(head, withActiveModules);
    power += modules.reduce((value, module) => value * module.powerMultiplier, head.laser!.power);
    apply(head.laser!.modifiers);
    modules.forEach(module => apply(module.modifiers));
  }
  if (fit.gadget) apply(fit.gadget.modifiers);
  return { power, resistanceFactor, instabilityFactor, windowFactor };
}

interface Combination { power: number; factor: number; on: ModuleUse[]; }

/**
 * Ne garde que les combinaisons qu'aucune autre ne bat à la fois en puissance et en résistance.
 * À égalité, celle qui allume le moins de modules reste.
 */
function bestCombinations(combinations: Combination[]): Combination[] {
  const sorted = [...combinations].sort((a, b) => b.power - a.power || a.factor - b.factor || a.on.length - b.on.length);
  const kept: Combination[] = [];
  let lowestFactor = Infinity;
  for (const combination of sorted) {
    if (combination.factor < lowestFactor - 1e-12) {
      kept.push(combination);
      lowestFactor = combination.factor;
    }
  }
  return kept;
}

/**
 * États que le fit atteint en allumant une partie de ses modules actifs, réduits à ceux qui peuvent être
 * les meilleurs pour un caillou : plus de puissance, ou moins de résistance, qu'aucun autre.
 * Une combinaison battue sur une tête l'est aussi dans le fit entier, d'où le tri tête par tête.
 */
export function activeStates(fit: Fit): ActiveState[] {
  const base = fitState(fit, false);
  let combinations: Combination[] = [{ power: 0, factor: 1, on: [] }];
  fit.heads.forEach((head, headIndex) => {
    if (!head.laser) return;
    const passivePower = countedModules(head, false).reduce((value, module) => value * module.powerMultiplier, head.laser.power);
    let options: Combination[] = [{ power: passivePower, factor: 1, on: [] }];
    head.modules.forEach((module, slotIndex) => {
      if (!module?.active) return;
      options = bestCombinations(options.flatMap(option => [option, {
        power: option.power * module.powerMultiplier,
        factor: option.factor * factor(module.modifiers.resistance),
        on: [...option.on, { headIndex, slotIndex, module }]
      }]));
    });
    combinations = bestCombinations(combinations.flatMap(combination => options.map(option => ({
      power: combination.power + option.power,
      factor: combination.factor * option.factor,
      on: [...combination.on, ...option.on]
    }))));
  });
  return combinations.map(combination => ({
    power: combination.power,
    resistanceFactor: base.resistanceFactor * combination.factor,
    instabilityFactor: combination.on.reduce((value, use) => value * factor(use.module.modifiers.laser_instability), base.instabilityFactor),
    windowFactor: combination.on.reduce((value, use) => value * factor(use.module.modifiers.optimal_charge_window_size), base.windowFactor),
    on: combination.on
  }));
}

/** Masse la plus lourde chargée à cette résistance de caillou (en %), toutes combinaisons de modules actifs confondues. */
export function bestMass(rockResistancePercent: number, states: FitState[]): number {
  return states.reduce((best, state) =>
    Math.max(best, maxBreakableMass(state.power, effectiveResistance(rockResistancePercent, state.resistanceFactor))), 0);
}

/** La combinaison qui charge la masse la plus lourde à cette résistance ; à égalité, celle qui allume le moins de modules. */
export function bestState(rockResistancePercent: number, states: ActiveState[]): ActiveState {
  const mass = (state: ActiveState) => maxBreakableMass(state.power, effectiveResistance(rockResistancePercent, state.resistanceFactor));
  return states.reduce((best, state) => {
    const gain = mass(state) - mass(best);
    return gain > 1e-9 || (Math.abs(gain) <= 1e-9 && state.on.length < best.on.length) ? state : best;
  });
}

/** Résistance du caillou (en %) une fois le fit appliqué, de 0 à 1. */
export function effectiveResistance(rockResistancePercent: number, resistanceFactor: number): number {
  return clamp01((rockResistancePercent / 100) * resistanceFactor);
}

/** Masse la plus lourde chargée par `power` face à une résistance effective (0 à 1). */
export function maxBreakableMass(power: number, resistance: number): number {
  return Math.max(0, (1 - clamp01(resistance)) * power / SHIP_DECAY_PER_MASS);
}

/** Puissance qu'il faut pour charger `mass` face à une résistance effective (0 à 1). */
export function requiredPower(mass: number, resistance: number): number {
  const open = 1 - clamp01(resistance);
  return open <= 0 ? Infinity : (mass * SHIP_DECAY_PER_MASS) / open;
}

export function outcome(rock: Rock, state: FitState): FractureOutcome {
  const resistance = effectiveResistance(rock.resistance, state.resistanceFactor);
  const maxMass = maxBreakableMass(state.power, resistance);
  const needed = requiredPower(rock.mass, resistance);
  const usage = state.power > 0 ? needed / state.power : Infinity;
  return { ...state, effectiveResistance: resistance, maxMass, requiredPower: needed, usage, breakable: state.power > 0 && rock.mass < maxMass };
}

export function assess(rock: Rock, fit: Fit): FractureAssessment {
  const passive = outcome(rock, fitState(fit, false));
  const best = bestState(rock.resistance, activeStates(fit));
  const boosted = outcome(rock, best);
  const activeModules: ModuleUse[] = fit.heads.flatMap((head, headIndex) => head.laser === null ? [] : head.modules.flatMap(
    (module, slotIndex) => (module?.active ? [{ headIndex, slotIndex, module }] : [])));
  const isOn = (use: ModuleUse) => best.on.some(on => on.headIndex === use.headIndex && on.slotIndex === use.slotIndex);
  // Un module actif sans effet sur la puissance ni la résistance n'entre pas dans la consigne.
  const matters = (use: ModuleUse) => use.module.powerMultiplier !== 1 || factor(use.module.modifiers.resistance) !== 1;
  const status: FractureStatus = equippedHeads(fit).length === 0 ? 'no-fit'
    : passive.breakable ? 'breakable'
    : boosted.breakable ? 'breakable-active'
    : 'not-breakable';
  const decisive = status === 'breakable' || status === 'no-fit' ? passive : boosted;
  return {
    status, passive, boosted, decisive,
    hasActiveModules: activeModules.length > 0,
    toActivate: status === 'breakable-active' ? best.on : [],
    toKeepOff: status === 'breakable-active' ? activeModules.filter(use => !isOn(use) && matters(use)) : [],
    tight: decisive.breakable && decisive.usage > TIGHT_MARGIN_USAGE
  };
}

/** Résistance de caillou la plus haute (en %, plafonnée à 100) que l'état charge à cette masse ; `null` si aucune. */
export function maxResistanceAt(mass: number, state: FitState): number | null {
  if (state.power <= 0) return null;
  const effective = 1 - (mass * SHIP_DECAY_PER_MASS) / state.power;
  if (effective <= 0) return null;
  return state.resistanceFactor <= 0 ? 100 : Math.min(100, (effective / state.resistanceFactor) * 100);
}

/** Résistance de caillou la plus haute (en %) chargée à cette masse, toutes combinaisons de modules actifs confondues. */
export function maxResistanceAmong(mass: number, states: FitState[]): number | null {
  return states.reduce<number | null>((best, state) => {
    const limit = maxResistanceAt(mass, state);
    return limit !== null && (best === null || limit > best) ? limit : best;
  }, null);
}

/** Gadgets qui, posés sur le caillou à la place de l'actuel, le rendent cassable par ce fit. */
export function gadgetsThatBreak(rock: Rock, fit: Fit, gadgets: FractureGadget[]): { gadget: FractureGadget; needsActiveModules: boolean }[] {
  return gadgets
    .filter(gadget => gadget.key !== fit.gadget?.key)
    .map(gadget => ({ gadget, status: assess(rock, { ...fit, gadget }).status }))
    .filter(entry => entry.status === 'breakable' || entry.status === 'breakable-active')
    .map(entry => ({ gadget: entry.gadget, needsActiveModules: entry.status === 'breakable-active' }));
}
