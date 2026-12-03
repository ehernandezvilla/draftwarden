/// <reference path="../pb_data/types.d.ts" />

// Creates a dedicated `editors` auth collection used ONLY by the custom admin
// SPA (admin). Keeps the Pocketbase superuser account reserved for
// direct /_/ Admin UI access — the browser-based admin app never holds
// superuser credentials.
migrate((app) => {
  const collection = new Collection({
    name: 'editors',
    type: 'auth',
    fields: [
      {
        name: 'name',
        type: 'text',
      },
    ],
    // Only an already-authenticated editor can view/manage editor accounts;
    // there is no public self-signup for this collection.
    listRule: "@request.auth.id != ''",
    viewRule: "@request.auth.id != ''",
    createRule: null,
    updateRule: "@request.auth.id != ''",
    deleteRule: null,
    options: {
      allowOAuth2Auth: false,
      allowUsernameAuth: false,
      allowEmailAuth: true,
      requireEmail: true,
      minPasswordLength: 12,
    },
  })

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId('editors')
  return app.delete(collection)
})
