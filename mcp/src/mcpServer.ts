import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  listArticles,
  getArticle,
  createArticle,
  duplicateArticle,
  requestArticleDeletion,
} from './articles.js'
import { listFolders, listMedia, createFolder, uploadMedia } from './media.js'
import type { TokenScope } from './auth.js'

// A fresh McpServer is created per HTTP request in index.ts (stateless mode).
// `scope` comes from the verified bearer token — write tools are only
// registered (not just rejected at call-time) for scope="write" tokens, so a
// read-only token's caller can't even see create_folder/upload_media exist.
export function createMcpServer(scope: TokenScope): McpServer {
  const server = new McpServer({ name: 'cms-articles', version: '0.1.0' })

  server.registerTool(
    'list_articles',
    {
      description:
        'List CMS articles (published and draft), optionally filtered by locale and/or status.',
      inputSchema: {
        locale: z.enum(['en', 'es']).optional(),
        status: z.enum(['draft', 'published']).optional(),
      },
    },
    async ({ locale, status }) => {
      const articles = await listArticles({ locale, status })
      return {
        content: [{ type: 'text', text: JSON.stringify(articles, null, 2) }],
      }
    }
  )

  server.registerTool(
    'get_article',
    {
      description: 'Fetch a single article, including its full Markdown content, by slug and locale.',
      inputSchema: {
        slug: z.string(),
        locale: z.enum(['en', 'es']),
      },
    },
    async ({ slug, locale }) => {
      const article = await getArticle({ slug, locale })
      if (!article) {
        return {
          content: [
            { type: 'text', text: `No article found for slug="${slug}" locale="${locale}"` },
          ],
          isError: true,
        }
      }
      return {
        content: [{ type: 'text', text: JSON.stringify(article, null, 2) }],
      }
    }
  )

  server.registerTool(
    'list_media',
    {
      description: 'List media library files, optionally filtered by folder name.',
      inputSchema: {
        folder: z.string().optional(),
      },
    },
    async ({ folder }) => {
      const media = await listMedia({ folder })
      return { content: [{ type: 'text', text: JSON.stringify(media, null, 2) }] }
    }
  )

  server.registerTool(
    'list_folders',
    {
      description: 'List all media library folders.',
      inputSchema: {},
    },
    async () => {
      const folders = await listFolders()
      return { content: [{ type: 'text', text: JSON.stringify(folders, null, 2) }] }
    }
  )

  if (scope === 'write') {
    server.registerTool(
      'create_folder',
      {
        description: 'Create a new media library folder (can exist before any files are in it).',
        inputSchema: {
          name: z.string().min(1),
        },
      },
      async ({ name }) => {
        const folder = await createFolder(name)
        return { content: [{ type: 'text', text: JSON.stringify(folder, null, 2) }] }
      }
    )

    server.registerTool(
      'upload_media',
      {
        description:
          'Upload a file to the media library. Provide exactly one of sourceUrl (fetched and re-uploaded) or base64Data (raw file bytes, base64-encoded).',
        inputSchema: {
          filename: z.string().min(1),
          alt: z.string().optional(),
          folder: z.string().optional(),
          sourceUrl: z.string().url().optional(),
          base64Data: z.string().optional(),
        },
      },
      async ({ filename, alt, folder, sourceUrl, base64Data }) => {
        try {
          const media = await uploadMedia({ filename, alt, folder, sourceUrl, base64Data })
          return { content: [{ type: 'text', text: JSON.stringify(media, null, 2) }] }
        } catch (err) {
          return {
            content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
            isError: true,
          }
        }
      }
    )

    server.registerTool(
      'create_article',
      {
        description:
          'Create a new article. Always saved as a draft, regardless of intent — publishing is a separate, human action taken in the admin app, never something this tool can do.',
        inputSchema: {
          title: z.string().min(1),
          content: z.string().min(1).describe('Markdown source'),
          locale: z.enum(['en', 'es']),
          description: z.string().optional(),
          slug: z.string().optional().describe('Defaults to a slug derived from the title'),
          tags: z.array(z.string()).optional(),
        },
      },
      async ({ title, content, locale, description, slug, tags }) => {
        try {
          const article = await createArticle({ title, content, locale, description, slug, tags })
          return { content: [{ type: 'text', text: JSON.stringify(article, null, 2) }] }
        } catch (err) {
          return {
            content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
            isError: true,
          }
        }
      }
    )

    server.registerTool(
      'duplicate_article',
      {
        description:
          'Duplicate an article into another locale, auto-translating title/description/tags/content with the server's configured translator (code blocks are preserved untranslated). The duplicate is always created as a draft.',
        inputSchema: {
          slug: z.string(),
          locale: z.enum(['en', 'es']).describe('The source article\'s current locale'),
          targetLocale: z.enum(['en', 'es']).describe('Must differ from locale'),
        },
      },
      async ({ slug, locale, targetLocale }) => {
        try {
          const article = await duplicateArticle({ slug, locale, targetLocale })
          return { content: [{ type: 'text', text: JSON.stringify(article, null, 2) }] }
        } catch (err) {
          return {
            content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
            isError: true,
          }
        }
      }
    )

    server.registerTool(
      'request_article_deletion',
      {
        description:
          'Request that an article be deleted. This NEVER deletes anything directly — it only creates a pending request that a human must explicitly review and approve in the admin app\'s Deletion Requests page. There is no tool available, at any scope, that deletes an article outright.',
        inputSchema: {
          slug: z.string(),
          locale: z.enum(['en', 'es']),
          reason: z.string().optional().describe('Why this article should be deleted, shown to the human reviewer'),
          requestedBy: z.string().optional().describe('Identifies who/what is asking, shown to the human reviewer'),
        },
      },
      async ({ slug, locale, reason, requestedBy }) => {
        try {
          const result = await requestArticleDeletion({ slug, locale, reason, requestedBy })
          return {
            content: [
              {
                type: 'text',
                text: `Deletion request created (id: ${result.id}, status: ${result.status}). A human must approve this in the admin app before the article is actually deleted — it has not been deleted.`,
              },
            ],
          }
        } catch (err) {
          return {
            content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
            isError: true,
          }
        }
      }
    )
  }

  return server
}
