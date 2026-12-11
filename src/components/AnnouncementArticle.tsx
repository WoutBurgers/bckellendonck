import { CalendarDays, Download, FileText } from 'lucide-react'
import type { Announcement, AnnouncementFile } from '../hooks/useMededelingen'
import { apiUrl } from '../lib/api'
import { cn, formatDate, formatSize } from '../lib/format'
import { buttonClasses } from './ui'

/** The formatted text of an announcement. The HTML was cleaned by the server (allowlist), so it is safe to render. */
export function AnnouncementText({ html, className }: { html: string; className?: string }) {
  if (!html) return null
  return <div className={cn('rich-text text-lg', className)} dangerouslySetInnerHTML={{ __html: html }} />
}

function FileLink({ file }: { file: AnnouncementFile }) {
  const href = apiUrl(file.url)
  const isPdf = /\.pdf$/i.test(file.name)
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-cream-300 bg-cream-50 p-4">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-white text-navy-700 ring-1 ring-cream-300">
        <FileText aria-hidden="true" className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold break-words text-navy-900">{file.name}</span>
        <span className="text-sm text-muted">{formatSize(file.size)}</span>
      </span>
      <span className="flex flex-wrap gap-2">
        {isPdf && (
          <a href={href} target="_blank" rel="noopener" className={buttonClasses('secondary', 'min-h-11 px-4')}>
            Openen<span className="sr-only">: {file.name} (opent in nieuw tabblad)</span>
          </a>
        )}
        <a href={`${href}?download=1`} className={buttonClasses('secondary', 'min-h-11 px-4')}>
          <Download aria-hidden="true" className="size-4" />
          Downloaden<span className="sr-only">: {file.name}</span>
        </a>
      </span>
    </li>
  )
}

export function AnnouncementAttachments({ item }: { item: Announcement }) {
  const images = item.attachments.filter((f) => f.kind === 'image')
  const files = item.attachments.filter((f) => f.kind === 'file')
  if (item.attachments.length === 0) return null
  return (
    <div className="mt-6 space-y-4">
      {images.map((img, i) => (
        <figure key={img.id}>
          <a href={apiUrl(img.url)} target="_blank" rel="noopener" className="block overflow-hidden rounded-lg border border-cream-300 bg-cream-100">
            <img
              src={apiUrl(img.url)}
              alt={images.length > 1 ? `Foto ${i + 1} bij “${item.title}”` : `Foto bij “${item.title}”`}
              loading="lazy"
              decoding="async"
              className="mx-auto max-h-[36rem] w-auto max-w-full object-contain"
            />
            <span className="sr-only"> (grote versie opent in nieuw tabblad)</span>
          </a>
        </figure>
      ))}
      {files.length > 0 && (
        <ul className="space-y-3" aria-label="Bijlagen">
          {files.map((f) => (
            <FileLink key={f.id} file={f} />
          ))}
        </ul>
      )}
    </div>
  )
}

export function AnnouncementDate({ item, className }: { item: Announcement; className?: string }) {
  return (
    <p className={cn('flex flex-wrap items-center gap-x-2 text-muted', className)}>
      <CalendarDays aria-hidden="true" className="size-4 shrink-0" />
      <span>
        <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
        {item.updatedAt && formatDate(item.updatedAt) !== formatDate(item.createdAt) && (
          <span> · bijgewerkt op {formatDate(item.updatedAt)}</span>
        )}
      </span>
    </p>
  )
}

export function AnnouncementArticle({ item }: { item: Announcement }) {
  return (
    <article aria-labelledby={`mededeling-${item.id}`} className="rounded-xl border border-cream-300 bg-white p-6 shadow-soft sm:p-8">
      <AnnouncementDate item={item} className="text-base" />
      <h2 id={`mededeling-${item.id}`} className="mt-2 text-2xl font-semibold sm:text-3xl">
        {item.title}
      </h2>
      <AnnouncementText html={item.html} className="mt-4" />
      <AnnouncementAttachments item={item} />
    </article>
  )
}
