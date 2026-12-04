---
name: cms-articles
description: Read and manage articles and media for a Draftwarden CMS (Pocketbase-backed), over MCP.
---

# CMS Articles & Media

This skill connects to a self-hosted MCP server exposing a personal
site's content — articles (Markdown, `en`/`es`, draft or published) and
a media library (images, organized into folders) — backed by Pocketbase.

## Connection

- **Endpoint**: `POST https://<your-mcp-domain>/mcp` (Streamable HTTP, stateless — no session ID needed)
- **Auth**: every request requires `Authorization: Bearer <token>`. Tokens are
  issued from the CMS admin app's "API Tokens" page, each with a fixed
  **scope**:
  - `read` tokens can only call the read tools below.
  - `write` tokens can additionally call every write tool below — this is
    additive (a `write` token also has full read access), not a separate track.
  A token's scope is fixed at creation — the tools available to you are
  determined by which token you were given, not something you can change at
  call time. If a tool isn't in your `tools/list` response, your token's
  scope doesn't include it.

## Tools

### `list_articles`
List articles, optionally filtered.
- `locale` (optional): `"en"` or `"es"`
- `status` (optional): `"draft"` or `"published"`
- Returns: array of `{ slug, title, description, locale, status, date, tags }`

### `get_article`
Fetch one article's full content.
- `slug` (required): string
- `locale` (required): `"en"` or `"es"`
- Returns: `{ slug, title, description, locale, status, date, author, tags, content }` — `content` is the raw Markdown source.

### `list_media`
List media library files.
- `folder` (optional): filter to one folder's name; omit for everything
- Returns: array of `{ id, url, alt, folder, created }`

### `list_folders`
List all media library folders (folders can exist with zero files in them).
- No parameters
- Returns: array of `{ id, name }`

### `create_folder` *(write scope only)*
Create a new, empty media folder.
- `name` (required): string
- Returns: `{ id, name }`

### `upload_media` *(write scope only)*
Upload a file to the media library. Provide exactly one of `sourceUrl` or `base64Data`.
- `filename` (required): string — the name to store it as
- `alt` (optional): string — accessibility/alt text
- `folder` (optional): string — an existing folder's name; omit to leave uncategorized
- `sourceUrl` (optional): a URL to fetch and re-upload
- `base64Data` (optional): raw file bytes, base64-encoded
- Returns: `{ id, url, alt, folder, created }`

### `create_article` *(write scope only)*
Create a new article. **Always saved as `status: "draft"`**, regardless of
what you ask for — publishing is a deliberate human action taken in the
admin app, never something this tool can do.
- `title` (required): string
- `content` (required): string — Markdown source
- `locale` (required): `"en"` or `"es"`
- `description` (optional): string
- `slug` (optional): string — defaults to a slug derived from the title
- `tags` (optional): array of strings
- Returns: the created article, same shape as `get_article`

### `duplicate_article` *(write scope only)*
Duplicate an article into the other locale, auto-translating title,
description, tags, and content with the server's configured translator
(an OpenRouter model or Google Translate) — code blocks in the
Markdown content are preserved untranslated. The duplicate is always
created as `status: "draft"`.
- `slug` (required): string — the source article's slug
- `locale` (required): `"en"` or `"es"` — the source article's current locale
- `targetLocale` (required): `"en"` or `"es"` — must differ from `locale`
- Returns: the newly created (translated) article, same shape as `get_article`

### `request_article_deletion` *(write scope only)*
Request that an article be deleted. **This never deletes anything.** It only
creates a pending request that a human must explicitly review and approve in
the admin app's "Deletion Requests" page — there is no tool, at any scope,
that deletes an article directly. Treat this as "flag for human review," not
as deletion.
- `slug` (required): string
- `locale` (required): `"en"` or `"es"`
- `reason` (optional): string — why this article should be deleted; shown to the human reviewer, so make it specific and useful
- `requestedBy` (optional): string — identifies who/what is asking; shown to the human reviewer
- Returns: `{ id, status }` where `status` is always `"pending"` immediately after the call

## Typical workflow

To illustrate an article-writing assist flow with a write-scope token:

1. `list_articles({ status: "draft" })` to see what's in progress.
2. `get_article({ slug, locale })` to read one's current content.
3. Generate or find an image, then `upload_media({ sourceUrl: "...", filename: "hero.png", folder: "article-images" })` to add it to the library.
4. `list_media({ folder: "article-images" })` to get its URL.
5. Reference that URL as `![alt text](url)` inside Markdown content when drafting new articles with `create_article`.
6. To publish a draft you created, or to actually remove an article — stop.
   Neither is available to you. Say so plainly to whoever you're assisting,
   rather than working around it: publishing and deletion are exclusively
   human actions in the admin app (deletion via the approval flow above).

## Notes

- All content (including drafts) is visible to any valid token, regardless
  of scope — scope only gates *write* actions, not draft visibility.
- There is no tool to edit an existing article's content, and no tool to
  change `status` (publish/unpublish) — both remain exclusively in the
  human-operated admin app.
- Article deletion is intentionally impossible to fully automate: the only
  path from an agent's request to an actual deletion passes through a human
  clicking "Approve & delete" in the admin app. Do not imply to a user that
  `request_article_deletion` deletes anything — it only asks.
