import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

/** kind : resource (minerai compté en SCU) ou item (objet compté à l'unité). */
export interface CraftMaterialDto {
  id: string;
  name: string;
  kind: 'resource' | 'item';
  catalogEntryId?: number;
  imageUrl?: string;
}

/** curve : tronçons [qualité min, qualité max, multiplicateur au début, multiplicateur à la fin]. */
export interface CraftEffectDto {
  key: string;
  label: string;
  better: 'higher' | 'lower' | 'neutral';
  curve: number[][];
}

export interface CraftMissionDto {
  title: string;
  scope?: string;
  /** Donneur de la mission et systèmes où elle se trouve ; absents quand le jeu ne les précise pas. */
  giver?: string;
  systems?: string[];
}

/** material et effects sont des indices dans les listes du catalogue. */
export interface CraftSlotDto {
  name?: string;
  material: number;
  scu?: number;
  quantity?: number;
  minQuality: number;
  effects: number[];
  choiceKey?: string;
  choiceRequired?: number;
  selected?: boolean;
}

export interface CraftBlueprintDto {
  id: string;
  name: string;
  type?: string;
  subType?: string;
  grade?: string;
  manufacturer?: string;
  size?: string;
  imageUrl?: string;
  craftSeconds?: number;
  knownByDefault: boolean;
  slots: CraftSlotDto[];
  dismantle: Array<{ material: string; scu: number }>;
  sources: Array<{ mission: number; chance?: number }>;
}

export interface CraftCatalogDto {
  gameVersion?: string | null;
  updatedAt?: string | null;
  materials: CraftMaterialDto[];
  effects: CraftEffectDto[];
  missions: CraftMissionDto[];
  blueprints: CraftBlueprintDto[];
}

@Injectable({ providedIn: 'root' })
export class CraftService {
  constructor(private readonly http: HttpClient) {}

  getBlueprints(): Observable<{ data: CraftCatalogDto }> {
    return this.http.get<{ data: CraftCatalogDto }>('/api/front/craft/blueprints');
  }
}
