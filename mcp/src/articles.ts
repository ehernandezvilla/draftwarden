import { pb, ensureAuth } from './pocketbaseClient.js'

export interface ArticleSummary {
  slug: string
  title: string
  description: string
  locale: string
  status: string
  date: string
  tags: string[]
}

export interface ArticleDetail extends ArticleSummary {
  author: string
  content: string
}

// Authenticated as the service account (see pocketbaseClient.ts), so this
// intentionally sees drafts too, not just published articles — the read-only
// scope decision here is enforced by only exposing read tools (list/get),
// never write ones, not by restricting what the underlying query can see.
export async function listArticles(params: {
  locale?: string
  status?: string
}): Promise<ArticleSummary[]> {
  await ensureAuth()

  const filters: string[] = []
  if (params.locale) filters.push(pb.filter('locale = {:v}', { v: params.locale }))
  if (params.status) filters.push(pb.filter('status = {:v}', { v: params.status }))

  const records = await pb.collection('articles').getFullList({
    filter: filters.join(' && '),
    sort: '-date',
    requestKey: null,
  })

  return records.map((r) => ({
    slug: r.slug,
    title: r.title,
    description: r.description,
    locale: r.locale,
    status: r.status,
    date: r.date,
    tags: r.tags || [],
  }))
}

export async function getArticle(params: {
  slug: string
  locale: string
}): Promise<ArticleDetail | null> {
  await ensureAuth()

  try {
    const record = await pb.collection('articles').getFirstListItem(
      pb.filter('slug = {:slug} && locale = {:locale}', { slug: params.slug, locale: params.locale }),
      { requestKey: null }
    )

    return {
      slug: record.slug,
      title: record.title,
      description: record.description,
      locale: record.locale,
      status: record.status,
      date: record.date,
      author: record.author,
      tags: record.tags || [],
      content: record.content,
    }
  } catch (err) {
    if (err && typeof err === 'object' && 'status' in err && err.status === 404) {
      return null
    }
    throw err
  }
}

// Mirrors slugify() in pocketbase/pb_hooks/articles.pb.js and
// admin/src/lib/slugify.ts — kept in sync by hand across all three runtimes.
function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip accents
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export interface CreateArticleParams {
  title: string
  content: string
  locale: string
  description?: string
  slug?: string
  tags?: string[]
}

// New articles from an agent always land as drafts, regardless of what's
// requested — publishing is a deliberate, human action taken in the admin
// app, not something a create_article call can do on its own.
export async function createArticle(params: CreateArticleParams): Promise<ArticleDetail> {
  await ensureAuth()

  const record = await pb.collection('articles').create({
    title: params.title,
    slug: slugify(params.slug || params.title),
    content: params.content,
    description: params.description || '',
    locale: params.locale,
    status: 'draft',
    date: new Date().toISOString().slice(0, 10),
    author: process.env.DEFAULT_AUTHOR || '',
    tags: JSON.stringify(params.tags || []),
  })

  return {
    slug: record.slug,
    title: record.title,
    description: record.description,
    locale: record.locale,
    status: record.status,
    date: record.date,
    author: record.author,
    tags: record.tags || [],
    content: record.content,
  }
}

export interface DuplicateArticleParams {
  slug: string
  locale: string
  targetLocale: string
}

// Delegates to the same custom Pocketbase route the admin app's "Duplicate &
// translate" button uses — translation, slug generation, and translation-group
// bookkeeping all happen there, so this stays a thin passthrough rather than
// re-implementing any of that logic here.
export async function duplicateArticle(params: DuplicateArticleParams): Promise<ArticleDetail> {
  await ensureAuth()

  const source = await pb.collection('articles').getFirstListItem(
    pb.filter('slug = {:slug} && locale = {:locale}', { slug: params.slug, locale: params.locale }),
    { requestKey: null }
  )

  const clone = await pb.send(`/api/custom/articles/${source.id}/duplicate`, {
    method: 'POST',
    body: { targetLocale: params.targetLocale },
  })

  return {
    slug: clone.slug,
    title: clone.title,
    description: clone.description,
    locale: clone.locale,
    status: clone.status,
    date: clone.date,
    author: clone.author,
    tags: clone.tags || [],
    content: clone.content,
  }
}

export interface RequestDeletionParams {
  slug: string
  locale: string
  reason?: string
  requestedBy?: string
}

export interface DeletionRequestResult {
  id: string
  status: string
}

// Never deletes anything — creates a pending request that only becomes a
// real deletion if a human clicks "Approve & delete" in the admin app's
// Deletion Requests page. This function has no code path that reaches
// articles.delete() at all.
export async function requestArticleDeletion(
  params: RequestDeletionParams
): Promise<DeletionRequestResult> {
  await ensureAuth()

  const article = await pb.collection('articles').getFirstListItem(
    pb.filter('slug = {:slug} && locale = {:locale}', { slug: params.slug, locale: params.locale }),
    { requestKey: null }
  )

  const request = await pb.collection('deletion_requests').create({
    articleId: article.id,
    articleTitle: article.title,
    articleSlug: article.slug,
    articleLocale: article.locale,
    reason: params.reason || '',
    requestedBy: params.requestedBy || 'MCP agent',
    status: 'pending',
  })

  return { id: request.id, status: request.status }
}
