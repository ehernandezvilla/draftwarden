import PocketBase from 'pocketbase'

export const pb = new PocketBase(import.meta.env.VITE_POCKETBASE_URL)

export interface ApiTokenRecord {
  id: string
  name: string
  tokenHash: string
  scope: 'read' | 'write'
  created: string
}

export interface MediaFolderRecord {
  id: string
  name: string
  created: string
}

export interface MediaRecord {
  id: string
  collectionId: string
  file: string
  alt: string
  folder: string
  created: string
  updated: string
}

export interface DeletionRequestRecord {
  id: string
  articleId: string
  articleTitle: string
  articleSlug: string
  articleLocale: string
  reason: string
  requestedBy: string
  status: 'pending' | 'approved' | 'rejected'
  created: string
}

export interface ArticleRecord {
  id: string
  title: string
  slug: string
  content: string
  description: string
  locale: 'en' | 'es'
  status: 'draft' | 'published'
  date: string
  author: string
  readingTime?: number
  featuredImage?: string
  featuredImageAlt?: string
  tags: string[]
  translationGroup?: string
  autoPublishLinkedIn: boolean
  created: string
  updated: string
}
