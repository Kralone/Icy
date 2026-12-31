import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { ApiResponse } from '../../../model/api-response.model';
import { ExecutiveHangarConfig, ExecutiveHangarPlayerStatus, ExecutiveHangarSourceStatus } from '../../../model/executive-hangar.model';

@Injectable({ providedIn: 'root' })
export class ExecutiveHangarApiService {
  private readonly baseUrl = '/api/utils/executive-hangar';

  constructor(private http: HttpClient) {}

  getConfig(): Observable<ApiResponse<ExecutiveHangarConfig>> {
    return this.http.get<ApiResponse<ExecutiveHangarConfig>>(`${this.baseUrl}/config`);
  }

  setNextOnline(nextOnlineAtIso: string): Observable<ApiResponse<ExecutiveHangarConfig>> {
    return this.http.post<ApiResponse<ExecutiveHangarConfig>>(`${this.baseUrl}/next-online`, {
      nextOnlineAt: nextOnlineAtIso,
    });
  }

  /** Recale le minuteur sur le site source (ancre, durées, version du jeu). */
  syncFromSource(): Observable<ApiResponse<ExecutiveHangarConfig>> {
    return this.http.post<ApiResponse<ExecutiveHangarConfig>>(`${this.baseUrl}/sync`, {});
  }

  /** Dernière lecture du site source, pour l'écran de synchronisation. */
  getSourceStatus(): Observable<ApiResponse<ExecutiveHangarSourceStatus>> {
    return this.http.get<ApiResponse<ExecutiveHangarSourceStatus>>(`${this.baseUrl}/source`);
  }

  getPlayerStatuses(): Observable<ApiResponse<ExecutiveHangarPlayerStatus[]>> {
    return this.http.get<ApiResponse<ExecutiveHangarPlayerStatus[]>>(`${this.baseUrl}/players`);
  }

  setPlayerStatus(userId: string, hasExecShip: boolean): Observable<ApiResponse<ExecutiveHangarPlayerStatus>> {
    return this.http.put<ApiResponse<ExecutiveHangarPlayerStatus>>(`${this.baseUrl}/players/${userId}`, {
      hasExecShip,
    });
  }
}
