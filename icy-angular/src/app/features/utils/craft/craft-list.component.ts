import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OreLocation } from '../../../core/services/ore/ore-location.service';
import { resolveOrePlace } from '../../../core/services/ore/ore-location-label';
import { CatalogIconComponent } from '../../../shared/catalog-icon/catalog-icon.component';
import { CraftIconComponent, CraftIconKey } from './craft-icon.component';
import {
  CraftListLine,
  CraftMaterialTotal,
  CraftMiningPlace,
  CraftSourceKind,
  CraftTitlePart,
  formatDuration,
  formatScu,
  materialTotals,
  miningPlaces,
  totalCraftSeconds
} from './craft.model';

const PLACE_PREVIEW = 3;

const SOURCE_ICONS: Record<CraftSourceKind, CraftIconKey> = { default: 'star', mission: 'flag', unknown: 'help' };

/** Une quantité absente des données n'est jamais présentée comme « × 0 ». */
function amountOf(total: CraftMaterialTotal): string {
  if (total.scu > 0) return formatScu(total.scu);
  return total.quantity > 0 || !total.incomplete ? `× ${total.quantity}` : 'Quantité non renseignée';
}

/** Un objet à fabriquer, résumé pour le nombre d'exemplaires demandé. */
interface CraftRow {
  line: CraftListLine;
  /** `partial` : une pièce du plan n'a pas de quantité connue, la quantité affichée est un minimum. */
  materials: Array<{ name: string; amount: string; minQuality: number; partial: boolean }>;
  duration: string;
  sourceIcon: CraftIconKey;
  /** Titre de la mission, ou l'état du plan ; un passage variable du titre s'affiche en italique. */
  source: CraftTitlePart[];
  moreSources: number;
}

interface MaterialRow extends CraftMaterialTotal {
  amount: string;
  places: CraftMiningPlace[];
  morePlaces: number;
  placeCount: number;
}

/** Liste de fabrication, en deux vues : les crafts à faire, ou les matériaux à réunir et où les miner. */
@Component({
  selector: 'app-craft-list',
  standalone: true,
  imports: [NgTemplateOutlet, RouterLink, CatalogIconComponent, CraftIconComponent],
  templateUrl: './craft-list.component.html',
  styleUrl: './craft-list.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CraftListComponent {
  readonly lines = input.required<CraftListLine[]>();
  /** null tant que les zones de minage ne sont pas chargées. */
  readonly locations = input<OreLocation[] | null>(null);
  readonly miningLink = input('/utilitaires/ressources-minage');
  readonly countChange = output<{ id: string; count: number }>();
  readonly cleared = output<void>();
  readonly copied = signal(false);
  /** Vrai entre le premier appui sur « Vider la liste » et sa confirmation. */
  readonly confirming = signal(false);
  readonly mode = signal<'crafts' | 'materials'>('crafts');
  /** Matériaux dont les lieux de minage sont dépliés. */
  readonly openMaterials = signal<ReadonlySet<string>>(new Set());

  readonly objectCount = computed(() => this.lines().reduce((sum, line) => sum + line.count, 0));
  readonly duration = computed(() => formatDuration(totalCraftSeconds(this.lines())));
  readonly materials = computed<MaterialRow[]>(() => {
    const locations = this.locations() ?? [];
    return materialTotals(this.lines()).map((total) => {
      const places = total.material.kind === 'resource'
        ? miningPlaces(total.material, locations, (code) => resolveOrePlace(code).label)
        : [];
      return {
        ...total,
        amount: amountOf(total),
        places: places.slice(0, PLACE_PREVIEW),
        morePlaces: Math.max(0, places.length - PLACE_PREVIEW),
        placeCount: places.length
      };
    });
  });

  readonly crafts = computed<CraftRow[]>(() => this.lines().map((line) => {
    const plan = line.blueprint;
    const seconds = plan.craftSeconds == null ? null : plan.craftSeconds * line.count;
    const mission = plan.sources[0];
    const order = plan.slots.map((slot) => slot.material.id);
    return {
      line,
      // Même ordre que les pièces du plan, pour retrouver la ligne affichée dans la liste des plans.
      materials: materialTotals([line])
        .sort((left, right) => order.indexOf(left.material.id) - order.indexOf(right.material.id))
        .map((total) => ({
          name: total.material.name,
          amount: amountOf(total),
          minQuality: total.minQuality,
          partial: total.incomplete && (total.scu > 0 || total.quantity > 0),
        })),
      duration: formatDuration(seconds),
      sourceIcon: SOURCE_ICONS[plan.sourceKind],
      source: plan.sourceKind === 'mission' && mission ? mission.parts
        : [{ text: plan.sourceKind === 'default' ? 'Connu au départ' : 'Source inconnue', variable: false }],
      moreSources: plan.sourceKind === 'mission' ? Math.max(0, plan.sources.length - 1) : 0
    };
  }));

  constructor() {
    // Une liste modifiée entre-temps annule la demande : la confirmation porte sur ce qui était affiché.
    effect(() => {
      this.lines();
      this.confirming.set(false);
    });
  }

  clear(): void {
    this.confirming.set(false);
    this.cleared.emit();
  }

  toggleMaterial(id: string): void {
    this.openMaterials.update((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  percent(value: number | null): string {
    return value == null ? '' : `${(value * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
  }

  change(line: CraftListLine, delta: number): void {
    this.countChange.emit({ id: line.blueprint.id, count: line.count + delta });
  }

  copy(): void {
    const text = [
      'Liste de fabrication',
      ...this.lines().map((line) => `${line.count} × ${line.blueprint.name}`),
      '',
      'Matériaux',
      ...this.materials().map((row) => `${row.amount} ${row.material.name}${row.incomplete && (row.scu > 0 || row.quantity > 0) ? ' (total incomplet)' : ''}`)
    ].join('\n');
    navigator.clipboard?.writeText(text).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2500);
    }).catch(() => this.copied.set(false));
  }
}
