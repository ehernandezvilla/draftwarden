# Pocketbase — content backend

Self-hosted Pocketbase instance backing the articles, deployed on
the Coolify VPS as a single SQLite binary; media (`featuredImage`) is stored in Cloudflare R2 instead of local disk.

## Deploy on Coolify

1. New resource → Git repository → build pack **Docker Compose**. Base
   directory `/`, compose file `/docker-compose.yml`.
2. Enter the variables from the root `.env.example`. Leave the two
   `POCKETBASE_SERVICE_*` empty for now. Back up `PB_ENCRYPTION_KEY` elsewhere.
3. Give each service a domain with its internal port:
   `https://cms.<domain>:8090`, `https://admin.<domain>:8080`,
   `https://mcp.<domain>:8091`. The port only tells the proxy where to go.
   Use the same domains in `VITE_POCKETBASE_URL` / `PB_ALLOWED_ORIGINS`, without the port.
4. Deploy. In the `pocketbase` terminal, create the superuser:
   `/pb/pocketbase superuser upsert you@example.com <password> --encryptionEnv=PB_ENCRYPTION_KEY`
5. At `https://cms.<domain>/_/`, create two `editors` records: you and the MCP
   server. Put the second one in `POCKETBASE_SERVICE_*` and redeploy.
6. Configure R2 from the **custom admin app** (`admin`) instead of
   Pocketbase's own Admin UI: log in, go to **Storage**, and enter your R2
   endpoint/bucket/region/access key/secret key. This calls a custom,
   editors-authenticated route (`pb_hooks/settings.pb.js`) rather than
   Pocketbase's superuser-only Settings API, so nobody needs superuser
   credentials for routine R2 setup. Once saved, every `featuredImage`
   upload — from the admin app — is written
   straight to R2; no app code touches R2 directly.
7. In **Settings → Backups**, schedule daily backups to a *separate* R2 bucket.

## Access rules

Only `editors` can write. Migration `1700000009` closes sign-up on Pocketbase's
default `users` collection and turns on rate limits. Do not reopen it.

## Encryption at rest

Pocketbase stores its app settings (including the R2 secret key) as a single
JSON blob in the `_params` system table, inside the same SQLite file as
everything else. **Unencrypted by default** — verified directly against the
raw file: without `--encryptionEnv` configured, that blob is plain,
human-readable JSON, meaning anyone with access to `pb_data` (a shell in the
container, a volume backup/snapshot) can read the R2 secret straight out of it.

`Dockerfile`'s `--encryptionEnv=PB_ENCRYPTION_KEY` flag fixes this: Pocketbase
encrypts the whole settings blob before writing it, using the key from that
env var. Confirmed empirically — after setting the key and re-saving,
the stored value changes from readable JSON to opaque base64 ciphertext.
Two things worth knowing:

- Encryption only applies to **future writes** — if you ever change or
  rotate `PB_ENCRYPTION_KEY` after settings already exist, re-save them
  (e.g. re-enter R2 credentials in the Storage page) so they're encrypted
  with the new key; Pocketbase won't retroactively re-encrypt on its own.
- Losing `PB_ENCRYPTION_KEY` means losing the ability to decrypt existing
  settings — back it up like any other secret (password manager, Coolify's
  own secret storage), not just in the `.env` file on disk.

## Schema

See `pb_migrations/` — applied automatically on boot: `articles`, `editors`,
`api_tokens`, plus `1700000003_add_autodate_fields.js` (added `created`/
`updated` retroactively — `new Collection({...})` doesn't auto-inject them in
this Pocketbase version, which silently breaks any `sort=-created` query
until fixed). If your deployed Pocketbase version's collection/field JSON
shape differs from what's hand written here (this repo targets `>= 0.23`),
the reliable fix is: create the collection once by hand in the Admin UI,
then run

```
/pb/pocketbase migrate collections
```

which snapshots the live schema into an accurate migration file — replace the
hand-written ones here with that output.

## Custom hooks

`pb_hooks/articles.pb.js`:
- Auto-generates `slug` from `title` on create if left blank.
- `POST /api/custom/articles/:id/duplicate` — the "Duplicate & translate to
  {locale}" action used by the admin app's editor. Accepts `{ targetLocale }`.
  Always translates title, description, tags, and content before saving the
  clone, with an OpenRouter model (`OPENROUTER_API_KEY`, `OPENROUTER_MODEL`)
  or, if that key is empty, the Google Cloud Translation API (`translateBatch`/
  `translateArticleFields` helpers) — not an opt-in step. Everything goes
  out as **one batched API call** (`q` as an array), not one call per
  field — translating sequentially previously caused duplicate requests on
  longer articles to time out client-side ("Fetch failed loading"). Markdown
  content is split on fenced code blocks first so code is never sent
  through translation (only the prose around it is). The clone also gets a
  **new slug derived from the translated title** (not the source locale's
  slug verbatim), with a collision check against `(slug, locale)`. Requires
  one of `OPENROUTER_API_KEY` or `GOOGLE_TRANSLATE_API_KEY`; without either, translation is silently skipped
  and the original text/slug is copied as-is — duplication itself never
  fails because of a missing key.

  Verified end-to-end against a real API key. Two real bugs found and fixed
  along the way, both worth knowing if you touch this file again:
  - `$http.send()`'s response has the parsed body directly on `.json` (not
    `.body`, though `.raw` also works via `JSON.parse`) — confirmed by
    logging `Object.keys(response)` during debugging: `json, headers,
    cookies, raw, statusCode`.
  - The `tags` JSON field got corrupted into an array of character codes
    (e.g. `[91,34,112,...]` spelling `'["prueba"]'`) when a raw JS array was
    passed straight to `record.set('tags', someArray)`. Fixed by
    `JSON.stringify()`-ing it first, matching the shape the admin app's own
    multipart form save already sends. `normalizeTags()` also defensively
    reconstructs from this exact corruption pattern, in case any
    already-stored records still have it.
- Calls the Next.js `/api/pocketbase-webhook` when published articles change
  (logic in `pb_hooks/webhook.js`).

**Function scope gotcha** (applies to any hook you add here): helper
functions must be declared *inside* the callback that uses them, not as
shared top-level functions in the file. A top-level `function
translateArticleFields() {...}` was not visible inside the `routerAdd`
callback at request time (`ReferenceError: translateArticleFields is not
defined`), even declared in the same file. PocketBase's JSVM does not share
top-level function declarations into a hook's callback execution context —
each callback runs with its own scope, seeded only with PocketBase's own
globals (`$app`, `$http`, `$os`, `Record`, etc.), not other user-defined
top-level functions from the same file.

`pb_hooks/settings.pb.js`:
- `GET`/`POST /api/custom/settings/s3` — lets any authenticated `editors`
  user read (bucket/endpoint/region only, never the secret) and update
  Pocketbase's S3 file-storage settings, without ever needing superuser
  credentials in the admin app's browser session.

Both files read the request body via `e.bindBody(new DynamicModel({...}))` —
not `e.requestInfo().body`, which silently returns the wrong shape in this
Pocketbase version and made every custom-route request fail validation
before doing anything.

## Local development

```
cp .env.example .env    # NEXTJS_POCKETBASE_WEBHOOK_URL, POCKETBASE_WEBHOOK_SECRET, PB_ENCRYPTION_KEY
docker compose up --build
```

Pocketbase is then available at `http://localhost:8090`, Admin UI at
`http://localhost:8090/_/`. Re-run `docker compose up --build` after editing
anything under `pb_migrations/` or `pb_hooks/` — both are baked into the
image at build time, not mounted live.
