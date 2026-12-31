import { Component, OnInit, ChangeDetectionStrategy, HostListener } from '@angular/core';
import { A11yModule } from '@angular/cdk/a11y';
import { NgTemplateOutlet } from '@angular/common';
import { AsyncStateComponent } from '../../../shared/async-state/async-state.component';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize, firstValueFrom } from 'rxjs';
import { WikeloService } from '../../../core/services/wikelo/wikelo.service';
import { WikeloEquipment, WikeloEquipmentRecipe } from '../../../model/wikelo-equipment.model';
import { WikeloShip } from '../../../model/wikelo-ship.model';
import { UserService } from '../../../core/services/user/user.service';
import { ShipService } from '../../../core/services/ship/ship.service';
import { Ship } from '../../../model/ship.model';
import { GoalService } from '../../../core/services/goal/goal.service';
import { User } from '../../../model/user.model';
import { Goal } from '../../../model/goal.model';
import { AuthService } from '../../../core/services/auth/auth.service';
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { utilityRouteFor } from '../utility-route-context';
import { WikeloShipDetailsComponent } from './wikelo-ship-details.component';
import { itemDetails, quantityLabel, splitIngredients, textEquipment, toParts } from './wikelo-ship-text';
import { CatalogIconComponent } from '../../../shared/catalog-icon/catalog-icon.component';
import { CraftIconComponent } from '../craft/craft-icon.component';
import { bundledWikeloImage } from './wikelo-bundled-images';

type EquipmentView = 'weapons' | 'armor' | 'other';

/** Pièce d'armure, dans l'ordre de présentation d'un set. */
const ARMOR_PIECES: Record<string, { label: string; order: number }> = {
  helmet: { label: 'Casque', order: 0 }, core: { label: 'Torse', order: 1 }, armor: { label: 'Torse', order: 1 },
  arms: { label: 'Bras', order: 2 }, legs: { label: 'Jambes', order: 3 }, backpack: { label: 'Sac à dos', order: 4 }
};
const ARMOR_PIECE_PATTERN = /^(.*?)\s+(?:Armor\s+)?(Helmet|Core|Arms|Legs|Backpack|Armor)\b\s*(.*)$/i;

export interface ArmorPiece { item: WikeloEquipment; label: string; order: number; available: boolean; }
export interface ArmorSet {
  key: string;
  name: string;
  manufacturer: string | null;
  pieces: ArmorPiece[];
  /** Échanges distincts du set : un même échange récompense souvent plusieurs pièces. */
  recipes: WikeloEquipmentRecipe[];
  available: boolean;
}

/**
 * Regroupe les pièces d'armure par set : même modèle et même variante (« Testudo Helmet Clanguard » et « Testudo Core Clanguard »).
 * Une pièce dont le nom ne suit pas ce schéma forme un set à elle seule ; les données ne sont jamais modifiées.
 */
export function groupArmorSets(items: WikeloEquipment[]): ArmorSet[] {
  const sets = new Map<string, ArmorSet>();
  for (const item of items) {
    const match = item.name.trim().match(ARMOR_PIECE_PATTERN);
    const piece = match ? ARMOR_PIECES[match[2].toLowerCase()] : undefined;
    const model = match?.[1].trim() ?? item.name.trim();
    const variant = match?.[3].trim() ?? '';
    const key = (piece ? `${model}|${variant}` : `piece|${item.name}`).toLowerCase();
    let set = sets.get(key);
    if (!set) {
      set = { key, name: piece ? [model, variant].filter(Boolean).join(' ') : item.name, manufacturer: item.manufacturer, pieces: [], recipes: [], available: false };
      sets.set(key, set);
    }
    set.manufacturer ??= item.manufacturer;
    set.pieces.push({ item, label: piece?.label ?? 'Pièce', order: piece?.order ?? 5, available: !!item.recipes?.length });
  }
  for (const set of sets.values()) {
    set.pieces.sort((left, right) => left.order - right.order || left.item.name.localeCompare(right.item.name, 'fr'));
    const recipes = new Map<string, WikeloEquipmentRecipe>();
    for (const piece of set.pieces) for (const recipe of piece.item.recipes ?? []) if (!recipes.has(recipe.id)) recipes.set(recipe.id, recipe);
    set.recipes = [...recipes.values()];
    set.available = set.pieces.some(piece => piece.available);
  }
  return [...sets.values()].sort((left, right) => left.name.localeCompare(right.name, 'fr', { sensitivity: 'base' }));
}

const SIZE_LABELS: Record<string, string> = {
  small: 'Petit', s: 'Petit', medium: 'Moyen', m: 'Moyen', large: 'Grand', l: 'Grand',
  capital: 'Capital', snub: 'Auxiliaire', vehicle: 'Véhicule'
};

/**
 * Taille affichée : le libellé de la source, sinon sa classe de taille (variantes Wikelo et PYAM, dont la source ne donne
 * que la classe). Correspondance relevée sur les vaisseaux qui ont les deux : 1-2 petit, 3 moyen, 4-5 grand, 6 et plus capital.
 * Sans l'un ni l'autre, la taille reste absente.
 */
export function shipSizeLabel(size?: string | null, sizeClass?: number | null): string | undefined {
  const label = size?.trim();
  if (label && !['undefined', '-', 'null'].includes(label.toLowerCase())) return SIZE_LABELS[label.toLowerCase()] ?? label;
  if (!sizeClass || sizeClass < 1) return undefined;
  return sizeClass <= 2 ? 'Petit' : sizeClass === 3 ? 'Moyen' : sizeClass <= 5 ? 'Grand' : 'Capital';
}
type WikeloView = 'ships' | EquipmentView;
type WikeloSort = 'name' | 'reputation';
/** Ingrédient d'un échange, tel qu'il s'affiche sur sa ligne. */
export interface WikeloChip { quantity: string | null; name: string; imageUrl?: string | null; }
/** Série d'un vaisseau Wikelo : le modèle et le nom de la série tel que le jeu l'écrit. */
export interface WikeloSeries { model: string; series: string | null; }
/** Visuel d'une carte : l'image de l'objet, sinon celle de son modèle de base ({@code base}), sinon aucune. */
export interface WikeloVisual { url: string | null; base: boolean; }

/** « Tiburon Wikelo War Special » : modèle « Tiburon », série « War Special ». Un nom sans série reste entier. */
export function wikeloSeries(name: string): WikeloSeries {
  const match = name.trim().match(/^(.*?)\s+Wikelo\s+((?:\w+\s+)?Special)$/i);
  return match ? { model: match[1], series: match[2] } : { model: name.trim(), series: null };
}

/** Nom du modèle sans le surnom de la variante : « F55 "Shadowflux" LMG » donne « F55 LMG ». */
export function baseItemName(name: string): string {
  return name.replace(/["“][^"”]*["”]/g, ' ').replace(/\s+/g, ' ').trim();
}
/** Nombre d'ingrédients montrés sur une ligne avant le « +N ». */
const ROW_CHIPS = 8;
/** Pastilles d'ingrédients sous la recherche : au plus huit, pour tenir sur une ou deux lignes. */
const TOP_INGREDIENTS = 8;
type EquipmentCharacteristic = { label: string; value: string; tone: 'general' | 'protection' | 'radiation' | 'temperature' | 'capacity' | 'weapon' };
type EquipmentPresentation = { characteristics: EquipmentCharacteristic[]; paragraphs: string[] };

@Component({
  standalone: true,
  selector: 'app-wikelo',
  imports: [FormsModule, RouterLink, A11yModule, AsyncStateComponent, NgTemplateOutlet, WikeloShipDetailsComponent, CatalogIconComponent, CraftIconComponent],
  templateUrl: './wikelo.component.html',
  // Fiches dépliées et fenêtre d'objectif : feuille séparée, sous le budget de style par fichier.
  styleUrls: ['./wikelo.component.css', './wikelo-cards.component.css', './wikelo-fiche.component.css'],
  changeDetection: ChangeDetectionStrategy.Eager
})
export class WikeloComponent implements OnInit {
  private readonly roleLabels: Record<string, string> = {
      'MEDIUM FREIGHT': 'Transport de fret moyen', 'MEDIUM FREIGHTER': 'Transport de fret moyen',
      'MEDIUM HAULER': 'Transport de fret moyen', 'LIGHT FREIGHT': 'Transport de fret léger',
      'HEAVY FREIGHT': 'Transport de fret lourd', 'ARMORED FREIGHT': 'Transport de fret blindé',
      'FREIGHT': 'Transport de fret', 'CARGO': 'Transport de fret', 'CARGO LOADER': 'Chargement de fret',
      'LIGHT FIGHTER': 'Chasseur léger', 'MEDIUM FIGHTER': 'Chasseur moyen', 'HEAVY FIGHTER': 'Chasseur lourd',
      'STEALTH FIGHTER': 'Chasseur furtif', 'SNUB FIGHTER': 'Chasseur auxiliaire',
      'HEAVY BOMBER': 'Bombardier lourd', 'BOMBER': 'Bombardier', 'STEALTH BOMBER': 'Bombardier furtif',
      'GUN SHIP': 'Canonnière', 'GUNSHIP': 'Canonnière', 'GUNBOAT': 'Canonnière',
      'HEAVY GUN SHIP': 'Canonnière lourde', 'HEAVY GUNSHIP': 'Canonnière lourde',
      'MODULAR GUNSHIP': 'Canonnière modulaire', 'MINING': 'Minage', 'HEAVY MINING': 'Minage lourd',
      'PROSPECTING': 'Prospection', 'REFINING': 'Raffinage', 'REFINERY': 'Raffinerie',
      'SALVAGE': 'Récupération', 'LIGHT SALVAGE': 'Récupération légère',
      'MEDIUM SALVAGE': 'Récupération moyenne', 'HEAVY SALVAGE': 'Récupération lourde',
      'MEDICAL': 'Médical', 'AMBULANCE': 'Ambulance', 'PATROL': 'Patrouille',
      'EXPEDITION': 'Expédition', 'EXPLORATION': 'Exploration', 'RECON': 'Reconnaissance',
      'RECONNAISSANCE': 'Reconnaissance', 'INTELLIGENCE': 'Renseignement',
      'PATHFINDER': 'Éclaireur', 'STARTER': 'Débutant', 'RACING': 'Course', 'TOURING': 'Tourisme',
      'LUXURY': 'Luxe', 'LUXURY TOURING': 'Tourisme de luxe', 'LUXURY TRANSPORT': 'Transport de luxe',
      'EXPLORER': 'Exploration', 'PASSENGER': 'Transport de passagers', 'TRANSPORTER': 'Transport',
      'MILITARY TRANSPORT': 'Transport militaire', 'MILITARY': 'Militaire',
      'LIGHT REFUELER': 'Ravitaillement léger', 'HEAVY REFUELLING': 'Ravitaillement lourd',
      'MEDIUM REFUEL': 'Ravitaillement moyen', 'MEDIUM REPAIR': 'Réparation moyenne',
      'HEAVY REPAIR': 'Réparation lourde', 'LIGHT SCIENCE': 'Recherche scientifique légère',
      'HEAVY SCIENCE': 'Recherche scientifique lourde', 'MEDIUM DATA': 'Transport de données',
      'MEDIUM CARGO': 'Transport de fret moyen', 'HEAVY CONSTRUCTION': 'Construction lourde',
      'LIGHT CARRIER': 'Porte-vaisseaux léger', 'SNUB CARRIER': 'Porte-vaisseaux auxiliaires',
      'MULTI-ROLE': 'Polyvalent', 'GENERALIST': 'Polyvalent', 'MODULAR': 'Modulaire',
      'ASSAULT': 'Assaut', 'BOARDING': 'Abordage', 'DROPSHIP': 'Transport de troupes',
      'COMBAT SUPPORT': 'Soutien au combat', 'COMBINED ARMS PLATFORM': 'Plateforme interarmes',
      'ANTI-AIR': 'Défense antiaérienne', 'ANTI-AIRCRAFT': 'Défense antiaérienne',
      'INTERDICTOR': 'Interception', 'INTERDICTION': 'Interception', 'STEALTH': 'Furtivité',
      'MINELAYER': 'Mouilleur de mines', 'INDUSTRIAL': 'Industrie', 'RECOVERY': 'Récupération',
      'REPORTING': 'Reportage', 'FRIGATE': 'Frégate', 'DESTROYER': 'Destroyer'
    };

  ships: WikeloShip[] = [];
  equipment: WikeloEquipment[] = [];
  selectedView: WikeloView = 'ships';
  private readonly equipmentPresentations = new WeakMap<WikeloEquipment, {description: string | null; manufacturer: string | null; presentation: EquipmentPresentation}>();
  expandedEquipmentId: number | null = null;
  expandedArmorSet: string | null = null;
  equipmentLoading = false;
  equipmentLoaded = false;
  equipmentError = '';
  failedImages = new Set<string>();
  catalogUnavailable = false;
  catalogShips: Ship[] = [];
  users: User[] = [];
  searchTerm = '';
  ingredientFilter = '';
  sort: WikeloSort = 'name';
  expandedShipName: string | null = null;
  selectedGoalShip: WikeloShip | null = null;
  isGoalModalOpen = false;
  goalAssignUserInput = '';
  goalAssignUserId: string | null = null;
  goalCreateStatus = '';
  isCreatingGoal = false;
  isLoading = true;
  errorMessage = '';
  canCreateGoals = false;

  constructor(
    private wikeloService: WikeloService,
    private userService: UserService,
    private shipService: ShipService,
    private goalService: GoalService,
    private authService: AuthService,
    private router: Router,
    private route: ActivatedRoute,
    private destroyRef: DestroyRef
  ) {
  }

  ngOnInit(): void {
    this.resolvePermissions();
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      this.searchTerm = params.get('q') ?? '';
      this.ingredientFilter = params.get('ing') ?? '';
      this.sort = params.get('sort') === 'reputation' ? 'reputation' : 'name';
      this.selectedView = this.resolveView(params.get('view'));
    });
    this.loadCatalogShips();
    this.loadShips();
    // Chargés dès l'arrivée : les onglets annoncent leurs résultats, et un ingrédient se cherche dans tous les échanges.
    if (!this.equipmentLoaded && !this.equipmentLoading) this.loadEquipment();
  }

  /** Dans l'espace membre, l'en-tête des outils reste collé en haut : la ligne ouverte s'arrête dessous. */
  get memberPresentation(): boolean {
    return this.router.url.startsWith('/icy/outils');
  }

  get gameVersion(): string | null {
    return this.ships.find(ship => ship.sourceVersion)?.sourceVersion ?? null;
  }

  get backToMenuLink(): string {
    return utilityRouteFor(this.router.url);
  }

  setView(view: WikeloView | 'equipment'): void {
    this.selectedView = this.resolveView(view);
    this.expandedShipName = null;
    this.expandedEquipmentId = null;
    this.expandedArmorSet = null;
    void this.router.navigate([], { relativeTo: this.route,
      queryParams: { view: this.selectedView === 'ships' ? null : this.selectedView }, queryParamsHandling: 'merge' });
    if (this.selectedView !== 'ships' && !this.equipmentLoaded && !this.equipmentLoading) this.loadEquipment();
  }

  loadEquipment(): void {
    this.equipmentError = '';
    this.equipmentLoading = true;
    this.wikeloService.getEquipment().pipe(finalize(() => this.equipmentLoading = false)).subscribe({
      next: response => { this.equipment = response.data ?? []; this.equipmentLoaded = true; },
      error: () => { this.equipmentError = 'Impossible de charger les équipements.'; }
    });
  }

  private resolveView(value: string | null): WikeloView {
    if (value === 'equipment' || value === 'weapons') return 'weapons';
    if (value === 'armor' || value === 'other') return value;
    return 'ships';
  }

  get hasOtherEquipment(): boolean { return this.equipment.some(item => item.family === 'ITEM'); }

  get categoryEquipment(): WikeloEquipment[] { return this.equipmentIn(this.equipmentView); }

  get filteredEquipment(): WikeloEquipment[] { return this.filteredEquipmentIn(this.equipmentView); }

  private get equipmentView(): EquipmentView { return this.selectedView === 'ships' ? 'weapons' : this.selectedView; }

  private equipmentIn(view: EquipmentView): WikeloEquipment[] {
    const family = view === 'armor' ? 'ARMOR' : view === 'other' ? 'ITEM' : 'FPS_WEAPON';
    return this.equipment.filter(item => item.family === family);
  }

  private filteredCache = new Map<EquipmentView, { key: string; source: WikeloEquipment[]; items: WikeloEquipment[] }>();
  private filteredEquipmentIn(view: EquipmentView): WikeloEquipment[] {
    const key = [this.searchTerm, this.ingredientFilter, this.sort].join('\u0000');
    const cached = this.filteredCache.get(view);
    if (cached && cached.key === key && cached.source === this.equipment) return cached.items;
    const search = this.normalizeName(this.searchTerm);
    const ingredient = this.normalizeName(this.ingredientFilter);
    const items = this.equipmentIn(view).filter(item => {
      const recipes = item.recipes ?? [];
      if (ingredient && !recipes.some(recipe => recipe.ingredients.some(entry => this.normalizeName(entry.name) === ingredient))) return false;
      return !search || [item.name, item.manufacturer ?? '', item.description ?? '',
        ...recipes.flatMap(recipe => [recipe.name, ...recipe.ingredients.map(entry => entry.name), ...recipe.rewards.map(reward => reward.name)])]
        .some(value => this.normalizeName(value).includes(search));
    }).sort((left, right) => {
      const availability = Number((right.recipes?.length ?? 0) > 0) - Number((left.recipes?.length ?? 0) > 0);
      const gain = this.sort === 'reputation' ? this.equipmentGain(right) - this.equipmentGain(left) : 0;
      return availability || gain || left.name.localeCompare(right.name, 'fr', {sensitivity: 'base'});
    });
    this.filteredCache.set(view, { key, source: this.equipment, items });
    return items;
  }

  /** Réputation la plus élevée rapportée par un échange de l'équipement ; 0 quand la source n'en annonce pas. */
  equipmentGain(item: WikeloEquipment): number {
    return Math.max(0, ...(item.recipes ?? []).map(recipe => recipe.reputationGain ?? 0));
  }

  /** Armes : celles qu'un échange permet d'obtenir, puis les autres. */
  get availableEquipment(): WikeloEquipment[] { return this.filteredEquipment.filter(item => !!item.recipes?.length); }
  get unavailableEquipment(): WikeloEquipment[] { return this.filteredEquipment.filter(item => !item.recipes?.length); }

  private armorSetCache: { source: WikeloEquipment[]; sets: ArmorSet[] } | null = null;
  /** Sets d'armure dont au moins une pièce correspond à la recherche. */
  get filteredArmorSets(): ArmorSet[] {
    const source = this.filteredEquipmentIn('armor');
    const cached = this.armorSetCache;
    // La liste filtrée change d'instance à chaque changement de recherche, d'ingrédient ou de tri.
    if (cached && cached.source === source) return cached.sets;
    const sets = groupArmorSets(source);
    // Le tri par nom de set est celui du regroupement ; par réputation, le meilleur échange du set passe devant.
    const gain = (set: ArmorSet) => Math.max(0, ...set.recipes.map(recipe => recipe.reputationGain ?? 0));
    if (this.sort === 'reputation') sets.sort((left, right) => gain(right) - gain(left));
    this.armorSetCache = { source, sets };
    return sets;
  }
  get availableArmorSets(): ArmorSet[] { return this.filteredArmorSets.filter(set => set.available); }
  get unavailableArmorSets(): ArmorSet[] { return this.filteredArmorSets.filter(set => !set.available); }

  toggleArmorSet(key: string): void {
    this.expandedArmorSet = this.expandedArmorSet === key ? null : key;
  }

  /** Nombre de résultats d'un onglet avec les filtres en cours ; absent tant que ses données ne sont pas chargées. */
  tabCount(view: WikeloView): number | null {
    if (view === 'ships') return this.isLoading || this.errorMessage ? null : this.filteredShips.length;
    if (!this.equipmentLoaded) return null;
    return view === 'armor' ? this.filteredArmorSets.length : this.filteredEquipmentIn(view).length;
  }

  /** « 1 échange », « 47 échanges ». */
  counted(count: number | null, noun: string): string { return `${count ?? 0} ${noun}${(count ?? 0) > 1 ? 's' : ''}`; }

  private optionCache: { ships: WikeloShip[]; equipment: WikeloEquipment[]; names: string[] } | null = null;
  /** Ingrédients demandés par au moins un échange, tous onglets confondus. */
  get ingredientOptions(): string[] {
    const cached = this.optionCache;
    if (cached && cached.ships === this.ships && cached.equipment === this.equipment) return cached.names;
    const names = new Map<string, string>();
    const add = (name: string) => { const key = this.normalizeName(name); if (key && !names.has(key)) names.set(key, name.trim()); };
    for (const ship of this.ships) this.shipChips(ship).forEach(chip => add(chip.name));
    for (const item of this.equipment) for (const recipe of item.recipes ?? []) recipe.ingredients.forEach(entry => add(entry.name));
    const sorted = [...names.values()].sort((left, right) => left.localeCompare(right, 'fr', { sensitivity: 'base' }));
    this.optionCache = { ships: this.ships, equipment: this.equipment, names: sorted };
    return sorted;
  }

  private seriesCache = new WeakMap<WikeloShip, WikeloSeries>();
  series(ship: WikeloShip): WikeloSeries {
    let series = this.seriesCache.get(ship);
    if (!series) { series = wikeloSeries(ship.shipName); this.seriesCache.set(ship, series); }
    return series;
  }

  private topCache: { view: WikeloView; ships: WikeloShip[]; equipment: WikeloEquipment[]; top: Array<{ name: string; count: number; imageUrl: string | null }> } | null = null;
  /**
   * Ingrédients les plus demandés de l'onglet ouvert, avec leur visuel quand il existe. Le nombre est celui des cartes de
   * l'onglet qui le demandent : c'est ce que le filtre affiche une fois la pastille choisie.
   */
  get topIngredients(): Array<{ name: string; count: number; imageUrl: string | null }> {
    const view = this.selectedView;
    const cached = this.topCache;
    if (cached && cached.view === view && cached.ships === this.ships && cached.equipment === this.equipment) return cached.top;
    const names = (recipes: WikeloEquipmentRecipe[]) => recipes.flatMap(recipe => recipe.ingredients.map(entry => ({ name: entry.name, imageUrl: entry.imageUrl ?? null })));
    // Une entrée par carte affichée : un échange de vaisseau, une arme, un set d'armure.
    const cards: Array<Array<{ name: string; imageUrl?: string | null }>> = view === 'ships' ? this.ships.map(ship => this.shipChips(ship))
      : view === 'armor' ? groupArmorSets(this.equipmentIn('armor')).map(set => names(set.recipes))
      : this.equipmentIn(view).map(item => names(item.recipes ?? []));
    const found = new Map<string, { name: string; count: number; imageUrl: string | null }>();
    for (const card of cards) {
      const seen = new Set<string>();
      for (const chip of card) {
        const key = this.normalizeName(chip.name);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const entry = found.get(key) ?? { name: chip.name.trim(), count: 0, imageUrl: null };
        entry.count++;
        entry.imageUrl ??= chip.imageUrl ?? null;
        found.set(key, entry);
      }
    }
    // Un ingrédient demandé par une seule carte n'est pas un raccourci utile.
    const ranked = [...found.values()].filter(entry => entry.count > 1)
      .sort((left, right) => right.count - left.count || left.name.localeCompare(right.name, 'fr'));
    // Des ex æquo à cheval sur la limite sortent tous : en garder une partie serait un choix arbitraire.
    const cut = ranked.length > TOP_INGREDIENTS ? ranked[TOP_INGREDIENTS].count : 0;
    const top = ranked.slice(0, TOP_INGREDIENTS).filter(entry => entry.count > cut);
    this.topCache = { view, ships: this.ships, equipment: this.equipment, top };
    return top;
  }

  private imageIndexCache: { ships: WikeloShip[]; equipment: WikeloEquipment[]; images: Map<string, string> } | null = null;
  /** Visuels connus par nom d'objet : ingrédients des échanges, puis fiches d'équipement. */
  private get imageIndex(): Map<string, string> {
    const cached = this.imageIndexCache;
    if (cached && cached.ships === this.ships && cached.equipment === this.equipment) return cached.images;
    const images = new Map<string, string>();
    const add = (name: string, url: string | null | undefined) => {
      const key = this.normalizeName(name);
      if (url && key && !images.has(key)) images.set(key, url);
    };
    for (const ship of this.ships) for (const entry of ship.ingredients ?? []) add(entry.name, entry.imageUrl);
    for (const item of this.equipment) for (const recipe of item.recipes ?? []) for (const entry of recipe.ingredients) add(entry.name, entry.imageUrl);
    for (const item of this.equipment) add(item.name, item.imageUrl);
    this.imageIndexCache = { ships: this.ships, equipment: this.equipment, images };
    return images;
  }

  /** Visuel d'un ingrédient : le sien, sinon celui du même objet vu dans un autre échange. */
  chipImage(chip: { name: string; imageUrl?: string | null }): string | null {
    const known = this.imageIndex.get(this.normalizeName(chip.name));
    return [chip.imageUrl, known].find(url => !!url && !this.failedImages.has(url)) ?? null;
  }

  /** Image du vaisseau, sinon celle du modèle du catalogue dont il porte le nom (« ATLS Orange Line » : « ATLS »). */
  shipVisual(ship: WikeloShip): WikeloVisual {
    const own = this.getShipImage(ship.shipName, ship.rewardUuid, ship.rewardImageUrl);
    if (own) return { url: own, base: false };
    const image = this.baseShip(ship)?.imageUrl;
    const usable = !!image && !image.includes('/catalog-fallback.svg') && !this.failedImages.has(image);
    return { url: usable ? image : null, base: usable };
  }

  private baseShipCache: { catalog: Ship[]; found: WeakMap<WikeloShip, Ship | null> } | null = null;
  /** Modèle du catalogue dont le nom entier, le plus long possible, se lit dans celui de l'offre. */
  private baseShip(ship: WikeloShip): Ship | null {
    if (this.baseShipCache?.catalog !== this.catalogShips) this.baseShipCache = { catalog: this.catalogShips, found: new WeakMap() };
    const found = this.baseShipCache.found;
    if (!found.has(ship)) {
      const words = (value: string) => ` ${value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
      const offer = words(ship.shipName);
      const base = this.catalogShips
        .filter(candidate => words(candidate.name).length > 4 && offer.includes(words(candidate.name)))
        .sort((left, right) => right.name.length - left.name.length)[0] ?? null;
      found.set(ship, base);
    }
    return found.get(ship) ?? null;
  }

  /**
   * Image de l'équipement, sinon celle de son modèle de base : l'ingrédient de l'échange qui est le même modèle,
   * puis une autre variante de ce modèle. Une pièce d'armure n'emprunte jamais l'image d'une autre pièce.
   */
  equipmentVisual(item: WikeloEquipment): WikeloVisual {
    const own = this.equipmentImage(item);
    if (own) return { url: own, base: false };
    // Même modèle : même nom sans le surnom de la variante ; pour une armure, même modèle et même pièce.
    const identity = (name: string) => {
      const piece = name.trim().match(ARMOR_PIECE_PATTERN);
      return this.normalizeName(piece ? `${piece[1]} ${ARMOR_PIECES[piece[2].toLowerCase()].label}` : baseItemName(name));
    };
    const model = identity(item.name);
    const sameModel = (name: string) => name !== item.name && identity(name) === model;
    for (const recipe of item.recipes ?? []) for (const entry of recipe.ingredients) {
      const url = sameModel(entry.name) ? this.chipImage(entry) : null;
      if (url) return { url, base: true };
    }
    const sibling = this.equipment.find(other => other.family === item.family && sameModel(other.name) && !!this.equipmentImage(other));
    return sibling ? { url: this.equipmentImage(sibling), base: true } : { url: null, base: false };
  }

  /** Visuels des pièces du set, dans l'ordre : chaque pièce garde son image, sinon celle de son modèle de base. */
  armorVisuals(set: ArmorSet): WikeloVisual[] {
    return set.pieces.map(piece => this.equipmentVisual(piece.item)).filter(visual => !!visual.url);
  }

  /** La faveur est la monnaie de Wikelo : elle garde sa tuile dorée, faute d'image au catalogue. */
  isFavor(name: string): boolean { return /^wikelo favor$/i.test(name.trim()); }

  sameIngredient(name: string): boolean { return this.normalizeName(name) === this.normalizeName(this.ingredientFilter); }

  get openShip(): WikeloShip | null {
    return this.expandedShipName ? this.ships.find(ship => this.offerKey(ship) === this.expandedShipName) ?? null : null;
  }

  get openEquipment(): WikeloEquipment | null {
    return this.expandedEquipmentId === null ? null : this.equipment.find(item => item.id === this.expandedEquipmentId) ?? null;
  }

  get openArmorSet(): ArmorSet | null {
    return this.expandedArmorSet ? this.filteredArmorSets.find(set => set.key === this.expandedArmorSet) ?? null : null;
  }

  closeFiche(): void { this.collapse(); }

  get hasFilters(): boolean { return !!this.searchTerm.trim() || !!this.ingredientFilter; }

  private chipCache = new WeakMap<WikeloShip, WikeloChip[]>();
  /** Coût d'un échange de vaisseau : le détail publié, sinon le texte de la source. */
  shipChips(ship: WikeloShip): WikeloChip[] {
    let chips = this.chipCache.get(ship);
    if (!chips) {
      chips = ship.ingredients?.length
        ? ship.ingredients.map(ingredient => ({ name: ingredient.name, quantity: quantityLabel(ingredient.quantity),
            imageUrl: ingredient.imageUrl ?? bundledWikeloImage(ingredient.uuid, ingredient.name) }))
        : this.ingredientDetails(ship).map(entry => ({ ...entry, imageUrl: bundledWikeloImage(null, entry.name) }));
      this.chipCache.set(ship, chips);
    }
    return chips;
  }

  private recipeChipCache = new WeakMap<WikeloEquipmentRecipe, WikeloChip[]>();
  recipeChips(recipe: WikeloEquipmentRecipe | undefined): WikeloChip[] {
    if (!recipe) return [];
    let chips = this.recipeChipCache.get(recipe);
    if (!chips) {
      chips = recipe.ingredients.map(entry => ({ name: entry.name, quantity: quantityLabel(entry.quantity),
        imageUrl: entry.imageUrl ?? bundledWikeloImage(entry.uuid, entry.name) }));
      this.recipeChipCache.set(recipe, chips);
    }
    return chips;
  }

  shownChips(chips: WikeloChip[]): WikeloChip[] { return chips.length > ROW_CHIPS ? chips.slice(0, ROW_CHIPS - 1) : chips; }
  hiddenChips(chips: WikeloChip[]): number { return chips.length > ROW_CHIPS ? chips.length - ROW_CHIPS + 1 : 0; }

  quantity(value: string | null | undefined): string | null { return quantityLabel(value); }

  /** Constructeur, rôle et taille de la fiche catalogue ; le constructeur de l'offre quand la fiche manque. */
  shipSubtitle(ship: WikeloShip, catalog: Ship | null): string {
    return [catalog?.brand?.name ?? ship.rewardManufacturer, catalog?.focus, catalog?.size].filter(Boolean).join(' · ');
  }

  equipmentSubtitle(item: WikeloEquipment): string {
    const type = this.equipmentPresentation(item).characteristics.find(feature => feature.label === 'Type')?.value;
    const family = item.family === 'FPS_WEAPON' ? 'Arme' : item.family === 'ARMOR' ? 'Armure' : 'Vêtement';
    return [type ?? family, this.knownManufacturer(item.manufacturer)].filter(Boolean).join(' · ');
  }

  armorSubtitle(set: ArmorSet): string {
    return [this.knownManufacturer(set.manufacturer), set.pieces.map(piece => piece.label).join(', ')].filter(Boolean).join(' · ');
  }

  /** La source écrit « Unknown » quand elle ne connaît pas le fabricant : rien n'est alors affiché. */
  private knownManufacturer(value: string | null | undefined): string | null {
    const name = value?.trim();
    return name && !['unknown', 'inconnu'].includes(name.toLowerCase()) ? name : null;
  }

  equipmentPresentation(item: WikeloEquipment): EquipmentPresentation {
    const cached = this.equipmentPresentations.get(item);
    if (cached?.description === item.description && cached.manufacturer === item.manufacturer) return cached.presentation;
    const fields: Record<string, {label: string; tone: EquipmentCharacteristic['tone']}> = {
      typedarticle: {label: 'Type', tone: 'general'}, typeditem: {label: 'Type', tone: 'general'}, typedobjet: {label: 'Type', tone: 'general'},
      typedarme: {label: 'Type', tone: 'general'}, type: {label: 'Type', tone: 'general'},
      fabricant: {label: 'Fabricant', tone: 'general'}, classe: {label: 'Classe', tone: 'general'},
      reductiondesdegats: {label: 'Réduction des dégâts', tone: 'protection'},
      temperaturedefonctionnement: {label: 'Température', tone: 'temperature'},
      indicethermique: {label: 'Température', tone: 'temperature'}, indicetemporaire: {label: 'Température', tone: 'temperature'},
      protectioncontrelesradiations: {label: 'Protection aux radiations', tone: 'radiation'},
      neutralisationdesradiations: {label: 'Neutralisation des radiations', tone: 'radiation'},
      capacitedecharge: {label: 'Capacité de charge', tone: 'capacity'}, capacitedetransport: {label: 'Capacité de transport', tone: 'capacity'},
      tauxdabsorptiondesradiations: {label: 'Absorption des radiations', tone: 'radiation'},
      tauxdedecontamination: {label: 'Décontamination', tone: 'radiation'},
      compatibilite: {label: 'Compatibilité', tone: 'capacity'},
      compatibilitedusacados: {label: 'Compatibilité du sac à dos', tone: 'capacity'},
      compatibleaveclessacsados: {label: 'Sac à dos compatible', tone: 'capacity'},
      compatibleaveclesacsados: {label: 'Sac à dos compatible', tone: 'capacity'},
      compatibleaveclesacados: {label: 'Sac à dos compatible', tone: 'capacity'},
      capaciteduchargeur: {label: 'Chargeur', tone: 'capacity'}, tailleduchargeur: {label: 'Chargeur', tone: 'capacity'},
      capacitedelabatterie: {label: 'Batterie', tone: 'capacity'},
      cadencedetir: {label: 'Cadence de tir', tone: 'weapon'}, porteeeffective: {label: 'Portée effective', tone: 'weapon'},
      degats: {label: 'Dégâts', tone: 'weapon'}, poids: {label: 'Poids', tone: 'general'}
    };
    const characteristics: EquipmentCharacteristic[] = [];
    const paragraphs: string[] = [];
    let paragraph: string[] = [];
    const flushParagraph = () => { if (paragraph.length) paragraphs.push(paragraph.join(' ')); paragraph = []; };
    for (const rawLine of (item.description ?? '').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) { flushParagraph(); continue; }
      const pair = line.match(/^([^:]{1,80})\s*:\s*(.+)$/);
      const key = pair ? this.normalizeName(pair[1]) : '';
      const field = fields[key];
      if (pair && field) {
        flushParagraph();
        // The manufacturer already appears beside the title when supplied separately.
        if (key !== 'fabricant' || !item.manufacturer) characteristics.push({...field, value: pair[2].trim()});
      } else paragraph.push(line);
    }
    flushParagraph();
    const presentation = {characteristics, paragraphs};
    this.equipmentPresentations.set(item, {description: item.description, manufacturer: item.manufacturer, presentation});
    return presentation;
  }

  equipmentReputation(value: string | null): string | null {
    if (!value?.trim()) return null;
    return value.trim().toLowerCase() === 'none' ? 'Aucune' : value.trim();
  }

  equipmentImage(item: WikeloEquipment): string | null {
    return item.imageUrl && !this.failedImages.has(item.imageUrl) ? item.imageUrl : null;
  }

  toggleEquipment(id: number): void {
    this.expandedEquipmentId = this.expandedEquipmentId === id ? null : id;
  }

  private shipCache: { key: string; source: WikeloShip[]; ships: WikeloShip[] } | null = null;
  get filteredShips(): WikeloShip[] {
    const key = [this.searchTerm, this.ingredientFilter, this.sort].join('\u0000');
    if (this.shipCache && this.shipCache.key === key && this.shipCache.source === this.ships) return this.shipCache.ships;
    const ships = this.matchingShips();
    if (this.sort === 'reputation') ships.sort((left, right) => (right.reputationGain ?? 0) - (left.reputationGain ?? 0));
    this.shipCache = { key, source: this.ships, ships };
    return ships;
  }

  private matchingShips(): WikeloShip[] {
    const normalizedSearch = this.normalizeName(this.searchTerm);
    const ingredient = this.normalizeName(this.ingredientFilter);
    const wanted = ingredient
      ? this.ships.filter(ship => this.shipChips(ship).some(chip => this.normalizeName(chip.name) === ingredient))
      : [...this.ships];
    if (!normalizedSearch) return wanted;

    return wanted.filter((ship) => {
      const name = this.normalizeName(ship.shipName);
      const components = this.normalizeName(ship.componentsText ?? '');
      const cost = this.normalizeName(ship.costText ?? '');
      // Matériaux de fabrication et équipement détaillé : cherchables comme le coût et l'équipement publiés.
      const details = this.normalizeName([
        ...(ship.ingredients ?? []).flatMap(ingredient => (ingredient.craft?.slots ?? []).flatMap(slot => slot.options.map(material => material.name))),
        ...(ship.equipment ?? []).map(item => item.name)
      ].join(' '));
      return name.includes(normalizedSearch) || components.includes(normalizedSearch) || cost.includes(normalizedSearch)
        || details.includes(normalizedSearch) || this.normalizeName(this.missionName(ship)).includes(normalizedSearch)
        || this.shipChips(ship).some(chip => this.normalizeName(chip.name).includes(normalizedSearch));
    });
  }

  getShipImage(shipName: string, rewardUuid?: string, rewardImageUrl?: string | null): string | null {
    const image = this.getCatalogShip(shipName, rewardUuid)?.imageUrl;
    if (image && !image.includes('/catalog-fallback.svg') && !this.failedImages.has(image)) return image;
    return rewardImageUrl && !this.failedImages.has(rewardImageUrl) ? rewardImageUrl : null;
  }

  getCatalogShip(shipName: string, rewardUuid?: string): Ship | null {
    if (rewardUuid) {
      const exactReward = this.catalogShips.find(ship => ship.externalId === rewardUuid);
      return exactReward ? this.presentCatalogShip(exactReward) : null;
    }
    const target = this.normalizeName(shipName);
    const exact = this.catalogShips.find(ship => this.normalizeName(ship.name) === target);
    return exact ? this.presentCatalogShip(exact) : null;
  }

  offerKey(ship: WikeloShip): string {
    return ship.missionId + ':' + ship.rewardUuid;
  }

  private presentCatalogShip(ship: Ship): Ship {
    return {
      ...ship,
      focus: ship.focus?.split('/').map(role => this.roleLabels[role.trim().toUpperCase()] ?? role.trim()).join(' / '),
      size: shipSizeLabel(ship.size, ship.sizeClass)
    };
  }

  @HostListener('document:keydown.escape')
  closeDetailsOnEscape(): void {
    if (!this.isGoalModalOpen) { this.expandedShipName = null; this.expandedEquipmentId = null; this.expandedArmorSet = null; }
  }

  ingredientDetails(ship: WikeloShip): Array<{ name: string; quantity: string | null }> {
    return this.ingredients(ship).map(value => this.itemDetails(value));
  }

  equipmentDetails(ship: WikeloShip): Array<{ category: string; name: string; quantity: string | null; grade: string | null }> {
    return textEquipment(ship.componentsText);
  }

  missionName(ship: WikeloShip): string {
    return (ship.missionText ?? '').replace(/^Mission:\s*/i, '')
      .split(/\s*(?:-\s*)?(?:Cost|Reputation):/i)[0].trim() || 'Non renseignée';
  }

  private itemDetails(value: string): { name: string; quantity: string | null } {
    return itemDetails(value);
  }

  toggleDetails(shipName: string): void {
    this.expandedShipName = this.expandedShipName === shipName ? null : shipName;
  }

  isExpanded(shipName: string): boolean {
    return this.expandedShipName === shipName;
  }

  toParts(value: string | null | undefined): string[] {
    return toParts(value);
  }

  setSearchTerm(value: string): void {
    this.searchTerm = value;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { q: value || null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  clearSearch(): void {
    this.setSearchTerm('');
  }

  setIngredient(value: string): void {
    this.ingredientFilter = value;
    this.collapse();
    void this.router.navigate([], { relativeTo: this.route, queryParams: { ing: value || null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  setSort(value: WikeloSort): void {
    this.sort = value;
    this.collapse();
    void this.router.navigate([], { relativeTo: this.route, queryParams: { sort: value === 'name' ? null : value }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  clearFilters(): void {
    this.searchTerm = '';
    this.ingredientFilter = '';
    this.collapse();
    void this.router.navigate([], { relativeTo: this.route, queryParams: { q: null, ing: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  private collapse(): void {
    this.expandedShipName = null;
    this.expandedEquipmentId = null;
    this.expandedArmorSet = null;
  }

  openGoalModal(ship: WikeloShip): void {
    if (!this.canCreateGoals) return;
    this.selectedGoalShip = ship;
    this.goalAssignUserInput = '';
    this.goalAssignUserId = null;
    this.goalCreateStatus = '';
    this.isGoalModalOpen = true;
  }

  closeGoalModal(): void {
    if (this.isCreatingGoal) return;
    this.isGoalModalOpen = false;
    this.selectedGoalShip = null;
    this.goalAssignUserInput = '';
    this.goalAssignUserId = null;
  }

  onGoalUserInputChange(): void {
    const value = this.goalAssignUserInput.trim().toLowerCase();
    if (!value) {
      this.goalAssignUserId = null;
      return;
    }
    const matchedUser = this.users.find((user) => (user.username ?? '').toLowerCase() === value);
    this.goalAssignUserId = matchedUser?.id ?? null;
  }

  getGoalPreviewIngredients(): Array<{ name: string; target: number }> {
    if (!this.selectedGoalShip) return [];
    return this.ingredients(this.selectedGoalShip).map(part => this.parseIngredient(part))
      .filter((part): part is { name: string; target: number } => part !== null);
  }

  async confirmCreateGoal(): Promise<void> {
    if (!this.selectedGoalShip || this.isCreatingGoal || !this.canCreateGoals) return;
    if (this.goalAssignUserInput.trim() && !this.goalAssignUserId) {
      this.goalCreateStatus = 'Choisissez un joueur de la liste ou laissez le champ vide.';
      return;
    }

    this.goalCreateStatus = '';
    this.isCreatingGoal = true;
    try {
      const ingredients = this.getGoalPreviewIngredients();
      if (!ingredients.length || ingredients.length !== this.ingredients(this.selectedGoalShip).length) {
        this.goalCreateStatus = 'Les quantités de cette recette nécessitent un objectif manuel.';
        return;
      }
      const parentPayload = {
        name: `Wikelo - ${this.selectedGoalShip.shipName}`,
        description: `Objectif Wikelo pour ${this.selectedGoalShip.shipName}`,
        target: Math.max(ingredients.length, 1),
        current: 0,
        parentId: null,
        pinned: false,
        userId: this.goalAssignUserId
      };

      const parentGoal = await firstValueFrom(this.goalService.addGoal(parentPayload));
      const parentId = this.resolveGoalIdFromResponse(parentGoal)
        ?? await this.resolveCreatedParentId(parentPayload.name, this.goalAssignUserId);

      if (!parentId) {
        throw new Error('Creation du parent impossible (id manquant).');
      }

      for (const ingredient of ingredients) {
        const childPayload = {
          name: ingredient.name,
          description: `Ingredient Wikelo pour ${this.selectedGoalShip.shipName}`,
          target: ingredient.target,
          current: 0,
          parentId,
          pinned: false,
          userId: this.goalAssignUserId
        };
        await firstValueFrom(this.goalService.addGoal(childPayload));
      }

      this.goalCreateStatus = 'Objectif créé avec succès.';
      this.isCreatingGoal = false;
      this.closeGoalModal();
    } catch (error) {
      console.error(error);
      this.goalCreateStatus = 'La création de l’objectif a échoué. Vérifiez les objectifs existants avant de réessayer.';
    } finally {
      this.isCreatingGoal = false;
    }
  }

  loadShips(): void {
    this.errorMessage = '';
    this.isLoading = true;
    this.wikeloService.getShips()
      .pipe(finalize(() => this.isLoading = false))
      .subscribe({
        next: (response) => {
          this.ships = response.data ?? [];
          this.expandedShipName = null;
        },
        error: () => {
          this.errorMessage = 'Impossible de charger le catalogue Wikelo. Réessayez dans quelques instants.';
        }
      });
  }

  private resolvePermissions(): void {
    if (!this.authService.hasToken()) {
      this.canCreateGoals = false;
      return;
    }

    this.userService.getMyProfile().subscribe({
      next: (response) => {
        const roles = (response?.data?.roles ?? []).map((role) => (role ?? '').toUpperCase());
        this.canCreateGoals = roles.includes('ADMIN');
        if (this.canCreateGoals) {
          this.loadUsers();
        }
      },
      error: () => {
        this.canCreateGoals = false;
      }
    });
  }

  private loadCatalogShips(): void {
    this.shipService.getAllShips().subscribe({
      next: (response) => {
        this.catalogShips = response.data ?? [];
      },
      error: () => {
        this.catalogShips = [];
        this.catalogUnavailable = true;
      }
    });
  }

  private loadUsers(): void {
    this.userService.getAllUsers().subscribe({
      next: (response) => {
        this.users = response?.data ?? [];
      },
      error: () => {
        this.users = [];
      }
    });
  }

  imageFailed(url: string): void { this.failedImages.add(url); }

  ingredients(ship: WikeloShip): string[] {
    return splitIngredients(ship.costText);
  }

  private normalizeName(value: string): string {
    return (value ?? '')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  }

  private parseIngredient(rawValue: string): { name: string; target: number } | null {
    const cleaned = (rawValue ?? '').trim();
    const matched = cleaned.match(/^(\d{1,3}(?:,\d{3})+|\d+)\s*(?:[xX×]\s*|\s+(SCU)\s+)(.+)$/i);
    if (matched) {
      return {
        target: Number.parseInt(matched[1].replace(/,/g, ''), 10),
        name: matched[3].trim() + (matched[2] ? ' (SCU)' : '')
      };
    }
    return null;
  }

  private resolveGoalIdFromResponse(response: any): number | null {
    const directId = Number(response?.id);
    if (Number.isFinite(directId) && directId > 0) return directId;

    const dataId = Number(response?.data?.id);
    if (Number.isFinite(dataId) && dataId > 0) return dataId;

    const nestedId = Number(response?.goal?.id);
    if (Number.isFinite(nestedId) && nestedId > 0) return nestedId;

    return null;
  }

  private async resolveCreatedParentId(name: string, userId: string | null): Promise<number | null> {
    const normalizedName = (name ?? '').trim();
    for (let attempt = 0; attempt < 3; attempt++) {
      const goals = await firstValueFrom(this.goalService.getAllGoals());
      const matches = (goals ?? [])
        .filter((goal: Goal) =>
          goal.parentId === null
          && (goal.name ?? '').trim() === normalizedName
          && (goal.userId ?? null) === (userId ?? null))
        .sort((left, right) => {
          const leftDate = new Date(left.createdAt ?? 0).getTime();
          const rightDate = new Date(right.createdAt ?? 0).getTime();
          if (rightDate !== leftDate) return rightDate - leftDate;
          return (right.id ?? 0) - (left.id ?? 0);
        });

      if (matches.length) return matches[0].id;
      await this.wait(120);
    }

    return null;
  }

  private wait(delayMs: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}
