import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OreLocation } from '../../../core/services/ore/ore-location.service';
import { resolveOrePlace } from '../../../core/services/ore/ore-location-label';
import { CatalogIconComponent } from '../../../shared/catalog-icon/catalog-icon.component';
import { CraftIconComponent } from './craft-icon.component';
import {
  CraftListLine,
  CraftMaterialTotal,
  CraftMiningPlace,
  formatDuration,
  formatScu,
  materialTotals,
  miningPlaces,
  totalCraftSeconds
} from './craft.model';

const PLACE_PREVIEW = 3;

interface MaterialRow extends CraftMaterialTotal {
  amount: string;
  places: CraftMiningPlace[];
  morePlaces: number;
}

/** Liste de fabrication : objets choisis, matériaux à réunir et lieux où les miner. */
@Component({
  selector: 'app-craft-list',
  standalone: true,
  imports: [RouterLink, CatalogIconComponent, CraftIconComponent],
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

  readonly objectCount = computed(() => this.lines().reduce((sum, line) => sum + line.count, 0));
  readonly duration = computed(() => formatDuration(totalCraftSeconds(this.lines())));
  readonly hasChoice = computed(() => this.materials().some((row) => row.fromChoice));
  readonly materials = computed<MaterialRow[]>(() => {
    const locations = this.locations() ?? [];
    return materialTotals(this.lines()).map((total) => {
      const places = total.material.kind === 'resource'
        ? miningPlaces(total.material, locations, (code) => resolveOrePlace(code).label)
        : [];
      return {
        ...total,
        // Une quantité absente des données n'est jamais présentée comme « × 0 ».
        amount: total.scu > 0 ? formatScu(total.scu) : total.quantity > 0 || !total.incomplete ? `× ${total.quantity}` : 'Quantité non renseignée',
        places: places.slice(0, PLACE_PREVIEW),
        morePlaces: Math.max(0, places.length - PLACE_PREVIEW)
      };
    });
  });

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
