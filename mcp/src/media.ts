import { lookup } from 'node:dns/promises'
import { BlockList } from 'node:net'
import { pb, ensureAuth } from './pocketbaseClient.js'

export interface MediaFolderSummary {
  id: string
  name: string
}

export interface MediaSummary {
  id: string
  url: string
  alt: string
  folder: string
  created: string
}

export async function listFolders(): Promise<MediaFolderSummary[]> {
  await ensureAuth()
  const records = await pb.collection('media_folders').getFullList({
    sort: 'name',
    requestKey: null,
  })
  return records.map((r) => ({ id: r.id, name: r.name }))
}

export async function listMedia(params: { folder?: string }): Promise<MediaSummary[]> {
  await ensureAuth()
  const filter = params.folder ? pb.filter('folder = {:folder}', { folder: params.folder }) : ''
  const records = await pb.collection('media').getFullList({
    filter,
    sort: '-created',
    requestKey: null,
  })
  return records.map((r) => ({
    id: r.id,
    url: pb.files.getURL(r, r.file),
    alt: r.alt || '',
    folder: r.folder || '',
    created: r.created,
  }))
}

export async function createFolder(name: string): Promise<MediaFolderSummary> {
  await ensureAuth()
  const record = await pb.collection('media_folders').create({ name })
  return { id: record.id, name: record.name }
}

const MAX_DOWNLOAD_BYTES = 20 * 1024 * 1024
const privateRanges = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3],
] as const) {
  privateRanges.addSubnet(net, bits, 'ipv4')
}

// Stops a token holder from using this server to reach internal services.
// Redirects are refused, and IPv6-only hosts are not supported.
// Not covered: a hostname that changes its IP between this check and the download.
async function fetchPublicUrl(rawUrl: string): Promise<Response> {
  const url = new URL(rawUrl)
  if (url.protocol !== 'https:') throw new Error('sourceUrl must use https')
  const addresses = await lookup(url.hostname, { all: true, family: 4 })
  if (addresses.some((a) => privateRanges.check(a.address, 'ipv4'))) {
    throw new Error('sourceUrl must point to a public address')
  }
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(20000) })
  if (Number(response.headers.get('content-length') ?? 0) > MAX_DOWNLOAD_BYTES) {
    throw new Error('sourceUrl file is larger than 20 MB')
  }
  return response
}

export interface UploadMediaParams {
  filename: string
  alt?: string
  folder?: string
  sourceUrl?: string
  base64Data?: string
}

export async function uploadMedia(params: UploadMediaParams): Promise<MediaSummary> {
  await ensureAuth()

  if (!params.sourceUrl && !params.base64Data) {
    throw new Error('Either sourceUrl or base64Data must be provided')
  }
  if (params.sourceUrl && params.base64Data) {
    throw new Error('Provide only one of sourceUrl or base64Data, not both')
  }

  let blob: Blob
  if (params.sourceUrl) {
    const response = await fetchPublicUrl(params.sourceUrl)
    if (!response.ok) {
      throw new Error(`Failed to download sourceUrl (${response.status}): ${params.sourceUrl}`)
    }
    blob = await response.blob()
  } else {
    const buffer = Buffer.from(params.base64Data as string, 'base64')
    blob = new Blob([buffer])
  }

  const formData = new FormData()
  formData.append('file', blob, params.filename)
  formData.append('alt', params.alt || '')
  formData.append('folder', params.folder || '')

  const record = await pb.collection('media').create(formData)
  return {
    id: record.id,
    url: pb.files.getURL(record, record.file),
    alt: record.alt || '',
    folder: record.folder || '',
    created: record.created,
  }
}
