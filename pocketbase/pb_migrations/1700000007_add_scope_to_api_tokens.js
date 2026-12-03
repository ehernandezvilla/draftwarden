/// <reference path="../pb_data/types.d.ts" />

// Read vs read-write scope for MCP tokens. Defaults every existing token to
// "read" (their original, only-ever-intended capability) — write tools
// (create_folder, upload_media) are only registered for tokens explicitly
// created with scope="write" going forward, so handing an already-issued
// token to an external agent never silently grants it new capabilities.
migrate((app) => {
  const collection = app.findCollectionByNameOrId('api_tokens')

  collection.fields.add(new Field({
    name: 'scope',
    type: 'select',
    required: true,
    maxSelect: 1,
    values: ['read', 'write'],
  }))

  app.save(collection)

  // Backfill every existing token to "read" explicitly (required select
  // field) — this migration only runs once, right after the field is added,
  // so an unfiltered fetch of all current records is exactly what needs backfilling.
  const records = app.findRecordsByFilter('api_tokens', '', '', 0, 0)
  for (const record of records) {
    record.set('scope', 'read')
    app.save(record)
  }

  return null
}, (app) => {
  const collection = app.findCollectionByNameOrId('api_tokens')
  collection.fields.removeByName('scope')
  return app.save(collection)
})
