import { useEffect, useState } from 'react'
import { pb } from './lib/pocketbase'
import { isLoggedIn, logout } from './lib/auth'
import Login from './pages/Login'
import ArticleList from './pages/ArticleList'
import ArticleEditor from './pages/ArticleEditor'
import ApiTokens from './pages/ApiTokens'
import StorageSettings from './pages/StorageSettings'
import MediaLibrary from './pages/MediaLibrary'
import DeletionRequests from './pages/DeletionRequests'

type View =
  | { name: 'list' }
  | { name: 'editor'; articleId: string | 'new' }
  | { name: 'media' }
  | { name: 'tokens' }
  | { name: 'storage' }
  | { name: 'deletions' }

const NAV_ITEMS: Array<{ view: View['name']; label: string }> = [
  { view: 'list', label: 'Articles' },
  { view: 'media', label: 'Media' },
  { view: 'tokens', label: 'API Tokens' },
  { view: 'storage', label: 'Storage' },
  { view: 'deletions', label: 'Deletion Requests' },
]

export default function App() {
  const [loggedIn, setLoggedIn] = useState(isLoggedIn())
  const [view, setView] = useState<View>({ name: 'list' })
  const [pendingDeletions, setPendingDeletions] = useState(0)

  useEffect(() => {
    return pb.authStore.onChange(() => setLoggedIn(isLoggedIn()))
  }, [])

  useEffect(() => {
    if (!loggedIn) return

    let cancelled = false
    async function refreshCount() {
      try {
        const result = await pb.collection('deletion_requests').getList(1, 1, {
          filter: 'status = "pending"',
          requestKey: null,
        })
        if (!cancelled) setPendingDeletions(result.totalItems)
      } catch {
        // non-critical — badge just won't update this cycle
      }
    }

    refreshCount()
    const interval = setInterval(refreshCount, 30000)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [loggedIn, view])

  if (!loggedIn) {
    return <Login onLoggedIn={() => setLoggedIn(true)} />
  }

  const activeNavName = view.name === 'editor' ? 'list' : view.name

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">CMS Admin</div>
        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.view}
              className={`sidebar-link ${activeNavName === item.view ? 'active' : ''}`}
              onClick={() => setView({ name: item.view } as View)}
            >
              {item.label}
              {item.view === 'deletions' && pendingDeletions > 0 && (
                <span className="badge" style={{ marginLeft: '0.5rem', background: 'var(--danger)', color: 'white' }}>
                  {pendingDeletions}
                </span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <button
            className="secondary"
            onClick={() => {
              logout()
              setLoggedIn(false)
            }}
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="main-content">
        {view.name === 'editor' && (
          <ArticleEditor articleId={view.articleId} onBack={() => setView({ name: 'list' })} />
        )}
        {view.name === 'list' && (
          <ArticleList
            onEdit={(id) => setView({ name: 'editor', articleId: id })}
            onCreate={() => setView({ name: 'editor', articleId: 'new' })}
          />
        )}
        {view.name === 'media' && <MediaLibrary />}
        {view.name === 'tokens' && <ApiTokens />}
        {view.name === 'storage' && <StorageSettings />}
        {view.name === 'deletions' && <DeletionRequests />}
      </main>
    </div>
  )
}
