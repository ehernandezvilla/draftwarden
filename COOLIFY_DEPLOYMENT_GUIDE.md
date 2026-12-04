# Deploying Draftwarden with Coolify, Netlify and Cloudflare R2

A step-by-step guide to running Draftwarden in production:

- **Coolify** on your own VPS runs the three services: Pocketbase, the admin app and the MCP server.
- **Netlify** hosts your Next.js site and, in this guide, your domain's DNS. If your DNS is somewhere else, the records are the same.
- **Cloudflare R2** stores uploaded media and Pocketbase backups.

The steps follow the order that worked in a real deployment. Everywhere below, replace `example.com` with your domain and `203.0.113.10` with your VPS IP.

For the reference details, such as access rules, encryption at rest and hooks, see [pocketbase/README.md](pocketbase/README.md).

## Before you start

You need:

- A VPS with Coolify installed and working.
- A domain whose DNS you can edit.
- A Next.js site that reads articles from Pocketbase, deployed on Netlify.
- A Cloudflare account with R2 enabled.
- A password manager. Several of the values below are shown once and cannot be recovered.

You will use three subdomains:

| Service | Subdomain | Internal port |
|---|---|---|
| `pocketbase` | `cms.example.com` | 8090 |
| `admin` | `admin.example.com` | 8080 |
| `mcp` | `mcp.example.com` | 8091 |

## 1. DNS records

In Netlify, go to **Domains** (at team level, not inside the site) → your domain → **DNS settings** → **Add new record**. Add three records:

| Type | Name | Value |
|---|---|---|
| A | `cms` | `203.0.113.10` |
| A | `admin` | `203.0.113.10` |
| A | `mcp` | `203.0.113.10` |

- In **Name**, enter only the subdomain. Netlify appends the domain itself.
- Create the records before the first deploy. Coolify cannot issue SSL certificates for names that do not resolve yet.

To check that they resolve:

```
nslookup cms.example.com 1.1.1.1
```

## 2. Create the resource in Coolify

In your project: **+ New** → **Public Repository**, and paste the URL of the repository (or your fork).

| Setting | Value |
|---|---|
| Branch | `main` |
| Build Pack | **Docker Compose** |
| Base Directory | `/` |
| Docker Compose Location | `/docker-compose.yml` |

Coolify reads the compose file and shows three services: `pocketbase`, `admin` and `mcp`.

## 3. Domains

Give each service its domain. In recent Coolify versions, the **Add domain** dialog has separate fields:

| Service | Protocol | Domain | Port |
|---|---|---|---|
| `pocketbase` | https | `cms.example.com` | `8090` |
| `admin` | https | `admin.example.com` | `8080` |
| `mcp` | https | `mcp.example.com` | `8091` |

- Do not type `https://` in the **Domain** field. The protocol has its own field.
- Leave **Path** empty. The text it shows is only a placeholder.
- Do not click **Generate Domain**. It replaces your domain with a generated one.
- The port only tells Coolify's proxy where to route traffic inside the container. Visitors still open the site without a port.

Older Coolify versions use a single field. There, enter `https://cms.example.com:8090` and so on.

**Remove the `www.` variants.** Coolify may add `www.cms.example.com` and the like on its own. Without DNS records, they show **DNS mismatch** and can delay or block SSL for the real domains. Delete them from the domain list.

**Optional:** turn off **Search indexing** for all three. They are an API, an admin panel and an MCP endpoint, not public content.

## 4. Environment variables

In the resource → **Environment Variables**. The full list, with comments, is in [.env.example](.env.example).

Generate the two secrets in your own terminal, not in a shared chat or log. Run this twice, and use a different value for each secret:

```
node -e "console.log(require('crypto').randomBytes(16).toString('hex'))"
```

| Variable | Value |
|---|---|
| `PB_ENCRYPTION_KEY` | secret 1. Save it in your password manager: without it, the saved settings (including the R2 secret) cannot be decrypted. |
| `POCKETBASE_WEBHOOK_SECRET` | secret 2. The same value goes into Netlify later. |
| `PB_ALLOWED_ORIGINS` | `https://admin.example.com` |
| `NEXTJS_POCKETBASE_WEBHOOK_URL` | `https://example.com/api/pocketbase-webhook` |
| `VITE_POCKETBASE_URL` | `https://cms.example.com` |
| `VITE_SITE_URL` | `https://example.com` |
| `DEFAULT_AUTHOR` | optional: the author filled in on new articles |
| `POCKETBASE_SERVICE_EMAIL` | leave empty for now (step 7) |
| `POCKETBASE_SERVICE_PASSWORD` | leave empty for now (step 7) |
| `OPENROUTER_API_KEY` | optional: translates articles on "Duplicate & translate" with an [OpenRouter](https://openrouter.ai) model. Without a translation key, the text is copied untranslated. |
| `OPENROUTER_MODEL` | optional: defaults to `google/gemini-2.5-flash-lite` |
| `GOOGLE_TRANSLATE_API_KEY` | optional alternative to OpenRouter, used only when `OPENROUTER_API_KEY` is empty |

- Variables marked `:?` in `docker-compose.yml` are required. If one is missing, the deploy fails at once.
- `VITE_*` and `DEFAULT_AUTHOR` are baked into the admin app at build time. After changing them, redeploy.
- The secrets are not needed at build time. If Coolify shows **Is Build Variable?**, leave it unchecked for them, so they stay out of build logs.

## 5. Deploy

Click **Deploy**.

- The first build takes a few minutes, because it builds three images.
- `mcp` starts last. It waits until `pocketbase` reports healthy.
- SSL certificates are issued on first access. The first request may be slow or show a certificate warning for a moment.

Check from outside:

```
curl https://cms.example.com/api/health   # {"message":"API is healthy."...}
curl https://mcp.example.com/health        # {"ok":true}
```

`https://admin.example.com` should load the login page.

## 6. Create the superuser

Do this right after the first deploy. Until a superuser exists, whoever opens `https://cms.example.com/_/` first can create one.

In Coolify → `pocketbase` service → **Terminal**:

```
/pb/pocketbase superuser upsert you@example.com 'YOUR_PASSWORD' --encryptionEnv=PB_ENCRYPTION_KEY
```

Keep the superuser for the Pocketbase dashboard (`/_/`) only. The admin app and the MCP server sign in as editors, so a leaked editor password does not give full access.

## 7. Editor accounts

At `https://cms.example.com/_/`, sign in as the superuser, open the **editors** collection and add two records with **+ New record**:

1. **Your account**, for the admin app: your email, a password of at least 12 characters (different from the superuser's) and **verified** on. No verification email is sent.
2. **The MCP service account**: any address, such as `mcp@example.com` (it never receives mail), a long random password and **verified** on. To generate the password:

   ```
   node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
   ```

Then, in Coolify, set `POCKETBASE_SERVICE_EMAIL` and `POCKETBASE_SERVICE_PASSWORD` to the MCP account and redeploy. Restarting `mcp` is enough if Coolify lets you.

Sign in to `https://admin.example.com` with your editor account to confirm that login works.

The MCP server's `/health` only shows that it is up. It logs in to Pocketbase on the first tool call, so a wrong service password shows up only when an agent uses it.

## 8. Connect your Next.js site on Netlify

In the Netlify site → **Site configuration** → **Environment variables**:

| Variable | Value | Secret |
|---|---|---|
| `POCKETBASE_URL` | `https://cms.example.com` | no |
| `POCKETBASE_WEBHOOK_SECRET` | the same value as in Coolify | yes |

- When you mark a variable as **Contains secret values**, Netlify limits it to Builds, Functions and Runtime. That is enough: the webhook route runs as a Function.
- If Netlify asks for a value per deploy context, enter the same value in **Production**, **Deploy Previews** and **Branch deploys**. Leave **Local development** empty: that value is shown unmasked in the Netlify UI. Keep your local copy in `.env.local`.
- Paste the secret without spaces or a trailing newline. It must match Coolify exactly.
- Add these only after step 5 passes. The Next.js build fetches from `POCKETBASE_URL` and fails if Pocketbase is not reachable.

## 9. Test with a real article

1. In the admin app, create an article with status **published** and **Auto publish LinkedIn turned off**. With it on, the webhook generates a post with OpenAI and publishes it on LinkedIn.
2. Before merging the site changes to production, you can build locally against the live CMS:

   ```
   POCKETBASE_URL=https://cms.example.com npm run build
   ```

3. Deploy the site and open the article. Check Markdown rendering: tables, code highlighting, task lists and quotes.
4. **Test the webhook:** edit the article in the admin app and save. The change should show on the site within seconds, without a redeploy. If it doesn't, check the Function logs in Netlify. A `401` means the two webhook secrets do not match.
5. Delete the test article.

## 10. Cloudflare R2

### Buckets

In Cloudflare → **R2 Object Storage** → **Create bucket**, create two buckets with location **Automatic** and storage class **Standard**:

- `draftwarden-media`, for uploaded images and files
- `draftwarden-backups`, for Pocketbase backups

Leave **Public access** off on both. Pocketbase serves files through its own API (`https://cms.example.com/api/files/...`), so the buckets can stay private.

### API token

In R2 → **Manage API tokens**, use **Create Account API token**, not a user token. Account tokens keep working if the user who created them leaves the organization; user tokens are deactivated then.

| Setting | Value |
|---|---|
| Permissions | Object Read & Write |
| Buckets | only `draftwarden-media` and `draftwarden-backups` |
| TTL | Forever |
| Client IP filtering | optional (see below) |

When the token is created, Cloudflare shows several values. Save them in your password manager. The secret is shown only once.

| Cloudflare value | Used for |
|---|---|
| **Access Key ID** | the **Access key** field |
| **Secret Access Key** | the **Secret key** field |
| **S3 endpoint** (`https://<account-id>.r2.cloudflarestorage.com`) | the **Endpoint** field, without a bucket name at the end |
| **Token value** | not used by Draftwarden. It is for Cloudflare's own API. |

**IP filtering:** all R2 traffic goes through Pocketbase on your VPS, so you can restrict the token to your VPS IP. If the VPS reaches the internet over IPv6, Cloudflare sees a different address and rejects requests with `403`/`AccessDenied`. In that case, add the IPv6 address too or leave the filter empty. The token is already limited to two buckets and object access.

Use a separate token for Draftwarden, not one shared with other services, so you can revoke it without breaking anything else.

You can check the credentials before using them with `npm run check-r2` in [scripts/](scripts/).

### Connect the media bucket

In the admin app → **Storage**:

| Field | Value |
|---|---|
| Endpoint | `https://<account-id>.r2.cloudflarestorage.com` |
| Bucket | `draftwarden-media` |
| Region | `auto` |
| Access key | the Access Key ID |
| Secret key | the Secret Access Key |
| Force path-style URLs | on |

Save, then go to **Media**, upload an image and check that it appears in the `draftwarden-media` bucket in Cloudflare. Its public URL looks like `https://cms.example.com/api/files/<collection>/<record>/<file>`.

Configure R2 before you add real content. Files uploaded earlier stay on the VPS disk.

### Daily backups

At `https://cms.example.com/_/` as the superuser → **Settings** → **Backups**:

1. Turn on **Store backups in S3 storage** with the same endpoint, keys, region `auto` and path-style setting, but bucket **`draftwarden-backups`**.
2. Turn on **auto backups**, for example with cron `0 4 * * *` (daily at 04:00 UTC), and keep the last `7`.
3. Click **Initialize new backup** once, and check that a `.zip` appears in the bucket.

A backup contains the SQLite database: articles, accounts and the encrypted settings. It does not contain media, which already lives in `draftwarden-media`. To restore, you need the backup and your `PB_ENCRYPTION_KEY`.

## 11. Translation with OpenRouter (optional)

"Duplicate & translate" copies an article into the other locale and translates its title, description, tags and content. Without a translation key, the copy keeps the original text.

1. At [openrouter.ai](https://openrouter.ai) → **Keys**, create a key. Set a **credit limit** on it: translation costs a fraction of a cent per article with the default model, so a small limit lasts a long time and caps any surprise.
2. In Coolify, set `OPENROUTER_API_KEY`. Optionally set `OPENROUTER_MODEL` to any model id from [openrouter.ai/models](https://openrouter.ai/models); empty means `google/gemini-2.5-flash-lite`.
3. Redeploy, so the new variables reach the `pocketbase` container. To try another model later, change `OPENROUTER_MODEL` and restart `pocketbase`; no code changes.
4. Test: open an article, click **Duplicate & translate**, and check the copy. Code blocks stay untouched, and the slug comes from the translated title.

If the copy keeps the original text, the `pocketbase` logs in Coolify say why: a missing key, an OpenRouter error, or a reply with the wrong number of translations. Google Cloud Translation (`GOOGLE_TRANSLATE_API_KEY`) still works as an alternative and is used only when `OPENROUTER_API_KEY` is empty.

## Checklist

- [ ] DNS: three A records resolve to the VPS
- [ ] Coolify: Docker Compose resource, three domains with internal ports, no `www.` variants
- [ ] Variables set, `PB_ENCRYPTION_KEY` saved in a password manager
- [ ] Deploy green, both health checks respond
- [ ] Superuser created right after the first deploy
- [ ] Two `editors` accounts, MCP account in Coolify, redeployed
- [ ] Netlify: `POCKETBASE_URL` and `POCKETBASE_WEBHOOK_SECRET`
- [ ] Test article renders, webhook refreshes it, test article deleted
- [ ] R2: two private buckets, Account API token, media upload works
- [ ] Daily backups to the second bucket, first backup tested
- [ ] Optional: `OPENROUTER_API_KEY` set with a credit limit, translation tested

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| Deploy fails right away | a required variable (`:?` in the compose file) is missing |
| SSL error or certificate warning | DNS doesn't resolve yet, or `www.` variants without records are still in the domain list |
| Admin app can't reach Pocketbase (CORS) | `PB_ALLOWED_ORIGINS` doesn't exactly match the admin URL |
| Admin app points to the wrong API | `VITE_POCKETBASE_URL` changed without a redeploy |
| Netlify build fails fetching articles | `POCKETBASE_URL` is wrong, or Pocketbase is down |
| Webhook returns `401` | the secrets in Coolify and Netlify differ |
| Webhook returns `503` | `POCKETBASE_WEBHOOK_SECRET` isn't set in Netlify |
| MCP tool calls fail to authenticate | wrong `POCKETBASE_SERVICE_*`, or the account is missing from `editors` |
| R2 `AccessDenied` | token IP filter (often IPv6), wrong bucket in the token, or user token instead of an account token |
| R2 upload fails with a valid key | try toggling **Force path-style URLs** |
| Duplicate keeps the original text | no `OPENROUTER_API_KEY` (or Google key), an invalid model id, or no credit left; see the `pocketbase` logs |
