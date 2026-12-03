import { useState } from 'react'
import { pb, MediaRecord, MediaFolderRecord } from '../lib/pocketbase'

const UNCATEGORIZED = ''

export default function MediaDetailModal({
  item,
  folders,
  onClose,
  onSaved,
  onDeleted,
}: {
  item: MediaRecord
  folders: MediaFolderRecord[]
  onClose: () => void
  onSaved: () => void
  onDeleted: () => void
}) {
  const [alt, setAlt] = useState(item.alt)
  const [folder, setFolder] = useState(item.folder)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const url = pb.files.getURL(item, item.file)

  async function handleSave() {
    setSaving(true)
    setError(null)
    try {
      await pb.collection('media').update(item.id, { alt, folder })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes')
      setSaving(false)
    }
  }

  async function handleDelete() {
    setError(null)
    try {
      await pb.collection('media').delete(item.id)
      onDeleted()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete file')
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 title={item.file}>{item.file}</h2>
          <button className="secondary" onClick={onClose}>
            ✕
          </button>
        </div>

        <img src={`${url}?thumb=800x0`} alt={alt} className="modal-image" />

        <label htmlFor="modalAlt">Alt text</label>
        <input id="modalAlt" value={alt} onChange={(e) => setAlt(e.target.value)} />

        <label htmlFor="modalFolder">Folder</label>
        <select id="modalFolder" value={folder} onChange={(e) => setFolder(e.target.value)}>
          <option value={UNCATEGORIZED}>(Uncategorized)</option>
          {folders.map((f) => (
            <option key={f.id} value={f.name}>
              {f.name}
            </option>
          ))}
        </select>

        <label htmlFor="modalUrl">URL</label>
        <input
          id="modalUrl"
          readOnly
          value={url}
          onClick={(e) => (e.target as HTMLInputElement).select()}
        />

        <p style={{ opacity: 0.6, fontSize: '0.8rem', marginTop: '0.75rem' }}>
          Uploaded {new Date(item.created).toLocaleString()}
        </p>

        {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}

        <div className="modal-actions">
          <button className="btn-danger" onClick={handleDelete}>
            Delete
          </button>
          <div style={{ flex: 1 }} />
          <button className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button onClick={handleSave} disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </div>
    </div>
  )
}
