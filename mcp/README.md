# CMS MCP server

A small [MCP](https://modelcontextprotocol.io) server that lets external
agents (e.g. an MCP-compatible agent platform) access the Pocketbase-backed
CMS's articles and media library, and create/duplicate articles and request
their deletion. Article **editing** (of existing content), **publishing**,
and **outright deletion** have no tool at any scope — those stay exclusively
human actions in the `admin` app. See `SKILL.md` in this folder for
a portable skill definition you can hand to an agent platform (written for
something like Nous Research's Hermes, but generic enough to adapt elsewhere).

## Tools exposed

Read (any valid token):
- `list_articles({ locale?, status? })` — title/slug/locale/status/date/tags
  for matching articles (drafts included).
- `get_article({ slug, locale })` — a single article's full Markdown content
  plus metadata.
- `list_media({ folder? })` — media library files, optionally filtered by folder.
- `list_folders()` — all media library folders.

Write (`write`-scoped tokens only — see "Token scope" below):
- `create_folder({ name })` — create a new, empty media folder.
- `upload_media({ filename, alt?, folder?, sourceUrl? | base64Data? })` —
  upload a file to the media library (fetched from a URL, or given directly
  as base64 bytes).
- `create_article({ title, content, locale, description?, slug?, tags? })` —
  create a new article. Always saved as `status: "draft"`, regardless of
  what's asked for.
- `duplicate_article({ slug, locale, targetLocale })` — duplicate an article
  into the other locale, auto-translated (delegates to the same Pocketbase
  route the admin app's own "Duplicate & translate" button uses). Also
  always created as a draft.
- `request_article_deletion({ slug, locale, reason?, requestedBy? })` —
  **does not delete anything.** Creates a pending request in the
  `deletion_requests` collection; a human must approve it in the admin
  app's Deletion Requests page before `articles.delete()` is ever called.
  See "Human-in-the-loop deletion" below.

## Token scope

Every token created from the admin app's **API Tokens** page has a fixed
scope, `read` or `write`, chosen at creation time:

- `read` tokens can only call the four read tools above.
- `write` tokens can additionally call every write tool above — additive
  (a `write` token also has full read access), not a separate track.

Scope is enforced by which tools get **registered** on the MCP server for a
given request — a `read` token's caller never even sees `create_folder`/
`upload_media` in its `tools/list` response, not just a rejected call. This
means handing out a `read` token to an external agent is safe even if the
server later gains more write tools in the future, as long as those new
tools are also gated behind `scope === 'write'` in `mcpServer.ts`.

Existing tokens created before this scope field existed were backfilled to
`read` (see `pocketbase/pb_migrations/1700000007_add_scope_to_api_tokens.js`)
— nothing already issued silently gained write access.

## Human-in-the-loop deletion

`request_article_deletion` is deliberately incapable of deleting anything.
The full chain is:

1. Agent calls `request_article_deletion({ slug, locale, reason })`.
2. `src/articles.ts`'s `requestArticleDeletion()` looks up the article (to
   snapshot its title/slug/locale) and creates a `deletion_requests` record
   with `status: "pending"` — this function has no code path that reaches
   `pb.collection('articles').delete(...)` at all.
3. The tool returns a plain confirmation that a request was created and that
   a human must approve it — never anything implying deletion happened.
4. A human opens the admin app's **Deletion Requests** page (badge shows the
   pending count), reviews the article and the stated reason, and clicks
   **"Approve & delete"** — a `ConfirmDialog` requires a second, explicit
   confirmation before anything is deleted.
5. Only *that* button click, in `admin/src/pages/DeletionRequests.tsx`,
   ever calls `articles.delete()`. No amount of MCP tool-calling can reach
   that code path — it's a different app, running in the admin's own
   authenticated browser session, not something this server can invoke.

This means even a fully autonomous, misbehaving, or compromised agent
holding a valid `write` token cannot delete an article — the worst it can do
is create pending requests for a human to see (and reject) in the admin app.

## Auth

Every request to `POST /mcp` must include `Authorization: Bearer <token>`.
Tokens' raw values are shown once at creation time in the admin app; only
their SHA-256 hash is ever stored (in Pocketbase's `api_tokens` collection).

This server itself authenticates to Pocketbase as its own `editors` service
account (`POCKETBASE_SERVICE_EMAIL`/`POCKETBASE_SERVICE_PASSWORD`) so it can
read/write the `articles`, `media`, `media_folders`, `deletion_requests`, and
`api_tokens` collections — the scope guarantee given to external callers is
enforced by which tools this server exposes per-request, not by narrower
Pocketbase-level permissions on that service account. That account genuinely
*can* call `articles.delete()` at the Pocketbase permission level — the
guarantee that no MCP tool call ever does so is enforced entirely by this
server's own code (see "Human-in-the-loop deletion" above), not by
Pocketbase itself.

## Run locally

```
npm install
cp .env.example .env   # fill in real values
npm run dev
```

## Deploy

```
docker build -t cms-mcp .
docker run -p 8091:8091 --env-file .env cms-mcp
```

Point an MCP client at `https://<your-domain>/mcp` with a bearer token from
the admin app.

## Protocol note

This runs the MCP Streamable HTTP transport in **stateless mode** — a fresh
server + transport per request, since every tool here (read or write) is a
single-shot operation with no need for session state between calls. `GET`
and `DELETE` on `/mcp` (session resumption/termination) are intentionally
unsupported as a result.
