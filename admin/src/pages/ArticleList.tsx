import { useEffect, useMemo, useState } from 'react'
import { pb, ArticleRecord } from '../lib/pocketbase'
import ConfirmDialog from '../components/ConfirmDialog'

type SortKey = 'title' | 'locale' | 'status' | 'date'
type SortDir = 'asc' | 'desc'
type LocaleFilter = 'all' | 'en' | 'es'
type StatusFilter = 'all' | 'draft' | 'published'

const SITE_URL = import.meta.env.VITE_SITE_URL || 'http://localhost:3000'

export default function ArticleList({
  onEdit,
  onCreate,
}: {
  onEdit: (id: string) => void
  onCreate: () => void
}) {
  const [articles, setArticles] = useState<ArticleRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [localeFilter, setLocaleFilter] = useState<LocaleFilter>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [sortKey, setSortKey] = useState<SortKey>('date')
  const [sortDir, setSortDir] = useState<SortDir>('desc')
  const [pendingDelete, setPendingDelete] = useState<ArticleRecord | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    load()
  }, [])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      // requestKey: null disables the SDK's auto-cancellation for this call —
      // without it, React 18 StrictMode's dev-mode double-effect fires this
      // twice and the SDK cancels the first, surfacing a harmless-but-scary
      // "autocancelled" error.
      const result = await pb.collection('articles').getFullList<ArticleRecord>({
        sort: '-date',
        requestKey: null,
      })
      setArticles(result)
    } catch (err) {
      if (err instanceof Error && 'isAbort' in err && (err as { isAbort?: boolean }).isAbort) {
        return
      }
      setError(err instanceof Error ? err.message : 'Failed to load articles')
    } finally {
      setLoading(false)
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      await pb.collection('articles').delete(pendingDelete.id)
      setPendingDelete(null)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete article')
    } finally {
      setDeleting(false)
    }
  }

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function sortIndicator(key: SortKey) {
    if (key !== sortKey) return ''
    return sortDir === 'asc' ? ' ▲' : ' ▼'
  }

  const visibleArticles = useMemo(() => {
    const filtered = articles.filter((article) => {
      if (localeFilter !== 'all' && article.locale !== localeFilter) return false
      if (statusFilter !== 'all' && article.status !== statusFilter) return false
      return true
    })

    const dir = sortDir === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      switch (sortKey) {
        case 'title':
          return a.title.localeCompare(b.title) * dir
        case 'locale':
          return a.locale.localeCompare(b.locale) * dir
        case 'status':
          return a.status.localeCompare(b.status) * dir
        case 'date':
        default:
          return (new Date(a.date).getTime() - new Date(b.date).getTime()) * dir
      }
    })
  }, [articles, localeFilter, statusFilter, sortKey, sortDir])

  return (
    <div className="container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>Articles</h1>
        <button onClick={onCreate}>New article</button>
      </div>

      <div style={{ display: 'flex', gap: '1rem', margin: '1rem 0' }}>
        <div style={{ flex: '0 0 160px' }}>
          <label htmlFor="localeFilter">Locale</label>
          <select
            id="localeFilter"
            value={localeFilter}
            onChange={(e) => setLocaleFilter(e.target.value as LocaleFilter)}
          >
            <option value="all">All</option>
            <option value="en">en</option>
            <option value="es">es</option>
          </select>
        </div>
        <div style={{ flex: '0 0 160px' }}>
          <label htmlFor="statusFilter">Status</label>
          <select
            id="statusFilter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          >
            <option value="all">All</option>
            <option value="draft">draft</option>
            <option value="published">published</option>
          </select>
        </div>
      </div>

      {error && <p style={{ color: '#ef4444' }}>{error}</p>}
      {loading ? (
        <p>Loading…</p>
      ) : (
        <>
          <p style={{ opacity: 0.7, fontSize: '0.85rem' }}>
            {visibleArticles.length} of {articles.length} articles
          </p>
          <table>
            <thead>
              <tr>
                <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('title')}>
                  Title{sortIndicator('title')}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('locale')}>
                  Locale{sortIndicator('locale')}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('status')}>
                  Status{sortIndicator('status')}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => toggleSort('date')}>
                  Date{sortIndicator('date')}
                </th>
                <th>Translation group</th>
                <th>View</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {visibleArticles.map((article) => (
                <tr
                  key={article.id}
                  onClick={() => onEdit(article.id)}
                  style={{ cursor: 'pointer' }}
                >
                  <td>{article.title}</td>
                  <td>
                    <span className="badge">{article.locale}</span>
                  </td>
                  <td>
                    <span className="badge">{article.status}</span>
                  </td>
                  <td>{new Date(article.date).toLocaleDateString()}</td>
                  <td>{article.translationGroup ? '✓' : '—'}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {article.status === 'published' ? (
                      <a
                        href={`${SITE_URL}/${article.locale}/articles/${article.slug}`}
                        target="_blank"
                        rel="noreferrer"
                        title="View on the live site"
                      >
                        ↗
                      </a>
                    ) : (
                      <span style={{ opacity: 0.4 }} title="Publish first to view live">
                        ↗
                      </span>
                    )}
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <button className="btn-danger" onClick={() => setPendingDelete(article)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {visibleArticles.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ opacity: 0.6 }}>
                    No articles match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}

      {pendingDelete && (
        <ConfirmDialog
          title="Delete article?"
          message={`"${pendingDelete.title}" (${pendingDelete.locale}) will be permanently deleted. This cannot be undone.`}
          busy={deleting}
          onConfirm={confirmDelete}
          onCancel={() => setPendingDelete(null)}
        />
      )}
    </div>
  )
}
