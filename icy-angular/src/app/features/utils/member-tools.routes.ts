import { Routes } from '@angular/router';

export const memberToolsRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    data: { presentation: 'member' },
    loadComponent: () => import('./menu/utils-menu.component').then(m => m.UtilsMenuComponent)
  },
  {
    path: 'collection',
    loadComponent: () => import('../collection/collection.component').then(m => m.CollectionComponent)
  },
  {
    path: 'ressources-minage',
    loadComponent: () => import('../front/guide/resources-guide/resources-guide.component').then(m => m.ResourcesGuideComponent)
  },
  {
    path: 'fiches-minage',
    loadComponent: () => import('./mining-sessions/mining-sessions-list.component').then(m => m.MiningSessionsListComponent)
  },
  {
    path: 'fiches-minage/operation/:operationId',
    loadComponent: () => import('./mining-sessions/mining-session-by-operation.component').then(m => m.MiningSessionByOperationComponent)
  },
  {
    path: 'fiches-minage/:id',
    loadComponent: () => import('./mining-sessions/mining-session-page.component').then(m => m.MiningSessionPageComponent)
  },
  {
    path: 'fiches-salvage',
    data: { activity: 'SALVAGE' },
    loadComponent: () => import('./mining-sessions/mining-sessions-list.component').then(m => m.MiningSessionsListComponent)
  },
  {
    path: 'fiches-salvage/:id',
    loadComponent: () => import('./mining-sessions/mining-session-page.component').then(m => m.MiningSessionPageComponent)
  },
  {
    path: 'executive-hangar',
    loadComponent: () => import('./executive-hangar/executive-hangar.component').then(m => m.ExecutiveHangarComponent)
  },
  {
    path: 'executive-hangar-players',
    loadComponent: () => import('./executive-hangar-players/executive-hangar-players.component').then(m => m.ExecutiveHangarPlayersComponent)
  },
  {
    path: 'executive-hangar-maps',
    loadComponent: () => import('./executive-hangar-maps/executive-hangar-maps.component').then(m => m.ExecutiveHangarMapsComponent)
  },
  {
    path: 'achat-vaisseaux',
    loadComponent: () => import('./ship-market/ship-market.component').then(m => m.ShipMarketComponent)
  },
  {
    path: 'craft',
    loadComponent: () => import('./craft/craft.component').then(m => m.CraftComponent)
  },
  {
    path: 'wikelo',
    loadComponent: () => import('./wikelo/wikelo.component').then(m => m.WikeloComponent)
  },
  {
    path: 'guides',
    pathMatch: 'full',
    loadComponent: () => import('../guides/menu/guides-menu.component').then(m => m.GuidesMenuComponent)
  },
  {
    path: 'guides/minage-star-citizen',
    loadComponent: () => import('../front/guide/mining-guide/mining-guide.component').then(m => m.MiningGuideComponent)
  },
  {
    path: 'guides/minage-avance',
    loadComponent: () => import('../front/guide/advanced-guide/advanced-guide.component').then(m => m.AdvancedMiningGuideComponent)
  },
  {
    path: 'guides/salvage',
    loadComponent: () => import('../front/guide/salvage-guide/salvage-guide.component').then(m => m.SalvageGuideComponent)
  },
  {
    path: 'guides/hathor',
    loadComponent: () => import('../front/guide/hathor-guide/hathor-guide.component').then(m => m.HathorGuideComponent)
  },
  {
    path: 'guides/:slug',
    loadComponent: () => import('../front/guide/published-guide/published-guide.component').then(m => m.PublishedGuideComponent)
  }
];
