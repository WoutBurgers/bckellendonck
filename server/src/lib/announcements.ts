import { randomUUID } from 'node:crypto'
import sanitizeHtml from 'sanitize-html'
import { UploadError, displayName } from './documents.ts'
import { withLock } from './mutex.ts'
import { readJson, writeJson, type Storage } from './storage.ts'

export interface Attachment {
  id: string
  key: string
  name: string
  size: number
  mime: string
  kind: 'image' | 'file'
}

export interface Announcement {
  id: string
  title: string
  /** Sanitised HTML (see cleanHtml); safe to render as-is. */
  html: string
  createdAt: string
  updatedAt?: string
  attachments: Attachment[]
}

export interface NewFile {
  buffer: Buffer
  originalName: string
}

const INDEX_KEY = 'meta/mededelingen.json'
export const MAX_ATTACHMENTS = 5
export const MAX_TITLE = 150
const MAX_HTML = 100_000

// ---- Text formatting ----

/** Sizes offered by the editor; anything else (e.g. pasted from Word) is dropped. */
const FONT_SIZES = /^(0\.875|1\.25|1\.5|2)em$/
const COLOR = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i

/**
 * Allowlist sanitiser: only simple formatting survives. Scripts, event handlers, images inside the
 * text, iframes, forms and arbitrary styles are all removed, so the result is safe to show to visitors.
 */
export function cleanHtml(html: string) {
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'span', 'ul', 'ol', 'li', 'a', 'blockquote', 'hr'],
    allowedAttributes: { a: ['href', 'target', 'rel'], span: ['style'], p: ['style'] },
    allowedStyles: {
      span: { color: [COLOR], 'font-size': [FONT_SIZES] },
      p: { 'text-align': [/^(left|center|right)$/] },
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowProtocolRelative: false,
    transformTags: {
      b: 'strong',
      i: 'em',
      // Links always open in a new tab without giving the other site access to this page.
      a: (tagName, attribs) => ({ tagName, attribs: { href: attribs.href ?? '', target: '_blank', rel: 'noopener noreferrer nofollow' } }),
    },
    exclusiveFilter: (frame) => (frame.tag === 'a' && !frame.attribs.href) || (frame.tag === 'span' && !frame.attribs.style && !frame.text.trim()),
  })
    // Empty lines at the very start or end (the editor always leaves one) are not shown.
    .replace(/^(\s*<p[^>]*>\s*(<br \/>)?\s*<\/p>)+|(<p[^>]*>\s*(<br \/>)?\s*<\/p>\s*)+$/g, '')
    .trim()
}

function hasText(html: string) {
  return sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} }).replace(/&nbsp;/g, ' ').trim().length > 0
}

// ---- Attachments ----

const IMAGE_SIGNATURES: { ext: string; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: 'jpg', mime: 'image/jpeg', test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', mime: 'image/png', test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: 'gif', mime: 'image/gif', test: (b) => ['GIF87a', 'GIF89a'].includes(b.subarray(0, 6).toString('latin1')) },
  { ext: 'webp', mime: 'image/webp', test: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
]

const ZIP = (b: Buffer) => b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04
const OLE = (b: Buffer) => b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))
const TEXT = (b: Buffer) => !b.subarray(0, 8192).includes(0)

/** Other files people may want to share. The content must match the extension. */
const FILE_TYPES: Record<string, { mime: string; test: (b: Buffer) => boolean }> = {
  pdf: { mime: 'application/pdf', test: (b) => b.subarray(0, 1024).toString('latin1').includes('%PDF-') },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', test: ZIP },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', test: ZIP },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', test: ZIP },
  odt: { mime: 'application/vnd.oasis.opendocument.text', test: ZIP },
  ods: { mime: 'application/vnd.oasis.opendocument.spreadsheet', test: ZIP },
  doc: { mime: 'application/msword', test: OLE },
  xls: { mime: 'application/vnd.ms-excel', test: OLE },
  ppt: { mime: 'application/vnd.ms-powerpoint', test: OLE },
  txt: { mime: 'text/plain; charset=utf-8', test: TEXT },
  rtf: { mime: 'application/rtf', test: (b) => b.subarray(0, 5).toString('latin1') === '{\\rtf' },
}

export const ALLOWED_EXTENSIONS = [...IMAGE_SIGNATURES.map((s) => s.ext), 'jpeg', ...Object.keys(FILE_TYPES)]

/** Determines the real type from the bytes. SVG and unknown types are refused (they could contain scripts). */
export function detectFile(buf: Buffer, originalName: string, maxBytes: number) {
  const name = displayName(originalName)
  if (buf.length === 0) throw new UploadError(`"${name}" is leeg.`)
  if (buf.length > maxBytes) throw new UploadError(`"${name}" is te groot. Het maximum is ${Math.round(maxBytes / 1024 / 1024)} MB per bestand.`, 413)

  const image = IMAGE_SIGNATURES.find((s) => s.test(buf))
  if (image) return { name, ext: image.ext, mime: image.mime, kind: 'image' as const }

  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? ''
  const type = FILE_TYPES[ext]
  if (type?.test(buf)) return { name, ext, mime: type.mime, kind: 'file' as const }
  if (IMAGE_SIGNATURES.some((s) => s.ext === ext) || ext === 'jpeg') {
    throw new UploadError(`"${name}" is geen geldige afbeelding.`)
  }
  throw new UploadError(
    `"${name}" kan niet worden toegevoegd. Gebruik een foto (JPG, PNG, GIF of WebP), een PDF of een Word-, Excel- of PowerPoint-bestand.`,
  )
}

// ---- Store ----

export interface AnnouncementInput {
  title: unknown
  html: unknown
}

function validateInput(input: AnnouncementInput, attachmentCount: number) {
  const title = String(input.title ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!title) throw new UploadError('Vul een titel in.')
  if (title.length > MAX_TITLE) throw new UploadError(`De titel is te lang (maximaal ${MAX_TITLE} tekens).`)
  const raw = String(input.html ?? '')
  if (raw.length > MAX_HTML) throw new UploadError('De tekst is te lang.', 413)
  const html = cleanHtml(raw)
  if (!hasText(html) && attachmentCount === 0) throw new UploadError('Schrijf een tekst of voeg een foto of bestand toe.')
  return { title, html: hasText(html) ? html : '' }
}

export class AnnouncementStore {
  private storage: Storage
  private maxBytes: number

  constructor(storage: Storage, maxBytes: number) {
    this.storage = storage
    this.maxBytes = maxBytes
  }

  /** Newest first. */
  async list(): Promise<Announcement[]> {
    const index = await readJson<{ items: Announcement[] }>(this.storage, INDEX_KEY)
    return [...(index?.items ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async get(id: string) {
    return (await this.list()).find((a) => a.id === id) ?? null
  }

  async readAttachment(id: string, fileId: string) {
    const attachment = (await this.get(id))?.attachments.find((f) => f.id === fileId)
    if (!attachment) return null
    const file = await this.storage.stream(attachment.key)
    return file ? { attachment, ...file } : null
  }

  async create(input: AnnouncementInput, files: NewFile[]) {
    if (files.length > MAX_ATTACHMENTS) throw new UploadError(`U kunt maximaal ${MAX_ATTACHMENTS} bestanden toevoegen.`)
    const { title, html } = validateInput(input, files.length)
    const id = randomUUID()
    const attachments = await this.storeFiles(id, files)
    try {
      const item: Announcement = { id, title, html, createdAt: new Date().toISOString(), attachments }
      await this.mutate((items) => [...items, item])
      return item
    } catch (err) {
      await this.deleteFiles(attachments)
      throw err
    }
  }

  /** Updates text and title; keeps the listed existing attachments (in that order) and adds the new files. */
  async update(id: string, input: AnnouncementInput, keep: string[], files: NewFile[]) {
    const existing = await this.get(id)
    if (!existing) return null
    const kept = keep.map((fid) => existing.attachments.find((a) => a.id === fid)).filter((a): a is Attachment => Boolean(a))
    if (kept.length + files.length > MAX_ATTACHMENTS) throw new UploadError(`Een mededeling kan maximaal ${MAX_ATTACHMENTS} bestanden hebben.`)
    const { title, html } = validateInput(input, kept.length + files.length)
    const added = await this.storeFiles(id, files)
    let removed: Attachment[] = []
    let updated: Announcement | null = null
    try {
      await this.mutate((items) =>
        items.map((item) => {
          if (item.id !== id) return item
          // Re-check against the stored version, in case it changed while the files were being saved.
          const keptIds = new Set(kept.map((k) => k.id))
          const stillKept = kept.map((k) => item.attachments.find((a) => a.id === k.id)).filter((a): a is Attachment => Boolean(a))
          removed = item.attachments.filter((a) => !keptIds.has(a.id))
          updated = { ...item, title, html, updatedAt: new Date().toISOString(), attachments: [...stillKept, ...added] }
          return updated
        }),
      )
    } catch (err) {
      await this.deleteFiles(added)
      throw err
    }
    if (!updated) {
      await this.deleteFiles(added)
      return null
    }
    await this.deleteFiles(removed)
    return updated as Announcement
  }

  async delete(id: string) {
    let removed: Announcement | undefined
    await this.mutate((items) => {
      removed = items.find((a) => a.id === id)
      return items.filter((a) => a.id !== id)
    })
    if (!removed) return false
    await this.deleteFiles((removed as Announcement).attachments)
    return true
  }

  private async mutate(change: (items: Announcement[]) => Announcement[]) {
    await withLock(INDEX_KEY, async () => {
      const index = await readJson<{ items: Announcement[] }>(this.storage, INDEX_KEY)
      await writeJson(this.storage, INDEX_KEY, { items: change(index?.items ?? []) })
    })
  }

  /** Validates every file before storing any, so a bad file never leaves half an upload behind. */
  private async storeFiles(announcementId: string, files: NewFile[]) {
    const checked = files.map((f) => ({ ...f, info: detectFile(f.buffer, f.originalName, this.maxBytes) }))
    const stored: Attachment[] = []
    try {
      for (const { buffer, info } of checked) {
        const id = randomUUID()
        const key = `mededelingen/${announcementId}/${id}.${info.ext}`
        await this.storage.put(key, buffer, info.mime)
        stored.push({ id, key, name: info.name, size: buffer.length, mime: info.mime, kind: info.kind })
        if ((await this.storage.size(key)) !== buffer.length) {
          throw new UploadError('Een bestand kon niet goed worden opgeslagen. Probeer het opnieuw.', 500)
        }
      }
      return stored
    } catch (err) {
      await this.deleteFiles(stored)
      throw err
    }
  }

  private async deleteFiles(files: Attachment[]) {
    for (const f of files) await this.storage.delete(f.key).catch(() => undefined)
  }
}

/** Public shape: storage keys stay on the server. */
export function publicAnnouncement(a: Announcement) {
  return {
    id: a.id,
    title: a.title,
    html: a.html,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt ?? null,
    attachments: a.attachments.map((f) => ({
      id: f.id,
      name: f.name,
      size: f.size,
      kind: f.kind,
      url: `/api/mededelingen/${a.id}/bestanden/${f.id}`,
    })),
  }
}
