import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, signal } from '@angular/core';
import { CatalogIconComponent, CatalogIconKey } from '../../../shared/catalog-icon/catalog-icon.component';
import { WikeloCraftMaterial, WikeloShip, WikeloShipEquipmentItem, WikeloShipIngredient } from '../../../model/wikelo-ship.model';
import { itemDetails, splitIngredients, textEquipment } from './wikelo-ship-text';
import { bundledWikeloImage } from './wikelo-bundled-images';

export interface MaterialView { name: string; quantity: string; total: string | null; minQuality: number | null; imageUrl: string | null; icon: CatalogIconKey; }
export interface SlotView { name: string; options: MaterialView[]; }
export interface IngredientView {
  name: string; quantity: string | null; imageUrl: string | null;
  craft: { duration: string | null; slots: SlotView[] } | null;
}
export interface StatView { label: string; value: string; }
export interface EquipmentView {
  key: string; name: string; quantity: string | null; typeLabel: string; detail: string | null;
  size: string | null; grade: string | null; itemClass: string | null; manufacturer: string | null;
  imageUrl: string | null; icon: CatalogIconKey; sourceUrl: string | null; stats: StatView[];
}
export interface EquipmentGroup { title: string | null; items: EquipmentView[]; }

const NUMBER = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const PRECISE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const format = (value: number): string => NUMBER.format(value);

const TYPE_LABELS: Record<string, string> = {
  Cooler: 'Refroidisseur', PowerPlant: 'Centrale énergétique', Shield: 'Bouclier', QuantumDrive: 'Moteur quantique',
  Radar: 'Radar', JumpDrive: 'Moteur de saut', LifeSupportGenerator: 'Générateur de survie',
  WeaponGun: 'Arme', Missile: 'Missile', MissileLauncher: 'Support de missiles', WeaponDefensive: 'Contre-mesures',
  Turret: 'Tourelle', WeaponMining: 'Laser de minage', SalvageHead: 'Tête de récupération'
};
const CLASS_LABELS: Record<string, string> = {
  military: 'Militaire', civilian: 'Civil', industrial: 'Industriel', stealth: 'Furtif', competition: 'Compétition'
};
const WEAPON_KINDS: Record<string, string> = {
  cannon: 'Canon', repeater: 'Répétiteur', gatling: 'Gatling', scattergun: 'Canon à dispersion', beam: 'Rayon'
};
const DAMAGE_TYPES: Record<string, string> = {
  ballistic: 'balistique', laser: 'laser', distortion: 'à distorsion', neutron: 'à neutrons', plasma: 'à plasma',
  tachyon: 'à tachyons', electron: 'à électrons'
};

/** Libellé et unité de chaque valeur transmise par le serveur, dans l'ordre d'affichage. Une clé inconnue n'est pas affichée. */
const STATS: Array<{ key: string; label: string; value: (value: number) => string }> = [
  { key: 'coolantGeneration', label: 'Production de refroidissement', value: format },
  { key: 'powerGeneration', label: 'Production d’énergie', value: format },
  { key: 'shieldHealth', label: 'Points de bouclier', value: format },
  { key: 'shieldRegen', label: 'Régénération', value: value => format(value) + ' /s' },
  { key: 'shieldDamageDelay', label: 'Délai après dégâts', value: value => format(value) + ' s' },
  { key: 'shieldDownedDelay', label: 'Délai après rupture', value: value => format(value) + ' s' },
  { key: 'quantumSpeed', label: 'Vitesse quantique', value: value => format(value / 1_000_000) + ' Mm/s' },
  { key: 'quantumSpoolTime', label: 'Mise en charge', value: value => format(value) + ' s' },
  { key: 'quantumCooldown', label: 'Repos après saut', value: value => format(value) + ' s' },
  { key: 'jumpAlignmentRate', label: 'Vitesse d’alignement', value: value => PRECISE.format(value) },
  { key: 'jumpTuningRate', label: 'Vitesse de réglage', value: value => PRECISE.format(value) },
  { key: 'damagePerShot', label: 'Dégâts par tir', value: format },
  { key: 'damagePerSecond', label: 'Dégâts par seconde', value: format },
  { key: 'fireRate', label: 'Cadence', value: value => format(value) + ' tirs/min' },
  { key: 'range', label: 'Portée', value: value => format(value) + ' m' },
  { key: 'ammoCapacity', label: 'Munitions', value: format },
  { key: 'missileDamage', label: 'Dégâts', value: format },
  { key: 'missileSpeed', label: 'Vitesse', value: value => format(value) + ' m/s' },
  { key: 'lockRange', label: 'Portée de verrouillage', value: value => format(value) + ' m' },
  { key: 'lockTime', label: 'Temps de verrouillage', value: value => format(value) + ' s' },
  { key: 'missileCount', label: 'Missiles emportés', value: format },
  { key: 'missileSize', label: 'Taille des missiles', value: value => 'S' + format(value) },
  { key: 'turretMounts', label: 'Emplacements d’arme', value: format },
  { key: 'turretMountSize', label: 'Taille d’arme', value: value => 'S' + format(value) },
  { key: 'powerUsage', label: 'Consommation d’énergie', value: format },
  { key: 'coolantUsage', label: 'Besoin de refroidissement', value: format },
  { key: 'emSignature', label: 'Signature EM', value: format },
  { key: 'irSignature', label: 'Signature IR', value: format },
  { key: 'mass', label: 'Masse', value: value => format(value) + ' kg' }
];

export function weaponDetailLabel(detail: string | null | undefined): string | null {
  const words = (detail ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return null;
  const kind = WEAPON_KINDS[words[words.length - 1].toLowerCase()];
  const damage = words.length === 2 ? DAMAGE_TYPES[words[0].toLowerCase()] : undefined;
  // Une famille d'arme inconnue garde le nom de la source plutôt qu'une traduction approximative.
  return kind && damage ? kind + ' ' + damage : words.join(' ');
}

export function craftDuration(seconds: number | null | undefined): string | null {
  if (!seconds || seconds <= 0) return null;
  const hours = Math.floor(seconds / 3600), minutes = Math.floor((seconds % 3600) / 60), rest = Math.round(seconds % 60);
  return [hours ? hours + ' h' : '', minutes ? minutes + ' min' : '', rest ? rest + ' s' : ''].filter(Boolean).join(' ');
}

/** Détail d'un échange de vaisseau : coût avec fabrication des méta-matériaux, équipement monté et ses caractéristiques. */
@Component({
  standalone: true,
  selector: 'app-wikelo-ship-details',
  imports: [CatalogIconComponent],
  templateUrl: './wikelo-ship-details.component.html',
  styleUrl: './wikelo-ship-details.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WikeloShipDetailsComponent {
  readonly ship = input.required<WikeloShip>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly failedImages = signal<ReadonlySet<string>>(new Set());
  /** Fiche de caractéristiques ouverte : au survol ou au focus, puis épinglée par un clic ou un appui. */
  readonly activeKey = signal<string | null>(null);
  readonly pinned = signal(false);
  readonly panelPosition = signal<{ left: number; width: number; maxHeight: number; top: number | null; bottom: number | null }>(
    { left: 0, width: 300, maxHeight: 420, top: 0, bottom: null });

  readonly ingredients = computed<IngredientView[]>(() => {
    const ship = this.ship();
    if (ship.ingredients?.length) return ship.ingredients.map(ingredient => this.ingredientView(ingredient));
    return splitIngredients(ship.costText).map(value => {
      const details = itemDetails(value);
      return { ...details, imageUrl: bundledWikeloImage(null, details.name), craft: null };
    });
  });

  readonly equipmentGroups = computed<EquipmentGroup[]>(() => {
    const ship = this.ship();
    if (!ship.equipment?.length) {
      const items = textEquipment(ship.componentsText).map((item, index): EquipmentView => ({
        key: 'text-' + index, name: item.name, quantity: item.quantity, typeLabel: item.category, detail: null,
        size: null, grade: item.grade, itemClass: null, manufacturer: null, imageUrl: null,
        icon: /arme|missile|tourelle|laser/i.test(item.category) ? 'weapon' : 'component', sourceUrl: null, stats: []
      }));
      return items.length ? [{ title: null, items }] : [];
    }
    const views = ship.equipment.map((item, index) => ({ item, view: this.equipmentView(item, index) }));
    const components = views.filter(entry => entry.item.category === 'COMPONENT').map(entry => entry.view);
    const weapons = views.filter(entry => entry.item.category !== 'COMPONENT').map(entry => entry.view);
    return [{ title: 'Composants', items: components }, { title: 'Armement', items: weapons }].filter(group => group.items.length);
  });


  constructor() {
    if (typeof document === 'undefined') return;
    // La fiche est positionnée par rapport à la fenêtre : elle se ferme dès que la page défile ou change de taille.
    // Le défilement de la fiche elle-même, quand elle dépasse sa hauteur, ne la déplace pas : elle reste ouverte.
    const close = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element && target.closest('.stats-panel'))) this.closePanel();
    };
    const outside = (event: Event) => {
      const target = event.target;
      if (this.pinned() && !(target instanceof Element && target.closest('.equipment-card, .stats-panel'))) this.closePanel();
    };
    document.addEventListener('scroll', close, { capture: true, passive: true });
    window.addEventListener('resize', close, { passive: true });
    document.addEventListener('click', outside);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('scroll', close, { capture: true });
      window.removeEventListener('resize', close);
      document.removeEventListener('click', outside);
    });
  }

  image(url: string | null): string | null {
    return url && !this.failedImages().has(url) ? url : null;
  }

  imageFailed(url: string): void {
    this.failedImages.update(failed => new Set(failed).add(url));
  }

  preview(item: EquipmentView, event: Event): void {
    if (!this.pinned() && item.stats.length) this.open(item, event);
  }

  endPreview(): void {
    if (!this.pinned()) this.activeKey.set(null);
  }

  togglePin(item: EquipmentView, event: Event): void {
    if (this.pinned() && this.activeKey() === item.key) { this.closePanel(); return; }
    this.open(item, event);
    this.pinned.set(true);
  }

  /** Échap ferme d'abord la fiche ouverte, sans replier toute la carte de l'échange. */
  onEscape(event: Event): void {
    if (this.activeKey() === null) return;
    event.stopPropagation();
    this.closePanel();
  }

  closePanel(): void {
    if (this.activeKey() === null && !this.pinned()) return;
    this.activeKey.set(null);
    this.pinned.set(false);
  }

  panelId(item: EquipmentView): string {
    return 'wikelo-stats-' + this.ship().id + '-' + item.key;
  }

  private open(item: EquipmentView, event: Event): void {
    const card = event.currentTarget instanceof HTMLElement ? event.currentTarget : this.host.nativeElement;
    const rect = card.getBoundingClientRect();
    // Même largeur que la carte, bornée pour rester lisible sur mobile comme sur grand écran.
    const width = Math.min(Math.max(rect.width, 280), 360, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    // La fiche s'ouvre du côté où il reste le plus de place à l'écran.
    const above = rect.top > window.innerHeight - rect.bottom;
    // Sa hauteur est bornée à cette place : dans une fenêtre basse, le contenu défile dans la fiche au lieu de sortir de l'écran.
    const room = (above ? rect.top : window.innerHeight - rect.bottom) - 16;
    const maxHeight = Math.max(120, Math.min(420, room));
    this.panelPosition.set(above ? { left, width, maxHeight, top: null, bottom: window.innerHeight - rect.top + 8 }
      : { left, width, maxHeight, top: rect.bottom + 8, bottom: null });
    this.activeKey.set(item.key);
  }

  private ingredientView(ingredient: WikeloShipIngredient): IngredientView {
    const units = /^\d+(?:\.\d+)?$/.test(ingredient.quantity) ? Number(ingredient.quantity) : null;
    return {
      name: ingredient.name, quantity: this.quantityLabel(ingredient.quantity),
      imageUrl: ingredient.imageUrl ?? bundledWikeloImage(ingredient.uuid, ingredient.name),
      craft: ingredient.craft?.slots?.length ? {
        duration: craftDuration(ingredient.craft.craftSeconds),
        slots: ingredient.craft.slots.map(slot => ({
          name: slot.name, options: slot.options.map(material => this.materialView(material, units))
        }))
      } : null
    };
  }

  private materialView(material: WikeloCraftMaterial, units: number | null): MaterialView {
    const amount = material.quantity.match(/^(\d+(?:\.\d+)?)( SCU)?$/);
    return {
      name: material.name, quantity: this.quantityLabel(material.quantity),
      // Total pour tout le contrat, seulement quand les deux quantités sont des nombres simples.
      total: amount && units !== null && units > 1
        ? 'Total : ' + format(Number(amount[1]) * units) + (amount[2] ?? '') : null,
      minQuality: material.minQuality && material.minQuality > 0 ? material.minQuality : null,
      imageUrl: material.imageUrl ?? null, icon: material.kind === 'resource' ? 'ore' : 'item'
    };
  }

  private quantityLabel(quantity: string): string {
    const scu = quantity.match(/^(.*\d)\s*SCU$/i);
    return scu ? scu[1].replace(/\./g, ',') + ' SCU' : quantity.replace(/\./g, ',') + ' ×';
  }

  private equipmentView(item: WikeloShipEquipmentItem, index: number): EquipmentView {
    const component = item.category === 'COMPONENT';
    return {
      key: (item.uuid ?? item.type + '-' + item.name) + '-' + index,
      name: item.name, quantity: item.quantity > 1 ? item.quantity + ' ×' : null,
      typeLabel: TYPE_LABELS[item.type] ?? item.type, detail: weaponDetailLabel(item.detail),
      size: item.size ? 'Taille ' + item.size : null, grade: item.grade ? 'Grade ' + item.grade : null,
      itemClass: item.itemClass ? CLASS_LABELS[item.itemClass.toLowerCase()] ?? item.itemClass : null,
      manufacturer: item.manufacturer ?? null, imageUrl: item.imageUrl ?? null, icon: component ? 'component' : 'weapon',
      sourceUrl: item.sourceUrl?.startsWith('https://') ? item.sourceUrl : null,
      stats: STATS.filter(stat => typeof item.stats?.[stat.key] === 'number')
        .map(stat => ({ label: stat.label, value: stat.value(item.stats![stat.key]) }))
    };
  }
}
