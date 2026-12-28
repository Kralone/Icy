# IcyAngular

This project uses Angular 20.3 and Angular CLI 20.3.

## Development server

To start a local development server, run:

```bash
ng serve
```

Once the server is running, open your browser and navigate to `http://localhost:4200/`. The application will automatically reload whenever you modify any of the source files.

## Code scaffolding

Angular CLI includes powerful code scaffolding tools. To generate a new component, run:

```bash
ng generate component component-name
```

For a complete list of available schematics (such as `components`, `directives`, or `pipes`), run:

```bash
ng generate --help
```

## Building

To build the project run:

```bash
ng build
```

This will compile your project and store the build artifacts in the `dist/` directory. By default, the production build optimizes your application for performance and speed.

## SSR Production Deployment

This project includes a dedicated SSR deployment stack:

- `Dockerfile.ssr`: builds and runs the Angular SSR server (`server.mjs`).
- `docker-compose.ssr.yml`: runs `frontend_ssr` (Node) behind `frontend_proxy` (Nginx TLS reverse proxy).
- `nginx/conf.d/default.ssr.conf`: forwards web traffic to SSR and keeps `/api` and `/ws` on backend.

Run:

```bash
docker compose -f docker-compose.ssr.yml up -d --build
```

Notes:

- Expected external Docker networks: `iceforge_internal` and `iceforge_external`.
- Expected external volume: `icy_images_data`.

## Pages et nginx

nginx répond 404 à toute adresse qui n'est pas une page de l'application. La liste des pages
n'est pas écrite à la main : `generate-nginx-routes.js` la tire de `src/app/app.routes.ts`
(enfants et `loadChildren` compris) au build de l'image, qui l'embarque dans
`/etc/nginx/iceforge-spa-routes.map`. Les fichiers de `nginx/conf.d/` l'incluent.

Pour ajouter une page, la déclarer dans les routes Angular suffit. Deux garde-fous :

- une route que le script ne sait pas lire (chemin calculé, `matcher`, route fabriquée par une
  fonction) arrête le build de l'image au lieu d'être oubliée ;
- `app-route-policy.ts`, utilisé par le serveur SSR et les contrôles de validation, reste une
  liste écrite à la main : un test échoue si une page des routes n'y figure pas.

```bash
npm run nginx:routes        # écrit dist/nginx/iceforge-spa-routes.map
npm run test:nginx-routes   # tests du script
```

## Targeted Prerender

Prerender is enabled and intentionally limited to public marketing routes:

- `/`
- `/recrutement`

The route strategy is defined in `src/app/app.routes.server.ts`:

- public landing routes use `RenderMode.Prerender`
- all other routes use `RenderMode.Server`

## Running unit tests

To execute unit tests with the [Karma](https://karma-runner.github.io) test runner, use the following command:

```bash
npm run test:ci
```

## Running end-to-end tests

For end-to-end (e2e) testing, run:

```bash
ng e2e
```

Angular CLI does not come with an end-to-end testing framework by default. You can choose one that suits your needs.

## Additional Resources

For more information on using the Angular CLI, including detailed command references, visit the [Angular CLI Overview and Command Reference](https://angular.dev/tools/cli) page.
