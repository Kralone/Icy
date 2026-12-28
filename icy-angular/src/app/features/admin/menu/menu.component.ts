import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink } from '@angular/router';

import { UserService } from '../../../core/services/user/user.service';
import { RankOrbitComponent } from '../../../shared/rank-orbit/rank-orbit.component';
import { LoadingOverlayComponent } from '../../../shared/loading-overlay/loading-overlay.component';
import { memberRank } from '../../../core/services/user/member-rank';

type AdminIcon = 'users' | 'user-plus' | 'rocket' | 'calendar' | 'flag' | 'globe' | 'news' | 'book' | 'link' | 'database' | 'sync';

interface AdminMenuItem {
  label: string;
  description: string;
  icon: AdminIcon;
  /** Image locale du site : les images externes ne s'affichent pas toujours. */
  imageUrl: string;
  route: string;
  requiredRoles?: string[];
}

/** Groupe de liens ; tone est la teinte de glace du groupe (triplet RVB). */
interface AdminMenuGroup {
  label: string;
  tone: string;
  items: AdminMenuItem[];
}

@Component({
  standalone: true,
  selector: 'app-admin-menu',
  imports: [
    RouterLink,
    RankOrbitComponent,
    LoadingOverlayComponent
],
  templateUrl: './menu.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './menu.component.css'
})
export class AdminMenuComponent {
  isLoading = true;
  cardsVisible = false;
  activeRankKey = 'JUNIOR';
  activeRankLabel = 'Junior';
  private roles: string[] = [];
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

  constructor(private userService: UserService) {}

  ngOnInit(): void {
    this.userService.profile$.subscribe((profile) => {
      const roles = profile?.roles ?? [];
      this.activeRankKey = this.normalizeRank(memberRank(roles));
      this.activeRankLabel = this.rankLabels[this.activeRankKey] ?? this.activeRankKey;
      this.roles = roles.map((role) => (role ?? '').trim().toUpperCase());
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

  readonly menuGroups: AdminMenuGroup[] = [
    {
      label: 'Communauté',
      tone: '186 230 253',
      items: [
        { label: 'Membres', description: 'Grades, pôles et fonctions', icon: 'users', imageUrl: 'https://swissstarships.org/forums/uploads/monthly_2025_05/dr-fischer-invictus-idris-crew.webp.536e4b2ee37db43cd793445d1b79e763.webp', route: '/icy/admin/members' },
        { label: 'Recrutement', description: 'Candidatures ouvertes et traitées', icon: 'user-plus', imageUrl: 'https://static1.dualshockersimages.com/wordpress/wp-content/uploads/2022/07/Star-Citizen-3172-1-scaled.jpg', route: '/icy/admin/recrutement' }
      ]
    },
    {
      label: 'Activités',
      tone: '34 211 238',
      items: [
        { label: 'Opérations', description: 'Brouillons et opérations publiées', icon: 'rocket', imageUrl: 'assets/images/home/activities/space-combat.jpg', route: '/icy/admin/operations' },
        { label: 'Événements', description: 'Calendrier et types d’événements', icon: 'calendar', imageUrl: 'https://robertsspaceindustries.com/i/08fe2244a8775fd0035d274b01dab7d7902a28d4/ADdPNihJzmPbNuTnFsH1DqUeqBRpXdSXVVtgJTyDDgscGKrzJuoFjResf17hC1c31dKDgMVCohp9HDpEHngVixnEz/3-16_patchbanner_crop.webp', route: '/icy/admin/events' },
        { label: 'Objectifs', description: 'Objectifs et modèles', icon: 'flag', imageUrl: 'https://images.cybersport.ru/images/material-card/plain/6d/6de6fece-dd72-48f6-89d0-d1117b131f86.jpg@jpg', route: '/icy/admin/goals' },
        { label: 'SC World Event', description: 'Événements du jeu en cours', icon: 'globe', imageUrl: 'https://robertsspaceindustries.com/i/20a2ccbe7f81fbe1a5512b046067441eaf57c220/resize(3000,1686,cover,crop(3050,1714,0,0,ADdPNihJzmPbNuTnFsH1DqUeqBRpXdSXVVtgJTyDDgscGKrzJuoFjReseXgqDduTjtPe7KFzRJ9FYxqKAAfoNREtv))/85/starcitizen-43-patch-thumbnail0101.webp', route: '/icy/admin/sc-world-events' }
      ]
    },
    {
      label: 'Contenu',
      tone: '45 212 191',
      items: [
        { label: 'Actualités', description: 'Articles et types d’actualités', icon: 'news', imageUrl: 'https://media.starcitizen.tools/9/91/Careers_Overview_Concept.png', route: '/icy/admin/news' },
        { label: 'Guides', description: 'Rédaction et publication', icon: 'book', imageUrl: 'assets/images/home/activities/mining.jpg', route: '/icy/admin/guides' },
        { label: 'IceLink Builder', description: 'Blocs de la page IceLink', icon: 'link', imageUrl: 'https://media.starcitizen.tools/9/9c/Microtech-new-babbage-cityscape-01.jpg', route: '/icy/admin/icelinkBuilder' }
      ]
    },
    {
      label: 'Données',
      tone: '203 213 225',
      items: [
        { label: 'Catalogue', description: 'Vaisseaux, équipement, lieux et images', icon: 'database', imageUrl: 'https://haus-enten.de/wordpress/wp-content/uploads/2019/08/news-header-crimestat-console.jpg', route: '/icy/admin/data' },
        { label: 'Synchronisation', description: 'Import des sources et actualisation du catalogue', icon: 'sync', imageUrl: 'assets/images/home/carousel/img6.jpg', route: '/icy/admin/uex-cache' }
      ]
    }
  ];

  /** Groupes réduits aux liens que le membre peut ouvrir ; un groupe vide disparaît. */
  get visibleGroups(): AdminMenuGroup[] {
    return this.menuGroups
      .map((group) => ({ ...group, items: group.items.filter((item) => !item.requiredRoles?.length || this.hasAnyRole(item.requiredRoles)) }))
      .filter((group) => group.items.length > 0);
  }

  private hasAnyRole(requiredRoles: string[]): boolean {
    const normalizedRequired = requiredRoles.map((role) => role.trim().toUpperCase());
    return this.roles.some((role) => normalizedRequired.includes(role));
  }

  private normalizeRank(role?: string | null): string {
    const normalized = (role ?? '').trim().toUpperCase();
    const mapped = this.rankAliases[normalized] ?? normalized;
    return this.availableRanks.includes(mapped) ? mapped : 'JUNIOR';
  }
}
