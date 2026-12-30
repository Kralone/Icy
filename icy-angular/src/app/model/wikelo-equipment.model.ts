export interface WikeloEquipmentRecipeItem {
  name: string;
  /** Source quantity, including its unit where supplied. */
  quantity: string;
  /** Identifiant de l'objet dans l'API ; absent des récompenses et des échanges publiés avant son ajout. */
  uuid?: string;
  /** Visuel de la fiche catalogue de l'objet, quand elle en a un. */
  imageUrl?: string;
}

export interface WikeloEquipmentRecipe {
  id: string;
  name: string;
  /** Rang exigé pour accepter l'échange. */
  reputation: string | null;
  /** Réputation Wikelo rapportée par l'échange ; absente quand la source n'en annonce pas. */
  reputationGain?: number | null;
  sourceUrl: string;
  sourceVersion: string | null;
  ingredients: WikeloEquipmentRecipeItem[];
  rewards: WikeloEquipmentRecipeItem[];
}

export interface WikeloEquipment {
  id: number;
  name: string;
  family: 'FPS_WEAPON' | 'ARMOR' | 'ITEM';
  manufacturer: string | null;
  description: string | null;
  imageUrl: string | null;
  sourceUrl: string | null;
  recipes?: WikeloEquipmentRecipe[];
}
