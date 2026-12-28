'use strict';

// Génère la liste des adresses que nginx doit servir avec l'application Angular.
//
// nginx répond 404 à toute adresse absente de cette liste. Elle était recopiée à la main dans
// trois fichiers de configuration : une page ajoutée dans Angular sans y être reportée répondait
// 404 au rechargement ou en accès direct. La liste est désormais lue dans les routes Angular
// (src/app/app.routes.ts et les fichiers chargés par loadChildren) et écrite dans l'image du
// frontend, au même build que l'application.
//
// Une route que ce script ne sait pas lire arrête le build : mieux vaut un build en échec
// qu'une page oubliée.

const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const DEFAULT_ENTRY = path.join(__dirname, 'src', 'app', 'app.routes.ts');
const DEFAULT_EXPORT = 'routes';
const DEFAULT_OUTPUT = path.join(__dirname, 'dist', 'nginx', 'iceforge-spa-routes.map');

const STATIC_SEGMENT = /^[A-Za-z0-9._~-]+$/;
const PARAM_SEGMENT = /^:[A-Za-z_][A-Za-z0-9_]*$/;
// Propriétés d'une route qui lui donnent un écran propre, même sans route enfant vide.
const OWN_VIEW_PROPERTIES = new Set(['component', 'loadComponent', 'redirectTo']);
// Propriétés qui changent la façon dont Angular reconnaît l'adresse : non gérées, donc refusées.
const UNSUPPORTED_PROPERTIES = new Set(['matcher', 'outlet']);

class RouteReadError extends Error {}

function fail(sourceFile, node, message) {
  const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
  const file = path.relative(__dirname, sourceFile.fileName).split(path.sep).join('/');
  throw new RouteReadError(
    `${file}:${line + 1} : ${message}\n` +
    'La liste nginx des pages ne peut pas être générée. Écrire cette route sous une forme ' +
    'littérale, ou apprendre cette forme à generate-nginx-routes.js.'
  );
}

const sourceFiles = new Map();

function readSourceFile(file) {
  const resolved = path.resolve(file);
  if (!sourceFiles.has(resolved)) {
    const text = fs.readFileSync(resolved, 'utf8');
    sourceFiles.set(resolved, ts.createSourceFile(resolved, text, ts.ScriptTarget.Latest, true));
  }
  return sourceFiles.get(resolved);
}

function resolveModule(sourceFile, node, specifier) {
  if (!specifier.startsWith('.')) {
    fail(sourceFile, node, `le module « ${specifier} » n'est pas un fichier du projet.`);
  }
  const base = path.resolve(path.dirname(sourceFile.fileName), specifier);
  const candidates = [`${base}.ts`, path.join(base, 'index.ts'), base];
  const found = candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
  if (!found) {
    fail(sourceFile, node, `le fichier « ${specifier} » est introuvable.`);
  }
  return readSourceFile(found);
}

function unwrap(expression) {
  let current = expression;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isTypeAssertionExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

/** Retrouve la valeur d'une constante, dans ce fichier ou dans celui d'où elle est importée. */
function resolveIdentifier(sourceFile, node, name) {
  for (const statement of sourceFile.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && declaration.name.text === name && declaration.initializer) {
          return { expression: declaration.initializer, sourceFile };
        }
      }
    }
    if (
      ts.isImportDeclaration(statement) &&
      statement.importClause?.namedBindings &&
      ts.isNamedImports(statement.importClause.namedBindings)
    ) {
      for (const element of statement.importClause.namedBindings.elements) {
        if (element.name.text === name) {
          const target = resolveModule(sourceFile, statement, statement.moduleSpecifier.text);
          return resolveIdentifier(target, target, (element.propertyName ?? element.name).text);
        }
      }
    }
  }
  return fail(sourceFile, node, `la constante « ${name} » est introuvable.`);
}

/** Lit un tableau de routes : tableau littéral, constante, ou tableau étalé (...autres). */
function readRouteArray(expression, sourceFile) {
  const node = unwrap(expression);
  if (ts.isIdentifier(node)) {
    const resolved = resolveIdentifier(sourceFile, node, node.text);
    return readRouteArray(resolved.expression, resolved.sourceFile);
  }
  if (!ts.isArrayLiteralExpression(node)) {
    fail(sourceFile, node, 'des routes sont attendues sous la forme d\'un tableau littéral.');
  }
  const routes = [];
  for (const element of node.elements) {
    if (ts.isSpreadElement(element)) {
      routes.push(...readRouteArray(element.expression, sourceFile));
    } else {
      routes.push(readRoute(unwrap(element), sourceFile));
    }
  }
  return routes;
}

/** Lit `() => import('./fichier').then(m => m.nom)`, la forme utilisée par loadChildren. */
function readLazyChildren(expression, sourceFile) {
  const loader = unwrap(expression);
  if (!ts.isArrowFunction(loader) && !ts.isFunctionExpression(loader)) {
    fail(sourceFile, loader, 'loadChildren doit être une fonction qui importe un fichier de routes.');
  }
  let body = loader.body;
  if (ts.isBlock(body)) {
    const [statement] = body.statements;
    if (body.statements.length !== 1 || !ts.isReturnStatement(statement) || !statement.expression) {
      fail(sourceFile, body, 'loadChildren doit seulement renvoyer import(...).then(...).');
    }
    body = statement.expression;
  }
  const call = unwrap(body);
  const isThen =
    ts.isCallExpression(call) &&
    ts.isPropertyAccessExpression(call.expression) &&
    call.expression.name.text === 'then' &&
    call.arguments.length === 1;
  const importCall = isThen ? unwrap(call.expression.expression) : undefined;
  const isImport =
    importCall &&
    ts.isCallExpression(importCall) &&
    importCall.expression.kind === ts.SyntaxKind.ImportKeyword &&
    importCall.arguments.length === 1 &&
    ts.isStringLiteralLike(importCall.arguments[0]);
  if (!isImport) {
    fail(sourceFile, call, 'loadChildren doit s\'écrire () => import(\'./fichier\').then(m => m.nom).');
  }

  const selector = unwrap(call.arguments[0]);
  const selected = ts.isArrowFunction(selector) && !ts.isBlock(selector.body) ? unwrap(selector.body) : undefined;
  let exportName;
  if (selected && ts.isPropertyAccessExpression(selected) && ts.isIdentifier(selected.expression)) {
    exportName = selected.name.text;
  } else if (
    selected &&
    ts.isElementAccessExpression(selected) &&
    ts.isIdentifier(selected.expression) &&
    ts.isStringLiteralLike(selected.argumentExpression)
  ) {
    exportName = selected.argumentExpression.text;
  } else {
    fail(sourceFile, selector, 'loadChildren doit choisir ses routes avec m => m.nom.');
  }

  const target = resolveModule(sourceFile, importCall, importCall.arguments[0].text);
  const resolved = resolveIdentifier(target, target, exportName);
  return readRouteArray(resolved.expression, resolved.sourceFile);
}

function readRoute(node, sourceFile) {
  if (!ts.isObjectLiteralExpression(node)) {
    fail(sourceFile, node, 'chaque route doit être un objet littéral.');
  }
  const route = { path: undefined, hasOwnView: false, children: undefined, node, sourceFile };
  for (const property of node.properties) {
    if (ts.isSpreadAssignment(property)) {
      fail(sourceFile, property, 'une route étalée (...objet) ne peut pas être lue.');
    }
    const name =
      property.name && (ts.isIdentifier(property.name) || ts.isStringLiteralLike(property.name))
        ? property.name.text
        : undefined;
    if (name === undefined) {
      fail(sourceFile, property, 'le nom de cette propriété ne peut pas être lu.');
    }
    if (UNSUPPORTED_PROPERTIES.has(name)) {
      fail(sourceFile, property, `la propriété « ${name} » n'est pas gérée.`);
    }
    if (OWN_VIEW_PROPERTIES.has(name)) {
      route.hasOwnView = true;
    }
    if (name !== 'path' && name !== 'children' && name !== 'loadChildren') {
      continue;
    }

    const value = ts.isShorthandPropertyAssignment(property)
      ? property.name
      : ts.isPropertyAssignment(property)
        ? unwrap(property.initializer)
        : fail(sourceFile, property, `la propriété « ${name} » doit recevoir une valeur simple.`);
    if (name === 'path') {
      if (!ts.isStringLiteralLike(value)) {
        fail(sourceFile, value, 'le chemin d\'une route doit être une chaîne littérale.');
      }
      route.path = value.text;
    } else if (name === 'children') {
      route.children = [...(route.children ?? []), ...readRouteArray(value, sourceFile)];
    } else {
      route.children = [...(route.children ?? []), ...readLazyChildren(value, sourceFile)];
    }
  }
  if (route.path === undefined) {
    fail(sourceFile, node, 'cette route n\'a pas de chemin (path).');
  }
  return route;
}

function joinPath(prefix, route) {
  if (route.path === '') {
    return prefix;
  }
  for (const segment of route.path.split('/')) {
    if (!STATIC_SEGMENT.test(segment) && !PARAM_SEGMENT.test(segment)) {
      fail(route.sourceFile, route.node, `le chemin « ${route.path} » contient un segment non géré (« ${segment} »).`);
    }
  }
  return `${prefix}/${route.path}`;
}

function collectPaths(routes, prefix, paths) {
  for (const route of routes) {
    if (route.path === '**') {
      // Page « introuvable » : nginx doit justement répondre 404 à ces adresses.
      continue;
    }
    const fullPath = joinPath(prefix, route);
    if (route.children) {
      // Sans écran propre, l'adresse du parent n'affiche rien, sauf si un enfant au chemin vide la porte.
      if (route.hasOwnView) {
        paths.add(fullPath || '/');
      }
      collectPaths(route.children, fullPath, paths);
    } else {
      paths.add(fullPath || '/');
    }
  }
}

/**
 * Renvoie les adresses de l'application, dans l'ordre des routes. Un paramètre garde sa forme
 * Angular (`/icy/operations/:id`).
 */
function collectRoutePaths(entry = DEFAULT_ENTRY, exportName = DEFAULT_EXPORT) {
  const sourceFile = readSourceFile(entry);
  const resolved = resolveIdentifier(sourceFile, sourceFile, exportName);
  const paths = new Set();
  collectPaths(readRouteArray(resolved.expression, resolved.sourceFile), '', paths);
  if (paths.size === 0) {
    throw new RouteReadError(`Aucune route trouvée dans ${entry}.`);
  }
  return [...paths];
}

function toNginxMapEntry(routePath) {
  // Seuls ces caractères sont écrits dans le fichier nginx : ni guillemet, ni point-virgule, ni
  // antislash ne peuvent en modifier le sens.
  const segments = routePath === '/' ? [''] : routePath.split('/');
  const valid =
    routePath.startsWith('/') &&
    segments.every((segment, index) => (index === 0 ? segment === '' : STATIC_SEGMENT.test(segment) || PARAM_SEGMENT.test(segment)));
  if (!valid) {
    throw new RouteReadError(`L'adresse « ${routePath} » ne peut pas être écrite dans la liste nginx.`);
  }
  if (!routePath.includes(':')) {
    return `"${routePath}" 1;`;
  }
  const pattern = segments
    .map((segment) => (segment.startsWith(':') ? '[^/]+' : segment.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')))
    .join('/');
  return `"~^${pattern}$" 1;`;
}

/** Contenu du fichier inclus par `map $uri $iceforge_known_spa_route` dans la configuration nginx. */
function renderNginxMap(paths) {
  return [
    '# Fichier généré par icy-angular/generate-nginx-routes.js depuis les routes Angular.',
    '# Ne pas le modifier : ajouter la page dans src/app/app.routes.ts suffit.',
    ...paths.map(toNginxMapEntry),
    ''
  ].join('\n');
}

function main(argv) {
  let output = DEFAULT_OUTPUT;
  let toStdout = false;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--output' && argv[index + 1]) {
      output = path.resolve(argv[index + 1]);
      index += 1;
    } else if (argv[index] === '--stdout') {
      toStdout = true;
    } else {
      throw new RouteReadError('Usage : node generate-nginx-routes.js [--output <fichier>] [--stdout]');
    }
  }

  const paths = collectRoutePaths();
  const content = renderNginxMap(paths);
  if (toStdout) {
    process.stdout.write(content);
    return;
  }
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, content, 'utf8');
  console.log(`routes nginx générées : ${paths.length} adresses dans ${output}`);
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    if (error instanceof RouteReadError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
}

module.exports = { collectRoutePaths, renderNginxMap, RouteReadError };
