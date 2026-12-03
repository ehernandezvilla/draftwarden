import 'dotenv/config'
import express from 'express'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { createMcpServer } from './mcpServer.js'
import { verifyToken, type TokenScope, type VerifiedToken } from './auth.js'

const app = express()
const parseJson = express.json({ limit: '30mb' }) // base64 media uploads

app.get('/health', (_req, res) => {
  res.json({ ok: true })
})

// The body is only parsed after the token is checked.
app.post('/mcp', async (req, res, next) => {
  const authHeader = req.headers['authorization']
  const rawToken =
    typeof authHeader === 'string' ? authHeader.replace(/^Bearer\s+/i, '') : undefined

  const { valid, scope } = await verifyToken(rawToken).catch((err): VerifiedToken => {
    console.error('Token verification failed:', err)
    return { valid: false }
  })

  if (!valid || !scope) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: 'Unauthorized: missing or invalid Bearer token' },
      id: null,
    })
    return
  }

  parseJson(req, res, (err) => {
    if (err) return next(err)
    handleMcp(req, res, scope).catch(next)
  })
})

async function handleMcp(req: express.Request, res: express.Response, scope: TokenScope) {
  // Stateless mode: a fresh server + transport per request. Read tools are
  // side-effect-free queries with no need for session state between calls;
  // write tools (scope="write" only) are likewise single-shot operations,
  // so this avoids the added complexity of session bookkeeping either way.
  const server = createMcpServer(scope)
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })

  res.on('close', () => {
    transport.close()
    server.close()
  })

  await server.connect(transport)
  await transport.handleRequest(req, res, req.body)
}

// No sessions exist in stateless mode, so there's nothing to resume (GET,
// used for server-initiated notifications) or terminate (DELETE).
app.get('/mcp', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed: this server runs in stateless mode' },
    id: null,
  })
})
app.delete('/mcp', (_req, res) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Method not allowed: this server runs in stateless mode' },
    id: null,
  })
})

const port = Number(process.env.PORT) || 8091
app.listen(port, () => {
  console.log(`CMS MCP server listening on :${port}`)
})
