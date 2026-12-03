/// <reference path="../pb_data/types.d.ts" />

// Only `editors` may write. The earlier rules accepted any logged-in user,
// and Pocketbase ships a `users` collection that anyone can sign up to.
migrate((app) => {
  const editor = "@request.auth.collectionName = 'editors'"

  for (const name of ['articles', 'media', 'media_folders', 'deletion_requests', 'api_tokens']) {
    const collection = app.findCollectionByNameOrId(name)
    collection.listRule = name === 'articles' ? "status = 'published' || " + editor : editor
    if (name === 'articles') collection.viewRule = "status = 'published' || " + editor
    else if (name !== 'media') collection.viewRule = editor // media stays publicly viewable
    collection.createRule = editor
    collection.updateRule = editor
    collection.deleteRule = editor
    app.save(collection)
  }

  // An editor can only see and change their own account.
  const editors = app.findCollectionByNameOrId('editors')
  const self = "@request.auth.collectionName = 'editors' && id = @request.auth.id"
  editors.listRule = self
  editors.viewRule = self
  editors.updateRule = self
  app.save(editors)

  // Close the default public sign-up. The collection is kept, so no data is lost.
  let users = null
  try {
    users = app.findCollectionByNameOrId('users')
  } catch (_) {}
  if (users) {
    users.listRule = null
    users.viewRule = null
    users.createRule = null
    users.updateRule = null
    users.deleteRule = null
    app.save(users)
  }

  // Rate limits need the visitor's real IP, which Coolify's proxy forwards.
  const settings = app.settings()
  settings.rateLimits.enabled = true
  settings.trustedProxy.headers = ['X-Forwarded-For']
  settings.trustedProxy.useLeftmostIP = false
  app.save(settings)
}, (_app) => {
  // Deliberately not reverted: undoing it would reopen public write access.
})
