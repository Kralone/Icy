import { FitState, bestMass, maxBreakableMass } from './fracture';

/** Repère du tracé : le SVG s'étire, les traits gardent leur épaisseur (vector-effect). */
export const CHART_WIDTH = 1000;
export const CHART_HEIGHT = 400;

export interface ChartPoint { x: number; y: number; }

export interface LimitCurve {
  /** Masse max à 0 % de résistance. */
  topMass: number;
  /** Résistance du caillou (en %) où la masse max tombe à zéro, plafonnée à 100. */
  endResistance: number;
  line: string;
  /** Surface sous la limite : tout ce que l'état charge. */
  area: string;
}

export interface FractureChart {
  /** Haut de l'axe des masses, en kg (valeur ronde). */
  massMax: number;
  massTicks: { y: number; value: number }[];
  resistanceTicks: { x: number; value: number }[];
  passive: LimitCurve | null;
  /** Limite avec la meilleure combinaison de modules actifs à chaque résistance, seulement si elle diffère de la limite passive. */
  boosted: LimitCurve | null;
  rock: (ChartPoint & { clipped: boolean }) | null;
}

export interface ChartInput {
  passive: FitState;
  /** États atteints en allumant des modules actifs ; la limite tracée est la meilleure masse à chaque résistance. */
  boosted: FitState[];
  /** Caillou à situer ; `null` tant que la saisie est incomplète. */
  rock: { mass: number; resistance: number } | null;
}

const x = (resistance: number) => (resistance / 100) * CHART_WIDTH;

/** Résistances où la limite est mesurée : chaque pour-cent, de quoi suivre le changement de meilleure combinaison. */
const SAMPLES = Array.from({ length: 101 }, (_, index) => index);

/**
 * Abaque masse / résistance : la limite de fracture d'un état est une droite, de 5 × puissance à zéro.
 * Avec des modules actifs, la limite suit la meilleure combinaison à chaque résistance : une ligne brisée.
 */
export function fractureChart(input: ChartInput): FractureChart | null {
  const passiveTop = maxBreakableMass(input.passive.power, 0);
  const boostedTop = bestMass(0, input.boosted);
  if (passiveTop <= 0 && boostedTop <= 0) return null;
  const differs = SAMPLES.some(resistance => Math.abs(bestMass(resistance, input.boosted) - bestMass(resistance, [input.passive])) > 1e-6);
  const massMax = niceCeiling(Math.max(passiveTop, boostedTop, input.rock ? input.rock.mass * 1.08 : 0));
  const y = (mass: number) => CHART_HEIGHT * (1 - Math.min(mass, massMax) / massMax);

  const curve = (states: FitState[]): LimitCurve | null => {
    const topMass = bestMass(0, states);
    if (topMass <= 0) return null;
    // La limite s'arrête là où plus aucun état ne charge : résistance effective de 100 %.
    const endResistance = states.filter(state => state.power > 0)
      .reduce((end, state) => Math.max(end, state.resistanceFactor > 0 ? Math.min(100, 100 / state.resistanceFactor) : 100), 0);
    const resistances = [...SAMPLES.filter(resistance => resistance < endResistance), endResistance];
    const points = straightened(resistances.map(resistance => ({ x: x(resistance), y: y(bestMass(resistance, states)) })));
    const end = points[points.length - 1];
    const line = points.map((point, index) => `${index ? 'L' : 'M'}${round(point.x)},${round(point.y)}`).join(' ');
    const area = `${line} L${round(end.x)},${CHART_HEIGHT} L0,${CHART_HEIGHT} Z`;
    return { topMass, endResistance, line, area };
  };

  return {
    massMax,
    massTicks: [0, 0.25, 0.5, 0.75, 1].map(ratio => ({ value: massMax * ratio, y: y(massMax * ratio) })),
    resistanceTicks: [0, 20, 40, 60, 80, 100].map(value => ({ value, x: x(value) })),
    passive: curve([input.passive]),
    boosted: differs ? curve(input.boosted) : null,
    rock: input.rock
      ? { x: x(Math.min(100, Math.max(0, input.rock.resistance))), y: y(input.rock.mass), clipped: input.rock.mass > massMax }
      : null
  };
}

/** Retire les points alignés avec leurs voisins : une droite ne garde que ses deux bouts. */
function straightened(points: ChartPoint[]): ChartPoint[] {
  return points.filter((point, index) => {
    if (index === 0 || index === points.length - 1) return true;
    const before = points[index - 1];
    const after = points[index + 1];
    const cross = (point.x - before.x) * (after.y - before.y) - (point.y - before.y) * (after.x - before.x);
    return Math.abs(cross) > 1e-6;
  });
}

/** Masse max aux résistances repères, passifs seuls puis avec la meilleure combinaison de modules actifs : tableau et lecture au pointeur. */
export function limitsAt(resistance: number, passive: FitState, boosted: FitState[]): { passive: number; boosted: number } {
  return { passive: bestMass(resistance, [passive]), boosted: bestMass(resistance, boosted) };
}

/** Arrondit vers le haut à une valeur dont le quart reste lisible (1, 1,2, 1,6, 2, 2,5, 3,2, 4, 5, 6 ou 8 × 10ⁿ), sans laisser l'axe à moitié vide. */
export function niceCeiling(value: number): number {
  if (!(value > 0)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.2, 1.6, 2, 2.5, 3.2, 4, 5, 6, 8, 10].find(candidate => candidate * magnitude >= value - 1e-9) ?? 10;
  return step * magnitude;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}
