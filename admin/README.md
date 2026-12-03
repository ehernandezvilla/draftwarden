# CMS Admin

Standalone Vite + React + TypeScript admin app for editing articles stored in
Pocketbase. Single-user internal tool — not part of the Next.js site's build.

## Develop

```
npm install
cp .env.example .env   # set VITE_POCKETBASE_URL
npm run dev
```

## Build & deploy

```
npm run build
```

Outputs a static `dist/` you can host anywhere (Coolify static site, Cloudflare
Pages, etc.) — point it at the same Pocketbase instance via
`VITE_POCKETBASE_URL`.
