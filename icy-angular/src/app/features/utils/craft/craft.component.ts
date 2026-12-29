import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnInit, PLATFORM_ID, afterNextRender, computed, inject, signal } from '@angular/core';
import { Location, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CraftService } from '../../../core/services/craft/craft.service';
import { OreLocation, OreLocationService } from '../../../core/services/ore/ore-location.service';
import { AsyncStateComponent } from '../../../shared/async-state/async-state.component';
import { CatalogIconComponent, CatalogIconKey } from '../../../shared/catalog-icon/catalog-icon.component';
import { utilityRouteFor } from '../utility-route-context';
import { CraftIconComponent, CraftIconKey } from './craft-icon.component';
import { CraftListSync } from './craft-list-sync';
import { CraftListComponent } from './craft-list.component';
import { CraftSheetComponent } from './craft-sheet.component';
import {
  CRAFT_CATEGORIES,
  CraftBlueprint,
  CraftCatalog,
  CraftCategoryId,
  CraftChoices,
  CraftGroup,
  CraftListEntry,
  CraftSort,
  CraftSourceFilter,
  CraftSourceKind,
  buildCraftCatalog,
  defaultIncluded,
  filterBlueprints,
  formatAmount,
  formatDuration,
  groupBlueprints,
  includedFor,
  resolveList
} from './craft.model';

const PAGE_SIZE = 30;
const LIST_STORAGE_KEY = 'icy.craft.list';
const CHOICES_STORAGE_KEY = 'icy.craft.choices';
const SOURCE_FILTERS: readonly CraftSourceFilter[] = ['all', 'mission', 'default', 'unknown'];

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
  providers: [CraftListSync],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CraftComponent implements OnInit {
  private readonly craftService = inject(CraftService);
  private readonly oreLocationService = inject(OreLocationService);
  /** Liste du compte pour un membre connecté ; un visiteur garde la sienne dans son navigateur. */
  private readonly listSync = inject(CraftListSync);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly injector = inject(Injector);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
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
  readonly sort = signal<CraftSort>('name');
  readonly visibleCount = signal(PAGE_SIZE);
  /** Clé de la ligne dont la fiche est ouverte. */
  readonly expandedKey = signal<string | null>(null);
  /** Variante affichée pour une ligne qui en regroupe plusieurs : clé de la ligne, puis identifiant du plan. */
  readonly variantByGroup = signal<Readonly<Record<string, string>>>({});
  readonly entries = signal<CraftListEntry[]>([]);
  readonly choices = signal<CraftChoices>({});
  /** Sur écran étroit, une seule des deux colonnes est affichée. */
  readonly mobileView = signal<'plans' | 'list'>('plans');
  readonly oreLocations = signal<OreLocation[] | null>(null);
  readonly failedImages = signal<ReadonlySet<string>>(new Set());

  readonly blueprints = computed(() => this.catalog()?.blueprints ?? []);
  /** Vrai quand les plans sont affichés : la liste de fabrication occupe alors la colonne de droite. */
  readonly ready = computed(() => !this.loading() && !this.error() && this.blueprints().length > 0);
  readonly materials = computed(() =>
    [...(this.catalog()?.materials ?? [])].sort((left, right) => left.name.localeCompare(right.name)));
  readonly filtered = computed(() => filterBlueprints(this.blueprints(), {
    category: this.category(), query: this.query(), materialId: this.materialId(), source: this.source()
  }));
  readonly groups = computed(() => groupBlueprints(this.filtered(), this.sort()));
  readonly shown = computed(() => this.groups().slice(0, this.visibleCount()));
  readonly remaining = computed(() => Math.max(0, this.groups().length - this.visibleCount()));
  /** « 819 objets, 1 717 plans avec les variantes » : le second nombre n'apparaît que si des variantes sont regroupées. */
  readonly resultsCount = computed(() => {
    const objects = this.groups().length;
    const plans = this.filtered().length;
    const label = `${objects.toLocaleString('fr-FR')} ${objects > 1 ? 'objets' : 'objet'}`;
    return plans > objects ? `${label}, ${plans.toLocaleString('fr-FR')} plans avec les variantes` : label;
  });
  readonly categoryCounts = computed(() => {
    const counts = new Map<string, number>();
    for (const plan of this.blueprints()) counts.set(plan.category, (counts.get(plan.category) ?? 0) + 1);
    return counts;
  });
  readonly lines = computed(() => resolveList(this.entries(), this.blueprints(), this.choices()));
  private readonly counts = computed(() => new Map(this.entries().map((entry) => [entry.id, entry.count])));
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
    this.readUrl();
    this.entries.set(this.readStoredList());
    this.choices.set(this.readStoredChoices());
    if (this.isBrowser) {
      void this.listSync.start({ entries: this.entries(), choices: this.choices() }, (list) => {
        this.entries.set(list.entries);
        this.choices.set(list.choices);
      });
    }
    this.load();
    this.followListColumn();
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
        afterNextRender(() => this.fitListColumn(), { injector: this.injector });
      },
      error: () => {
        this.error.set(true);
        this.loading.set(false);
      }
    });
  }

  setCategory(category: CraftCategoryId | 'all'): void {
    this.category.set(category);
    this.filtersChanged();
  }

  setQuery(value: string): void {
    this.query.set(value);
    this.filtersChanged();
  }

  setMaterial(value: string): void {
    this.materialId.set(value);
    this.filtersChanged();
  }

  setSource(value: CraftSourceFilter): void {
    this.source.set(value);
    this.filtersChanged();
  }

  setSort(value: CraftSort): void {
    this.sort.set(value);
    this.filtersChanged();
  }

  clearFilters(): void {
    this.query.set('');
    this.materialId.set('');
    this.source.set('all');
    this.filtersChanged();
  }

  /** Depuis « Aucun plan trouvé » : la famille choisie fait partie de ce qui vide la liste, elle est remise à « Tout ». */
  clearAll(): void {
    this.category.set('all');
    this.clearFilters();
  }

  showMore(): void {
    this.visibleCount.update((count) => count + PAGE_SIZE);
  }

  /**
   * Ouvre ou ferme une fiche. Une seule fiche est ouverte à la fois : quand celle du dessus se referme, la page
   * est décalée d'autant pour que la ligne cliquée reste sous le doigt au lieu de sortir de l'écran.
   */
  toggle(group: CraftGroup, event: Event): void {
    const row = this.isBrowser ? (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('.plan') : null;
    const before = row?.getBoundingClientRect().top ?? 0;
    this.expandedKey.update((current) => (current === group.key ? null : group.key));
    if (!row) return;
    afterNextRender(() => {
      const shift = row.getBoundingClientRect().top - before;
      if (Math.abs(shift) >= 1) window.scrollBy(0, shift);
    }, { injector: this.injector });
  }

  /** Change de colonne sur écran étroit : la liste s'ouvre à son début, les plans reviennent là où ils étaient. */
  setView(view: 'plans' | 'list'): void {
    if (view === this.mobileView()) return;
    if (this.isBrowser && view === 'list') this.plansScroll = window.scrollY;
    this.mobileView.set(view);
    if (!this.isBrowser) return;
    afterNextRender(() => {
      if (view === 'plans') return window.scrollTo(0, this.plansScroll);
      // La liste commence juste sous le sélecteur « Plans | Ma liste », qui reste collé en haut de l'écran.
      const bar = this.host.nativeElement.querySelector<HTMLElement>('.view-switch');
      const layout = this.host.nativeElement.querySelector<HTMLElement>('.list-column');
      if (!bar || !layout) return;
      const stuckAt = parseFloat(getComputedStyle(bar).top) || 0;
      const gap = parseFloat(getComputedStyle(bar).marginBottom) || 0;
      window.scrollTo(0, Math.max(0, layout.getBoundingClientRect().top + window.scrollY - stuckAt - bar.offsetHeight - gap));
    }, { injector: this.injector });
  }

  /** Variante affichée d'une ligne : celle choisie dans la fiche, sinon le modèle de base. */
  selected(group: CraftGroup): CraftBlueprint {
    const id = this.variantByGroup()[group.key];
    return (id && group.variants.find((plan) => plan.id === id)) || group.variants[0];
  }

  setVariant(group: CraftGroup, id: string): void {
    const previous = this.selected(group);
    const kept = this.choices()[previous.id];
    if (kept && id !== previous.id) this.setIncluded(id, kept);
    this.variantByGroup.update((current) => ({ ...current, [group.key]: id }));
  }

  countInList(group: CraftGroup): number {
    const counts = this.counts();
    return group.variants.reduce((sum, plan) => sum + (counts.get(plan.id) ?? 0), 0);
  }

  add(plan: CraftBlueprint): void {
    this.setCount(plan.id, (this.counts().get(plan.id) ?? 0) + 1);
  }

  included(plan: CraftBlueprint): boolean[] {
    return includedFor(plan, this.choices());
  }

  /** Retient les pièces choisies d'un plan à pièces au choix ; le choix par défaut du jeu n'est pas stocké. */
  setIncluded(id: string, included: boolean[]): void {
    const plan = this.blueprints().find((candidate) => candidate.id === id);
    if (!plan) return;
    const { [id]: _, ...others } = this.choices();
    const isDefault = defaultIncluded(plan.slots).every((value, index) => value === included[index]);
    const next = isDefault ? others : { ...others, [id]: included };
    this.choices.set(next);
    if (this.listSync.onAccount()) this.listSync.setChoice(id, isDefault ? null : included);
    else this.store(CHOICES_STORAGE_KEY, next);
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
    if (this.listSync.onAccount()) this.listSync.setCount(id, bounded);
    else this.store(LIST_STORAGE_KEY, next);
  }

  clearList(): void {
    this.entries.set([]);
    if (this.listSync.onAccount()) this.listSync.clear();
    else this.store(LIST_STORAGE_KEY, []);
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

  /** Matériaux d'un plan sur une ligne : « 0,36 SCU Agricium ». Dans un choix de pièces, seules les pièces retenues sont citées. */
  ingredients(plan: CraftBlueprint): Array<{ amount: string; name: string; choice: boolean }> {
    const included = this.included(plan);
    return plan.slots.flatMap((slot, index) =>
      included[index] ? [{ amount: formatAmount(slot), name: slot.material.name, choice: slot.choiceKey != null }] : []);
  }

  duration(plan: CraftBlueprint): string {
    return formatDuration(plan.craftSeconds);
  }

  private plansScroll = 0;

  /**
   * La colonne de la liste occupe toute la hauteur de l'écran, avec le total et les actions en bas. Cette hauteur
   * dépend de l'endroit où la colonne commence à l'écran : sous le bandeau en haut de page, collée en haut ensuite.
   */
  private followListColumn(): void {
    if (!this.isBrowser) return;
    let frame = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; this.fitListColumn(); });
    };
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    this.destroyRef.onDestroy(() => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
      clearTimeout(this.urlTimer);
    });
  }

  private fitListColumn(): void {
    const column = this.host.nativeElement.querySelector<HTMLElement>('.list-column');
    if (!column) return;
    const box = column.getBoundingClientRect();
    // Jamais plus haut que sa position collée : sinon la colonne grandirait à mesure qu'elle sort de l'écran.
    const zoom = column.offsetWidth ? box.width / column.offsetWidth : 1;
    const stuckAt = (parseFloat(getComputedStyle(column).top) || 0) * zoom;
    column.style.setProperty('--list-top', `${Math.round(Math.max(stuckAt, box.top))}px`);
  }

  private urlTimer: ReturnType<typeof setTimeout> | undefined;

  private filtersChanged(): void {
    this.visibleCount.set(PAGE_SIZE);
    this.expandedKey.set(null);
    if (!this.isBrowser) return;
    // L'adresse suit les filtres pour pouvoir être partagée ; attendre la fin de la frappe évite une écriture par lettre.
    clearTimeout(this.urlTimer);
    this.urlTimer = setTimeout(() => this.writeUrl(), 300);
  }

  private readUrl(): void {
    const params = this.route.snapshot.queryParamMap;
    const family = params.get('famille');
    if (this.categories.some((item) => item.id === family)) this.category.set(family as CraftCategoryId);
    this.query.set((params.get('q') ?? '').slice(0, 80));
    this.materialId.set(params.get('materiau') ?? '');
    const source = params.get('source') as CraftSourceFilter | null;
    if (source && SOURCE_FILTERS.includes(source)) this.source.set(source);
    if (params.get('tri') === 'duree') this.sort.set('duration');
  }

  private writeUrl(): void {
    const params = new URLSearchParams();
    if (this.category() !== 'all') params.set('famille', this.category());
    if (this.query().trim()) params.set('q', this.query().trim());
    if (this.materialId()) params.set('materiau', this.materialId());
    if (this.source() !== 'all') params.set('source', this.source());
    if (this.sort() === 'duration') params.set('tri', 'duree');
    this.location.replaceState(this.router.url.split(/[?#]/)[0], params.toString());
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

  private readStoredChoices(): CraftChoices {
    if (!this.isBrowser) return {};
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(CHOICES_STORAGE_KEY) ?? '{}');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return Object.fromEntries(Object.entries(parsed)
        .filter(([, value]) => Array.isArray(value) && value.length <= 40 && value.every((item) => typeof item === 'boolean'))
        .slice(0, 200)) as CraftChoices;
    } catch {
      return {};
    }
  }

  private store(key: string, value: unknown): void {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Stockage indisponible (navigation privée) : la liste reste valable pour la page en cours.
    }
  }
}
