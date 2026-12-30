import { Route } from '@angular/router';
import { canonicalPrerenderRoutes, isKnownAppRoute, resolveCanonicalRedirect } from './app-route-policy';
import { routes } from './app.routes';

/** Adresses sans paramètre déclarées dans les routes Angular, enfants et loadChildren compris. */
async function declaredStaticPaths(config: Route[], prefix = ''): Promise<string[]> {
  const paths: string[] = [];
  for (const route of config) {
    if (route.path === undefined || route.path === '**') {
      continue;
    }
    const fullPath = route.path ? `${prefix}/${route.path}` : prefix;
    const lazyChildren = route.loadChildren ? ((await route.loadChildren()) as Route[]) : [];
    paths.push(fullPath || '/', ...(await declaredStaticPaths([...(route.children ?? []), ...lazyChildren], fullPath)));
  }
  return [...new Set(paths)].filter((path) => !path.includes(':'));
}

describe('SSR route policy', () => {
  it('prerenders canonical guide URLs instead of legacy aliases', () => {
    expect(canonicalPrerenderRoutes).toContain('guides/minage-star-citizen');
    expect(canonicalPrerenderRoutes).toContain('guides/salvage');
    expect(canonicalPrerenderRoutes).not.toContain('guide/minage');
    expect(canonicalPrerenderRoutes).not.toContain('guide/salvage');
  });

  it('recognizes public, protected and admin application routes', () => {
    expect(isKnownAppRoute('/guides/hathor?source=test')).toBe(true);
    expect(isKnownAppRoute('/utilitaires/wikelo/')).toBe(true);
    expect(isKnownAppRoute('/icy/outils/ressources-minage')).toBe(true);
    expect(isKnownAppRoute('/icy/admin/goals')).toBe(true);
    expect(isKnownAppRoute('/mentions-legales')).toBe(true);
    expect(isKnownAppRoute('/confidentialite')).toBe(true);
    expect(isKnownAppRoute('/definitely-not-a-route')).toBe(false);
    expect(isKnownAppRoute('/guides/not/a/route')).toBe(false);
    expect(isKnownAppRoute('/guides/Pas_Un_Slug')).toBe(false);
  });

  it('recognizes the page of a guide created in the administration', () => {
    expect(isKnownAppRoute('/guides/storm-breaker')).toBe(true);
    expect(isKnownAppRoute('/icy/outils/guides/storm-breaker?source=menu')).toBe(true);
    expect(isKnownAppRoute('/guides/r%C3%A9cup%C3%A9ration')).toBe(false);
  });

  // nginx tire sa liste des routes Angular (generate-nginx-routes.js). Cette politique, utilisée
  // par le serveur SSR et par les contrôles de validation, reste écrite à la main : ce test
  // échoue quand une page est ajoutée dans les routes sans y être reportée.
  it('knows every static route declared in the Angular router', async () => {
    const declared = await declaredStaticPaths(routes);
    expect(declared).toContain('/utilitaires/craft');
    expect(declared).toContain('/icy/outils/craft');
    expect(declared.filter((path) => !isKnownAppRoute(path))).toEqual([]);
  });

  it('maps every legacy guide URL to its canonical destination', () => {
    expect(resolveCanonicalRedirect('/guide/minage?utm_source=legacy')).toBe('/guides/minage-star-citizen');
    expect(resolveCanonicalRedirect('/guide/salvage')).toBe('/guides/salvage');
    expect(resolveCanonicalRedirect('/guides/minage/ressources')).toBe('/utilitaires/ressources-minage');
    expect(resolveCanonicalRedirect('/guides/hathor')).toBeUndefined();
  });
});
