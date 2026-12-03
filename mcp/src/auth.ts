import { createHash } from 'node:crypto'
import { pb, ensureAuth } from './pocketbaseClient.js'

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex')
}

export type TokenScope = 'read' | 'write'

export interface VerifiedToken {
  valid: boolean
  scope?: TokenScope
}

// Verifies a bearer token against the api_tokens collection's stored hash
// and returns its scope, so the caller can decide which tools to expose.
// Tokens are created (and their raw value shown exactly once) from the
// admin app's "API Tokens" page — see admin/src/pages/ApiTokens.tsx.
export async function verifyToken(rawToken: string | undefined): Promise<VerifiedToken> {
  if (!rawToken) return { valid: false }

  await ensureAuth()
  const hash = sha256Hex(rawToken)

  try {
    const record = await pb.collection('api_tokens').getFirstListItem(`tokenHash = "${hash}"`, {
      requestKey: null,
    })
    return { valid: true, scope: (record.scope as TokenScope) || 'read' }
  } catch (err) {
    if (err && typeof err === 'object' && 'status' in err && err.status === 404) {
      return { valid: false }
    }
    throw err
  }
}
