/// <reference path="../pb_data/types.d.ts" />

// Custom server-side behavior for the `articles` collection:
//   1. Auto-slug generation on create, if the editor left `slug` blank.
//   2. POST /api/custom/articles/:id/duplicate — clones a record into another
//      locale in one atomic step, translating it via the Google Cloud
//      Translation API (the "Duplicate & translate" button in the admin app).
//   3. After a published article is created, changed or deleted, calls the
//      Next.js webhook so the site refreshes its pages. When an article becomes
//      published with autoPublishLinkedIn=true, it also posts to LinkedIn.
//
// NOTE: hook/event names below target PocketBase's JSVM API as of the >=0.22
// generation (onRecordCreate/onRecordAfterUpdateSuccess/routerAdd/$http.send).
// Verify these against `pocketbase.io/docs/js-overview` for the exact version
// you deploy — this surface has changed across releases.
//
// IMPORTANT: helper functions must be declared INSIDE the callback that uses
// them, not as shared top-level functions in this file. Confirmed empirically
// — a top-level `function translateArticleFields() {...}` was NOT visible
// inside the routerAdd callback at request time ("ReferenceError:
// translateArticleFields is not defined"), even though both were in the same
// file. PocketBase's JSVM does not share top-level function declarations
// into a hook's callback execution context the way normal JS scoping would
// suggest — each callback appears to run with its own scope, only seeded
// with the PocketBase-provided globals ($app, $http, $os, Record, etc.), not
// with other user-defined top-level functions from the same file.

onRecordCreate((e) => {
  function slugify(input) {
    return String(input)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '') // strip accents
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  }

  if (!e.record.get('slug')) {
    e.record.set('slug', slugify(e.record.get('title')))
  }
  e.next()
}, 'articles')

routerAdd('POST', '/api/custom/articles/{id}/duplicate', (e) => {
  // Batch-translates an array of plain-text strings via the Google Cloud
  // Translation API (v2, REST) in a SINGLE HTTP call — the API accepts `q`
  // as an array. This matters: translating title/description/alt/tags/content
  // as separate sequential calls (one HTTP round-trip each) caused duplicate
  // requests on longer articles to time out client-side ("Fetch failed
  // loading"), since a single request could involve 10+ blocking outbound
  // calls. Returns null if no API key is configured (caller keeps originals).
  //
  // Verified against a real API key both via direct curl and through this
  // exact $http.send() call: the response's `.json` property (not `.raw`,
  // not `.body`) holds the already-parsed `{data: {translations: [...]}}`.
  function translateBatch(texts, targetLang, sourceLang) {
    const apiKey = $os.getenv('GOOGLE_TRANSLATE_API_KEY')
    if (!apiKey) {
      console.log('GOOGLE_TRANSLATE_API_KEY not set — skipping translation, keeping original text')
      return null
    }
    if (texts.length === 0) return []

    const response = $http.send({
      url: 'https://translation.googleapis.com/language/translate/v2?key=' + apiKey,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        q: texts,
        source: sourceLang,
        target: targetLang,
        format: 'text',
      }),
    })

    const parsed = response.json || JSON.parse(response.raw)
    if (!parsed || !parsed.data) {
      throw new Error('Unexpected translate API response shape: ' + JSON.stringify(parsed))
    }
    return parsed.data.translations.map((t) => t.translatedText)
  }

  // Defensively normalizes a `tags` value into a real plain JS array of
  // strings, regardless of whether it arrives as an array, a JSON-encoded
  // string, or some other array-like Go-bound representation. Confirmed
  // this field can come back corrupted as an array of character codes
  // (e.g. [91,34,112,...] spelling '["prueba"]') if a raw JS array was ever
  // passed straight to record.set() for this JSON-type field instead of a
  // JSON-encoded string — see the clone.set('tags', ...) call below.
  function normalizeTags(raw) {
    if (Array.isArray(raw)) {
      if (raw.every((t) => typeof t === 'string')) return raw
      if (raw.length > 0 && raw.every((t) => typeof t === 'number')) {
        // Recover from the corruption pattern above instead of discarding
        // otherwise-recoverable data.
        try {
          const reconstructed = String.fromCharCode.apply(null, raw)
          const parsed = JSON.parse(reconstructed)
          if (Array.isArray(parsed)) return parsed.filter((t) => typeof t === 'string')
        } catch (e) {
          // fall through to []
        }
      }
      return []
    }
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed.filter((t) => typeof t === 'string') : []
      } catch (e) {
        return []
      }
    }
    if (raw && typeof raw.length === 'number') {
      const result = []
      for (let i = 0; i < raw.length; i++) {
        if (typeof raw[i] === 'string') result.push(raw[i])
      }
      return result
    }
    return []
  }

  // Translates every translatable field of an article in one batched API
  // call: title, description, featuredImageAlt, each tag, and each non-code
  // segment of the Markdown content (split on fenced ```code blocks``` first,
  // so code itself — variable names, syntax — is never sent through
  // translation and comes back byte-for-byte identical).
  //
  // Falls back to the original, untranslated fields on any failure (missing
  // API key, network error, unexpected response shape) — duplication itself
  // must never fail because translation didn't work.
  function translateArticleFields(fields, targetLang, sourceLang) {
    const contentParts = (fields.content || '').split(/(```[\s\S]*?```)/)
    const tags = normalizeTags(fields.tags)

    const result = {
      title: fields.title,
      description: fields.description,
      featuredImageAlt: fields.featuredImageAlt,
      tags: tags.slice(),
      content: fields.content,
    }

    // Flatten every translatable string into one job list, so the whole
    // article can go out as a single Translate API request.
    const jobs = []
    if (fields.title) jobs.push({ apply: (v) => { result.title = v }, value: fields.title })
    if (fields.description) jobs.push({ apply: (v) => { result.description = v }, value: fields.description })
    if (fields.featuredImageAlt) jobs.push({ apply: (v) => { result.featuredImageAlt = v }, value: fields.featuredImageAlt })
    tags.forEach((tag, i) => {
      if (tag) jobs.push({ apply: (v) => { result.tags[i] = v }, value: tag })
    })
    const newContentParts = contentParts.slice()
    contentParts.forEach((part, i) => {
      if (part && part.indexOf('```') !== 0) {
        jobs.push({ apply: (v) => { newContentParts[i] = v }, value: part })
      }
    })

    if (jobs.length === 0) return result

    try {
      const translations = translateBatch(jobs.map((j) => j.value), targetLang, sourceLang)
      if (!translations) return result // no API key configured

      jobs.forEach((job, i) => {
        if (translations[i] !== undefined) job.apply(translations[i])
      })
      result.content = newContentParts.join('')
    } catch (err) {
      console.log('Batch translation failed, keeping original article text:', err)
    }

    return result
  }

  function slugify(input) {
    return String(input)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '') // strip accents
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
  }

  if (!e.auth || e.auth.collection().name !== 'editors') {
    throw new UnauthorizedError('Editor authentication required')
  }

  const id = e.request.pathValue('id')

  // e.requestInfo().body is not how custom routes read JSON bodies in the
  // JSVM API — that left targetLocale permanently undefined, so every
  // duplicate request 400'd before creating anything. e.bindBody() +
  // DynamicModel is the documented way to read a parsed body here.
  const data = new DynamicModel({ targetLocale: '' })
  e.bindBody(data)
  const targetLocale = data.targetLocale

  if (targetLocale !== 'en' && targetLocale !== 'es') {
    throw new BadRequestError('targetLocale must be "en" or "es"')
  }

  const collection = e.app.findCollectionByNameOrId('articles')
  const source = e.app.findRecordById('articles', id)

  if (source.get('locale') === targetLocale) {
    throw new BadRequestError('targetLocale must differ from the source record\'s locale')
  }

  try {
    // Ensure the source itself is tagged with a translation group before cloning.
    let translationGroup = source.get('translationGroup')
    if (!translationGroup) {
      translationGroup = source.id
      source.set('translationGroup', translationGroup)
      e.app.save(source)
    }

    const sourceLocale = source.get('locale')

    // Translation is an integral part of duplicating to another locale, not
    // an opt-in — translateArticleFields() degrades gracefully (returns the
    // original fields untouched) if GOOGLE_TRANSLATE_API_KEY isn't configured
    // or the translation call fails, so this never blocks duplication itself.
    const translated = translateArticleFields(
      {
        title: source.get('title'),
        description: source.get('description'),
        featuredImageAlt: source.get('featuredImageAlt'),
        tags: source.get('tags') || [],
        content: source.get('content'),
      },
      targetLocale,
      sourceLocale
    )

    const clone = new Record(collection)
    clone.set('content', translated.content)
    clone.set('title', translated.title)
    clone.set('description', translated.description)
    clone.set('featuredImageAlt', translated.featuredImageAlt)
    // Stringify before set() — passing a raw JS array here was the cause of
    // the tags field getting mis-marshaled into an array of character codes
    // by PocketBase's Go-side field setter for this JSON-type field. A
    // JSON-encoded string is the same shape the admin app's own (known
    // working) multipart form save already sends for this field.
    clone.set('tags', JSON.stringify(translated.tags))
    clone.set('author', source.get('author'))
    clone.set('date', source.get('date'))
    clone.set('readingTime', source.get('readingTime'))
    clone.set('locale', targetLocale)
    clone.set('status', 'draft')
    clone.set('translationGroup', translationGroup)

    // Derive a proper slug from the translated title, rather than reusing
    // the source locale's slug verbatim — an English article having a
    // Spanish-language slug (or vice versa) is a real SEO/readability miss.
    let newSlug = slugify(translated.title) || source.get('slug')
    try {
      const collisions = e.app.findRecordsByFilter(
        'articles',
        `slug = "${newSlug}" && locale = "${targetLocale}"`,
        '',
        1,
        0
      )
      if (collisions && collisions.length > 0) {
        newSlug = newSlug + '-' + Date.now().toString(36).slice(-4)
      }
    } catch (err) {
      console.log('Slug collision check failed, using unsuffixed slug:', err)
    }
    clone.set('slug', newSlug)

    e.app.save(clone)

    return e.json(200, clone)
  } catch (err) {
    console.log('Duplicate/translate failed:', err, err && err.stack)
    return e.json(400, { message: 'Failed to duplicate article: ' + String(err) })
  }
})

// Shared logic lives in webhook.js because callbacks can't see top-level functions.
onRecordCreate((e) => {
  e.next()
  require(`${__hooks}/webhook.js`).notify(e.record, 'revalidate', e.record.get('status') === 'published')
}, 'articles')

onRecordUpdate((e) => {
  // Read before saving: afterwards original() may already hold the new values.
  const was = e.record.original().get('status') === 'published'
  e.next()
  const is = e.record.get('status') === 'published'
  const toLinkedIn = is && !was && e.record.get('autoPublishLinkedIn') === true
  require(`${__hooks}/webhook.js`).notify(e.record, toLinkedIn ? 'publish' : 'revalidate', was || is)
}, 'articles')

onRecordDelete((e) => {
  const was = e.record.get('status') === 'published'
  e.next()
  require(`${__hooks}/webhook.js`).notify(e.record, 'revalidate', was)
}, 'articles')
