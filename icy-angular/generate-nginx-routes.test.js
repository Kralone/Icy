'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { collectRoutePaths, renderNginxMap, RouteReadError } = require('./generate-nginx-routes.js');

/** Écrit des fichiers de routes d'essai et renvoie le chemin du premier. */
function fixture(files) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nginx-routes-'));
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(directory, name), content, 'utf8');
  }
  return path.join(directory, Object.keys(files)[0]);
}

test('les routes de l\'application sont toutes dans la liste nginx', () => {
  const paths = collectRoutePaths();
  for (const expected of [
    '/',
    '/recrutement',
    '/utilitaires',
    '/utilitaires/craft',
    // Routes chargées par loadChildren.
    '/icy/outils/craft',
    '/icy/outils/fiches-minage/:id',
    // Parent sans écran propre, porté par son enfant au chemin vide.
    '/icy/admin',
    '/icy/admin/members/activite',
    '/icy/operations/:id/edit',
    // Redirections Angular : l'adresse doit charger l'application, qui redirige.
    '/icy/collection'
  ]) {
    assert.ok(paths.includes(expected), `${expected} manque dans la liste nginx`);
  }
  assert.ok(!paths.some((routePath) => routePath.includes('*')), 'la route « introuvable » ne doit pas être servie');
  assert.equal(new Set(paths).size, paths.length, 'une adresse est en double');
});

test('enfants, constantes, tableaux étalés et fichiers chargés à la demande sont suivis', () => {
  const entry = fixture({
    'app.routes.ts': `
      import { extraRoutes as renamed } from './extra.routes';
      const adminRoutes = [{ path: '', component: A }, { path: 'members/:memberId', component: B }];
      export const routes: Routes = [
        { path: '', component: Home },
        { path: 'layout', component: Layout, children: [{ path: 'page', component: Page }] },
        { path: 'groupe', children: [{ path: 'seul', component: Page }] },
        { path: 'admin', children: adminRoutes },
        { path: 'outils', loadChildren: () => import('./tools.routes').then((m) => m.toolsRoutes) },
        ...renamed,
        { path: '**', component: NotFound }
      ] as Routes;
    `,
    'extra.routes.ts': `export const extraRoutes = [{ path: 'ancien', redirectTo: 'layout' }];`,
    'tools.routes.ts': `export const toolsRoutes: Routes = [{ path: 'craft', loadComponent: () => import('./craft') }];`
  });

  assert.deepEqual(collectRoutePaths(entry), [
    '/',
    '/layout',
    '/layout/page',
    // « /groupe » n'a ni écran ni enfant au chemin vide : Angular n'y affiche rien.
    '/groupe/seul',
    '/admin',
    '/admin/members/:memberId',
    '/outils/craft',
    '/ancien'
  ]);
});

test('une route illisible arrête la génération au lieu d\'être oubliée', () => {
  const unreadable = {
    'chemin calculé': `export const routes = [{ path: PREFIX + '/page', component: A }];`,
    'route sans chemin': `export const routes = [{ component: A }];`,
    'matcher': `export const routes = [{ path: 'a', matcher: customMatcher, component: A }];`,
    'route étalée': `export const routes = [{ ...base, path: 'a' }];`,
    'route fabriquée par une fonction': `export const routes = [makeRoute('a')];`,
    'loadChildren non reconnu': `export const routes = [{ path: 'a', loadChildren: loadTools }];`,
    'segment non géré': `export const routes = [{ path: 'a b', component: A }];`,
    'aucune route': `export const routes = [{ path: '**', component: A }];`
  };
  for (const [label, source] of Object.entries(unreadable)) {
    assert.throws(() => collectRoutePaths(fixture({ 'app.routes.ts': source })), RouteReadError, label);
  }
});

test('la liste est écrite au format d\'une map nginx', () => {
  const content = renderNginxMap(['/', '/utilitaires/craft', '/icy/operations/:id/edit', '/fichier.v2/:id']);
  const entries = content.split('\n').filter((line) => line && !line.startsWith('#'));
  assert.deepEqual(entries, [
    '"/" 1;',
    '"/utilitaires/craft" 1;',
    '"~^/icy/operations/[^/]+/edit$" 1;',
    '"~^/fichier\\.v2/[^/]+$" 1;'
  ]);
  for (const unsafe of ['/a"; default 1; "', '/a\\b/:id', '/a b', 'sans-barre', '/a//b', '/a;b']) {
    assert.throws(() => renderNginxMap([unsafe]), RouteReadError, unsafe);
  }
});
