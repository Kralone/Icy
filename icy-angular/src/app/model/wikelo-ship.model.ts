export interface WikeloShip {
  id: number;
  shipName: string;
  missionText: string | null;
  costText: string | null;
  reputationText: string | null;
  componentsText: string | null;
  rewardsText: string | null;
  rewardManufacturer: string | null;
  rewardImageUrl: string | null;
  sourceVersion: string;
  missionId: string;
  rewardUuid: string;
  sourceUrl: string;
  scrapedAt: string;
  updatedAt: string | null;
  /** Réputation Wikelo rapportée par l'échange ; absente quand la source n'en annonce pas. */
  reputationGain?: number;
  /** Coût détaillé du contrat. Absent tant que la recette n'est pas publiée pour la version de l'offre. */
  ingredients?: WikeloShipIngredient[];
  /** Équipement monté, lu dans la fiche catalogue de la variante. Absent si la fiche ne le donne pas. */
  equipment?: WikeloShipEquipmentItem[];
}

export interface WikeloShipIngredient {
  name: string;
  /** Quantité de la source, avec son unité quand elle en a une (« 12 », « 0.5 SCU »). */
  quantity: string;
  uuid?: string;
  imageUrl?: string;
  craft?: WikeloCraft;
}

/** Fabrication d'un ingrédient : chaque emplacement se remplit avec un seul de ses matériaux. */
export interface WikeloCraft {
  craftSeconds?: number;
  slots: WikeloCraftSlot[];
}

export interface WikeloCraftSlot {
  name: string;
  options: WikeloCraftMaterial[];
}

export interface WikeloCraftMaterial {
  name: string;
  quantity: string;
  kind?: 'resource' | 'item';
  uuid?: string;
  minQuality?: number;
  imageUrl?: string;
}

export interface WikeloShipEquipmentItem {
  name: string;
  quantity: number;
  category: 'COMPONENT' | 'WEAPON';
  type: string;
  uuid?: string;
  subType?: string;
  size?: number;
  grade?: string;
  itemClass?: string;
  manufacturer?: string;
  /** Famille d'arme de la source (« Ballistic Cannon »). */
  detail?: string;
  sourceUrl?: string;
  /** Valeurs brutes de la source, par clé stable. Une clé absente n'a pas de valeur connue. */
  stats?: Record<string, number>;
  imageUrl?: string;
}
