/// <reference path="../pb_data/types.d.ts" />

// Creates the `articles` collection.
//
// NOTE: field/collection JSON shape has changed across PocketBase releases
// (pre-0.23 used a `schema` array, 0.23+ uses a unified `fields` array). This
// targets PocketBase >= 0.23. Before relying on this in production, the safest
// path is: create the collection once by hand in the Admin UI against the
// exact PocketBase version you're running, then run `pocketbase migrate collections`
// to have PocketBase generate an accurate migration file from the live schema,
// and replace this file's body with that output.
migrate((app) => {
  const collection = new Collection({
    name: 'articles',
    type: 'base',
    fields: [
      {
        name: 'title',
        type: 'text',
        required: true,
      },
      {
        name: 'slug',
        type: 'text',
        required: true,
      },
      {
        name: 'content',
        type: 'text',
        required: true,
        max: 2000000,
      },
      {
        name: 'description',
        type: 'text',
      },
      {
        name: 'locale',
        type: 'select',
        required: true,
        maxSelect: 1,
        values: ['en', 'es'],
      },
      {
        name: 'status',
        type: 'select',
        required: true,
        maxSelect: 1,
        values: ['draft', 'published'],
      },
      {
        name: 'date',
        type: 'date',
        required: true,
      },
      {
        name: 'author',
        type: 'text',
      },
      {
        name: 'readingTime',
        type: 'number',
      },
      {
        name: 'featuredImage',
        type: 'file',
        maxSelect: 1,
        maxSize: 10485760,
        mimeTypes: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'],
      },
      {
        name: 'featuredImageAlt',
        type: 'text',
      },
      {
        name: 'tags',
        type: 'json',
        maxSize: 2000000,
      },
      {
        name: 'translationGroup',
        type: 'text',
      },
      {
        name: 'autoPublishLinkedIn',
        type: 'bool',
      },
    ],
    indexes: [
      'CREATE UNIQUE INDEX idx_articles_slug_locale ON articles (slug, locale)',
      'CREATE INDEX idx_articles_translation_group ON articles (translationGroup)',
      'CREATE INDEX idx_articles_status ON articles (status)',
    ],
    // Public read for published articles; anything else (drafts, writes) requires auth.
    listRule: "status = 'published' || @request.auth.id != ''",
    viewRule: "status = 'published' || @request.auth.id != ''",
    createRule: "@request.auth.id != ''",
    updateRule: "@request.auth.id != ''",
    deleteRule: "@request.auth.id != ''",
  })

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId('articles')
  return app.delete(collection)
})
