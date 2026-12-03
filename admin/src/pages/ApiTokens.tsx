import { useEffect, useState, FormEvent } from 'react'
import { pb, ApiTokenRecord } from '../lib/pocketbase'
import { generateRawToken, sha256Hex } from '../lib/tokens'

export default function ApiTokens() {
  const [tokens, setTokens] = useState<ApiTokenRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [scope, setScope] = useState<'read' | 'write'>('read')
  const [creating, setCreating] = useState(false)
  const [justCreated, setJustCreated] = useState<string | null>(null)

  useEffect(() => {
    load()
  }, [])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const result = await pb.collection('api_tokens').getFullList<ApiTokenRecord>({
        sort: '-created',
        requestKey: null,
      })
      setTokens(result)
    } catch (err) {
      if (err instanceof Error && 'isAbort' in err && (err as { isAbort?: boolean }).isAbort) {
        return
      }
      setError(err instanceof Error ? err.message : 'Failed to load tokens')
    } finally {
      setLoading(false)
    }
  }

  async function handleCreate(e: FormEvent) {
    e.preventDefault()
    setCreating(true)
    setError(null)
    try {
      const rawToken = generateRawToken()
      const tokenHash = await sha256Hex(rawToken)
      await pb.collection('api_tokens').create({ name, tokenHash, scope })
      setJustCreated(rawToken)
      setName('')
      setScope('read')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create token')
    } finally {
      setCreating(false)
    }
  }

  async function handleDelete(id: string) {
    try {
      await pb.collection('api_tokens').delete(id)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete token')
    }
  }

  return (
    <div className="container">
      <h1>API Tokens</h1>
      <p style={{ opacity: 0.75 }}>
        Tokens for MCP clients (e.g. an agent) to access articles and media. <strong>Read</strong>{' '}
        tokens can only list/fetch content (including drafts) — safest default for external
        agents. <strong>Write</strong> tokens can additionally create folders and upload media —
        grant that only to tools you trust with write access to your R2 bucket.
      </p>

      {justCreated && (
        <div
          style={{
            border: '1px solid #2563eb',
            borderRadius: 6,
            padding: '1rem',
            margin: '1rem 0',
          }}
        >
          <p style={{ marginTop: 0 }}>
            <strong>Token created.</strong> Copy it now — it will not be shown again.
          </p>
          <code style={{ userSelect: 'all', wordBreak: 'break-all' }}>{justCreated}</code>
          <div style={{ marginTop: '0.75rem' }}>
            <button
              className="secondary"
              onClick={() => navigator.clipboard.writeText(justCreated)}
            >
              Copy
            </button>{' '}
            <button className="secondary" onClick={() => setJustCreated(null)}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleCreate} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end' }}>
        <div style={{ flex: 1 }}>
          <label htmlFor="tokenName">New token name</label>
          <input
            id="tokenName"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. hermes-agent"
            required
          />
        </div>
        <div style={{ flex: '0 0 160px' }}>
          <label htmlFor="tokenScope">Scope</label>
          <select id="tokenScope" value={scope} onChange={(e) => setScope(e.target.value as 'read' | 'write')}>
            <option value="read">Read-only</option>
            <option value="write">Read-write</option>
          </select>
        </div>
        <button type="submit" disabled={creating}>
          {creating ? 'Creating…' : 'Create token'}
        </button>
      </form>

      {error && <p style={{ color: '#ef4444' }}>{error}</p>}

      {loading ? (
        <p>Loading…</p>
      ) : (
        <table style={{ marginTop: '1.5rem' }}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Scope</th>
              <th>Created</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {tokens.map((token) => (
              <tr key={token.id}>
                <td>{token.name}</td>
                <td>
                  <span className="badge">{token.scope}</span>
                </td>
                <td>{new Date(token.created).toLocaleString()}</td>
                <td>
                  <button className="btn-danger" onClick={() => handleDelete(token.id)}>
                    Revoke
                  </button>
                </td>
              </tr>
            ))}
            {tokens.length === 0 && (
              <tr>
                <td colSpan={4} style={{ opacity: 0.6 }}>
                  No tokens yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </div>
  )
}
