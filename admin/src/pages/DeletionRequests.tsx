import { useEffect, useState } from 'react'
import { pb, DeletionRequestRecord } from '../lib/pocketbase'
import ConfirmDialog from '../components/ConfirmDialog'

export default function DeletionRequests() {
  const [requests, setRequests] = useState<DeletionRequestRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pendingApprove, setPendingApprove] = useState<DeletionRequestRecord | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    load()
  }, [])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const result = await pb.collection('deletion_requests').getFullList<DeletionRequestRecord>({
        filter: 'status = "pending"',
        sort: '-created',
        requestKey: null,
      })
      setRequests(result)
    } catch (err) {
      if (err instanceof Error && 'isAbort' in err && (err as { isAbort?: boolean }).isAbort) {
        return
      }
      setError(err instanceof Error ? err.message : 'Failed to load deletion requests')
    } finally {
      setLoading(false)
    }
  }

  async function handleReject(request: DeletionRequestRecord) {
    try {
      await pb.collection('deletion_requests').update(request.id, { status: 'rejected' })
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject request')
    }
  }

  // This is the only code path in the entire system that ever calls
  // articles.delete() as a result of an agent-originated request — it only
  // runs after a human clicks this button (and confirms the dialog below).
  // The MCP server's request_article_deletion tool cannot reach this; it can
  // only create the pending record above.
  async function confirmApprove() {
    if (!pendingApprove) return
    setBusy(true)
    setError(null)
    try {
      try {
        await pb.collection('articles').delete(pendingApprove.articleId)
      } catch (err) {
        // Article may already be gone (deleted some other way) — still mark
        // the request resolved rather than leaving it stuck pending.
        console.warn('Article delete failed (may already be deleted):', err)
      }
      await pb.collection('deletion_requests').update(pendingApprove.id, { status: 'approved' })
      setPendingApprove(null)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve deletion')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="container">
      <h1>Deletion Requests</h1>
      <p style={{ opacity: 0.75 }}>
        Articles an MCP agent has asked to delete. Nothing is deleted until you explicitly approve
        it here — agents can only request, never delete directly.
      </p>

      {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}

      {loading ? (
        <p>Loading…</p>
      ) : (
        <table style={{ marginTop: '1.5rem' }}>
          <thead>
            <tr>
              <th>Article</th>
              <th>Requested by</th>
              <th>Reason</th>
              <th>Requested</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {requests.map((req) => (
              <tr key={req.id}>
                <td>
                  {req.articleTitle} <span className="badge">{req.articleLocale}</span>
                </td>
                <td>{req.requestedBy || <em>unknown</em>}</td>
                <td>{req.reason || <em>no reason given</em>}</td>
                <td>{new Date(req.created).toLocaleString()}</td>
                <td style={{ display: 'flex', gap: '0.4rem' }}>
                  <button className="btn-danger" onClick={() => setPendingApprove(req)}>
                    Approve &amp; delete
                  </button>
                  <button className="secondary" onClick={() => handleReject(req)}>
                    Reject
                  </button>
                </td>
              </tr>
            ))}
            {requests.length === 0 && (
              <tr>
                <td colSpan={5} style={{ opacity: 0.6 }}>
                  No pending deletion requests.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}

      {pendingApprove && (
        <ConfirmDialog
          title="Delete this article?"
          message={`"${pendingApprove.articleTitle}" (${pendingApprove.articleLocale}) will be permanently deleted, as requested by ${pendingApprove.requestedBy || 'an agent'}. This cannot be undone.`}
          confirmLabel="Approve & delete"
          busy={busy}
          onConfirm={confirmApprove}
          onCancel={() => setPendingApprove(null)}
        />
      )}
    </div>
  )
}
