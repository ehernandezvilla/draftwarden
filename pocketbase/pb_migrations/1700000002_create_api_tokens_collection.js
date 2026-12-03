/// <reference path="../pb_data/types.d.ts" />

// Stores hashed API tokens used by external MCP clients (e.g. an agent
// connecting to mcp) to authenticate read-only access to articles.
// The raw token is generated and shown once in the admin app; only its
// SHA-256 hash is ever stored here. No public rules at all — only an
// authenticated editor can create/list/delete tokens, and the MCP server
// itself authenticates as its own editors service account to verify them.
migrate((app) => {
  const collection = new Collection({
    name: 'api_tokens',
    type: 'base',
    fields: [
      {
        name: 'name',
        type: 'text',
        required: true,
      },
      {
        name: 'tokenHash',
        type: 'text',
        required: true,
      },
    ],
    indexes: [
      'CREATE UNIQUE INDEX idx_api_tokens_hash ON api_tokens (tokenHash)',
    ],
    listRule: "@request.auth.id != ''",
    viewRule: "@request.auth.id != ''",
    createRule: "@request.auth.id != ''",
    updateRule: "@request.auth.id != ''",
    deleteRule: "@request.auth.id != ''",
  })

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId('api_tokens')
  return app.delete(collection)
})
