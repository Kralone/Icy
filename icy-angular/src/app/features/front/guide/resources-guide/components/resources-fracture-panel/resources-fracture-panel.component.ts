import { ChangeDetectionStrategy, Component, ElementRef, OnInit, PLATFORM_ID, computed, inject, signal, viewChild } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../../../../../core/services/auth/auth.service';
import { MiningFractureService, SavedMiningFit } from '../../../../../../core/services/mining/mining-fracture.service';
import { AsyncStateComponent } from '../../../../../../shared/async-state/async-state.component';
import {
  FractureGadget, FractureLaser, FractureModifiers, FractureModule, ModuleUse,
  activeStates, assess, bestState, fitState, gadgetsThatBreak, maxResistanceAmong
} from './fracture';
import { CHART_HEIGHT, CHART_WIDTH, fractureChart, limitsAt } from './fracture-chart';
import {
  FitDraft, FractureCatalog, MAX_SHIPS, PresetHead, SHIP_PRESETS, ShipDraft, ShipPreset,
  defaultDraft, describeShips, headLabels, lasersFor, newShip, normalizeDraft, presetById, resolveFit, withLaser
} from './fracture-fit';

interface HeadView {
  slot: PresetHead;
  label: string;
  laser: FractureLaser | null;
  options: FractureLaser[];
  modules: (FractureModule | null)[];
  stats: { label: string; value: string }[];
}

interface ShipView {
  preset: ShipPreset;
  imageUrl: string | null;
  heads: HeadView[];
}

const DRAFT_STORAGE_KEY = 'iceforge.fracture.fit';
const MAX_FIT_NAME = 60;

/** Calculateur de fracture : le caillou scanné face au fit, le verdict, l'abaque et les fits enregistrés. */
@Component({
  selector: 'front-resources-fracture-panel',
  standalone: true,
  imports: [AsyncStateComponent, RouterLink],
  templateUrl: './resources-fracture-panel.component.html',
  styleUrls: ['./resources-fracture-panel.component.css', './resources-fracture-abacus.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ResourcesFracturePanelComponent implements OnInit {
  private readonly fracture = inject(MiningFractureService);
  private readonly auth = inject(AuthService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly plot = viewChild<ElementRef<HTMLElement>>('plot');

  readonly presets = SHIP_PRESETS;
  readonly maxShips = MAX_SHIPS;
  readonly maxFitName = MAX_FIT_NAME;
  readonly chartWidth = CHART_WIDTH;
  readonly chartHeight = CHART_HEIGHT;
  readonly tableResistances = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

  readonly loading = signal(true);
  readonly loadError = signal(false);
  readonly catalog = signal<FractureCatalog | null>(null);

  /** Saisie brute : vide tant que le joueur n'a rien lu au scanner. */
  readonly massInput = signal('');
  readonly resistanceInput = signal('');
  readonly draft = signal<FitDraft>({ ships: [], gadget: null });

  readonly loggedIn = signal(false);
  readonly savedFits = signal<SavedMiningFit[]>([]);
  readonly fitsError = signal('');
  readonly fitName = signal('');
  readonly saving = signal(false);
  readonly fitMessage = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);
  readonly pendingDeleteId = signal<number | null>(null);

  /** Résistance survolée sur l'abaque, en %. */
  readonly hoverResistance = signal<number | null>(null);

  readonly mass = computed(() => parseNumber(this.massInput(), 0, 100_000_000));
  readonly resistance = computed(() => parseNumber(this.resistanceInput(), 0, 100));
  readonly massInvalid = computed(() => this.massInput().trim() !== '' && (this.mass() === null || this.mass() === 0));
  readonly resistanceInvalid = computed(() => this.resistanceInput().trim() !== '' && this.resistance() === null);
  readonly rock = computed(() => {
    const mass = this.mass();
    const resistance = this.resistance();
    return mass !== null && mass > 0 && resistance !== null ? { mass, resistance } : null;
  });

  readonly fit = computed(() => {
    const catalog = this.catalog();
    return catalog ? resolveFit(this.draft(), catalog) : { heads: [], gadget: null };
  });
  readonly passive = computed(() => fitState(this.fit(), false));
  /** États atteints en allumant des modules actifs : le meilleur dépend de la résistance du caillou. */
  readonly states = computed(() => activeStates(this.fit()));
  /** Meilleure combinaison de modules actifs à la résistance saisie (à 0 % tant qu'elle manque). */
  readonly boosted = computed(() => bestState(this.resistance() ?? 0, this.states()));
  readonly hasHeads = computed(() => this.fit().heads.some(head => head.laser !== null));
  readonly assessment = computed(() => {
    const rock = this.rock();
    return rock ? assess(rock, this.fit()) : null;
  });
  /** Gadgets qui suffiraient, quand le fit ne casse pas le caillou. */
  readonly gadgetHints = computed(() => {
    const rock = this.rock();
    const catalog = this.catalog();
    if (!rock || !catalog || this.assessment()?.status !== 'not-breakable') return [];
    return gadgetsThatBreak(rock, this.fit(), catalog.gadgets);
  });
  /** Résistance la plus haute que le fit charge à la masse saisie, modules actifs compris. */
  readonly resistanceCeiling = computed(() => {
    const rock = this.rock();
    return rock ? maxResistanceAmong(rock.mass, this.states()) : null;
  });
  /** Consigne quand le verdict dépend des modules actifs : lesquels allumer, lesquels laisser éteints. */
  readonly activation = computed(() => {
    const result = this.assessment();
    if (!result || result.status !== 'breakable-active') return null;
    const labels = headLabels(this.draft());
    return {
      on: describeUses(result.toActivate, result.toKeepOff, labels, module => this.activeModuleLabel(module)),
      off: describeUses(result.toKeepOff, result.toActivate, labels, module => this.shortName(module.name))
    };
  });

  readonly chart = computed(() => fractureChart({ passive: this.passive(), boosted: this.states(), rock: this.rock() }));
  readonly hover = computed(() => {
    const resistance = this.hoverResistance();
    return resistance === null ? null : { resistance, x: (resistance / 100) * CHART_WIDTH, ...limitsAt(resistance, this.passive(), this.states()) };
  });
  readonly table = computed(() => this.tableResistances.map(resistance => ({ resistance, ...limitsAt(resistance, this.passive(), this.states()) })));

  readonly ships = computed<ShipView[]>(() => {
    const catalog = this.catalog();
    if (!catalog) return [];
    const lasers = new Map(catalog.lasers.map(laser => [laser.key, laser]));
    const modules = new Map(catalog.modules.map(module => [module.key, module]));
    return this.draft().ships.flatMap(ship => {
      const preset = presetById(ship.preset);
      if (!preset) return [];
      return [{
        preset,
        imageUrl: catalog.ships.find(entry => preset.match.test(entry.name))?.imageUrl ?? null,
        heads: ship.heads.map((head, index) => {
          const slot = preset.heads[index];
          const laser = head.laser ? lasers.get(head.laser) ?? null : null;
          return {
            slot,
            label: `${preset.heads.length > 1 ? `Tête ${index + 1}` : 'Tête'} · taille ${slot.size}`,
            laser,
            options: lasersFor(slot, catalog.lasers),
            modules: head.modules.map(key => (key ? modules.get(key) ?? null : null)),
            stats: laser ? laserStats(laser) : []
          };
        })
      }];
    });
  });
  readonly passiveModules = computed(() => (this.catalog()?.modules ?? []).filter(module => !module.active));
  readonly activeModules = computed(() => (this.catalog()?.modules ?? []).filter(module => module.active));
  readonly canAddShip = computed(() => this.draft().ships.length < MAX_SHIPS);
  /** Fit enregistré qui porte déjà le nom saisi : l'enregistrement le remplacera. */
  readonly replacedFit = computed(() => {
    const name = this.fitName().trim().toLowerCase();
    return name ? this.savedFits().find(fit => fit.name.toLowerCase() === name) ?? null : null;
  });

  ngOnInit(): void {
    this.loggedIn.set(this.auth.hasToken());
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set(false);
    this.fracture.catalog().subscribe({
      next: catalog => {
        this.catalog.set(catalog);
        this.draft.set(this.storedDraft(catalog) ?? defaultDraft(catalog));
        this.loading.set(false);
        if (this.loggedIn()) this.loadFits();
      },
      error: () => {
        this.fracture.resetCatalog();
        this.loading.set(false);
        this.loadError.set(true);
      }
    });
  }

  // --- Caillou ---

  setMass(value: string): void { this.massInput.set(value); }
  setResistance(value: string): void { this.resistanceInput.set(value); }

  // --- Fit ---

  addShip(presetId: string): void {
    const catalog = this.catalog();
    const ship = catalog && this.canAddShip() ? newShip(presetId, catalog) : null;
    if (ship) this.updateDraft(draft => ({ ...draft, ships: [...draft.ships, ship] }));
  }

  removeShip(shipIndex: number): void {
    this.updateDraft(draft => ({ ...draft, ships: draft.ships.filter((_, index) => index !== shipIndex) }));
  }

  setLaser(shipIndex: number, headIndex: number, key: string): void {
    const laser = this.catalog()?.lasers.find(item => item.key === key) ?? null;
    this.updateHead(shipIndex, headIndex, head => withLaser(head, laser));
  }

  setModule(shipIndex: number, headIndex: number, slotIndex: number, key: string): void {
    this.updateHead(shipIndex, headIndex, head => ({
      ...head, modules: head.modules.map((current, index) => (index === slotIndex ? key || null : current))
    }));
  }

  setGadget(key: string): void {
    this.updateDraft(draft => ({ ...draft, gadget: key || null }));
  }

  // --- Fits enregistrés ---

  setFitName(value: string): void {
    this.fitName.set(value.slice(0, MAX_FIT_NAME));
    this.fitMessage.set(null);
  }

  saveFit(): void {
    const name = this.fitName().trim();
    if (!name || this.saving() || !this.draft().ships.length) return;
    this.saving.set(true);
    this.fitMessage.set(null);
    this.fracture.saveFit(name, this.draft()).subscribe({
      next: saved => {
        this.savedFits.update(fits => [...fits.filter(fit => fit.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name, 'fr')));
        this.saving.set(false);
        this.fitMessage.set({ kind: 'ok', text: `Fit « ${saved.name} » enregistré.` });
      },
      error: error => {
        this.saving.set(false);
        this.fitMessage.set({ kind: 'error', text: errorMessage(error, "L'enregistrement a échoué.") });
      }
    });
  }

  applyFit(saved: SavedMiningFit): void {
    const catalog = this.catalog();
    if (!catalog) return;
    this.updateDraft(() => normalizeDraft(saved.fit, catalog));
    this.fitName.set(saved.name);
    this.pendingDeleteId.set(null);
    this.fitMessage.set(null);
  }

  /** Premier clic : demande confirmation ; second clic : supprime. */
  deleteFit(saved: SavedMiningFit): void {
    if (this.pendingDeleteId() !== saved.id) {
      this.pendingDeleteId.set(saved.id);
      return;
    }
    this.pendingDeleteId.set(null);
    this.fracture.deleteFit(saved.id).subscribe({
      next: () => {
        this.savedFits.update(fits => fits.filter(fit => fit.id !== saved.id));
        this.fitMessage.set({ kind: 'ok', text: `Fit « ${saved.name} » supprimé.` });
      },
      error: error => this.fitMessage.set({ kind: 'error', text: errorMessage(error, 'La suppression a échoué.') })
    });
  }

  cancelDelete(): void { this.pendingDeleteId.set(null); }

  fitSummary(saved: SavedMiningFit): string {
    return describeShips(saved.fit) || 'Fit vide';
  }

  // --- Abaque ---

  onChartMove(event: PointerEvent): void {
    const box = this.plot()?.nativeElement.getBoundingClientRect();
    if (!box || box.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    this.hoverResistance.set(Math.round(ratio * 100));
  }

  onChartLeave(): void { this.hoverResistance.set(null); }

  /** Au clavier : flèches pour parcourir les résistances. */
  onChartKey(event: KeyboardEvent): void {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current = this.hoverResistance() ?? Math.round(this.resistance() ?? 50);
    this.hoverResistance.set(Math.min(100, Math.max(0, current + (event.key === 'ArrowRight' ? 5 : -5))));
  }

  // --- Affichage ---

  shortName(name: string): string {
    return name.replace(/\s+(mining laser|module)$/i, '');
  }

  laserOption(laser: FractureLaser): string {
    return `${this.shortName(laser.name)} · ${this.number(laser.power)}`;
  }

  moduleOption(module: FractureModule): string {
    const effects = moduleEffects(module);
    return effects ? `${this.shortName(module.name)} · ${effects}` : this.shortName(module.name);
  }

  gadgetOption(gadget: FractureGadget): string {
    const effects = modifierEffects(gadget.modifiers);
    return effects ? `${gadget.name} · ${effects}` : gadget.name;
  }

  activeModuleLabel(module: FractureModule): string {
    return module.durationSeconds ? `${this.shortName(module.name)} (${this.number(module.durationSeconds)} s)` : this.shortName(module.name);
  }

  number(value: number, digits = 0): string {
    if (!Number.isFinite(value)) return '—';
    return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: digits }).format(value).replace(/[  ]/g, ' ');
  }

  /** 0,72 → « 72 % » ; au-delà de 999 %, « plus de 999 % ». */
  usage(value: number): string {
    if (!Number.isFinite(value) || value > 9.99) return 'plus de 999 %';
    return `${this.number(value * 100)} %`;
  }

  /** Largeur de la jauge : la part de puissance utilisée, plafonnée à 100 %. */
  meter(value: number): number {
    return Number.isFinite(value) ? Math.min(100, Math.max(0, value * 100)) : 100;
  }

  /** 0,7 → « −30 % » ; 1 → « inchangée ». */
  factor(value: number): string {
    const percent = (value - 1) * 100;
    if (Math.abs(percent) < 0.05) return 'inchangée';
    return `${percent > 0 ? '+' : '−'}${this.number(Math.abs(percent), 1)} %`;
  }

  chartX(x: number): number { return (x / CHART_WIDTH) * 100; }
  chartY(y: number): number { return (y / CHART_HEIGHT) * 100; }

  private updateHead(shipIndex: number, headIndex: number, change: (head: ShipDraft['heads'][number]) => ShipDraft['heads'][number]): void {
    this.updateDraft(draft => ({
      ...draft,
      ships: draft.ships.map((ship, index) => index !== shipIndex ? ship
        : { ...ship, heads: ship.heads.map((head, position) => (position === headIndex ? change(head) : head)) })
    }));
  }

  private updateDraft(change: (draft: FitDraft) => FitDraft): void {
    this.draft.update(change);
    this.fitMessage.set(null);
    if (!this.isBrowser) return;
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(this.draft()));
    } catch {
      // Stockage indisponible (navigation privée, quota) : le fit reste valable pour la visite en cours.
    }
  }

  /** Dernier fit monté dans ce navigateur, remis en accord avec le catalogue. */
  private storedDraft(catalog: FractureCatalog): FitDraft | null {
    if (!this.isBrowser) return null;
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      const draft = raw ? normalizeDraft(JSON.parse(raw), catalog) : null;
      return draft && draft.ships.length ? draft : null;
    } catch {
      return null;
    }
  }

  private loadFits(): void {
    this.fitsError.set('');
    this.fracture.fits().subscribe({
      next: fits => this.savedFits.set(fits ?? []),
      error: () => this.fitsError.set('Impossible de charger vos fits enregistrés.')
    });
  }
}

/** Lit « 15 000 », « 15000,5 » ou « 45 % » ; null hors bornes ou si ce n'est pas un nombre. */
export function parseNumber(raw: string, min: number, max: number): number | null {
  const text = raw.replace(/[\s  ]/g, '').replace(/(kg|%)$/i, '').replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= min && value <= max ? value : null;
}

const signed = (percent: number): string =>
  `${percent > 0 ? '+' : '−'}${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(Math.abs(percent))} %`;

/** « résistance −30 %, instabilité +35 % » : les modificateurs qui comptent pour la fracture. */
export function modifierEffects(modifiers: FractureModifiers): string {
  const parts: string[] = [];
  if (modifiers.resistance) parts.push(`résistance ${signed(modifiers.resistance)}`);
  if (modifiers.laser_instability) parts.push(`instabilité ${signed(modifiers.laser_instability)}`);
  if (modifiers.optimal_charge_window_size) parts.push(`fenêtre ${signed(modifiers.optimal_charge_window_size)}`);
  return parts.join(', ');
}

/**
 * « Surge (15 s) », ou « Brandt (60 s) sur tête 1 » quand le même module doit rester éteint ailleurs (`others`).
 * Un module à allumer partout où il est monté est cité une seule fois, sans tête.
 */
export function describeUses(uses: ModuleUse[], others: ModuleUse[], labels: string[], name: (module: FractureModule) => string): string[] {
  const keys = [...new Set(uses.map(use => use.module.key))];
  return keys.map(key => {
    const same = uses.filter(use => use.module.key === key);
    const split = others.some(use => use.module.key === key);
    const heads = [...new Set(same.map(use => labels[use.headIndex]).filter(Boolean))];
    return `${name(same[0].module)}${split && heads.length ? ` sur ${heads.join(' et ')}` : ''}`;
  });
}

export function moduleEffects(module: FractureModule): string {
  const parts: string[] = [];
  const power = (module.powerMultiplier - 1) * 100;
  if (Math.abs(power) >= 0.05) parts.push(`puissance ${signed(power)}`);
  const modifiers = modifierEffects(module.modifiers);
  if (modifiers) parts.push(modifiers);
  return parts.join(', ');
}

function laserStats(laser: FractureLaser): { label: string; value: string }[] {
  const format = (value: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value).replace(/[  ]/g, ' ');
  const stats = [{ label: 'Puissance', value: format(laser.power) }];
  if (laser.modifiers.resistance) stats.push({ label: 'Résistance', value: signed(laser.modifiers.resistance) });
  if (laser.modifiers.laser_instability) stats.push({ label: 'Instabilité', value: signed(laser.modifiers.laser_instability) });
  if (laser.modifiers.optimal_charge_window_size) stats.push({ label: 'Fenêtre optimale', value: signed(laser.modifiers.optimal_charge_window_size) });
  if (laser.optimalRange != null) {
    stats.push({ label: 'Portée optimale', value: `${format(laser.optimalRange)} m${laser.maxRange != null ? ` (max ${format(laser.maxRange)} m)` : ''}` });
  }
  return stats;
}

function errorMessage(error: unknown, fallback: string): string {
  const body = (error as { error?: { message?: unknown } | string })?.error;
  const message = typeof body === 'string' ? body : body?.message;
  return typeof message === 'string' && message.trim() && message.length < 200 ? message : fallback;
}
