import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnDestroy, OnInit, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  CatalogConflict,
  CatalogConflictCandidate,
  CatalogMapScope,
  CatalogSyncRun,
  UexDatasetDetail,
  UexDatasetService,
  UexDatasetSummary
} from '../../../core/services/uex/uex-dataset.service';
import { HttpErrorResponse } from '@angular/common/http';
import { ExecutiveHangarApiService } from '../../../core/services/utils/executive-hangar-api.service';
import { ExecutiveHangarSourceStatus } from '../../../model/executive-hangar.model';

type DatasetCategory = 'UNIVERSE' | 'VEHICLES' | 'EQUIPMENT' | 'ECONOMY' | 'ORGANIZATIONS';

type DatasetPresentation = {
  title: string;
  category: DatasetCategory;
  description: string;
  imageUrl: string;
};

type PreviewRecord = Record<string, unknown>;

/** Le minuteur du Hangar exécutif n'est pas un jeu de données UEX : il a sa carte et son appel à part. */
const HANGAR_KEY = 'exec_hangar_timer';
const HANGAR_SCOPE = 'EXEC_HANGAR';
const HANGAR_TITLE = 'Hangar exécutif';
const HANGAR_IMAGE = 'https://media.starcitizen.tools/thumb/b/b8/Cutter_Approaching_Checkmate_Station.png/1200px-Cutter_Approaching_Checkmate_Station.png.webp';

type SyncScope = CatalogMapScope | typeof HANGAR_SCOPE;
type HangarState = 'SYNCED' | 'MANUAL' | 'PENDING';

const HANGAR_STATE_LABELS: Record<HangarState, string> = {
  SYNCED: 'Synchronisée',
  MANUAL: 'Réglage manuel',
  PENDING: 'À initialiser'
};

const CATEGORY_LABELS: Record<DatasetCategory, string> = {
  UNIVERSE: 'Univers',
  VEHICLES: 'Vaisseaux',
  EQUIPMENT: 'Équipement',
  ECONOMY: 'Économie',
  ORGANIZATIONS: 'Organisations'
};

const CATEGORY_IMAGES: Record<DatasetCategory, string> = {
  UNIVERSE: 'https://media.starcitizen.tools/e/e7/MicroTech-4.3.jpg',
  VEHICLES: 'https://media.starcitizen.tools/thumb/e/e2/SC_MultiShip_Roles.jpg/800px-SC_MultiShip_Roles.jpg.webp',
  EQUIPMENT: 'https://media.starcitizen.tools/6/6d/ItemBankRM.png',
  ECONOMY: 'https://media.starcitizen.tools/thumb/d/d3/Comm-Link-Orion_Mining.jpg/1200px-Comm-Link-Orion_Mining.jpg.webp',
  ORGANIZATIONS: 'https://media.starcitizen.tools/thumb/b/b8/Cutter_Approaching_Checkmate_Station.png/1200px-Cutter_Approaching_Checkmate_Station.png.webp'
};

const DATASET_PRESENTATIONS: Record<string, Omit<DatasetPresentation, 'imageUrl'>> = {
  categories: { title: 'Catégories d\'objets', category: 'EQUIPMENT', description: 'Familles utilisées pour classer les objets.' },
  categories_attributes: { title: 'Attributs des catégories', category: 'EQUIPMENT', description: 'Caractéristiques disponibles par famille d\'objets.' },
  cities: { title: 'Villes', category: 'UNIVERSE', description: 'Villes et zones urbaines visitables.' },
  commodities: { title: 'Marchandises', category: 'ECONOMY', description: 'Ressources et marchandises négociables.' },
  commodities_prices: { title: 'Prix des marchandises', category: 'ECONOMY', description: 'Cours d\'achat et de vente par terminal.' },
  companies: { title: 'Entreprises', category: 'ORGANIZATIONS', description: 'Fabricants, marques et organisations.' },
  items_prices: { title: 'Prix des équipements', category: 'ECONOMY', description: 'Points de vente et tarifs des objets.' },
  jump_points: { title: 'Points de saut', category: 'UNIVERSE', description: 'Passages entre les systèmes stellaires.' },
  moons: { title: 'Lunes', category: 'UNIVERSE', description: 'Satellites naturels répertoriés.' },
  orbits: { title: 'Orbites', category: 'UNIVERSE', description: 'Zones orbitales et leurs relations.' },
  outposts: { title: 'Avant-postes', category: 'UNIVERSE', description: 'Sites planétaires et installations isolées.' },
  planets: { title: 'Planètes', category: 'UNIVERSE', description: 'Mondes connus et leurs propriétés.' },
  poi: { title: 'Points d\'intérêt', category: 'UNIVERSE', description: 'Lieux remarquables et destinations utiles.' },
  refineries_audits: { title: 'Audits des raffineries', category: 'ECONOMY', description: 'État et contrôles des installations.' },
  refineries_capacities: { title: 'Capacités de raffinage', category: 'ECONOMY', description: 'Capacités disponibles par raffinerie.' },
  refineries_methods: { title: 'Méthodes de raffinage', category: 'ECONOMY', description: 'Procédures, coûts et durées de traitement.' },
  refineries_yields: { title: 'Rendements des raffineries', category: 'ECONOMY', description: 'Rendements par ressource et installation.' },
  space_stations: { title: 'Stations spatiales', category: 'UNIVERSE', description: 'Stations, ports orbitaux et relais.' },
  star_systems: { title: 'Systèmes stellaires', category: 'UNIVERSE', description: 'Structure générale des systèmes connus.' },
  terminals: { title: 'Terminaux commerciaux', category: 'ECONOMY', description: 'Commerces, kiosques et points de transaction.' },
  vehicles: { title: 'Vaisseaux et véhicules', category: 'VEHICLES', description: 'Catalogue des appareils et constructeurs.' },
  vehicles_prices: { title: 'Prix indicatifs des véhicules', category: 'VEHICLES', description: 'Valeurs de référence des appareils.' },
  vehicles_purchases_prices: { title: 'Achat de véhicules', category: 'VEHICLES', description: 'Concessionnaires et prix d\'achat.' },
  vehicles_rentals_prices: { title: 'Location de véhicules', category: 'VEHICLES', description: 'Loueurs, tarifs et durées disponibles.' }
};

@Component({
  selector: 'app-uex-cache-management',
  standalone: true,
  imports: [CommonModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './uex-cache-management.component.html',
  styleUrl: './uex-cache-management.component.css'
})
export class UexCacheManagementComponent implements OnInit, OnDestroy {
  datasets: UexDatasetSummary[] = [];
  selectedDatasetKey = '';
  selectedDetail: UexDatasetDetail | null = null;
  previewJson = '';
  datasetQuery = '';
  selectedDatasetCategory: DatasetCategory | 'ALL' = 'ALL';
  showRawJson = false;

  loadingDatasets = false;
  loadingDetail = false;
  refreshingKey = '';
  error = '';
  success = '';
  selectedMapScope: SyncScope = 'VEHICLES';
  hangarSource: ExecutiveHangarSourceStatus | null = null;
  syncingHangar = false;
  readonly hangarKey = HANGAR_KEY;
  readonly hangarTitle = HANGAR_TITLE;
  readonly hangarImageUrl = HANGAR_IMAGE;
  catalogRun: CatalogSyncRun | null = null;
  catalogConflicts: CatalogConflict[] = [];
  loadingConflicts = false;
  conflictsError = '';
  conflictSelections = new Map<number, Set<string>>();
  resolvingConflictId: number | null = null;
  startingCatalogAction = false;
  readonly mapScopes: Array<{ value: SyncScope; label: string }> = [
    { value: 'VEHICLES', label: 'Vaisseaux et véhicules' },
    { value: 'ITEMS', label: 'Armes, armures, modules et outils' },
    { value: 'LOCATIONS', label: 'Systèmes, planètes, villes et stations' },
    { value: 'COMMODITIES', label: 'Minerais, zones de minage et plans de fabrication' },
    { value: 'ECONOMY', label: 'Prix, achats, ventes et locations' },
    { value: 'WIKELO', label: 'Wikelo' },
    { value: HANGAR_SCOPE, label: HANGAR_TITLE }
  ];
  readonly datasetCategories: Array<{ value: DatasetCategory | 'ALL'; label: string }> = [
    { value: 'ALL', label: 'Tout' },
    ...Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value: value as DatasetCategory, label }))
  ];
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private catalogPollHandle: ReturnType<typeof setTimeout> | null = null;
  private hangarReloadedForRunId: number | null = null;

  constructor(
    private readonly uexDatasetService: UexDatasetService,
    private readonly hangarApi: ExecutiveHangarApiService
  ) {}

  ngOnInit(): void {
    this.loadDatasets();
    this.loadCatalogSyncStatus();
  }

  ngOnDestroy(): void {
    this.stopCatalogPolling();
  }

  scrapeAll(): void {
    const confirmed = window.confirm(
      'Actualiser toutes les sources puis republier toutes les catégories du catalogue ?'
    );
    if (!confirmed) return;

    this.startingCatalogAction = true;
    this.clearMessages();
    this.uexDatasetService.scrapeAllCatalogSources().subscribe({
      next: (response) => {
        this.catalogRun = response?.data ?? null;
        this.startingCatalogAction = false;
        this.success = 'Actualisation de toutes les sources et publication de tout le catalogue lancées.';
        this.scheduleCatalogPoll();
      },
      error: (error: HttpErrorResponse) => {
        this.startingCatalogAction = false;
        this.error = this.extractHttpErrorMessage('Impossible de lancer la mise à jour complète du catalogue.', error);
      }
    });
  }

  scrapeAndMap(): void {
    if (this.selectedMapScope === HANGAR_SCOPE) {
      this.syncHangar();
      return;
    }
    const scopeToMap = this.selectedMapScope;
    const label = this.mapScopes.find((scope) => scope.value === this.selectedMapScope)?.label ?? this.selectedMapScope;
    const confirmed = window.confirm(`Mettre à jour les sources puis publier cette catégorie dans le catalogue : ${label} ?`);
    if (!confirmed) return;

    this.startingCatalogAction = true;
    this.clearMessages();
    this.uexDatasetService.scrapeAndMapCatalogScope(scopeToMap).subscribe({
      next: (response) => {
        this.catalogRun = response?.data ?? null;
        this.startingCatalogAction = false;
        this.success = `Mise à jour et publication lancées pour : ${label}.`;
        this.scheduleCatalogPoll();
      },
      error: (error: HttpErrorResponse) => {
        this.startingCatalogAction = false;
        this.error = this.extractHttpErrorMessage('Impossible de lancer la mise à jour de cette catégorie.', error);
      }
    });
  }

  onMapScopeChange(value: string): void {
    if (this.mapScopes.some((scope) => scope.value === value)) {
      this.selectedMapScope = value as SyncScope;
    }
  }

  get catalogRunActive(): boolean {
    return this.catalogRun?.status === 'QUEUED'
      || this.catalogRun?.status === 'RUNNING'
      || this.catalogRun?.status === 'WAITING_FOR_REVIEW';
  }

  private get catalogRunPolling(): boolean {
    return this.catalogRun?.status === 'QUEUED' || this.catalogRun?.status === 'RUNNING';
  }

  get catalogProgressPercent(): number {
    const total = this.catalogRun?.totalSteps ?? 0;
    if (total <= 0) return 0;
    return Math.min(100, Math.round(((this.catalogRun?.currentStep ?? 0) / total) * 100));
  }

  get filteredDatasets(): UexDatasetSummary[] {
    const query = this.datasetQuery.trim().toLocaleLowerCase('fr');
    return this.datasets.filter((dataset) => {
      const presentation = this.datasetPresentation(dataset.datasetKey);
      const categoryMatches = this.selectedDatasetCategory === 'ALL' || presentation.category === this.selectedDatasetCategory;
      const queryMatches = !query || `${presentation.title} ${presentation.description} ${dataset.datasetKey}`.toLocaleLowerCase('fr').includes(query);
      return categoryMatches && queryMatches;
    });
  }

  get trackedSourceCount(): number {
    return this.datasets.length + (this.hangarSource ? 1 : 0);
  }

  get synchronizedDatasetCount(): number {
    return this.datasets.filter((dataset) => !!dataset.fetchedAt).length + (this.hangarSource?.syncedAt ? 1 : 0);
  }

  get hangarState(): HangarState {
    if (!this.hangarSource?.syncedAt) return 'PENDING';
    return this.hangarSource.applied ? 'SYNCED' : 'MANUAL';
  }

  get hangarStateLabel(): string {
    return HANGAR_STATE_LABELS[this.hangarState];
  }

  get hangarSourceHost(): string {
    try {
      return new URL(this.hangarSource?.sourceUrl ?? '').host;
    } catch {
      return '';
    }
  }

  get hangarSelected(): boolean {
    return this.selectedDatasetKey === HANGAR_KEY && !!this.hangarSource;
  }

  /** La carte du hangar suit les mêmes filtres que les autres sources. */
  get hangarCardVisible(): boolean {
    if (!this.hangarSource) return false;
    const query = this.datasetQuery.trim().toLocaleLowerCase('fr');
    const categoryMatches = this.selectedDatasetCategory === 'ALL' || this.selectedDatasetCategory === 'UNIVERSE';
    const queryMatches = !query || `${HANGAR_TITLE} ${this.hangarSourceHost} pyam minuteur ${HANGAR_KEY}`.toLocaleLowerCase('fr').includes(query);
    return categoryMatches && queryMatches;
  }

  durationMinutes(durationMs: number | null | undefined): string {
    return durationMs ? `${Math.round(durationMs / 60000)} min` : '—';
  }

  get totalDatasetItems(): number {
    return this.datasets.reduce((total, dataset) => total + (dataset.itemCount || 0), 0);
  }

  get previewRecords(): PreviewRecord[] {
    const payload = this.selectedDetail?.previewPayload;
    const rows = Array.isArray(payload)
      ? payload
      : this.isRecord(payload) && Array.isArray(payload['data'])
        ? payload['data']
        : payload === null || payload === undefined
          ? []
          : [payload];
    return rows.filter((row): row is PreviewRecord => this.isRecord(row)).slice(0, 12);
  }

  get selectedPresentation(): DatasetPresentation | null {
    return this.selectedDetail ? this.datasetPresentation(this.selectedDetail.datasetKey) : null;
  }

  datasetPresentation(datasetKey: string): DatasetPresentation {
    const presentation = DATASET_PRESENTATIONS[datasetKey] ?? {
      title: this.humanizeKey(datasetKey),
      category: 'UNIVERSE' as DatasetCategory,
      description: 'Données externes disponibles pour inspection.'
    };
    return { ...presentation, imageUrl: CATEGORY_IMAGES[presentation.category] };
  }

  categoryLabel(category: DatasetCategory): string {
    return CATEGORY_LABELS[category];
  }

  setDatasetCategory(value: DatasetCategory | 'ALL'): void {
    this.selectedDatasetCategory = value;
  }

  onDatasetQuery(value: string): void {
    this.datasetQuery = value;
  }

  catalogRunStatusLabel(): string {
    const labels: Record<CatalogSyncRun['status'], string> = {
      QUEUED: 'En attente', RUNNING: 'En cours', WAITING_FOR_REVIEW: 'Choix requis',
      SUCCEEDED: 'Terminé', FAILED: 'Échec'
    };
    return this.catalogRun ? labels[this.catalogRun.status] : '';
  }

  catalogRunOperationLabel(): string {
    if (!this.catalogRun) return '';
    if (this.catalogRun.operation === 'SCRAPE_ALL') return 'Mise à jour et publication de tout le catalogue';
    const scope = this.mapScopes.find((item) => item.value === this.catalogRun?.scope)?.label ?? this.catalogRun.scope;
    return `Mise à jour et publication · ${scope}`;
  }

  recordTitle(record: PreviewRecord, index: number): string {
    for (const key of ['name', 'display_name', 'nickname', 'label', 'code', 'slug']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim()) return value;
    }
    return `Enregistrement ${index + 1}`;
  }

  recordFields(record: PreviewRecord): Array<{ label: string; value: string }> {
    return Object.entries(record)
      .filter(([key, value]) => !this.isImageKey(key) && this.isDisplayableValue(value))
      .slice(0, 5)
      .map(([key, value]) => ({ label: this.humanizeKey(key), value: this.formatValue(value) }));
  }

  recordImage(record: PreviewRecord): string | null {
    for (const key of ['screenshot', 'image_url', 'image', 'thumbnail_url', 'thumbnail']) {
      const value = record[key];
      if (typeof value === 'string' && /^https?:\/\//i.test(value)) return value;
    }
    return null;
  }

  onImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (!image.src.endsWith('/assets/images/catalog/catalog-fallback.svg')) {
      image.src = '/assets/images/catalog/catalog-fallback.svg';
    }
  }

  isConflictCandidateSelected(conflictId: number, externalId: string): boolean {
    return this.conflictSelections.get(conflictId)?.has(externalId) ?? false;
  }

  selectedConflictCount(conflictId: number): number {
    return this.conflictSelections.get(conflictId)?.size ?? 0;
  }

  toggleConflictCandidate(conflictId: number, candidate: CatalogConflictCandidate): void {
    const selected = new Set(this.conflictSelections.get(conflictId) ?? []);
    if (selected.has(candidate.externalId)) selected.delete(candidate.externalId);
    else selected.add(candidate.externalId);
    this.conflictSelections.set(conflictId, selected);
  }

  selectAllConflictCandidates(conflict: CatalogConflict): void {
    this.conflictSelections.set(conflict.id, new Set(conflict.candidates.map(candidate => candidate.externalId)));
  }

  clearConflictSelection(conflictId: number): void {
    this.conflictSelections.set(conflictId, new Set());
  }

  resolveConflict(conflict: CatalogConflict): void {
    const externalIds = [...(this.conflictSelections.get(conflict.id) ?? [])];
    if (externalIds.length === 0) return;
    this.resolvingConflictId = conflict.id;
    this.clearMessages();
    this.uexDatasetService.resolveCatalogConflict(conflict.id, externalIds).subscribe({
      next: (response) => {
        this.catalogRun = response?.data ?? this.catalogRun;
        this.catalogConflicts = this.catalogConflicts.filter((item) => item.id !== conflict.id);
        this.conflictSelections.delete(conflict.id);
        this.resolvingConflictId = null;
        if (this.catalogConflicts.length === 0) {
          this.success = 'Choix enregistrés. La publication reprend automatiquement.';
          this.scheduleCatalogPoll();
        }
      },
      error: (error: HttpErrorResponse) => {
        this.resolvingConflictId = null;
        this.error = this.extractHttpErrorMessage('Impossible d’enregistrer ce choix.', error);
      }
    });
  }

  loadDatasets(clearMessages = true): void {
    this.loadingDatasets = true;
    if (clearMessages) this.clearMessages();
    this.loadHangarSource();
    this.uexDatasetService.listDatasets().subscribe({
      next: (response) => {
        this.datasets = response?.data ?? [];
        this.loadingDatasets = false;
        if (!this.selectedDatasetKey && this.datasets.length > 0) {
          this.selectDataset(this.datasets[0].datasetKey);
        }
      },
      error: () => {
        this.loadingDatasets = false;
        this.error = this.extractHttpErrorMessage('Impossible de charger les datasets UEX.');
      }
    });
  }

  selectDataset(datasetKey: string): void {
    this.selectedDatasetKey = datasetKey;
    this.showRawJson = false;
    this.clearMessages();
    if (datasetKey === HANGAR_KEY) {
      this.selectedDetail = null;
      this.previewJson = '';
      this.loadingDetail = false;
      return;
    }
    this.loadingDetail = true;
    this.uexDatasetService.getDataset(datasetKey).subscribe({
      next: (response) => {
        if (this.selectedDatasetKey !== datasetKey) return;
        this.selectedDetail = response?.data ?? null;
        this.previewJson = this.formatPreviewJson(this.selectedDetail?.previewPayload);
        this.loadingDetail = false;
      },
      error: (error: HttpErrorResponse) => {
        if (this.selectedDatasetKey !== datasetKey) return;
        this.selectedDetail = null;
        this.previewJson = '';
        this.loadingDetail = false;
        this.error = this.extractHttpErrorMessage(`Aucune donnée en base pour "${datasetKey}". Utilise « Actualiser cette source » pour l'initialiser.`, error);
      }
    });
  }

  refreshDataset(datasetKey: string): void {
    if (datasetKey === HANGAR_KEY) {
      this.syncHangar();
      return;
    }
    this.refreshingKey = datasetKey;
    this.clearMessages();
    this.uexDatasetService.refreshDataset(datasetKey).subscribe({
      next: (response) => {
        const refreshed = response?.data ?? null;
        if (refreshed) {
          this.selectedDatasetKey = refreshed.datasetKey;
          this.selectedDetail = refreshed;
          this.previewJson = this.formatPreviewJson(refreshed.previewPayload);
        }
        this.success = `La source « ${this.datasetPresentation(datasetKey).title} » a été actualisée.`;
        this.refreshingKey = '';
        this.loadDatasets(false);
      },
      error: (error: HttpErrorResponse) => {
        this.error = this.extractHttpErrorMessage(`Échec de l'actualisation de « ${this.datasetPresentation(datasetKey).title} ».`, error);
        this.refreshingKey = '';
      }
    });
  }

  /** Relit la source du Hangar exécutif et recale le minuteur, sans toucher au catalogue. */
  syncHangar(): void {
    if (this.syncingHangar) return;
    this.syncingHangar = true;
    this.clearMessages();
    this.hangarApi.syncFromSource().subscribe({
      next: (response) => {
        this.syncingHangar = false;
        const version = response?.data?.gameVersion;
        this.success = version ? `${HANGAR_TITLE} synchronisé, version ${version}.` : `${HANGAR_TITLE} synchronisé.`;
        this.loadHangarSource();
      },
      error: (error: HttpErrorResponse) => {
        this.syncingHangar = false;
        this.error = this.extractHttpErrorMessage(`Synchronisation du ${HANGAR_TITLE} impossible.`, error);
      }
    });
  }

  loadHangarSource(): void {
    this.hangarApi.getSourceStatus().subscribe({
      next: (response) => {
        this.hangarSource = response?.data ?? null;
      },
      error: () => {
        this.hangarSource = null;
      }
    });
  }

  trackDataset(_: number, dataset: UexDatasetSummary): string {
    return dataset.datasetKey;
  }

  private loadCatalogSyncStatus(): void {
    this.uexDatasetService.getCurrentCatalogSync().subscribe({
      next: (response) => {
        this.catalogRun = response?.data ?? null;
        if (this.catalogRun?.status === 'WAITING_FOR_REVIEW') this.loadCatalogConflicts();
        if (this.catalogRunPolling) this.scheduleCatalogPoll();
      }
    });
  }

  private scheduleCatalogPoll(): void {
    this.stopCatalogPolling();
    if (!this.isBrowser || !this.catalogRunPolling) return;
    this.catalogPollHandle = setTimeout(() => {
      this.uexDatasetService.getCurrentCatalogSync().subscribe({
        next: (response) => {
          this.catalogRun = response?.data ?? null;
          this.reloadHangarAfterItsStep();
          if (this.catalogRunPolling) {
            this.scheduleCatalogPoll();
          } else if (this.catalogRun?.status === 'WAITING_FOR_REVIEW') {
            this.loadCatalogConflicts();
          } else if (this.catalogRun?.status === 'SUCCEEDED') {
            this.success = this.catalogRun.message || 'Traitement catalogue terminé.';
            this.loadDatasets();
          } else if (this.catalogRun?.status === 'FAILED') {
            this.error = this.catalogRun.errorMessage || 'Le traitement catalogue a échoué.';
          }
        },
        error: () => this.scheduleCatalogPoll()
      });
    }, 2500);
  }

  /** « Tout actualiser » commence par le hangar : sa carte se met à jour dès cette étape passée. */
  private reloadHangarAfterItsStep(): void {
    const run = this.catalogRun;
    if (!run || run.operation !== 'SCRAPE_ALL' || run.currentStep < 1 || this.hangarReloadedForRunId === run.id) return;
    this.hangarReloadedForRunId = run.id;
    this.loadHangarSource();
  }

  loadCatalogConflicts(): void {
    if (!this.catalogRun || this.loadingConflicts || this.resolvingConflictId !== null) return;
    this.loadingConflicts = true;
    this.conflictsError = '';
    this.uexDatasetService.getCatalogConflicts(this.catalogRun.id).subscribe({
      next: (response) => {
        this.loadingConflicts = false;
        this.catalogConflicts = response?.data ?? [];
        const refreshedSelections = new Map<number, Set<string>>();
        for (const conflict of this.catalogConflicts) {
          const candidateIds = new Set(conflict.candidates.map(candidate => candidate.externalId));
          const retained = [...(this.conflictSelections.get(conflict.id) ?? [])]
            .filter(externalId => candidateIds.has(externalId));
          refreshedSelections.set(conflict.id, new Set(retained));
        }
        this.conflictSelections = refreshedSelections;
      },
      error: (error: HttpErrorResponse) => {
        this.loadingConflicts = false;
        this.conflictsError = this.extractHttpErrorMessage('Impossible de charger les variantes à comparer.', error);
      }
    });
  }

  private stopCatalogPolling(): void {
    if (this.catalogPollHandle !== null) {
      clearTimeout(this.catalogPollHandle);
      this.catalogPollHandle = null;
    }
  }

  private clearMessages(): void {
    this.error = '';
    this.success = '';
  }

  private formatPreviewJson(payload: unknown): string {
    if (payload === null || payload === undefined) {
      return '';
    }
    try {
      return JSON.stringify(payload, null, 2);
    } catch {
      return '';
    }
  }

  private humanizeKey(value: string): string {
    const normalized = value.replace(/_/g, ' ').trim();
    return normalized ? normalized.charAt(0).toUpperCase() + normalized.slice(1) : value;
  }

  private isRecord(value: unknown): value is PreviewRecord {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }

  private isImageKey(key: string): boolean {
    return ['screenshot', 'image_url', 'image', 'thumbnail_url', 'thumbnail'].includes(key);
  }

  private isDisplayableValue(value: unknown): boolean {
    return value === null || ['string', 'number', 'boolean'].includes(typeof value);
  }

  private formatValue(value: unknown): string {
    if (value === null || value === undefined || value === '') return '—';
    if (typeof value === 'boolean') return value ? 'Oui' : 'Non';
    return String(value);
  }

  private extractHttpErrorMessage(defaultMessage: string, error?: HttpErrorResponse): string {
    const apiMessage = error?.error?.messageDetail?.message ?? error?.error?.message;
    return typeof apiMessage === 'string' && apiMessage.trim() ? apiMessage : defaultMessage;
  }
}
