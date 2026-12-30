import { GUIDE_SLUG_PATTERN } from './model/guide.model';

/** Routes that can be rendered at build time without a member session. */
export const canonicalPrerenderRoutes = [
  '',
  'recrutement',
  'guides/minage-star-citizen',
  'guides/salvage',
  'mentions-legales',
  'confidentialite'
] as const;

const knownRoutes = new Set([
  '/',
  '/login',
  '/recrutement',
  '/mentions-legales',
  '/confidentialite',
  '/guides/minage-star-citizen',
  '/guides/salvage',
  '/guides/minage/confirmed',
  '/guides/hathor',
  '/utilitaires',
  '/utilitaires/collection',
  '/utilitaires/executive-hangar',
  '/utilitaires/executive-hangar-players',
  '/utilitaires/executive-hangar-maps',
  '/utilitaires/wikelo',
  '/utilitaires/craft',
  '/utilitaires/achat-vaisseaux',
  '/utilitaires/ressources-minage',
  '/utilitaires/fiches-minage',
  '/utilitaires/fiches-salvage',
  '/utilitaires/guides',
  '/icy',
  '/icy/dashboard',
  '/icy/profile',
  '/icy/scwe',
  '/icy/hangar',
  '/icy/fleet',
  '/icy/events',
  '/icy/operations/new',
  '/icy/goals',
  '/icy/banque',
  '/icy/poles',
  '/icy/poles/logistique',
  '/icy/poles/militaire',
  '/icy/poles/industrie',
  '/icy/collection',
  '/icy/outils',
  '/icy/outils/collection',
  '/icy/outils/ressources-minage',
  '/icy/outils/fiches-minage',
  '/icy/outils/fiches-salvage',
  '/icy/outils/executive-hangar',
  '/icy/outils/executive-hangar-players',
  '/icy/outils/executive-hangar-maps',
  '/icy/outils/achat-vaisseaux',
  '/icy/outils/wikelo',
  '/icy/outils/craft',
  '/icy/outils/guides',
  '/icy/outils/guides/minage-star-citizen',
  '/icy/outils/guides/minage-avance',
  '/icy/outils/guides/salvage',
  '/icy/outils/guides/hathor',
  '/icy/admin',
  '/icy/admin/members',
  '/icy/admin/members/activite',
  '/icy/admin/collections',
  '/icy/admin/events',
  '/icy/admin/operations',
  '/icy/admin/operation-drafts',
  '/icy/admin/crew-presets',
  '/icy/admin/sc-world-events',
  '/icy/admin/ships',
  '/icy/admin/items',
  '/icy/admin/data',
  '/icy/admin/planets',
  '/icy/admin/stations',
  '/icy/admin/recrutement',
  '/icy/admin/news',
  '/icy/admin/guides',
  '/icy/admin/icelinkBuilder',
  '/icy/admin/images',
  '/icy/admin/uex-cache',
  '/icy/admin/catalog',
  '/icy/admin/cig-watch',
  '/icy/admin/ore-locations',
  '/icy/admin/goals'
]);

const canonicalRedirects = new Map<string, string>([
  ['/guides/minage', '/guides/minage-star-citizen'],
  ['/guides/minage/ressources', '/utilitaires/ressources-minage'],
  ['/guides', '/guides/minage-star-citizen'],
  ['/guide', '/guides/minage-star-citizen'],
  ['/guide/minage', '/guides/minage-star-citizen'],
  ['/guide-minage-star-citizen', '/guides/minage-star-citizen'],
  ['/guide/salvage', '/guides/salvage'],
  ['/guide/hathor', '/guides/hathor'],
  ['/guide/avance', '/guides/minage/confirmed'],
  ['/guide/ressources', '/utilitaires/ressources-minage']
]);

/** Guide créé dans l'administration : son adresse reprend son slug, côté public comme côté membre. */
const publishedGuidePath = new RegExp(`^/(?:icy/outils/)?guides/${GUIDE_SLUG_PATTERN}$`);

function normalizePath(url: string): string {
  const path = (url.split('?')[0] || '/').replace(/\/+$/, '');
  return path || '/';
}

export function isKnownAppRoute(url: string): boolean {
  const path = normalizePath(url);
  return knownRoutes.has(path) || canonicalRedirects.has(path) || publishedGuidePath.test(path);
}

export function resolveCanonicalRedirect(url: string): string | undefined {
  return canonicalRedirects.get(normalizePath(url));
}
