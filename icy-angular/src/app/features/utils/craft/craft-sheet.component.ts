import { ChangeDetectionStrategy, Component, computed, effect, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CatalogIconComponent } from '../../../shared/catalog-icon/catalog-icon.component';
import { CraftIconComponent } from './craft-icon.component';
import {
  CraftBlueprint,
  CraftSlot,
  craftStats,
  defaultIncluded,
  effectMultiplier,
  formatAmount,
  formatDuration,
  formatPercentChange,
  formatScu,
  materialHue,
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
  readonly qualities = signal<number[]>([]);
  readonly included = signal<boolean[]>([]);
  readonly allSources = signal(false);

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
    effect(() => {
      const slots = this.blueprint().slots;
      untracked(() => {
        this.qualities.set(slots.map((slot) => Math.max(500, slot.minQuality)));
        this.included.set(defaultIncluded(slots));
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

  setAllQualities(value: number): void {
    this.qualities.set(this.blueprint().slots.map((slot) => Math.min(1000, Math.max(slot.minQuality, value))));
  }

  toggleIncluded(index: number): void {
    this.included.update((current) => current.map((value, position) => (position === index ? !value : value)));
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

  hue(slot: CraftSlot): number {
    return materialHue(slot.material.name);
  }

  change(multiplier: number): string {
    return formatPercentChange(multiplier);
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
