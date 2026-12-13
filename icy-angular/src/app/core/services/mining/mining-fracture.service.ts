import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, shareReplay } from 'rxjs';
import { FitDraft, FractureCatalog } from '../../../features/front/guide/resources-guide/components/resources-fracture-panel/fracture-fit';

export interface SavedMiningFit {
  id: number;
  name: string;
  fit: FitDraft;
  updatedAt: string;
}

/** Calculateur de fracture : caractéristiques du catalogue (lecture publique) et fits enregistrés du membre connecté. */
@Injectable({ providedIn: 'root' })
export class MiningFractureService {
  private readonly http = inject(HttpClient);
  private catalog$?: Observable<FractureCatalog>;

  catalog(): Observable<FractureCatalog> {
    return this.catalog$ ??= this.http.get<FractureCatalog>('/api/front/resources/mining-fracture').pipe(shareReplay(1));
  }

  /** Oublie le catalogue gardé, pour relancer un chargement après une erreur. */
  resetCatalog(): void {
    this.catalog$ = undefined;
  }

  fits(): Observable<SavedMiningFit[]> {
    return this.http.get<SavedMiningFit[]>('/api/mining-fits');
  }

  /** Enregistre sous ce nom ; un fit du même nom est remplacé. */
  saveFit(name: string, fit: FitDraft): Observable<SavedMiningFit> {
    return this.http.put<SavedMiningFit>('/api/mining-fits', { name, fit });
  }

  deleteFit(id: number): Observable<void> {
    return this.http.delete<void>(`/api/mining-fits/${id}`);
  }
}
