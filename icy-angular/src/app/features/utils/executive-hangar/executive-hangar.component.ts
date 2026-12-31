import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, inject, OnDestroy, OnInit, PLATFORM_ID, ChangeDetectionStrategy, DestroyRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { UserService } from '../../../core/services/user/user.service';
import { ExecutiveHangarApiService } from '../../../core/services/utils/executive-hangar-api.service';
import { ExecutiveHangarConfig } from '../../../model/executive-hangar.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ExecutiveHangarShipsComponent } from './executive-hangar-ships.component';
import { utilityRouteFor } from '../utility-route-context';

type HangarStatus = 'ONLINE' | 'OFFLINE';
type CircleColor = 'green' | 'red' | 'empty';

type Threshold = {
  min: number;
  max: number;
  colors: CircleColor[];
};

type ScheduleRow = {
  status: 'En ligne' | 'Hors ligne';
  statusClass: 'status-online' | 'status-offline';
  time: Date;
};

/** Barre du cycle en cours : de la dernière fermeture à la prochaine, l'ouverture entre les deux. */
type CycleBar = {
  /** Part du cycle déjà écoulée, en pourcentage. */
  progress: number;
  /** Remplissage de chacune des deux zones, en pourcentage de la zone. */
  offlineFill: number;
  onlineFill: number;
  /** Part hors ligne du cycle, en pourcentage : position de l'ouverture sur la barre. */
  offlineShare: number;
  startsAt: Date;
  opensAt: Date;
  closesAt: Date;
  /** Changements de voyant, en pourcentage de la barre. */
  ticks: number[];
};

const DEFAULT_OPEN_DURATION_MS = 3900338;
const DEFAULT_CLOSE_DURATION_MS = 7200623;
/** Voyants en ligne : un vert s'éteint toutes les 12 min d'un cycle prévu à 65 min, tous éteints les 5 dernières. */
const ONLINE_STEPS: { until: number; colors: CircleColor[] }[] = [
  { until: 12 / 65, colors: ['green', 'green', 'green', 'green', 'green'] },
  { until: 24 / 65, colors: ['green', 'green', 'green', 'green', 'empty'] },
  { until: 36 / 65, colors: ['green', 'green', 'green', 'empty', 'empty'] },
  { until: 48 / 65, colors: ['green', 'green', 'empty', 'empty', 'empty'] },
  { until: 60 / 65, colors: ['green', 'empty', 'empty', 'empty', 'empty'] },
  { until: 1, colors: ['empty', 'empty', 'empty', 'empty', 'empty'] }
];
/** Voyants hors ligne : un rouge passe au vert à chaque cinquième de la recharge. */
const OFFLINE_STEPS: { until: number; colors: CircleColor[] }[] = [
  { until: 1 / 5, colors: ['red', 'red', 'red', 'red', 'red'] },
  { until: 2 / 5, colors: ['green', 'red', 'red', 'red', 'red'] },
  { until: 3 / 5, colors: ['green', 'green', 'red', 'red', 'red'] },
  { until: 4 / 5, colors: ['green', 'green', 'green', 'red', 'red'] },
  { until: 1, colors: ['green', 'green', 'green', 'green', 'red'] }
];

@Component({
  standalone: true,
  selector: 'app-executive-hangar',
  imports: [CommonModule, FormsModule, RouterLink, ExecutiveHangarShipsComponent],
  templateUrl: './executive-hangar.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './executive-hangar.component.css'
})
export class ExecutiveHangarComponent implements OnInit, OnDestroy {
  private readonly defaultInitialOpenIso = '2026-02-01T17:09:54.775-05:00';
  private readonly platformId = inject(PLATFORM_ID);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  selectedTab: 'status' | 'ships' = 'status';
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  openDuration = DEFAULT_OPEN_DURATION_MS;
  closeDuration = DEFAULT_CLOSE_DURATION_MS;
  cycleDuration = this.openDuration + this.closeDuration;
  // From backend: this is the next time the hangar goes ONLINE (anchor for all cycles).
  nextOnlineAt = new Date(this.defaultInitialOpenIso);

  status: HangarStatus = 'OFFLINE';
  countdown = '00:00';
  nextChangeAt: Date = new Date();
  circles: CircleColor[] = ['empty', 'empty', 'empty', 'empty', 'empty'];
  cycleBar: CycleBar | null = null;
  now = new Date();
  scheduleRows: ScheduleRow[] = [];
  /** Version du jeu pour laquelle la source a réglé son minuteur ; vide après un réglage manuel. */
  gameVersion: string | null = null;
  sourceUpdatedOn: string | null = null;
  sourceUrl: string | null = null;
  syncing = false;
  canManageTiming = false;
  showTimingModal = false;
  timingInput = '';
  timingError = '';
  configError = '';

  private tickTimer: ReturnType<typeof setInterval> | null = null;

  private thresholds: Threshold[] = this.buildThresholds();

  constructor(
    private userService: UserService,
    private executiveHangarApiService: ExecutiveHangarApiService,
    private authService: AuthService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.selectedTab = params.get('view') === 'ships' ? 'ships' : 'status';
    });
    this.loadPermissions();
    this.loadConfigAndStart();
  }

  ngOnDestroy(): void {
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
  }

  setTab(tab: 'status' | 'ships'): void {
    this.selectedTab = tab;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { view: tab === 'ships' ? tab : null }, queryParamsHandling: 'merge' });
  }

  get isOnline(): boolean {
    return this.status === 'ONLINE';
  }

  get statusLabelFr(): string {
    return this.isOnline ? 'EN LIGNE' : 'HORS LIGNE';
  }

  get nextChangeLabel(): string {
    return this.isOnline ? 'Fermeture dans' : 'Ouverture dans';
  }

  /** Nom d'hôte du site source, pour le lien de crédit. */
  get sourceHost(): string | null {
    if (!this.sourceUrl) return null;
    try {
      return new URL(this.sourceUrl).host;
    } catch {
      return null;
    }
  }

  /** « 1 h 23 min », recalculé à chaque seconde avec l'horloge de la page. */
  relativeDelay(time: Date): string {
    const minutes = Math.floor(Math.max(0, time.getTime() - this.now.getTime()) / 60000);
    if (minutes < 1) return '< 1 min';
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (!hours) return `${rest} min`;
    return rest ? `${hours} h ${rest.toString().padStart(2, '0')} min` : `${hours} h`;
  }

  get isAuthenticated(): boolean {
    return this.authService.hasToken();
  }

  get backToMenuLink(): string {
    return utilityRouteFor(this.router.url);
  }

  get mapsLink(): string {
    return utilityRouteFor(this.router.url, 'executive-hangar-maps');
  }

  get playersLink(): string {
    return utilityRouteFor(this.router.url, 'executive-hangar-players');
  }

  openTimingModal(): void {
    if (!this.canManageTiming) return;
    const nextOnlineAt = this.computeNextOnlineAt(new Date());
    this.timingInput = this.toDateTimeLocal(nextOnlineAt);
    this.timingError = '';
    this.showTimingModal = true;
  }

  closeTimingModal(): void {
    this.showTimingModal = false;
    this.timingError = '';
  }

  saveNextOnlineTiming(): void {
    if (!this.canManageTiming) return;

    const target = this.parseDateTimeLocal(this.timingInput);
    if (!target) {
      this.timingError = 'Date/heure invalide.';
      return;
    }

    const now = new Date();
    if (target.getTime() <= now.getTime()) {
      this.timingError = 'La date doit être dans le futur.';
      return;
    }

    this.executiveHangarApiService.setNextOnline(target.toISOString()).subscribe({
      next: (response) => {
        if (response?.data?.initialOpenTime) {
          this.applyConfig(response.data);
          this.refreshState();
          this.scheduleRows = this.buildScheduleRows();
        }
        this.closeTimingModal();
      },
      error: () => {
        this.timingError = 'Impossible de sauvegarder le prochain cycle.';
      }
    });
  }

  syncFromSource(): void {
    if (!this.canManageTiming || this.syncing) return;
    this.syncing = true;
    this.timingError = '';
    this.executiveHangarApiService.syncFromSource().subscribe({
      next: (response) => {
        this.syncing = false;
        if (!response?.data?.initialOpenTime) {
          this.timingError = 'Synchronisation impossible.';
          return;
        }
        this.applyConfig(response.data);
        this.refreshState();
        this.scheduleRows = this.buildScheduleRows();
        this.closeTimingModal();
      },
      error: () => {
        this.syncing = false;
        this.timingError = 'Synchronisation impossible.';
      }
    });
  }

  private onTick(): void {
    const previousStatus = this.status;
    this.refreshState();
    if (previousStatus !== this.status) {
      this.scheduleRows = this.buildScheduleRows();
    }
  }

  private loadPermissions(): void {
    if (!this.authService.hasToken()) {
      this.canManageTiming = false;
      return;
    }

    this.userService.getMyProfile().subscribe({
      next: (response) => {
        const roles = (response?.data?.roles ?? []).map((role) => (role ?? '').toUpperCase());
        this.canManageTiming = roles.includes('ADMIN') || roles.includes('OFFICIER');
      },
      error: () => {
        this.canManageTiming = false;
      }
    });
  }

  private loadConfigAndStart(): void {
    if (!this.isBrowser) {
      this.nextOnlineAt = new Date(this.defaultInitialOpenIso);
      this.refreshState();
      this.scheduleRows = this.buildScheduleRows();
      return;
    }

    this.executiveHangarApiService.getConfig().subscribe({
      next: (response) => {
        this.applyConfig(response?.data ?? null);
        this.bootstrapTicker();
      },
      error: () => {
        this.configError = 'Configuration backend indisponible, fallback local actif.';
        this.nextOnlineAt = new Date(this.defaultInitialOpenIso);
        this.bootstrapTicker();
      }
    });
  }

  /** Ancre, durées et version du jeu reçues du serveur ; une valeur absente garde le réglage par défaut. */
  private applyConfig(config: ExecutiveHangarConfig | null): void {
    const anchor = new Date(config?.initialOpenTime ?? this.defaultInitialOpenIso);
    this.nextOnlineAt = Number.isNaN(anchor.getTime()) ? new Date(this.defaultInitialOpenIso) : anchor;
    const open = Number(config?.openDurationMs);
    const close = Number(config?.closeDurationMs);
    this.openDuration = open > 0 ? open : DEFAULT_OPEN_DURATION_MS;
    this.closeDuration = close > 0 ? close : DEFAULT_CLOSE_DURATION_MS;
    this.cycleDuration = this.openDuration + this.closeDuration;
    this.thresholds = this.buildThresholds();
    this.gameVersion = config?.gameVersion || null;
    this.sourceUpdatedOn = config?.sourceUpdatedOn || null;
    this.sourceUrl = config?.sourceUrl || null;
  }

  private buildThresholds(): Threshold[] {
    const online = ONLINE_STEPS.map((step, index, steps) => ({
      min: (index === 0 ? 0 : steps[index - 1].until) * this.openDuration,
      max: step.until * this.openDuration,
      colors: step.colors
    }));
    const offline = OFFLINE_STEPS.map((step, index, steps) => ({
      min: this.openDuration + (index === 0 ? 0 : steps[index - 1].until) * this.closeDuration,
      max: this.openDuration + step.until * this.closeDuration,
      colors: step.colors
    }));
    return [...online, ...offline];
  }

  /** La barre commence à la dernière fermeture : recharge hors ligne, puis ouverture jusqu'à la fermeture suivante. */
  private buildCycleBar(now: Date, timeInCycle: number): CycleBar {
    const elapsed = timeInCycle >= this.openDuration ? timeInCycle - this.openDuration : timeInCycle + this.closeDuration;
    const startsAt = now.getTime() - elapsed;
    const share = (duration: number) => (duration / this.cycleDuration) * 100;
    return {
      progress: share(elapsed),
      offlineFill: Math.min(100, (elapsed / this.closeDuration) * 100),
      onlineFill: Math.max(0, ((elapsed - this.closeDuration) / this.openDuration) * 100),
      offlineShare: share(this.closeDuration),
      startsAt: new Date(startsAt),
      opensAt: new Date(startsAt + this.closeDuration),
      closesAt: new Date(startsAt + this.cycleDuration),
      ticks: [
        ...OFFLINE_STEPS.slice(0, -1).map((step) => share(step.until * this.closeDuration)),
        ...ONLINE_STEPS.slice(0, -1).map((step) => share(this.closeDuration + step.until * this.openDuration))
      ]
    };
  }

  private bootstrapTicker(): void {
    this.refreshState();
    this.scheduleRows = this.buildScheduleRows();
    if (this.isBrowser) {
      this.tickTimer = setInterval(() => this.onTick(), 1000);
    }
  }

  private refreshState(): void {
    const now = new Date();
    const current = this.getCurrentState(now);

    this.now = now;
    this.status = current.status;
    this.nextChangeAt = current.nextChangeAt;
    this.countdown = this.formatCountdown(Math.max(0, this.nextChangeAt.getTime() - now.getTime()));
    this.circles = this.getCircleColors(current.timeInCycle);
    this.cycleBar = this.buildCycleBar(now, current.timeInCycle);
  }

  private getCurrentState(currentTime: Date): {
    status: HangarStatus;
    nextChangeAt: Date;
    timeInCycle: number;
  } {
    const elapsed = currentTime.getTime() - this.nextOnlineAt.getTime();
    const timeInCycle = this.toPositiveModulo(elapsed, this.cycleDuration);

    if (timeInCycle < this.openDuration) {
      return {
        status: 'ONLINE',
        nextChangeAt: new Date(currentTime.getTime() + (this.openDuration - timeInCycle)),
        timeInCycle
      };
    }

    const closeProgress = timeInCycle - this.openDuration;
    return {
      status: 'OFFLINE',
      nextChangeAt: new Date(currentTime.getTime() + (this.closeDuration - closeProgress)),
      timeInCycle
    };
  }

  private getCircleColors(timeInCycle: number): CircleColor[] {
    const found = this.thresholds.find((threshold) => timeInCycle >= threshold.min && timeInCycle < threshold.max);
    return found?.colors ?? ['empty', 'empty', 'empty', 'empty', 'empty'];
  }

  private buildScheduleRows(): ScheduleRow[] {
    const now = new Date();
    const state = this.getCurrentState(now);
    const rows: ScheduleRow[] = [];

    let eventTime = state.nextChangeAt.getTime();
    let nextStatus: HangarStatus = state.status === 'ONLINE' ? 'OFFLINE' : 'ONLINE';

    while (rows.length < 10) {
      rows.push({
        status: nextStatus === 'ONLINE' ? 'En ligne' : 'Hors ligne',
        statusClass: nextStatus === 'ONLINE' ? 'status-online' : 'status-offline',
        time: new Date(eventTime)
      });

      eventTime += nextStatus === 'ONLINE' ? this.openDuration : this.closeDuration;
      nextStatus = nextStatus === 'ONLINE' ? 'OFFLINE' : 'ONLINE';
    }

    return rows;
  }

  private computeNextOnlineAt(now: Date): Date {
    if (now.getTime() < this.nextOnlineAt.getTime()) {
      return this.nextOnlineAt;
    }
    const elapsed = now.getTime() - this.nextOnlineAt.getTime();
    const cyclesCompleted = Math.floor(elapsed / this.cycleDuration);
    return new Date(this.nextOnlineAt.getTime() + (cyclesCompleted + 1) * this.cycleDuration);
  }

  private toDateTimeLocal(date: Date): string {
    const pad = (value: number) => value.toString().padStart(2, '0');
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    const seconds = pad(date.getSeconds());
    return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
  }

  private parseDateTimeLocal(value: string): Date | null {
    if (!value) return null;
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  private toPositiveModulo(value: number, modulo: number): number {
    return ((value % modulo) + modulo) % modulo;
  }

  private formatCountdown(milliseconds: number): string {
    const totalSeconds = Math.floor(milliseconds / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const tail = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    return hours ? `${hours}:${tail}` : tail;
  }
}
