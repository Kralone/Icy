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

/** Liste de fabrication enregistrée sur le compte du membre. */
export interface CraftAccountListDto {
  /** Faux tant que le membre n'a rien enregistré : la liste du navigateur peut alors être reprise. */
  saved: boolean;
  /** Avance à chaque écriture. */
  version: number;
  entries: Array<{ id: string; count: number }>;
  /** Pièces retenues d'un plan à pièces au choix, quand elles diffèrent du choix par défaut du jeu. */
  choices: Record<string, boolean[]>;
  /** Matériau déjà réuni, et quantité couverte au moment où il a été coché. */
  gathered: Record<string, number>;
  updatedAt?: string | null;
}

const LIST_URL = '/api/craft/list';

@Injectable({ providedIn: 'root' })
export class CraftService {
  constructor(private readonly http: HttpClient) {}

  getBlueprints(): Observable<{ data: CraftCatalogDto }> {
    return this.http.get<{ data: CraftCatalogDto }>('/api/front/craft/blueprints');
  }

  getList(): Observable<CraftAccountListDto> {
    return this.http.get<CraftAccountListDto>(LIST_URL);
  }

  /** Quantité d'un plan ; zéro le retire. */
  setListCount(planId: string, count: number): Observable<CraftAccountListDto> {
    return this.http.put<CraftAccountListDto>(`${LIST_URL}/entries/${encodeURIComponent(planId)}`, { count });
  }

  /** Pièces retenues d'un plan ; null revient au choix par défaut du jeu. */
  setListChoice(planId: string, included: boolean[] | null): Observable<CraftAccountListDto> {
    return this.http.put<CraftAccountListDto>(`${LIST_URL}/choices/${encodeURIComponent(planId)}`, { included });
  }

  clearList(): Observable<CraftAccountListDto> {
    return this.http.delete<CraftAccountListDto>(`${LIST_URL}/entries`);
  }

  /** Reprend la liste du navigateur ; sans effet si le compte en porte déjà une. */
  importList(entries: Array<{ id: string; count: number }>, choices: Record<string, boolean[]>): Observable<CraftAccountListDto> {
    return this.http.post<CraftAccountListDto>(`${LIST_URL}/import`, { entries, choices });
  }
}
