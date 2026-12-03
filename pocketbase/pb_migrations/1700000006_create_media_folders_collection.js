/// <reference path="../pb_data/types.d.ts" />

// A real folder entity (not just a string on media records) so a folder can
// exist — and be created ahead of time — even with zero files in it, and so
// the admin app can list/rename/delete folders independently of what's
// currently uploaded. `media.folder` still just stores the folder's name as
// plain text (no relation field) — the admin app keeps the two in sync when
// a folder is renamed or deleted.
migrate((app) => {
  const collection = new Collection({
    name: 'media_folders',
    type: 'base',
    fields: [
      {
        name: 'name',
        type: 'text',
        required: true,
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
    indexes: [
      'CREATE UNIQUE INDEX idx_media_folders_name ON media_folders (name)',
    ],
    listRule: "@request.auth.id != ''",
    viewRule: "@request.auth.id != ''",
    createRule: "@request.auth.id != ''",
    updateRule: "@request.auth.id != ''",
    deleteRule: "@request.auth.id != ''",
  })

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId('media_folders')
  return app.delete(collection)
})
