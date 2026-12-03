import { useEffect, useState, FormEvent } from 'react'
import { pb } from '../lib/pocketbase'

interface S3SettingsResponse {
  enabled: boolean
  endpoint: string
  bucket: string
  region: string
  accessKey: string
  forcePathStyle: boolean
}

export default function StorageSettings() {
  const [current, setCurrent] = useState<S3SettingsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [showSecret, setShowSecret] = useState(false)

  const [endpoint, setEndpoint] = useState('')
  const [bucket, setBucket] = useState('')
  const [region, setRegion] = useState('auto')
  const [accessKey, setAccessKey] = useState('')
  const [secretKey, setSecretKey] = useState('')
  const [forcePathStyle, setForcePathStyle] = useState(false)

  useEffect(() => {
    load()
  }, [])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const result = await pb.send<S3SettingsResponse>('/api/custom/settings/s3', {
        method: 'GET',
        requestKey: null,
      })
      setCurrent(result)
      setEndpoint(result.endpoint || '')
      setBucket(result.bucket || '')
      setRegion(result.region || 'auto')
      setAccessKey(result.accessKey || '')
      setForcePathStyle(result.forcePathStyle || false)
    } catch (err) {
      if (err instanceof Error && 'isAbort' in err && (err as { isAbort?: boolean }).isAbort) {
        return
      }
      setError(err instanceof Error ? err.message : 'Failed to load current storage settings')
    } finally {
      setLoading(false)
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    setSuccess(null)
    try {
      await pb.send('/api/custom/settings/s3', {
        method: 'POST',
        body: { endpoint, bucket, region, accessKey, secretKey, forcePathStyle },
      })
      setSuccess('Saved. Pocketbase will use this bucket for new file uploads going forward.')
      setSecretKey('')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save storage settings')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="container" style={{ maxWidth: 640 }}>
      <h1>Storage (S3 / R2)</h1>
      <p style={{ opacity: 0.75 }}>
        Where Pocketbase stores uploaded files (e.g. article featured images). Point this at a
        Cloudflare R2 bucket to keep media out of the Pocketbase volume.
      </p>

      {current && (
        <p style={{ opacity: 0.75, fontSize: '0.85rem' }}>
          Currently: {current.enabled ? (
            <strong>enabled</strong>
          ) : (
            <strong>disabled (using local disk)</strong>
          )}
          {current.bucket ? ` — bucket "${current.bucket}"` : ''}
        </p>
      )}

      {error && <p style={{ color: '#ef4444' }}>{error}</p>}
      {success && <p style={{ color: '#22c55e' }}>{success}</p>}

      {loading ? (
        <p>Loading…</p>
      ) : (
        <form onSubmit={handleSubmit}>
          <label htmlFor="endpoint">Endpoint</label>
          <input
            id="endpoint"
            value={endpoint}
            onChange={(e) => setEndpoint(e.target.value)}
            placeholder="https://<account-id>.r2.cloudflarestorage.com"
            required
          />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label htmlFor="bucket">Bucket</label>
              <input id="bucket" value={bucket} onChange={(e) => setBucket(e.target.value)} required />
            </div>
            <div>
              <label htmlFor="region">Region</label>
              <input id="region" value={region} onChange={(e) => setRegion(e.target.value)} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
            <div>
              <label htmlFor="accessKey">Access Key</label>
              <input
                id="accessKey"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                required
              />
            </div>
            <div>
              <label htmlFor="secretKey">Secret Key</label>
              <div style={{ position: 'relative' }}>
                <input
                  id="secretKey"
                  type={showSecret ? 'text' : 'password'}
                  value={secretKey}
                  onChange={(e) => setSecretKey(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setShowSecret((v) => !v)}
                  style={{ position: 'absolute', right: 4, top: 4, padding: '0.15rem 0.5rem' }}
                >
                  {showSecret ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '1rem' }}>
            <input
              type="checkbox"
              style={{ width: 'auto' }}
              checked={forcePathStyle}
              onChange={(e) => setForcePathStyle(e.target.checked)}
            />
            Force path-style URLs (usually required for R2)
          </label>

          <div style={{ marginTop: '1.5rem' }}>
            <button type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save connection'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
