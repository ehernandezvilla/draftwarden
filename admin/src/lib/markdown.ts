import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import remarkRehype from 'remark-rehype'
// @ts-expect-error -- no bundled types for @mapbox/rehype-prism
import rehypePrism from '@mapbox/rehype-prism'
import rehypeStringify from 'rehype-stringify'

// Local copy of the Markdown pipeline used by the site, kept in sync by
// hand — this is the editor's live preview, so it should render the same way
// production does. Duplicating ~15 lines here is cheaper than sharing an
// internal package across two apps with entirely different build tools.
const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypePrism, { ignoreMissing: true })
  .use(rehypeStringify, { allowDangerousHtml: true })

export function markdownToHtml(markdown: string): string {
  return String(processor.processSync(markdown))
}
