import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CraftService } from '../../../core/services/craft/craft.service';
import { OreLocation, OreLocationService } from '../../../core/services/ore/ore-location.service';
import { AsyncStateComponent } from '../../../shared/async-state/async-state.component';
import { CatalogIconComponent, CatalogIconKey } from '../../../shared/catalog-icon/catalog-icon.component';
import { utilityRouteFor } from '../utility-route-context';
import { CraftIconComponent, CraftIconKey } from './craft-icon.component';
import { CraftListComponent } from './craft-list.component';
import { CraftSheetComponent } from './craft-sheet.component';
import {
  CRAFT_CATEGORIES,
  CraftBlueprint,
  CraftCatalog,
  CraftCategoryId,
  CraftListEntry,
  CraftSourceFilter,
  CraftSourceKind,
  buildCraftCatalog,
  filterBlueprints,
  formatAmount,
  formatDuration,
  materialHue,
  resolveList
} from './craft.model';

const PAGE_SIZE = 30;
const LIST_STORAGE_KEY = 'icy.craft.list';

const CATEGORY_ICONS: Record<CraftCategoryId, CatalogIconKey> = {
  'armor': 'armor',
  'fps': 'weapon',
  'ship-weapon': 'weapon',
  'component': 'component',
  'industry': 'pickaxe',
  'other': 'item'
};

const SOURCE_ICONS: Record<CraftSourceKind, CraftIconKey> = { default: 'star', mission: 'flag', unknown: 'help' };

const SOURCE_LABELS: Record<CraftSourceKind, string> = {
  default: 'Connu au départ',
  mission: 'Mission',
  unknown: 'Source inconnue'
};

@Component({
  selector: 'app-craft',
  standalone: true,
  imports: [FormsModule, RouterLink, AsyncStateComponent, CatalogIconComponent, CraftIconComponent, CraftSheetComponent, CraftListComponent],
  templateUrl: './craft.component.html',
  styleUrl: './craft.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CraftComponent implements OnInit {
  private readonly craftService = inject(CraftService);
  private readonly oreLocationService = inject(OreLocationService);
  private readonly router = inject(Router);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly categories = CRAFT_CATEGORIES;
  readonly sourceFilters: Array<{ value: CraftSourceFilter; label: string }> = [
    { value: 'all', label: 'Toutes' },
    { value: 'mission', label: 'Mission' },
    { value: 'default', label: 'Connu au départ' },
    { value: 'unknown', label: 'Inconnue' }
  ];

  readonly catalog = signal<CraftCatalog | null>(null);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly category = signal<CraftCategoryId | 'all'>('all');
  readonly query = signal('');
  readonly materialId = signal('');
  readonly source = signal<CraftSourceFilter>('all');
  readonly visibleCount = signal(PAGE_SIZE);
  readonly expandedId = signal<string | null>(null);
  readonly entries = signal<CraftListEntry[]>([]);
  /** Sur écran étroit, une seule des deux colonnes est affichée. */
  readonly mobileView = signal<'plans' | 'list'>('plans');
  readonly oreLocations = signal<OreLocation[] | null>(null);
  readonly failedImages = signal<ReadonlySet<string>>(new Set());

  readonly blueprints = computed(() => this.catalog()?.blueprints ?? []);
  readonly materials = computed(() =>
    [...(this.catalog()?.materials ?? [])].sort((left, right) => left.name.localeCompare(right.name)));
  readonly filtered = computed(() => filterBlueprints(this.blueprints(), {
    category: this.category(), query: this.query(), materialId: this.materialId(), source: this.source()
  }));
  readonly shown = computed(() => this.filtered().slice(0, this.visibleCount()));
  readonly remaining = computed(() => Math.max(0, this.filtered().length - this.visibleCount()));
  readonly categoryCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const plan of this.blueprints()) counts.set(plan.category, (counts.get(plan.category) ?? 0) + 1);
    return counts;
  });
  readonly lines = computed(() => resolveList(this.entries(), this.blueprints()));
  readonly listCount = computed(() => this.lines().reduce((sum, line) => sum + line.count, 0));
  readonly hasFilters = computed(() => !!this.query().trim() || !!this.materialId() || this.source() !== 'all');
  readonly resultsTitle = computed(() =>
    this.category() === 'all' ? 'Tous les plans' : this.categories.find((item) => item.id === this.category())?.label ?? '');

  get backToMenuLink(): string {
    return utilityRouteFor(this.router.url);
  }

  /** Dans l'espace membre, l'en-tête des outils reste collé en haut : les éléments collants passent dessous. */
  get memberPresentation(): boolean {
    return this.router.url.startsWith('/icy/outils');
  }

  get miningLink(): string {
    return utilityRouteFor(this.router.url, 'ressources-minage');
  }

  ngOnInit(): void {
    this.entries.set(this.readStoredList());
    this.load();
    this.oreLocationService.listFrontLocations().subscribe({
      next: (response) => this.oreLocations.set(response.data ?? []),
      error: () => this.oreLocations.set([])
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(false);
    this.craftService.getBlueprints().subscribe({
      next: (response) => {
        this.catalog.set(buildCraftCatalog(response.data));
        this.loading.set(false);
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      }
    });
  }

  setCategory(category: CraftCategoryId | 'all'): void {
    this.category.set(category);
    this.resetPaging();
  }

  setQuery(value: string): void {
    this.query.set(value);
    this.resetPaging();
  }

  setMaterial(value: string): void {
    this.materialId.set(value);
    this.resetPaging();
  }

  setSource(value: CraftSourceFilter): void {
    this.source.set(value);
    this.resetPaging();
  }

  clearFilters(): void {
    this.query.set('');
    this.materialId.set('');
    this.source.set('all');
    this.resetPaging();
  }

  showMore(): void {
    this.visibleCount.update((count) => count + PAGE_SIZE);
  }

  toggle(plan: CraftBlueprint): void {
    this.expandedId.update((current) => (current === plan.id ? null : plan.id));
  }

  countInList(plan: CraftBlueprint): number {
    return this.entries().find((entry) => entry.id === plan.id)?.count ?? 0;
  }

  add(plan: CraftBlueprint): void {
    const current = this.countInList(plan);
    this.setCount(plan.id, current + 1);
  }

  setCount(id: string, count: number): void {
    const bounded = Math.max(0, Math.min(999, Math.floor(count)));
    const exists = this.entries().some((entry) => entry.id === id);
    const next = bounded === 0
      ? this.entries().filter((entry) => entry.id !== id)
      : exists
        ? this.entries().map((entry) => (entry.id === id ? { ...entry, count: bounded } : entry))
        : [...this.entries(), { id, count: bounded }];
    this.entries.set(next);
    this.storeList(next);
  }

  clearList(): void {
    this.entries.set([]);
    this.storeList([]);
  }

  icon(plan: CraftBlueprint): CatalogIconKey {
    return CATEGORY_ICONS[plan.category];
  }

  categoryIcon(category: CraftCategoryId): CatalogIconKey {
    return CATEGORY_ICONS[category];
  }

  sourceIcon(plan: CraftBlueprint): CraftIconKey {
    return SOURCE_ICONS[plan.sourceKind];
  }

  image(plan: CraftBlueprint): string | null {
    return plan.imageUrl && !this.failedImages().has(plan.imageUrl) ? plan.imageUrl : null;
  }

  imageFailed(url: string): void {
    this.failedImages.update((failed) => new Set(failed).add(url));
  }

  sourceLabel(plan: CraftBlueprint): string {
    return SOURCE_LABELS[plan.sourceKind];
  }

  /** Matériaux d'un plan sur une ligne : « 0,36 SCU Agricium ». Les pièces d'un choix non retenues par défaut sont omises. */
  ingredients(plan: CraftBlueprint): Array<{ amount: string; name: string; hue: number }> {
    return plan.slots.filter((slot) => slot.selected)
      .map((slot) => ({ amount: formatAmount(slot), name: slot.material.name, hue: materialHue(slot.material.name) }));
  }

  duration(plan: CraftBlueprint): string {
    return formatDuration(plan.craftSeconds);
  }

  private resetPaging(): void {
    this.visibleCount.set(PAGE_SIZE);
    this.expandedId.set(null);
  }

  private readStoredList(): CraftListEntry[] {
    if (!this.isBrowser) return [];
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(LIST_STORAGE_KEY) ?? '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((entry): entry is CraftListEntry => typeof entry?.id === 'string' && Number.isFinite(entry?.count) && entry.count > 0)
        .map((entry) => ({ id: entry.id, count: Math.min(999, Math.floor(entry.count)) }))
        .slice(0, 200);
    } catch {
      return [];
    }
  }

  private storeList(entries: CraftListEntry[]): void {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem(LIST_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Stockage indisponible (navigation privée) : la liste reste valable pour la page en cours.
    }
  }
}
