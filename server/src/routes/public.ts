import { pipeline } from 'node:stream/promises'
import type { Readable } from 'node:stream'
import { Router, type Response } from 'express'
import { publicAnnouncement } from '../lib/announcements.ts'
import { DOCUMENTS, findDocument } from '../lib/documents.ts'
import { cleanCell } from '../lib/memberFile.ts'
import type { Context } from '../context.ts'

/** Optional e-mail notification; the message is already saved, so a mail failure is only logged. */
async function notifyAfmelding(ctx: Context, namen: string, bericht: string) {
  const mail = ctx.config.resend
  if (!mail) return
  try {
    const to = (await ctx.club.settings()).afmeldenEmails ?? mail.to
    if (to.length === 0) return
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${mail.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: mail.from,
        to,
        subject: `Afmelding: ${namen}`,
        text: `Afmelding via de website van BC Kellendonck\n\nNamen: ${namen}\n\nBericht:\n${bericht}`,
      }),
    })
    if (!r.ok) console.error(`Afmelding-e-mail mislukt (status ${r.status})`)
  } catch {
    console.error('Afmelding-e-mail mislukt (netwerkfout)')
  }
}

/** Content-Disposition with a safe ASCII fallback plus the original (possibly accented) name. */
function contentDisposition(type: 'inline' | 'attachment', name: string) {
  const ascii = name.normalize('NFKD').replace(/[^ -~]/g, '').replace(/["\\]/g, '') || 'bestand'
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

/** Streams a stored file in small chunks instead of loading it into memory. */
async function sendStream(body: Readable, res: Response) {
  try {
    await pipeline(body, res)
  } catch (err) {
    // A visitor closing the tab mid-download is normal; anything else is worth a log line.
    if ((err as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      console.error('Fout bij versturen bestand:', (err as Error).message)
    }
    if (!res.headersSent) res.status(500).json({ error: 'Het bestand kon niet worden geladen.' })
    else res.destroy()
  }
}

export function publicRoutes(ctx: Context) {
  const router = Router()

  router.get('/health', (_req, res) => {
    res.json({ ok: true })
  })

  router.get('/documents', async (_req, res) => {
    const index = await ctx.docs.index()
    res.set('Cache-Control', 'no-cache')
    res.json({
      documents: DOCUMENTS.map((doc) => {
        const current = index[doc.slug]?.current
        return {
          slug: doc.slug,
          title: doc.title,
          group: doc.group,
          available: Boolean(current),
          updatedAt: current && !current.seeded ? current.uploadedAt : null,
          size: current?.size ?? null,
          url: current ? `/api/documents/${doc.slug}?v=${current.id}` : null,
        }
      }),
    })
  })

  router.get('/documents/:slug', async (req, res) => {
    const doc = findDocument(req.params.slug)
    if (!doc) return res.status(404).json({ error: 'Document niet gevonden.' })
    const current = await ctx.docs.current(doc.slug)
    if (!current) return res.status(404).json({ error: 'Dit document is nog niet beschikbaar.' })

    const disposition = req.query.download === '1' ? 'attachment' : 'inline'
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${disposition}; filename="${doc.slug}.pdf"`,
      // Versioned URLs never change content; the bare URL always revalidates.
      'Cache-Control': req.query.v === current.id ? 'public, max-age=31536000, immutable' : 'no-cache',
      ETag: `"${current.id}"`,
    })
    // The browser already has this version: no need to open the file at all.
    if (req.fresh) return res.status(304).end()

    const file = await ctx.docs.read(current)
    if (!file) {
      res.removeHeader('Cache-Control')
      return res.status(404).json({ error: 'Dit document is nog niet beschikbaar.' })
    }
    res.set('Content-Length', String(file.size))
    if (req.method === 'HEAD') {
      file.body.destroy()
      return res.end()
    }

    await sendStream(file.body, res)
  })

  router.get('/mededelingen', async (_req, res) => {
    const items = await ctx.mededelingen.list()
    res.set('Cache-Control', 'no-cache')
    res.json({ items: items.map(publicAnnouncement) })
  })

  router.get('/mededelingen/:id/bestanden/:fileId', async (req, res) => {
    const file = await ctx.mededelingen.readAttachment(req.params.id, req.params.fileId)
    if (!file) return res.status(404).json({ error: 'Dit bestand is niet (meer) beschikbaar.' })
    const { attachment } = file
    // Photos and PDFs open in the browser; other files are always downloaded, never rendered.
    const inline = (attachment.kind === 'image' || attachment.mime === 'application/pdf') && req.query.download !== '1'
    res.set({
      'Content-Type': attachment.mime,
      'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', attachment.name),
      'Content-Length': String(file.size),
      // Every upload gets a new id, so the content behind a URL never changes.
      'Cache-Control': 'public, max-age=31536000, immutable',
    })
    if (req.method === 'HEAD') {
      file.body.destroy()
      return res.end()
    }
    await sendStream(file.body, res)
  })

  router.post('/afmeldingen', async (req, res) => {
    const ip = req.ip ?? 'unknown'
    const { namen, bericht, website } = (req.body ?? {}) as Record<string, unknown>
    // Honeypot filled in: pretend nothing happened, but store nothing.
    if (typeof website === 'string' && website.trim()) return res.status(400).json({ error: 'Ongeldige aanvraag.' })

    const cleanNamen = cleanCell(namen).slice(0, 150)
    const cleanBericht = String(bericht ?? '')
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '')
      .trim()
      .slice(0, 2000)
    if (!cleanNamen || !cleanBericht) return res.status(400).json({ error: 'Vul je naam en een bericht in.' })
    if (!ctx.limiters.afmelden.take(ip)) {
      return res.status(429).json({ error: 'Je hebt al een paar berichten verstuurd. Probeer het over tien minuten opnieuw.' })
    }

    await ctx.club.addAfmelding(cleanNamen, cleanBericht)
    void notifyAfmelding(ctx, cleanNamen, cleanBericht)
    res.status(201).json({ ok: true })
  })

  return router
}
