/**
 * The files of a small EPUB 3, as text: what the sample book and an imported
 * TXT or Markdown file (FEAT-06) both become, so that from there on they are
 * books like any other — paged, searched, marked, asked about, backed up.
 *
 * Pure: zipping the files is the service's job (services/epubPack).
 */

export interface EpubChapter {
  title: string
  /** XHTML for the chapter's body, under its heading. Must be well-formed. */
  body: string
}

export interface EpubSource {
  title: string
  author: string | null
  /** BCP 47; "und" when it is not known. */
  language: string
  dir: 'ltr' | 'rtl'
  /** Stable for the same book, so re-importing it is recognised. */
  identifier: string
  chapters: readonly EpubChapter[]
}

/** XML is not HTML: an unescaped ampersand in a title is a broken EPUB. */
export function xml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function page(title: string, body: string, language: string, dir: 'ltr' | 'rtl'): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="${xml(language)}" lang="${xml(language)}" dir="${dir}">
<head><title>${xml(title)}</title></head>
<body><h1>${xml(title)}</h1>
${body}
</body></html>
`
}

/**
 * Every file of the book except `mimetype`, keyed by its path in the zip.
 * The chapters are numbered in reading order; the spine and the contents
 * follow them.
 */
export function epubFiles(source: EpubSource): Record<string, string> {
  const files: Record<string, string> = {}
  const manifest: string[] = []
  const spine: string[] = []
  const nav: string[] = []
  source.chapters.forEach((chapter, index) => {
    const id = `ch${String(index + 1).padStart(3, '0')}`
    const href = `${id}.xhtml`
    files[`OEBPS/${href}`] = page(chapter.title, chapter.body, source.language, source.dir)
    manifest.push(`<item id="${id}" href="${href}" media-type="application/xhtml+xml"/>`)
    spine.push(`<itemref idref="${id}"/>`)
    nav.push(`<li><a href="${href}">${xml(chapter.title)}</a></li>`)
  })

  files['OEBPS/nav.xhtml'] = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>${xml(source.title)}</title></head>
<body><nav epub:type="toc"><ol>${nav.join('')}</ol></nav></body></html>
`
  manifest.push(
    '<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
  )

  const creator = source.author ? `\n    <dc:creator>${xml(source.author)}</dc:creator>` : ''
  files['OEBPS/content.opf'] = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">${xml(source.identifier)}</dc:identifier>
    <dc:title>${xml(source.title)}</dc:title>${creator}
    <dc:language>${xml(source.language)}</dc:language>
    <meta property="dcterms:modified">2026-01-01T00:00:00Z</meta>
  </metadata>
  <manifest>${manifest.join('')}</manifest>
  <spine${source.dir === 'rtl' ? ' page-progression-direction="rtl"' : ''}>${spine.join('')}</spine>
</package>
`

  files['META-INF/container.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`
  return files
}
