/// <reference path="../pb_data/types.d.ts" />

// Standalone media library — uploads not tied to any one article, so they
// can be referenced (via their URL, pasted into Markdown content) across
// multiple articles instead of every image being a single article's
// featuredImage. `viewRule` is intentionally public: images embedded in a
// published article's Markdown content need to load for anonymous site
// visitors. `listRule` stays auth-only so the library itself isn't
// browsable/enumerable by anyone who doesn't already have a specific file's URL.
migrate((app) => {
  const collection = new Collection({
    name: 'media',
    type: 'base',
    fields: [
      {
        name: 'file',
        type: 'file',
        required: true,
        maxSelect: 1,
        maxSize: 20971520,
        mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'],
      },
      {
        name: 'alt',
        type: 'text',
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
    viewRule: '',
    createRule: "@request.auth.id != ''",
    updateRule: "@request.auth.id != ''",
    deleteRule: "@request.auth.id != ''",
  })

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId('media')
  return app.delete(collection)
})
