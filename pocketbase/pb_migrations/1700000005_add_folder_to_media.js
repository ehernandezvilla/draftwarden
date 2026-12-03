/// <reference path="../pb_data/types.d.ts" />

// Flat "folder" label on media (not a nested tree — just a string used to
// group/filter the library, e.g. "hero-images", "2026-articles"). Simpler
// than a real folder hierarchy and covers the actual need: organizing
// uploads so the grid isn't one giant unsorted pile.
migrate((app) => {
  const collection = app.findCollectionByNameOrId('media')

  collection.fields.add(new Field({
    name: 'folder',
    type: 'text',
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId('media')
  collection.fields.removeByName('folder')
  return app.save(collection)
})
