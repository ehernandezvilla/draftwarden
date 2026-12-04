# Draftwarden

A small CMS for multilingual blogs that AI agents can use, but never delete
from on their own. Agents create drafts and can *ask* to delete; a person decides.

> **Status: 0.1, early.** Maintained in spare time. English and Spanish only
> for now, and the site webhook is still tied to Next.js and LinkedIn.

Deployment steps: [COOLIFY_DEPLOYMENT_GUIDE.md](COOLIFY_DEPLOYMENT_GUIDE.md) (Coolify, Netlify and R2, step by step) and [pocketbase/README.md](pocketbase/README.md) (reference). License: [MIT](LICENSE).

## Overview

Self-hosted and Pocketbase-backed. Content is authored as Markdown,
translated via a "duplicate to other locale" flow, and served to the Next.js site over Pocketbase's REST
API. Four independent pieces:

| Path | What it is |
|------|------------|
| `pocketbase/` | The backend itself — schema migrations, custom hooks (auto-slug, duplicate-to-locale, LinkedIn auto-post trigger), Docker deploy config |
| `admin/` | Standalone Vite+React admin web app: write/edit articles, duplicate to the other locale, manage API tokens, a standalone media library, R2 storage config |
| `mcp/` | MCP server (read scope + additive write scope) so external agents can list/fetch articles and media, create/duplicate articles, and *request* (never perform) article deletion — includes `SKILL.md` for agent platforms |
| `scripts/` | `npm run check-r2`: tests the R2 credentials |

Each of `admin/`, `mcp/`, and `scripts/` has its own `package.json` and is
installed/built independently — none of them are npm workspace members of
the root Next.js app, and none of their code ships in its build.

## Architecture

```
Coolify VPS
 └─ Pocketbase (SQLite + REST API + built-in auth)
     ├─ articles collection      (public read: status="published"; auth required to write)
     ├─ editors collection       (auth, no public signup — admin app + service accounts log in as this)
     ├─ media / media_folders    (media: public view, auth list; folders are real entities, can be empty)
     ├─ deletion_requests        (auth-only; pending article-deletion requests, approved only by a human in the admin app)
     └─ api_tokens collection    (auth-only; stores SHA-256 hashes + a read/write scope, not raw tokens)
     Files storage → Cloudflare R2 (configured from the admin app's Storage page)
     Settings (incl. R2 secret) encrypted at rest via --encryptionEnv

admin  ──┐
mcp    ──┼─→ Pocketbase REST API
scripts ─┘

Next.js site
 └─ fetches published articles from Pocketbase, compiles Markdown → HTML,
    generates SEO metadata + JSON-LD
```

## Quick start (local)

**1. Start Pocketbase** (Docker Desktop required)

```
cd pocketbase
docker compose up --build
```

Boots Pocketbase at `http://localhost:8090` and applies `pb_migrations`
(`articles`, `editors`, `api_tokens` collections) automatically. Leave
`NEXTJS_POCKETBASE_WEBHOOK_URL`/`POCKETBASE_WEBHOOK_SECRET` unset for local
testing — the LinkedIn hook just logs "not set" and skips.

No Docker? Download the `pocketbase` binary for your OS from its GitHub
releases, drop it into `pocketbase/`, and run `./pocketbase serve`
from that folder instead.

**2. Create a superuser**

```
docker compose exec pocketbase /pb/pocketbase superuser upsert you@example.com somepassword
```

**3. Open the Pocketbase Admin UI**

`http://localhost:8090/_/` — log in with that superuser. You should see the
`articles`, `editors`, and `api_tokens` collections from the migrations.

**4. Create your editor login**

`editors` has no public signup by design — create your own record by hand:
**Collections → editors → New record**, set an email + password. This is
what you log into the custom admin app (and, later, service accounts) with.

**5. Run the admin app**

```
cd admin
cp .env.example .env    # VITE_POCKETBASE_URL, VITE_SITE_URL
npm run dev
```

Opens at `http://localhost:5173`. Log in with the `editors` credentials from
step 4. **Env var changes require restarting `npm run dev`** — Vite only
reads `.env` at startup, not on hot-reload.

**6. Run the main site**

```
# repo root, .env.local
POCKETBASE_URL=http://localhost:8090
```

```
npm run dev   # from the repo root
```

Visit `/es/articles` once you've published something in step 7.

**7. Try the admin app's features**

- Create an article (title, slug, markdown content, locale `es`, status
  `draft`, some real tags, a featured image) → Save → confirm it shows up
  in the list
- Filter by locale/status, sort by clicking column headers
- Open it, click "Duplicate to en" → confirm a second draft appears with
  `locale=en` sharing the same translation group
- Flip it to `published`, then use the ↗ "View" link to open it on the live
  site
- Go to **API Tokens**, create one, copy the raw value (shown once)
- Go to **Storage**, enter your R2 credentials, confirm it saves

**8. Test the MCP server**

```
cd mcp
cp .env.example .env    # POCKETBASE_SERVICE_EMAIL/PASSWORD = your editors login
npm run dev
```

```
curl -X POST http://localhost:8091/mcp \
  -H "Authorization: Bearer <token from step 7>" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"tools/list","id":1}'
```

A request without a valid `Authorization: Bearer` header gets a 401.

## Pocketbase reference

Schema lives in `pocketbase/pb_migrations/`, applied automatically on boot:

- **`articles`** — `title`, `slug`, `content` (Markdown), `description`,
  `locale` (`en`/`es`), `status` (`draft`/`published`), `date`, `author`,
  `readingTime`, `featuredImage` (file → R2), `featuredImageAlt`, `tags`
  (JSON array), `translationGroup` (shared key across locale siblings),
  `autoPublishLinkedIn`. Unique index on `(slug, locale)`. Public read only
  for `status="published"`; writes require auth.
- **`editors`** — auth collection, no public signup. Used by the admin app
  and by service accounts (MCP server).
- **`media`** — `file` (→ R2), `alt`, `folder` (plain text, matched by name
  to `media_folders`, no relation field). Public view (embedded images in
  published articles need to load for site visitors), auth-only list (the
  library isn't browsable/enumerable without an editors login).
- **`media_folders`** — `name` (unique). A real entity, not just a string
  derived from files — so a folder can be created and exist with zero files
  in it. Auth-only.
- **`deletion_requests`** — `articleId`/`articleTitle`/`articleSlug`/
  `articleLocale` (denormalized snapshot), `reason`, `requestedBy`, `status`
  (`pending`/`approved`/`rejected`). Auth-only. The MCP server can only
  create these; only a human, via the admin app, ever turns one into an
  actual `articles.delete()` call — see
  [MCP reference](#mcp-server-reference).
- **`api_tokens`** — `name`, `tokenHash` (SHA-256, unique), `scope`
  (`read`/`write`, required). Fully private — no public rules at all.

Custom hooks in `pocketbase/pb_hooks/articles.pb.js`:

- Auto-generates `slug` from `title` on create, if left blank.
- `POST /api/custom/articles/:id/duplicate` — the "Duplicate & translate to
  {locale}" action, called by the admin app's editor and the MCP server's
  `duplicate_article` tool. Always translates title/description/tags/content
  with an OpenRouter model or the Google Cloud Translation API — see
  [Translation reference](#translation-reference).
- Create/update/delete of a published article calls the site's
  `/api/pocketbase-webhook`, which refreshes its pages. Becoming published
  with `autoPublishLinkedIn=true` also posts to LinkedIn. Needs the URL and secret.

Deploying to Coolify, configuring R2 as file storage, and bootstrapping the
superuser are covered in `pocketbase/README.md`.

## Admin app reference

`admin/` — Vite+React+TS, single-user internal tool, not part of the
Next.js build.

- **Articles**: create/edit, locale + status filters, sortable columns,
  Markdown editor with live preview (local copy of the same
  remark/rehype pipeline the main site uses), featured-image upload
  (proxied to R2 by Pocketbase), a "Duplicate & translate to {locale}"
  button — translation always happens, not a choice, see
  [Translation reference](#translation-reference) — delete (with a
  confirmation dialog), and a "View" link to the live site (only active
  once published). The Slug field is always sanitized before saving
  (`src/lib/slugify.ts`) — typing `Una prueba` saves as `una-prueba`, so an
  unslugified value can never break the live article URL.
- **API Tokens**: create/revoke tokens for the MCP server, each with a fixed
  `read` or `write` scope chosen at creation. The raw token is generated and
  hashed client-side (`crypto.subtle.digest`) and shown exactly once — only
  the hash (+ scope) ever reaches Pocketbase.
- **Storage**: configure Pocketbase's S3/R2 file storage (endpoint, bucket,
  region, access/secret key) without ever needing Pocketbase superuser
  credentials in the browser — see [Storage / R2 reference](#storage--r2-reference).
- **Media**: uploads not tied to any one article — upload once, copy its
  URL, paste it into any article's Markdown content (`![alt](url)`) to reuse
  it across posts. Real folders (create one before it has any files, drag
  files onto a folder in the sidebar to move them, delete a folder without
  losing its files — they fall back to Uncategorized). Click any file to
  open a modal with a larger preview and edit its alt text/folder.
- **Deletion Requests**: reviews pending `deletion_requests` created by the
  MCP server's `request_article_deletion` tool (sidebar shows a live pending
  count, polled every 30s). "Approve & delete" opens a `ConfirmDialog` — a
  second, explicit confirmation — before actually deleting the article; this
  page is the *only* code path anywhere in the system that ever calls
  `articles.delete()` as a result of an agent's request. "Reject" just marks
  the request resolved without touching the article.

UI is a Pocketbase-Admin-style dark sidebar + light content layout
(`src/index.css`), not the original top-nav design.

## Translation reference

Duplicating an article to the other locale always auto-translates it — not
an opt-in, an integral part of "Duplicate & translate to {locale}" in the
article editor. Implemented entirely server-side in
`pocketbase/pb_hooks/articles.pb.js`'s duplicate route
(`translateBatch`/`translateArticleFields`).

**Providers**, in order of preference:

1. **OpenRouter** (`OPENROUTER_API_KEY`): one chat completion with any model,
   `OPENROUTER_MODEL` (default `google/gemini-2.5-flash-lite`, a fraction of a
   cent per article). The strings go out as a JSON array and must come back
   as an array of the same length; otherwise the clone keeps the original
   text. Leading and trailing whitespace of each string is kept aside and
   restored, so the newlines around code fences survive.
2. **Google Cloud Translation API v2** (`GOOGLE_TRANSLATE_API_KEY`), used only
   when the OpenRouter key is empty. Verified end-to-end against a real key.

- **Title, description, tags, content**: all translated in **one batched
  API call**, not one call per field — an earlier
  per-field version could hit 10+ sequential outbound calls on a longer
  article and time out client-side ("Fetch failed loading").
- **Content**: split on fenced (triple-backtick) code blocks first, so only the
  prose around code gets translated — code itself (variable names, syntax)
  is never sent through translation and comes out identical.
- **Slug**: the clone gets a new slug derived from the *translated* title
  (not the source locale's slug carried over verbatim), with a uniqueness
  check against `(slug, locale)`.
- **No key configured**: translation is silently skipped and the original
  text/slug is copied as-is — duplication itself never fails because of a
  missing key; this is a deployment-configuration fallback, not a
  user-facing choice.

Two real bugs were found and fixed while getting this working (both
detailed in `pocketbase/README.md`, worth reading before touching this hook
again): PocketBase's JSVM doesn't share top-level function declarations into
a hook's callback scope (helpers must be nested inside the callback that
uses them), and passing a raw JS array to `record.set()` for a JSON-type
field corrupted it into an array of character codes (fixed by
`JSON.stringify()`-ing first).

## Storage / R2 reference

Pocketbase's own S3 settings API (`/api/settings`) is **superuser-only**.
Rather than requiring superuser credentials in the admin app's browser
session, `pocketbase/pb_hooks/settings.pb.js` exposes an
editors-authenticated alternative:

- `GET /api/custom/settings/s3` — returns `enabled`/`endpoint`/`bucket`/
  `region`/`accessKey`/`forcePathStyle`. Never returns the secret key.
- `POST /api/custom/settings/s3` — saves new credentials (`endpoint`,
  `bucket`, `region`, `accessKey`, `secretKey`, `forcePathStyle`), all
  required every time (Pocketbase never gives us the existing secret back
  to pre-fill, so partial updates aren't supported — re-enter everything
  to change anything).

This only **saves** the connection — it does not make a live network call
to R2 to confirm the credentials actually work (that would mean
implementing signed S3 requests from scratch inside Pocketbase's JS
sandbox). To confirm it's really working, upload a featured image on an
article afterward and check it shows up in the R2 bucket.

At rest, these settings are encrypted via `PB_ENCRYPTION_KEY` — see
`pocketbase/README.md`'s "Encryption at rest" section. Verified directly
against the SQLite file: without that key configured, the whole settings
blob (including the R2 secret) sits as plain, human-readable JSON in the
`_params` table.

## MCP server reference

`mcp/` — a small Node/TS service exposing MCP tools scoped by the calling
token (see `api_tokens.scope` above):

Read (any valid token):
- `list_articles({ locale?, status? })` — title/slug/locale/status/date/tags
  for matching articles (drafts included).
- `get_article({ slug, locale })` — a single article's full Markdown content
  plus metadata.
- `list_media({ folder? })` — media library files, optionally filtered by folder.
- `list_folders()` — all media library folders.

Write (`write`-scoped tokens only — additive on top of read, not a separate
track; not just rejected at call time, these tools aren't even
registered/visible to a `read` token's `tools/list`):
- `create_folder({ name })` — create a new, empty media folder.
- `upload_media({ filename, alt?, folder?, sourceUrl? | base64Data? })` —
  upload a file (fetched from a URL, or given directly as base64 bytes).
- `create_article({ title, content, locale, description?, slug?, tags? })` —
  create a new article. Always `status: "draft"`, regardless of what's asked.
- `duplicate_article({ slug, locale, targetLocale })` — thin passthrough to
  the same `/api/custom/articles/:id/duplicate` route the admin app's
  "Duplicate & translate" button calls; translation/slug-generation logic
  lives entirely there, not duplicated in the MCP server.
- `request_article_deletion({ slug, locale, reason?, requestedBy? })` —
  **never deletes anything.** Only creates a `deletion_requests` record; a
  human must click "Approve & delete" in the admin app before
  `articles.delete()` is ever called. See `mcp/README.md`'s
  "Human-in-the-loop deletion" section for the full chain of custody — no
  MCP tool call, at any scope, can reach the actual delete.

Every call to `POST /mcp` requires `Authorization: Bearer <token>`, checked
against `api_tokens`' stored hash. The server itself authenticates to
Pocketbase as an `editors` service account — see `mcp/README.md` for the
permission caveat that implies, and for deployment via its own Dockerfile.

To connect an external agent (e.g. Hermes or another MCP-compatible
platform): deploy this service, create a token of the appropriate scope
from the admin app, and give the agent `https://<your-domain>/mcp` plus
that bearer token. `mcp/SKILL.md` is a ready-to-copy skill definition
describing all of this for the agent itself.

## Production deployment checklist

| Where | Env vars needed |
|---|---|
| CMS (Coolify) | Everything in `.env.example`, next to `docker-compose.yml` |
| Main Next.js site (Netlify) | `POCKETBASE_URL`, `POCKETBASE_WEBHOOK_SECRET` (same value as Coolify), `OPENAI_API_KEY`, `LINKEDIN_ACCESS_TOKEN`, `NEXT_PUBLIC_SITE_URL` |

Steps are in `pocketbase/README.md`. Deploy the CMS **before** the site: the
Netlify build fails on purpose if Pocketbase can't be reached, so a broken
deploy never replaces the live site with an empty blog.

## Troubleshooting

Real issues hit while building/testing this, kept here so they don't get
rediscovered from scratch:

- **"Something went wrong while processing your request" from Pocketbase**
  — this is Pocketbase's *generic* 500 message, masking the real error. It
  showed up here because `sort=-created` failed: `new Collection({...})`
  in a migration does **not** auto-add `created`/`updated` — they must be
  declared explicitly as `type: "autodate"` fields (see migration
  `1700000003_add_autodate_fields.js`). If you add a new collection, don't
  forget these two fields if you intend to sort by them.
- **Admin app shows "The request was autocancelled"** — the Pocketbase JS
  SDK auto-cancels duplicate in-flight requests by default, and React 18
  StrictMode double-fires effects in dev. Fixed by passing
  `{ requestKey: null }` on effect-triggered fetches and ignoring
  `err.isAbort` in catch blocks.
- **Vite env var changes don't take effect** — `npm run dev` only reads
  `.env` at startup; restart it after editing.
- **`next/image` rejects a Pocketbase-hosted image** ("hostname not
  configured") — `images.remotePatterns` must match protocol **and**
  hostname **and** port exactly. Local Pocketbase is `http://localhost:8090`
  (not `https`, and a non-default port) — `next.config.mjs` derives all
  three from `POCKETBASE_URL` dynamically rather than hardcoding `https`.
  Also: `next.config.mjs` is only read at server startup, not hot-reloaded.
- **Edited an article but the site still shows old content** — Next.js's
  fetch Data Cache (`revalidate: 3600` in `src/lib/pocketbase.ts`) persists
  to disk in `.next/cache` and survives a plain process restart. Delete the
  `.next` folder to force a clean fetch during testing.
- **Custom Pocketbase routes** (`pb_hooks`) — read the JSON body with
  `e.bindBody(new DynamicModel({...}))`, not `e.requestInfo().body` (the
  latter silently returns the wrong shape and made every "duplicate"
  request 400 before it created anything).
- **Inspecting `pb_data/data.db` directly with `sqlite3` shows stale data**
  — Pocketbase runs SQLite in WAL mode; recent writes can sit in
  `data.db-wal` uncommitted to the main file. Copy `data.db-wal` and
  `data.db-shm` alongside `data.db` (matching filenames, same directory)
  before querying, or you'll read pre-write values and wrongly conclude a
  save didn't happen.
- **App settings (S3, SMTP, etc.) aren't a browsable collection** — they
  live in one row of the internal `_params` system table, not something
  visible in the Collections list. Read them via Pocketbase's own
  Settings UI (superuser) or `GET /api/custom/settings/s3` (editors), not
  by looking for a table.
- **A `pb_hooks` helper function throws "is not defined" even though it's
  declared in the same file** — PocketBase's JSVM does not share top-level
  `function` declarations into a hook's callback execution context. Declare
  helpers *inside* the callback that calls them, not at the file's top level.
- **A JSON-type field (like `tags`) comes back corrupted as an array of
  numbers** — those numbers are character codes; something passed a raw JS
  array straight to `record.set(field, arrayValue)` instead of a
  JSON-encoded string. Always `JSON.stringify()` a JS array/object before
  `.set()`-ing it onto a JSON-type field from a `pb_hooks` file.
- **A custom route works but every request over a translation call
  times out client-side** ("Fetch failed loading", no HTTP status at all)
  — translating several fields as separate sequential `$http.send()` calls
  can add up to 10+ blocking round-trips per request on a longer article.
  Batch everything into one API call instead — see
  `translateBatch()` in `pocketbase/pb_hooks/articles.pb.js`.
