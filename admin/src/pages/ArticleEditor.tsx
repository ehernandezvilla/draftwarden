import { useEffect, useMemo, useState } from 'react'
import { pb, ArticleRecord } from '../lib/pocketbase'
import { markdownToHtml } from '../lib/markdown'
import { slugify } from '../lib/slugify'
import ConfirmDialog from '../components/ConfirmDialog'

type FormState = {
  title: string
  slug: string
  description: string
  locale: 'en' | 'es'
  status: 'draft' | 'published'
  date: string
  author: string
  readingTime: string
  tags: string
  content: string
  autoPublishLinkedIn: boolean
}

const emptyForm: FormState = {
  title: '',
  slug: '',
  description: '',
  locale: 'es',
  status: 'draft',
  date: new Date().toISOString().slice(0, 10),
  author: import.meta.env.VITE_DEFAULT_AUTHOR || '',
  readingTime: '',
  tags: '',
  content: '',
  autoPublishLinkedIn: false,
}

export default function ArticleEditor({
  articleId,
  onBack,
}: {
  articleId: string | 'new'
  onBack: () => void
}) {
  const [form, setForm] = useState<FormState>(emptyForm)
  const [existing, setExisting] = useState<ArticleRecord | null>(null)
  const [featuredImageFile, setFeaturedImageFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(articleId !== 'new')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [duplicateTarget, setDuplicateTarget] = useState<'en' | 'es'>('en')
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    if (articleId === 'new') return
    ;(async () => {
      try {
        const record = await pb
          .collection('articles')
          .getOne<ArticleRecord>(articleId, { requestKey: null })
        setExisting(record)
        setForm({
          title: record.title,
          slug: record.slug,
          description: record.description || '',
          locale: record.locale,
          status: record.status,
          date: record.date.slice(0, 10),
          author: record.author || '',
          readingTime: record.readingTime ? String(record.readingTime) : '',
          tags: (record.tags || []).join(', '),
          content: record.content || '',
          autoPublishLinkedIn: record.autoPublishLinkedIn || false,
        })
        setDuplicateTarget(record.locale === 'en' ? 'es' : 'en')
      } catch (err) {
        if (err instanceof Error && 'isAbort' in err && (err as { isAbort?: boolean }).isAbort) {
          return
        }
        setError(err instanceof Error ? err.message : 'Failed to load article')
      } finally {
        setLoading(false)
      }
    })()
  }, [articleId])

  const previewHtml = useMemo(() => markdownToHtml(form.content), [form.content])

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function handleSave() {
    setSaving(true)
    setError(null)
    setSuccess(null)
    const wasNew = !existing
    try {
      // Always slugify before saving — an unslugified value (spaces, accents,
      // capitals) saves fine but breaks the live URL (e.g. "Una prueba"
      // becomes "una%20prueba", which fails to resolve). Falls back to the
      // title if the slug field was left blank.
      const safeSlug = slugify(form.slug || form.title)

      const formData = new FormData()
      formData.append('title', form.title)
      formData.append('slug', safeSlug)
      formData.append('description', form.description)
      formData.append('locale', form.locale)
      formData.append('status', form.status)
      formData.append('date', form.date)
      formData.append('author', form.author)
      if (form.readingTime) formData.append('readingTime', form.readingTime)
      formData.append(
        'tags',
        JSON.stringify(form.tags.split(',').map((t) => t.trim()).filter(Boolean))
      )
      formData.append('content', form.content)
      formData.append('autoPublishLinkedIn', String(form.autoPublishLinkedIn))
      if (featuredImageFile) formData.append('featuredImage', featuredImageFile)

      if (existing) {
        const updated = await pb.collection('articles').update<ArticleRecord>(existing.id, formData)
        setExisting(updated)
      } else {
        const created = await pb.collection('articles').create<ArticleRecord>(formData)
        setExisting(created)
      }
      update('slug', safeSlug)
      setSuccess(wasNew ? 'Article created.' : 'Article saved.')
      setTimeout(() => setSuccess((current) => (current ? null : current)), 3000)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save article')
    } finally {
      setSaving(false)
    }
  }

  async function confirmDelete() {
    if (!existing) return
    setDeleting(true)
    setError(null)
    try {
      await pb.collection('articles').delete(existing.id)
      onBack()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete article')
      setDeleting(false)
    }
  }

  async function handleDuplicate() {
    if (!existing) return
    setSaving(true)
    setError(null)
    try {
      await pb.send(`/api/custom/articles/${existing.id}/duplicate`, {
        method: 'POST',
        body: { targetLocale: duplicateTarget },
      })
      onBack()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate article')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="container">
        <p>Loading…</p>
      </div>
    )
  }

  return (
    <div className="container" style={{ maxWidth: 1100 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button className="secondary" onClick={onBack}>
          ← Back
        </button>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {existing && (
            <>
              <select
                value={duplicateTarget}
                onChange={(e) => setDuplicateTarget(e.target.value as 'en' | 'es')}
                style={{ width: 'auto' }}
              >
                <option value="en">en</option>
                <option value="es">es</option>
              </select>
              <button
                className="secondary"
                onClick={handleDuplicate}
                disabled={saving}
                title="Translates title, description, tags, and content with the configured AI model or Google Translate (code blocks are left untouched)"
              >
                Duplicate & translate to {duplicateTarget}
              </button>
              <button
                className="btn-danger"
                onClick={() => setShowDeleteConfirm(true)}
                disabled={saving}
              >
                Delete
              </button>
            </>
          )}
          <button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      {error && <p style={{ color: 'var(--danger)' }}>✕ {error}</p>}
      {success && <p style={{ color: 'var(--success)' }}>✓ {success}</p>}

      <label htmlFor="title">Title</label>
      <input id="title" value={form.title} onChange={(e) => update('title', e.target.value)} />

      <label htmlFor="slug">Slug</label>
      <input id="slug" value={form.slug} onChange={(e) => update('slug', e.target.value)} />

      <label htmlFor="description">Description</label>
      <input
        id="description"
        value={form.description}
        onChange={(e) => update('description', e.target.value)}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: '1rem' }}>
        <div>
          <label htmlFor="locale">Locale</label>
          <select id="locale" value={form.locale} onChange={(e) => update('locale', e.target.value as 'en' | 'es')}>
            <option value="es">es</option>
            <option value="en">en</option>
          </select>
        </div>
        <div>
          <label htmlFor="status">Status</label>
          <select id="status" value={form.status} onChange={(e) => update('status', e.target.value as 'draft' | 'published')}>
            <option value="draft">draft</option>
            <option value="published">published</option>
          </select>
        </div>
        <div>
          <label htmlFor="date">Date</label>
          <input id="date" type="date" value={form.date} onChange={(e) => update('date', e.target.value)} />
        </div>
        <div>
          <label htmlFor="readingTime">Reading time (min)</label>
          <input
            id="readingTime"
            type="number"
            value={form.readingTime}
            onChange={(e) => update('readingTime', e.target.value)}
          />
        </div>
      </div>

      <label htmlFor="tags">Tags (comma separated)</label>
      <input id="tags" value={form.tags} onChange={(e) => update('tags', e.target.value)} />

      <label htmlFor="featuredImage">Featured image</label>
      <input
        id="featuredImage"
        type="file"
        accept="image/*"
        onChange={(e) => setFeaturedImageFile(e.target.files?.[0] || null)}
      />
      {existing?.featuredImage && (
        <p style={{ fontSize: '0.85rem', opacity: 0.7 }}>
          Current: {pb.files.getURL(existing, existing.featuredImage)}
        </p>
      )}

      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <input
          type="checkbox"
          style={{ width: 'auto' }}
          checked={form.autoPublishLinkedIn}
          onChange={(e) => update('autoPublishLinkedIn', e.target.checked)}
        />
        Auto-publish to LinkedIn when published
      </label>

      <label htmlFor="content">Content (Markdown)</label>
      <div className="editor-grid" style={{ marginTop: '0.5rem' }}>
        <textarea
          id="content"
          value={form.content}
          onChange={(e) => update('content', e.target.value)}
          rows={24}
          style={{ fontFamily: 'monospace', resize: 'vertical' }}
        />
        <div className="preview" dangerouslySetInnerHTML={{ __html: previewHtml }} />
      </div>

      {showDeleteConfirm && existing && (
        <ConfirmDialog
          title="Delete article?"
          message={`"${existing.title}" (${existing.locale}) will be permanently deleted. This cannot be undone.`}
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setShowDeleteConfirm(false)}
        />
      )}
    </div>
  )
}
