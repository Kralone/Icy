import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { roleGuard } from './auth/guards/role.guard';
import { authGuard } from './auth/guards/auth.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./features/front/home/home.component').then(m => m.HomeComponent),
    data: {
      animation: 'HomePage',
      seo: {
        title: 'IceForge Industries | Corporation Star Citizen FR',
        description: 'Corporation Star Citizen FR orientee industrie, minage, logistique, transport et securite dans le systeme Stanton. Guides, recrutement et utilitaires publics.',
        robots: 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1'
      }
    }
  },
  {
    path: 'guides/minage-star-citizen',
    loadComponent: () => import('./features/front/guide/mining-guide/mining-guide.component').then(m => m.MiningGuideComponent),
    data: {
      animation: 'MiningGuidePage',
      seo: {
        title: 'Guide Minage Star Citizen 2026 | IceForge Industries',
        description: 'Guide minage Star Citizen complet: equipement, scan, fracture, extraction, raffinage et vente pour progresser vite.',
        robots: 'index,follow'
      }
    }
  },
  { path: 'guides/minage', redirectTo: 'guides/minage-star-citizen', pathMatch: 'full' },
  {
    path: 'guides/salvage',
    loadComponent: () => import('./features/front/guide/salvage-guide/salvage-guide.component').then(m => m.SalvageGuideComponent),
    data: {
      animation: 'SalvageGuidePage',
      seo: {
        title: 'Guide Salvage Star Citizen | IceForge Industries',
        description: 'Guide salvage Star Citizen: tri des coques, extraction de materiaux, securite d equipage et optimisation de la rentabilite.',
        robots: 'index,follow'
      }
    }
  },
  {
    path: 'guides/minage/confirmed',
    loadComponent: () => import('./features/front/guide/advanced-guide/advanced-guide.component').then(m => m.AdvancedMiningGuideComponent),
    data: {
      animation: 'AdvancedGuidePage',
      seo: {
        title: 'Guide Minage Avance | IceForge Industries',
        description: 'Guide minage avance: gestion de fenetre verte, choix des modules, gestion des risques et pipeline de production.',
        robots: 'index,follow'
      }
    }
  },
  {
    path: 'guides/minage/ressources',
    redirectTo: 'utilitaires/ressources-minage',
    pathMatch: 'full'
  },
  {
    path: 'guides/hathor',
    loadComponent: () => import('./features/front/guide/hathor-guide/hathor-guide.component').then(m => m.HathorGuideComponent),
    data: {
      animation: 'HathorGuidePage',
      seo: {
        title: 'Hathor Guide Star Citizen FR | IceForge Industries',
        description: 'Guide Hathor Star Citizen FR: preparation, PAF, OLP, extraction Carinite et securisation PvP, avec workflow operationnel complet.',
        robots: 'index,follow'
      }
    }
  },
  {
    path: 'guides/:slug',
    loadComponent: () => import('./features/front/guide/published-guide/published-guide.component').then(m => m.PublishedGuideComponent),
    data: {
      animation: 'PublishedGuidePage',
      seo: {
        title: 'Guide Star Citizen | IceForge Industries',
        description: 'Guide Star Citizen publie par IceForge Industries.',
        robots: 'index,follow'
      }
    }
  },
  { path: 'guides', redirectTo: 'guides/minage-star-citizen', pathMatch: 'full' },
  { path: 'guide', redirectTo: 'guides/minage-star-citizen', pathMatch: 'full' },
  { path: 'guide/minage', redirectTo: 'guides/minage-star-citizen', pathMatch: 'full' },
  { path: 'guide-minage-star-citizen', redirectTo: 'guides/minage-star-citizen', pathMatch: 'full' },
  { path: 'guide/salvage', redirectTo: 'guides/salvage', pathMatch: 'full' },
  { path: 'guide/hathor', redirectTo: 'guides/hathor', pathMatch: 'full' },
  { path: 'guide/avance', redirectTo: 'guides/minage/confirmed', pathMatch: 'full' },
  { path: 'guide/ressources', redirectTo: 'utilitaires/ressources-minage', pathMatch: 'full' },
  {
    path: 'login',
    loadComponent: () => import('./auth/components/login/login.component').then(m => m.LoginComponent),
    data: {
      animation: 'LoginPage',
      seo: {
        title: 'Connexion | IceForge Industries',
        description: 'Espace membre IceForge Industries.',
        robots: 'noindex,nofollow'
      }
    }
  },
  {
    path: 'recrutement',
    loadComponent: () => import('./auth/components/recruitment/recruitment.component').then(m => m.RecruitmentComponent),
    data: {
      animation: 'RecruitmentPage',
      seo: {
        title: 'Recrutement Star Citizen FR | IceForge Industries',
        description: 'Rejoignez IceForge Industries, corporation Star Citizen FR specialisee industrie, minage, logistique et operations de flotte.',
        robots: 'index,follow'
      }
    }
  },
  {
    path: 'mentions-legales',
    loadComponent: () => import('./features/front/legal/legal-notice.component').then(m => m.LegalNoticeComponent),
    data: {
      seo: {
        title: 'Mentions légales | IceForge Industries',
        description: 'Éditeur, directeur de la publication et hébergeur du site IceForge.',
        robots: 'index,follow'
      }
    }
  },
  {
    path: 'confidentialite',
    loadComponent: () => import('./features/front/legal/privacy-policy.component').then(m => m.PrivacyPolicyComponent),
    data: {
      seo: {
        title: 'Politique de confidentialité | IceForge Industries',
        description: 'Données personnelles traitées par IceForge, durées de conservation et exercice de vos droits.',
        robots: 'index,follow'
      }
    }
  },
  {
    path: 'utilitaires',
    loadComponent: () => import('./features/front/public-layout/public-layout.component').then(m => m.PublicLayoutComponent),
    data: {
      seo: {
        title: 'Utilitaires Star Citizen | IceForge Industries',
        description: 'Acces aux utilitaires publics IceForge: hangars executifs, cartes, Wikelo et outils de consultation vaisseaux.',
        robots: 'index,follow'
      }
    },
    children: [
      {
        path: '',
        data: {
          presentation: 'public',
          seo: {
            title: 'Utilitaires Star Citizen | IceForge Industries',
            description: 'Selection d utilitaires publics Star Citizen pour consulter hangars, donnees et informations operationnelles.',
            robots: 'index,follow'
          }
        },
        loadComponent: () => import('./features/utils/menu/utils-menu.component').then(m => m.UtilsMenuComponent)
      },
      {
        path: 'collection',
        canActivate: [authGuard],
        loadComponent: () => import('./features/collection/collection.component').then(m => m.CollectionComponent)
      },
      {
        path: 'executive-hangar',
        data: {
          animation: 'ExecHangarPage',
          seo: {
            title: 'Hangars Executifs | IceForge Industries',
            description: 'Etat de disponibilite des hangars executifs et suivi des equipages pour les operations Star Citizen.',
            robots: 'index,follow'
          }
        },
        loadComponent: () => import('./features/utils/executive-hangar/executive-hangar.component').then(m => m.ExecutiveHangarComponent)
      },
      {
        path: 'executive-hangar-players',
        canActivate: [authGuard],
        data: {
          animation: 'ExecPlayersPage',
          seo: {
            title: 'Joueurs Hangar Executif | IceForge Industries',
            description: 'Suivi des joueurs autorises au hangar executif.',
            robots: 'noindex,nofollow'
          }
        },
        loadComponent: () => import('./features/utils/executive-hangar-players/executive-hangar-players.component').then(m => m.ExecutiveHangarPlayersComponent)
      },
      {
        path: 'executive-hangar-maps',
        data: {
          animation: 'ExecMapsPage',
          seo: {
            title: 'Cartes Hangars Executifs | IceForge Industries',
            description: 'Cartes et reperes des hangars executifs pour faciliter l organisation des operations et de la logistique.',
            robots: 'index,follow'
          }
        },
        loadComponent: () => import('./features/utils/executive-hangar-maps/executive-hangar-maps.component').then(m => m.ExecutiveHangarMapsComponent)
      },
      {
        path: 'wikelo',
        data: {
          animation: 'WikeloPage',
          seo: {
            title: 'Wikelo Star Citizen | IceForge Industries',
            description: 'Consultation de donnees et references vaisseaux avec Wikelo pour la preparation des missions.',
            robots: 'index,follow'
          }
        },
        loadComponent: () => import('./features/utils/wikelo/wikelo.component').then(m => m.WikeloComponent)
      },
      {
        path: 'craft',
        data: {
          animation: 'CraftPage',
          seo: {
            title: 'Craft Star Citizen | IceForge Industries',
            description: 'Plans de fabrication Star Citizen : matériaux, effet de la qualité, missions qui débloquent les plans et liste de fabrication.',
            robots: 'index,follow'
          }
        },
        loadComponent: () => import('./features/utils/craft/craft.component').then(m => m.CraftComponent)
      },
      {
        path: 'achat-vaisseaux',
        data: {
          animation: 'ShipMarketPage',
          seo: {
            title: 'Achat Vaisseaux Star Citizen | IceForge Industries',
            description: 'Comparez et consultez les vaisseaux disponibles pour planifier vos achats selon role, budget et usage.',
            robots: 'index,follow'
          }
        },
        loadComponent: () => import('./features/utils/ship-market/ship-market.component').then(m => m.ShipMarketComponent)
      },
      {
        path: 'ressources-minage',
        data: {
          animation: 'ResourcesGuidePage',
          seo: {
            title: 'Ressources Minage | IceForge Industries',
            description: 'Ressources minage et industrie: checklists, outils, references de routes et bonnes pratiques operationnelles.',
            robots: 'index,follow'
          }
        },
        loadComponent: () => import('./features/front/guide/resources-guide/resources-guide.component').then(m => m.ResourcesGuideComponent)
      },
      {
        path: 'fiches-minage',
        canActivate: [authGuard],
        data: {
          animation: 'MiningSheetsPage',
          seo: {
            title: 'Fiches Minage | IceForge Industries',
            description: 'Suivi interne des operations de minage, raffinage et repartition des couts.',
            robots: 'noindex,nofollow'
          }
        },
        loadComponent: () => import('./features/utils/mining-sessions/mining-sessions-list.component').then(m => m.MiningSessionsListComponent)
      },
      {
        path: 'fiches-salvage',
        canActivate: [authGuard],
        data: {
          animation: 'SalvageSheetsPage',
          activity: 'SALVAGE',
          seo: {
            title: 'Fiches Salvage | IceForge Industries',
            description: 'Suivi interne des sessions de salvage, raffinage et repartition des couts.',
            robots: 'noindex,nofollow'
          }
        },
        loadComponent: () => import('./features/utils/mining-sessions/mining-sessions-list.component').then(m => m.MiningSessionsListComponent)
      },
      {
        path: 'guides',
        data: {
          seo: {
            title: 'Guides Star Citizen | IceForge Industries',
            description: 'Acces rapide aux guides Star Citizen publies par IceForge Industries.',
            robots: 'index,follow'
          }
        },
        loadComponent: () => import('./features/guides/menu/guides-menu.component').then(m => m.GuidesMenuComponent)
      }
    ]
  },

  {
    path: 'icy',
    loadComponent: () => import('./shared/layout/layout.component').then(m => m.LayoutComponent),
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    data: {
      animation: 'IcyArea',
      seo: {
        title: 'Espace Membre | IceForge Industries',
        description: 'Espace membre prive IceForge Industries.',
        robots: 'noindex,nofollow,noarchive'
      }
    },
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },

      // LAZY LOADING : On charge le fichier seulement quand nécessaire
      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent)
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile.component').then(m => m.ProfileComponent)
      },
      {
        path: 'scwe',
        loadComponent: () => import('./features/scwe/scwe-player-event-page.component').then(m => m.ScwePlayerPageComponent)
      },
      {
        path: 'hangar',
        loadComponent: () => import('./features/hangar/hangar.component').then(m => m.HangarComponent)
      },
      {
        path: 'fleet',
        loadComponent: () => import('./features/fleet/fleet.component').then(m => m.FleetComponent)
      },
      {
        path: 'events',
        loadComponent: () => import('./features/events/events.component').then(m => m.EventsComponent)
      },
      {
        path: 'operations/new',
        canActivate: [roleGuard],
        data: { roles: ['ADMIN', 'OFFICIER', 'REFERENT'] },
        loadComponent: () => import('./features/operations/operation-create.component').then(m => m.OperationCreateComponent)
      },
      {
        path: 'operations/:id',
        loadComponent: () => import('./features/operations/operation-page.component').then(m => m.OperationPageComponent)
      },
      {
        path: 'operations/:id/edit',
        canActivate: [roleGuard],
        data: { roles: ['ADMIN', 'OFFICIER', 'REFERENT'] },
        // Demande confirmation si des saisies ne peuvent pas être enregistrées en quittant l'éditeur.
        canDeactivate: [(component: { canLeave?: () => boolean }) => component.canLeave?.() ?? true],
        loadComponent: () => import('./features/operations/operation-editor.component').then(m => m.OperationEditorComponent)
      },
      {
        path: 'goals',
        loadComponent: () => import('./features/goal/goal.component').then(m => m.GoalComponent)
      },
      {
        path: 'banque',
        loadComponent: () => import('./features/bank/guild-bank.component').then(m => m.GuildBankComponent)
      },
      {
        path: 'poles',
        loadComponent: () => import('./features/poles/poles-menu.component').then(m => m.PolesMenuComponent)
      },
      {
        path: 'poles/:pole',
        loadComponent: () => import('./features/poles/pole-page.component').then(m => m.PolePageComponent)
      },
      {
        path: 'outils',
        loadComponent: () => import('./features/utils/member-tools-layout/member-tools-layout.component').then(m => m.MemberToolsLayoutComponent),
        loadChildren: () => import('./features/utils/member-tools.routes').then(m => m.memberToolsRoutes)
      },
      { path: 'collection', redirectTo: 'outils/collection', pathMatch: 'full' },
      // SECTION ADMIN
      {
        path: 'admin',
        canActivateChild: [roleGuard],
        data: { roles: ['ADMIN', 'OFFICIER'] },
        children: [
          {
            path: '',
            loadComponent: () => import('./features/admin/menu/menu.component').then(m => m.AdminMenuComponent)
          },
          {
            path: 'members',
            loadComponent: () => import('./features/admin/admin-dashboard/admin-dashboard.component').then(m => m.AdminDashboardComponent)
          },
          {
            path: 'members/activite',
            loadComponent: () => import('./features/admin/member-activity/member-activity.component').then(m => m.MemberActivityComponent)
          },
          {
            path: 'collections',
            loadComponent: () => import('./features/admin/collection-management/collection-management.component').then(m => m.CollectionManagementComponent)
          },
          {
            path: 'events',
            // Un référent de pôle gère aussi les événements de son pôle ; le serveur limite sa liste à ce pôle.
            data: { roles: ['ADMIN', 'OFFICIER', 'REFERENT'] },
            loadComponent: () => import('./features/admin/event-management/event-management.component').then(m => m.EventManagementComponent)
          },
          {
            path: 'operations',
            data: { roles: ['ADMIN', 'OFFICIER', 'REFERENT'] },
            loadComponent: () => import('./features/admin/operation-drafts/operation-drafts.component').then(m => m.OperationDraftsComponent)
          },
          { path: 'operation-drafts', redirectTo: 'operations', pathMatch: 'full' },
          {
            path: 'crew-presets',
            // La bibliothèque de presets est réservée aux administrateurs ; le serveur applique la même règle.
            data: { roles: ['ADMIN'] },
            // Demande confirmation si un preset en cours de saisie n'est pas enregistré.
            canDeactivate: [(component: { canLeave?: () => boolean | Promise<boolean> }) => component.canLeave?.() ?? true],
            loadComponent: () => import('./features/admin/crew-presets/crew-presets.component').then(m => m.CrewPresetsComponent)
          },
          {
            path: 'sc-world-events',
            loadComponent: () => import('./features/admin/sc-world-event-management/sc-world-event-management.component').then(m => m.ScWorldEventManagementComponent)
          },
          {
            path: 'ships',
            redirectTo: () => inject(Router).createUrlTree(['/icy/admin/catalog'], {queryParams: {family: 'SHIP', catalogGroup: 'STANDARD'}}), pathMatch: 'full'
          },
          {
            path: 'items',
            redirectTo: () => inject(Router).createUrlTree(['/icy/admin/catalog'], {queryParams: {family: 'ITEM', catalogGroup: 'STANDARD'}}), pathMatch: 'full'
          },
          {
            path: 'data',
            loadComponent: () => import('./features/admin/data-menu/data-menu.component').then(m => m.DataMenuComponent)
          },
          {
            path: 'planets',
            redirectTo: () => inject(Router).createUrlTree(['/icy/admin/catalog'], {queryParams: {family: 'PLANET', catalogGroup: 'STANDARD'}}), pathMatch: 'full'
          },
          {
            path: 'stations',
            redirectTo: () => inject(Router).createUrlTree(['/icy/admin/catalog'], {queryParams: {family: 'STATION', catalogGroup: 'STANDARD'}}), pathMatch: 'full'
          },
          {
            path: 'recrutement',
            loadComponent: () => import('./features/admin/recruitment-management/recruitment-management.component').then(m => m.RecruitmentManagementComponent)
          },
      {
        path: 'news',
        loadComponent: () => import('./features/admin/news-management/news-management.component').then(m => m.NewsManagementComponent)
      },
      {
        path: 'guides',
        loadComponent: () => import('./features/admin/guide-management/guide-management.component').then(m => m.GuideManagementComponent)
      },
          {
            path: 'icelinkBuilder',
            loadComponent: () => import('./features/admin/icelink-builder/icelink-builder.component').then(m => m.IceLinkBuilderComponent)
          },
          {
            path: 'images',
            loadComponent: () => import('./features/admin/image-library/image-library.component').then(m => m.ImageLibraryComponent)
          },
          {
            path: 'uex-cache',
            loadComponent: () => import('./features/admin/uex-cache-management/uex-cache-management.component').then(m => m.UexCacheManagementComponent)
          },
          {
            path: 'catalog',
            loadComponent: () => import('./features/admin/catalog-browser/catalog-browser.component').then(m => m.CatalogBrowserComponent)
          },
          {
            path: 'cig-watch',
            loadComponent: () => import('./features/admin/cig-watch-management/cig-watch-management.component').then(m => m.CigWatchManagementComponent)
          },
          {
            path: 'ore-locations',
            loadComponent: () => import('./features/admin/ore-location-management/ore-location-management.component').then(m => m.OreLocationManagementComponent)
          },
          {
            path: 'goals',
            loadComponent: () => import('./features/admin/goal-management/goal-management.component').then(m => m.GoalManagementComponent)
          },
        ]
      },
    ]
  },
  {
    path: '**',
    loadComponent: () => import('./features/front/not-found/not-found.component').then(m => m.NotFoundComponent),
    data: {
      seo: {
        title: 'Page introuvable | IceForge Industries',
        description: 'Cette page n existe pas ou n est plus disponible.',
        robots: 'noindex,follow'
      }
    }
  }
];
