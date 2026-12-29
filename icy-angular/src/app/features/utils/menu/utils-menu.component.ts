import { Component, ChangeDetectionStrategy } from '@angular/core';

import { ActivatedRoute, RouterLink } from '@angular/router';
import { UserService } from '../../../core/services/user/user.service';
import { RankOrbitComponent } from '../../../shared/rank-orbit/rank-orbit.component';
import { LoadingOverlayComponent } from '../../../shared/loading-overlay/loading-overlay.component';
import { AuthService } from '../../../core/services/auth/auth.service';
import { memberRank } from '../../../core/services/user/member-rank';

type ToolIcon = 'hammer' | 'pickaxe' | 'rocket' | 'package' | 'warehouse' | 'clipboard' | 'wrench';

interface ToolMenuItem {
  label: string;
  icon: ToolIcon;
  imageUrl: string;
  path: string;
}

/** Cadre d'outils ; tone est la teinte de glace du cadre (triplet RVB). */
interface ToolMenuGroup {
  label: string;
  tone: string;
  /** Cadre réservé aux membres connectés. */
  membersOnly?: boolean;
  items: ToolMenuItem[];
}

/** Place d'un cadre sur grand écran : colonne, première ligne et nombre de lignes occupées. */
interface ToolGroupPlacement {
  column: number;
  row: number;
  span: number;
}

interface PlacedToolGroup extends ToolMenuGroup {
  placement: ToolGroupPlacement;
}

/** Sur grand écran, les cadres se rangent sur deux colonnes et un cadre montre deux cartes par ligne. */
const GROUP_COLUMNS = 2;
const CARDS_PER_ROW = 2;

/**
 * Range les cadres, dans l'ordre, sur deux colonnes : chaque cadre va dans la colonne la moins remplie
 * et occupe une ligne par paire de cartes. Le dernier cadre de la colonne la plus courte s'étire
 * jusqu'en bas : il ne reste aucun trou.
 */
export function placeToolGroups(cardCounts: number[]): ToolGroupPlacement[] {
  const heights = Array.from({ length: GROUP_COLUMNS }, () => 0);
  const placements = cardCounts.map((count) => {
    const span = Math.max(1, Math.ceil(count / CARDS_PER_ROW));
    const column = heights.indexOf(Math.min(...heights));
    const placement = { column: column + 1, row: heights[column] + 1, span };
    heights[column] += span;
    return placement;
  });
  const total = Math.max(...heights);
  heights.forEach((height, column) => {
    const last = placements.filter((placement) => placement.column === column + 1).at(-1);
    if (last) {
      last.span += total - height;
    }
  });
  return placements;
}

@Component({
  standalone: true,
  selector: 'app-utils-menu',
  imports: [
    RouterLink,
    RankOrbitComponent,
    LoadingOverlayComponent
],
  templateUrl: './utils-menu.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './utils-menu.component.css'
})
export class UtilsMenuComponent {
  isLoading = true;
  cardsVisible = false;
  activeRankKey = 'JUNIOR';
  activeRankLabel = 'Junior';
  isMemberPresentation = false;
  private readonly rankAliases: Record<string, string> = {
    USER: 'JUNIOR',
    MEMBRE: 'JUNIOR',
    RECRUE: 'JUNIOR'
  };
  private readonly availableRanks = ['ADMIN', 'OFFICIER', 'SPECIALISTE', 'INGENIEUR', 'ASSOCIE', 'JUNIOR'];
  private readonly rankLabels: Record<string, string> = {
    ADMIN: 'Directeur',
    OFFICIER: 'Officier',
    SPECIALISTE: 'Spécialiste',
    INGENIEUR: 'Ingénieur',
    ASSOCIE: 'Associé',
    JUNIOR: 'Junior'
  };
  constructor(
    private userService: UserService,
    private authService: AuthService,
    private route: ActivatedRoute
  ) {}

  ngOnInit(): void {
    this.isMemberPresentation = this.route.snapshot.data['presentation'] === 'member' && this.authService.hasToken();

    if (!this.isMemberPresentation) {
      this.isLoading = false;
      this.cardsVisible = true;
      return;
    }

    this.userService.profile$.subscribe((profile) => {
      const roles = profile?.roles ?? [];
      this.activeRankKey = this.normalizeRank(memberRank(roles));
      this.activeRankLabel = this.rankLabels[this.activeRankKey] ?? this.activeRankKey;
    });
    this.userService.getMyProfile().subscribe({
      next: () => {
        this.isLoading = false;
        this.cardsVisible = true;
      },
      error: () => {
        this.isLoading = false;
        this.cardsVisible = true;
      }
    });
  }

  readonly menuGroups: ToolMenuGroup[] = [
    {
      label: 'Industrie',
      tone: '186 230 253',
      items: [
        { label: 'Craft', icon: 'hammer', imageUrl: 'assets/images/poles/industrie.jpg', path: 'craft' },
        { label: 'Ressources minage', icon: 'pickaxe', imageUrl: 'https://media.starcitizen.tools/thumb/6/64/Refinery_01_V2-Min.jpg/1200px-Refinery_01_V2-Min.jpg.webp?b5eg9', path: 'ressources-minage' }
      ]
    },
    {
      label: 'Vaisseaux et équipement',
      tone: '34 211 238',
      items: [
        { label: 'Vaisseaux', icon: 'rocket', imageUrl: 'https://media.starcitizen.tools/thumb/f/f6/IAE2954-day5-polaris-tunnel-view.jpg/400px-IAE2954-day5-polaris-tunnel-view.jpg.webp', path: 'achat-vaisseaux' },
        { label: 'Wikelo', icon: 'package', imageUrl: 'https://media.starcitizen.tools/thumb/8/83/Wikelo_Hologram_-_Alpha_4.1.0.jpg/1200px-Wikelo_Hologram_-_Alpha_4.1.0.jpg.webp', path: 'wikelo' },
        { label: 'Hangar exécutif', icon: 'warehouse', imageUrl: 'https://media.starcitizen.tools/thumb/b/b8/Cutter_Approaching_Checkmate_Station.png/1200px-Cutter_Approaching_Checkmate_Station.png.webp', path: 'executive-hangar' }
      ]
    },
    {
      label: 'Outils internes',
      tone: '45 212 191',
      membersOnly: true,
      items: [
        { label: 'Fiches minage', icon: 'clipboard', imageUrl: 'https://media.starcitizen.tools/thumb/d/d3/Comm-Link-Orion_Mining.jpg/1200px-Comm-Link-Orion_Mining.jpg.webp', path: 'fiches-minage' },
        { label: 'Fiches salvage', icon: 'wrench', imageUrl: 'assets/images/tools/salvage-sheet.jpg', path: 'fiches-salvage' }
      ]
    }
  ];

  /** Cadres affichés, avec leur place : les outils internes n'apparaissent que pour un membre connecté. */
  get visibleGroups(): PlacedToolGroup[] {
    const groups = this.menuGroups.filter((group) => !group.membersOnly || this.isMemberPresentation);
    const placements = placeToolGroups(groups.map((group) => group.items.length));
    return groups.map((group, index) => ({ ...group, placement: placements[index] }));
  }

  itemRoute(item: ToolMenuItem): string {
    const base = this.isMemberPresentation ? '/icy/outils' : '/utilitaires';
    return `${base}/${item.path}`;
  }

  private normalizeRank(role?: string | null): string {
    const normalized = (role ?? '').trim().toUpperCase();
    const mapped = this.rankAliases[normalized] ?? normalized;
    return this.availableRanks.includes(mapped) ? mapped : 'JUNIOR';
  }
}
