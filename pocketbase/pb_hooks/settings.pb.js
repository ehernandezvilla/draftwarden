/// <reference path="../pb_data/types.d.ts" />

// Lets the custom admin app configure Pocketbase's S3 file storage (e.g.
// Cloudflare R2) without ever holding superuser credentials in the browser.
// Pocketbase's own Settings API (/api/settings) is superuser-only; these
// routes run with full $app access inside the trusted server process, so
// they can perform the same update on behalf of any authenticated `editors`
// user instead.
//
// NOTE: like articles.pb.js, verify field/method names here against your
// deployed PocketBase version's JSVM docs if this errors — Settings access
// from JS is a less-documented corner of the API than collection CRUD.

routerAdd('GET', '/api/custom/settings/s3', (e) => {
  if (!e.auth || e.auth.collection().name !== 'editors') {
    throw new UnauthorizedError('Editor authentication required')
  }

  const settings = e.app.settings()

  // Never echo back the secret key — only enough to confirm what's configured.
  return e.json(200, {
    enabled: settings.s3.enabled,
    endpoint: settings.s3.endpoint,
    bucket: settings.s3.bucket,
    region: settings.s3.region,
    accessKey: settings.s3.accessKey,
    forcePathStyle: settings.s3.forcePathStyle,
  })
})

routerAdd('POST', '/api/custom/settings/s3', (e) => {
  if (!e.auth || e.auth.collection().name !== 'editors') {
    throw new UnauthorizedError('Editor authentication required')
  }

  const data = new DynamicModel({
    endpoint: '',
    bucket: '',
    region: '',
    accessKey: '',
    secretKey: '',
    forcePathStyle: false,
  })
  e.bindBody(data)

  if (!data.endpoint || !data.bucket || !data.accessKey || !data.secretKey) {
    throw new BadRequestError('endpoint, bucket, accessKey, and secretKey are required')
  }

  const settings = e.app.settings()
  settings.s3.enabled = true
  settings.s3.endpoint = data.endpoint
  settings.s3.bucket = data.bucket
  settings.s3.region = data.region || 'auto'
  settings.s3.accessKey = data.accessKey
  settings.s3.secret = data.secretKey
  settings.s3.forcePathStyle = !!data.forcePathStyle

  e.app.save(settings)

  return e.json(200, {
    success: true,
    enabled: settings.s3.enabled,
    endpoint: settings.s3.endpoint,
    bucket: settings.s3.bucket,
    region: settings.s3.region,
  })
})
