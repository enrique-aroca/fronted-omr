# MusicDocs OMR — Frontend

Frontal web (**React + Vite + TypeScript**) para transcripción OMR y panel de administración.

## Desarrollo local

1. Instala dependencias:

```bash
npm install
```

2. Copia `.env.example` a `.env` y apunta `VITE_SPARK_PROXY_TARGET` a la API:

```bash
cp .env.example .env
```

3. Arranca el servidor de desarrollo:

```bash
npm run dev
```

Abre `http://localhost:5173`.

## Despliegue en `boo` (`/musicdocs/omr/`)

El proyecto se sirve como aplicación estática en `/muret/musicdocs/www/omr/` detrás del Nginx del contenedor `musicdocs`.

Para compilar con base `/musicdocs/omr/` y subir `dist/` a `boo`:

```bash
npm run deploy:boo
```

*(Equivale a ejecutar `VITE_BASE_PATH=/musicdocs/omr/ npm run build` y sincronizar `dist/` con `rsync` hacia `/muret/musicdocs/www/omr/`).*

Solo si se modifica `/muret/musicdocs/nginx.conf` en `boo`, recarga Nginx con:

```bash
sudo /usr/local/bin/musicdocs-reload
```

## Despliegue automático en Cloudflare Workers (GitHub)

El repositorio incluye [wrangler.jsonc](./wrangler.jsonc) y el Worker proxy [worker/index.js](./worker/index.js) para servir la SPA estática desde `dist/` y reenviar `/api/*` hacia Spark en el mismo origen.

1. En **Cloudflare Dashboard → Workers & Pages → Create → Import a repository**, conecta este repositorio (`enrique-aroca/fronted-omr`).
2. Configura el build:
   - **Build command:** `npm run build`
   - **Deploy command:** `npx wrangler deploy`
3. En **Settings → Variables and Secrets** añade:
   - `API_UPSTREAM_URL`: URL HTTPS del servidor de inferencia (Spark).
   - `PROXY_SHARED_SECRET` *(opcional)*: secreto compartido para la cabecera `X-Proxy-Secret`.
4. En **Settings → Domains & Routes**, asigna el dominio personalizado (ej. `omr.musicdocs.ai`).

A partir de ahí, cada `git push` a `main` desplegará a producción automáticamente y cada Pull Request generará una URL de preview.
