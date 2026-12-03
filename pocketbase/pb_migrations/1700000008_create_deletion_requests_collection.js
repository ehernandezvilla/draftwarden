/// <reference path="../pb_data/types.d.ts" />

// Human-in-the-loop gate for article deletion requested via MCP: an agent
// can only create a request here, never delete an article directly — that
// requires a human explicitly clicking "Approve & delete" in the admin app,
// which is the only place that ever calls articles.delete(). Denormalizes
// the article's title/slug/locale at request time so the admin app can show
// what's being asked for even if the article changes (or is deleted by some
// other path) before the request is reviewed.
migrate((app) => {
  const collection = new Collection({
    name: 'deletion_requests',
    type: 'base',
    fields: [
      {
        name: 'articleId',
        type: 'text',
        required: true,
      },
      {
        name: 'articleTitle',
        type: 'text',
      },
      {
        name: 'articleSlug',
        type: 'text',
      },
      {
        name: 'articleLocale',
        type: 'text',
      },
      {
        name: 'reason',
        type: 'text',
      },
      {
        name: 'requestedBy',
        type: 'text',
      },
      {
        name: 'status',
        type: 'select',
        required: true,
        maxSelect: 1,
        values: ['pending', 'approved', 'rejected'],
      },
      {
        name: 'created',
        type: 'autodate',
        onCreate: true,
        onUpdate: false,
      },
      {
        name: 'updated',
        type: 'autodate',
        onCreate: true,
        onUpdate: true,
      },
    ],
    listRule: "@request.auth.id != ''",
    viewRule: "@request.auth.id != ''",
    createRule: "@request.auth.id != ''",
    updateRule: "@request.auth.id != ''",
    deleteRule: "@request.auth.id != ''",
  })

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId('deletion_requests')
  return app.delete(collection)
})
