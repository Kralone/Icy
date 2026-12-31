export interface ExecutiveHangarConfig {
  initialOpenTime: string;
  updatedAt?: string;
  updatedByUserId?: string;
  openDurationMs?: number;
  closeDurationMs?: number;
  /** Renseignés tant que le minuteur est celui du site source. */
  gameVersion?: string | null;
  serverVersion?: string | null;
  sourceUpdatedOn?: string | null;
  sourceUrl?: string | null;
  syncedAt?: string | null;
}

/** Dernière lecture du site source. `applied` : le minuteur en place est encore ce réglage. */
export interface ExecutiveHangarSourceStatus {
  sourceUrl: string;
  syncedAt: string | null;
  gameVersion: string | null;
  serverVersion: string | null;
  sourceUpdatedOn: string | null;
  initialOpenTime: string | null;
  openDurationMs: number | null;
  closeDurationMs: number | null;
  applied: boolean;
}

export interface ExecutiveHangarPlayerStatus {
  userId: string;
  hasExecShip: boolean;
  updatedAt?: string;
  updatedByUserId?: string;
}
