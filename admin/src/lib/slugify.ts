// Mirrors the slugify() used in pocketbase/pb_hooks/articles.pb.js (both for
// auto-slug-on-create and for the duplicate route's translated slug) — kept
// in sync by hand, same reasoning as the duplicated markdown pipeline: two
// small copies are cheaper than sharing a package across a Vite app and a
// goja-sandboxed Pocketbase hook.
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip accents
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
