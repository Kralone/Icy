import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CatalogIconComponent } from '../../../shared/catalog-icon/catalog-icon.component';
import { CraftIconComponent } from './craft-icon.component';
import {
  CraftBlueprint,
  CraftSlot,
  CraftSource,
  craftStats,
  effectMultiplier,
  formatAmount,
  formatDuration,
  formatPercentChange,
  formatScu,
  neutralAtMidQuality,
  toneOf
} from './craft.model';

const SOURCE_PREVIEW = 6;

/** Fiche d'un plan : pièces, effet de la qualité des matériaux, obtention du plan et démantèlement. */
@Component({
  selector: 'app-craft-sheet',
  standalone: true,
  imports: [FormsModule, CatalogIconComponent, CraftIconComponent],
  templateUrl: './craft-sheet.component.html',
  styleUrl: './craft-sheet.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CraftSheetComponent {
  readonly blueprint = input.required<CraftBlueprint>();
  /** Variantes de l'objet (coloris, éditions) qui partagent cette recette, et ce qui les distingue. */
  readonly variants = input<CraftBlueprint[]>([]);
  readonly variantLabels = input<string[]>([]);
  /** Pièces retenues, une par pièce du plan. Tenu par la page : la liste de fabrication compte les mêmes pièces. */
  readonly included = input.required<boolean[]>();
  readonly variantChange = output<string>();
  readonly includedChange = output<boolean[]>();
  readonly qualities = signal<number[]>([]);
  readonly allSources = signal(false);

  readonly neutralAt500 = computed(() => neutralAtMidQuality(this.blueprint().slots));
  readonly hasVariableTitle = computed(() => this.sources().some((source) => source.parts.some((part) => part.variable)));

  readonly stats = computed(() => craftStats(this.blueprint().slots, this.qualities(), this.included()));
  readonly hasEffects = computed(() => this.blueprint().slots.some((slot) => slot.effects.length > 0));
  readonly hasUnreliable = computed(() => this.blueprint().slots.some((slot) => slot.effects.some((effect) => effect.unreliable)));
  /** Choix de pièces du plan (« 2 pièces sur 3 ») et nombre de pièces actuellement retenues. */
  readonly choice = computed(() => {
    const slots = this.blueprint().slots;
    const first = slots.find((slot) => slot.choiceKey);
    if (!first) return null;
    const options = slots.filter((slot) => slot.choiceKey === first.choiceKey).length;
    const picked = slots.filter((slot, index) => slot.choiceKey === first.choiceKey && this.included()[index]).length;
    return { required: first.choiceRequired ?? 1, options, picked };
  });
  readonly sources = computed(() => {
    const sorted = [...this.blueprint().sources].sort((left, right) =>
      (right.chance ?? 0) - (left.chance ?? 0) || left.title.localeCompare(right.title));
    return this.allSources() ? sorted : sorted.slice(0, SOURCE_PREVIEW);
  });
  readonly hiddenSources = computed(() => Math.max(0, this.blueprint().sources.length - SOURCE_PREVIEW));

  constructor() {
    // Les variantes d'un objet ont la même recette : passer de l'une à l'autre garde les qualités réglées.
    let recipe: number | null = null;
    effect(() => {
      const plan = this.blueprint();
      untracked(() => {
        if (plan.recipeId !== recipe) this.qualities.set(plan.slots.map((slot) => Math.max(500, slot.minQuality)));
        recipe = plan.recipeId;
        this.allSources.set(false);
      });
    });
  }

  setQuality(index: number, value: number | string): void {
    const slot = this.blueprint().slots[index];
    const parsed = Number(value);
    if (!slot || !Number.isFinite(parsed)) return;
    const bounded = Math.min(1000, Math.max(slot.minQuality, Math.round(parsed)));
    this.qualities.update((current) => current.map((quality, position) => (position === index ? bounded : quality)));
  }

  /** Pendant la frappe : une valeur valide s'applique tout de suite, une valeur en cours (« 7 » avant « 750 ») attend. */
  typeQuality(index: number, value: string): void {
    const slot = this.blueprint().slots[index];
    const parsed = Number(value);
    if (slot && value.trim() !== '' && Number.isInteger(parsed) && parsed >= slot.minQuality && parsed <= 1000) this.setQuality(index, parsed);
  }

  /** À la sortie du champ : la valeur est ramenée dans les bornes et le champ affiche la qualité retenue. */
  commitQuality(index: number, field: HTMLInputElement): void {
    this.setQuality(index, field.value);
    field.value = String(this.qualities()[index]);
  }

  setAllQualities(value: number): void {
    this.qualities.set(this.blueprint().slots.map((slot) => Math.min(1000, Math.max(slot.minQuality, value))));
  }

  toggleIncluded(index: number): void {
    this.includedChange.emit(this.included().map((value, position) => (position === index ? !value : value)));
  }

  variantLabel(index: number): string {
    return this.variantLabels()[index] || 'Modèle de base';
  }

  amount(slot: CraftSlot): string {
    return formatAmount(slot);
  }

  slotEffects(slot: CraftSlot, index: number): Array<{ label: string; change: string; tone: string }> {
    return slot.effects.map((effect) => {
      if (effect.unreliable) return { label: effect.label, change: 'valeur du jeu incohérente', tone: 'unreliable' };
      const multiplier = effectMultiplier(effect, this.qualities()[index] ?? 500);
      return { label: effect.label, change: formatPercentChange(multiplier), tone: toneOf(effect.better, multiplier) };
    });
  }

  /** Sens global de la pièce à sa qualité actuelle : colore le curseur comme les effets qu'il produit. */
  slotTone(slot: CraftSlot, index: number): string {
    const tones = this.slotEffects(slot, index).map((effect) => effect.tone);
    return tones.includes('better') ? 'better' : tones.includes('worse') ? 'worse' : 'neutral';
  }

  change(multiplier: number): string {
    return formatPercentChange(multiplier);
  }

  /** Système et filière d'une mission, à la suite du donneur : « · Pyro · Mercenariat ». */
  sourceContext(source: CraftSource): string {
    const context = [source.systems.join(', '), source.scope ?? ''].filter(Boolean).join(' · ');
    return source.giver && context ? ` · ${context}` : context;
  }

  chanceLabel(chance: number | null): string {
    if (chance == null) return 'Chance non renseignée';
    return chance >= 1 ? 'Garanti' : `${Math.round(chance * 100)} % de chance`;
  }

  get duration(): string {
    return formatDuration(this.blueprint().craftSeconds);
  }

  scu(value: number): string {
    return formatScu(value);
  }
}
