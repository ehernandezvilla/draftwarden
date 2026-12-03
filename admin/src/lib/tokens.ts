// Client-side token generation + hashing for API tokens. The raw token is
// shown to the editor exactly once at creation time; only its SHA-256 hash
// is ever sent to Pocketbase (see ApiTokens.tsx / the api_tokens collection).
export function generateRawToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
  return `mcp_${hex}`
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}
