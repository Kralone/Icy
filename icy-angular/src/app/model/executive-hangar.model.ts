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

export interface ExecutiveHangarPlayerStatus {
  userId: string;
  hasExecShip: boolean;
  updatedAt?: string;
  updatedByUserId?: string;
}
