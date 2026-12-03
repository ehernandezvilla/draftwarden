/// <reference path="../pb_data/types.d.ts" />

// The original collection migrations (articles, editors, api_tokens) didn't
// declare `created`/`updated` — in this PocketBase version, new Collection()
// does not auto-inject autodate system fields the way older versions did.
// That silently broke sort=-created (used by the admin app's article/token
// lists), returning a generic 500 masked as "Something went wrong...".
// This adds them to the collections that already exist.
const COLLECTIONS = ['articles', 'editors', 'api_tokens']

migrate((app) => {
  for (const name of COLLECTIONS) {
    const collection = app.findCollectionByNameOrId(name)

    collection.fields.add(new Field({
      name: 'created',
      type: 'autodate',
      onCreate: true,
      onUpdate: false,
    }))
    collection.fields.add(new Field({
      name: 'updated',
      type: 'autodate',
      onCreate: true,
      onUpdate: true,
    }))

    app.save(collection)
  }
}, (app) => {
  for (const name of COLLECTIONS) {
    const collection = app.findCollectionByNameOrId(name)
    collection.fields.removeByName('created')
    collection.fields.removeByName('updated')
    app.save(collection)
  }
})
