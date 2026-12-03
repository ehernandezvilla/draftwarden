import { useEffect, useMemo, useState, FormEvent, DragEvent } from 'react'
import { pb, MediaRecord, MediaFolderRecord } from '../lib/pocketbase'
import MediaDetailModal from '../components/MediaDetailModal'

const ALL = 'all'
const UNCATEGORIZED = ''

export default function MediaLibrary() {
  const [items, setItems] = useState<MediaRecord[]>([])
  const [folders, setFolders] = useState<MediaFolderRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [alt, setAlt] = useState('')
  const [selectedFolder, setSelectedFolder] = useState<string>(ALL)
  const [newFolderName, setNewFolderName] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null)
  const [activeItem, setActiveItem] = useState<MediaRecord | null>(null)

  useEffect(() => {
    load()
  }, [])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [mediaResult, folderResult] = await Promise.all([
        pb.collection('media').getFullList<MediaRecord>({ sort: '-created', requestKey: null }),
        pb.collection('media_folders').getFullList<MediaFolderRecord>({ sort: 'name', requestKey: null }),
      ])
      setItems(mediaResult)
      setFolders(folderResult)
    } catch (err) {
      if (err instanceof Error && 'isAbort' in err && (err as { isAbort?: boolean }).isAbort) {
        return
      }
      setError(err instanceof Error ? err.message : 'Failed to load media library')
    } finally {
      setLoading(false)
    }
  }

  async function handleCreateFolder(e: FormEvent) {
    e.preventDefault()
    const name = newFolderName.trim()
    if (!name) return
    setError(null)
    try {
      await pb.collection('media_folders').create({ name })
      setNewFolderName('')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create folder')
    }
  }

  async function handleDeleteFolder(folderRecord: MediaFolderRecord) {
    setError(null)
    try {
      // Move any files in this folder back to Uncategorized rather than
      // deleting them — deleting a folder should never destroy media.
      const affected = items.filter((item) => item.folder === folderRecord.name)
      await Promise.all(
        affected.map((item) => pb.collection('media').update(item.id, { folder: UNCATEGORIZED }))
      )
      await pb.collection('media_folders').delete(folderRecord.id)
      if (selectedFolder === folderRecord.name) setSelectedFolder(ALL)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete folder')
    }
  }

  async function handleUpload(e: FormEvent) {
    e.preventDefault()
    if (!file) return
    setUploading(true)
    setError(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('alt', alt)
      formData.append('folder', selectedFolder === ALL ? UNCATEGORIZED : selectedFolder)
      await pb.collection('media').create(formData)
      setFile(null)
      setAlt('')
      const input = document.getElementById('mediaFile') as HTMLInputElement | null
      if (input) input.value = ''
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload file')
    } finally {
      setUploading(false)
    }
  }

  async function handleDelete(id: string) {
    try {
      await pb.collection('media').delete(id)
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete file')
    }
  }

  function urlFor(item: MediaRecord, thumb?: string) {
    const url = pb.files.getURL(item, item.file)
    return thumb ? `${url}?thumb=${thumb}` : url
  }

  async function handleCopy(item: MediaRecord) {
    await navigator.clipboard.writeText(urlFor(item))
    setCopiedId(item.id)
    setTimeout(() => setCopiedId((current) => (current === item.id ? null : current)), 1500)
  }

  async function moveToFolder(mediaId: string, folderName: string) {
    const item = items.find((i) => i.id === mediaId)
    if (!item || item.folder === folderName) return
    try {
      await pb.collection('media').update(mediaId, { folder: folderName })
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move file')
    }
  }

  function handleDragStart(e: DragEvent, id: string) {
    e.dataTransfer.setData('text/plain', id)
    e.dataTransfer.effectAllowed = 'move'
  }

  function handleDrop(e: DragEvent, folderName: string) {
    e.preventDefault()
    setDragOverTarget(null)
    const id = e.dataTransfer.getData('text/plain')
    if (id) moveToFolder(id, folderName)
  }

  const visibleItems = useMemo(() => {
    if (selectedFolder === ALL) return items
    return items.filter((item) => item.folder === selectedFolder)
  }, [items, selectedFolder])

  return (
    <div className="container" style={{ maxWidth: 1100 }}>
      <h1>Media Library</h1>
      <p style={{ opacity: 0.75 }}>
        Upload images once, reuse them across any article's content by pasting their URL into the
        Markdown editor as <code>{'![alt text](url)'}</code>. Drag files onto a folder to organize them.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: '1.5rem' }}>
        <div className="card" style={{ padding: '0.75rem' }}>
          <button
            className={`folder-row ${selectedFolder === ALL ? 'active' : ''}`}
            onClick={() => setSelectedFolder(ALL)}
          >
            All Media
          </button>
          <button
            className={`folder-row ${selectedFolder === UNCATEGORIZED ? 'active' : ''} ${dragOverTarget === UNCATEGORIZED ? 'drag-over' : ''}`}
            onClick={() => setSelectedFolder(UNCATEGORIZED)}
            onDragOver={(e) => {
              e.preventDefault()
              setDragOverTarget(UNCATEGORIZED)
            }}
            onDragLeave={() => setDragOverTarget(null)}
            onDrop={(e) => handleDrop(e, UNCATEGORIZED)}
          >
            (Uncategorized)
          </button>

          {folders.map((folderRecord) => (
            <div
              key={folderRecord.id}
              className={`folder-row-wrapper ${dragOverTarget === folderRecord.name ? 'drag-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault()
                setDragOverTarget(folderRecord.name)
              }}
              onDragLeave={() => setDragOverTarget(null)}
              onDrop={(e) => handleDrop(e, folderRecord.name)}
            >
              <button
                className={`folder-row ${selectedFolder === folderRecord.name ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setSelectedFolder(folderRecord.name)}
              >
                {folderRecord.name}
              </button>
              <button
                className="secondary folder-delete"
                onClick={() => handleDeleteFolder(folderRecord)}
                title="Delete folder (files move to Uncategorized)"
              >
                ×
              </button>
            </div>
          ))}

          <form onSubmit={handleCreateFolder} style={{ marginTop: '0.75rem' }}>
            <input
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="New folder name"
              style={{ fontSize: '0.85rem' }}
            />
          </form>
        </div>

        <div>
          <form onSubmit={handleUpload} className="card" style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="mediaFile">File</label>
              <input
                id="mediaFile"
                type="file"
                accept="image/*"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                required
              />
            </div>
            <div style={{ flex: '1 1 160px' }}>
              <label htmlFor="mediaAlt">Alt text</label>
              <input id="mediaAlt" value={alt} onChange={(e) => setAlt(e.target.value)} />
            </div>
            <button type="submit" disabled={uploading || !file}>
              {uploading ? 'Uploading…' : 'Upload'}
            </button>
          </form>
          <p style={{ opacity: 0.6, fontSize: '0.8rem', marginTop: '-0.5rem' }}>
            Uploads go into{' '}
            {selectedFolder === ALL ? '(Uncategorized)' : selectedFolder || '(Uncategorized)'} —
            select a folder on the left first if you want it to land somewhere else.
          </p>

          {error && <p style={{ color: '#ef4444' }}>{error}</p>}

          {loading ? (
            <p>Loading…</p>
          ) : (
            <div className="media-grid">
              {visibleItems.map((item) => (
                <div
                  key={item.id}
                  className="media-card"
                  draggable
                  onDragStart={(e) => handleDragStart(e, item.id)}
                  onClick={() => setActiveItem(item)}
                  style={{ cursor: 'pointer' }}
                >
                  <img src={urlFor(item, '300x300')} alt={item.alt} loading="lazy" />
                  <div className="media-card-alt">
                    {item.folder && <span className="badge">{item.folder}</span>}
                    <div>{item.alt || <em>no alt text</em>}</div>
                  </div>
                  <div className="media-card-actions">
                    <button
                      className="secondary"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleCopy(item)
                      }}
                    >
                      {copiedId === item.id ? 'Copied!' : 'Copy URL'}
                    </button>
                    <button
                      className="btn-danger"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDelete(item.id)
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
              {visibleItems.length === 0 && <p style={{ opacity: 0.6 }}>No media here.</p>}
            </div>
          )}
        </div>
      </div>

      {activeItem && (
        <MediaDetailModal
          item={activeItem}
          folders={folders}
          onClose={() => setActiveItem(null)}
          onSaved={() => {
            setActiveItem(null)
            load()
          }}
          onDeleted={() => {
            setActiveItem(null)
            load()
          }}
        />
      )}
    </div>
  )
}
