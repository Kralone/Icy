import { SessionActivity, SessionPhase, sessionsPath } from '../../../core/services/mining/mining-session.service';

/**
 * Textes et images propres à chaque activité de fiche (docs/mining-v3/SPEC.md, docs/salvage/SPEC.md).
 * La fiche, ses étapes et son partage sont les mêmes ; seuls la collecte et les mots changent.
 */
export interface ActivityText {
  activity: SessionActivity;
  /** « Fiches de minage » : titre de la liste et lien retour. */
  listTitle: string;
  /** « Session de minage » : pastille du bandeau. */
  sessionLabel: string;
  /** « Nouvelle fiche de minage ». */
  newSheet: string;
  heroImage: string;
  /** Nom d'une marchandise : « minerai », « matériau ». */
  goods: string;
  goodsPlural: string;
  path: string;
}

export const ACTIVITY_TEXTS: Record<SessionActivity, ActivityText> = {
  MINING: {
    activity: 'MINING',
    listTitle: 'Fiches de minage',
    sessionLabel: 'Session de minage',
    newSheet: 'Nouvelle fiche de minage',
    heroImage: '/assets/images/home/activities/mining.jpg',
    goods: 'minerai',
    goodsPlural: 'minerais',
    path: sessionsPath('MINING')
  },
  SALVAGE: {
    activity: 'SALVAGE',
    listTitle: 'Fiches de salvage',
    sessionLabel: 'Session de salvage',
    newSheet: 'Nouvelle fiche de salvage',
    heroImage: '/assets/images/tools/salvage-sheet.jpg',
    goods: 'matériau',
    goodsPlural: 'matériaux',
    path: sessionsPath('SALVAGE')
  }
};

export function activityText(activity: SessionActivity | null | undefined): ActivityText {
  return ACTIVITY_TEXTS[activity === 'SALVAGE' ? 'SALVAGE' : 'MINING'];
}

/** Libellé court de chaque étape, pour les cartes de la liste. */
export const PHASE_LABELS: Record<SessionPhase, string> = {
  MINING: 'Minage',
  SALVAGING: 'Récupération',
  REFINING: 'Raffinage',
  HANDOVER: 'Remise du cargo',
  SELLING: 'Vente',
  PAYMENTS: 'Versements',
  DONE: 'Terminée'
};

/**
 * Seul le matériau de construction raffiné (Construction Materials, CMAT) sort d'une raffinerie au salvage
 * (même règle que le serveur, MiningMarketService.isRefinedSalvage).
 */
export function isRefinedSalvage(name: string): boolean {
  return name.toLowerCase().includes('construction material');
}
