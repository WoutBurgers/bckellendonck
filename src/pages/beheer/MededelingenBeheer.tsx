import { Suspense, lazy, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router'
import { CircleCheck, ExternalLink, FileText, ImageIcon, Paperclip, Pencil, Plus, Trash2, X } from 'lucide-react'
import { AnnouncementAttachments, AnnouncementDate, AnnouncementText } from '../../components/AnnouncementArticle'
import { Field, describedBy, inputClasses } from '../../components/forms'
import { Button, ButtonLink, Container, Notice, Spinner, buttonClasses } from '../../components/ui'
import type { Announcement, AnnouncementFile } from '../../hooks/useMededelingen'
import { ApiError, apiUrl } from '../../lib/api'
import { formatSize } from '../../lib/format'
import { BackLink, FilePicker, PageTitle } from './parts'
import { useBeheer } from './useBeheer'

// The editor is fairly large; it is only downloaded when someone actually writes an announcement.
const RichTextEditor = lazy(() => import('./RichTextEditor'))

interface ListResponse {
  items: Announcement[]
  maxAttachments: number
  maxTitle: number
}

const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,.jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.txt,.rtf'
const IMAGE_FILE = /\.(jpe?g|png|gif|webp)$/i

function useAnnouncements() {
  const { call } = useBeheer()
  const [data, setData] = useState<ListResponse | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    call<ListResponse>('/api/admin/mededelingen')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'De mededelingen konden niet worden geladen.'))
  }, [call])
  return { data, setData, error, setError }
}

// ---------------------------------------------------------------------------
// Overview

export default function MededelingenBeheer() {
  const { call, refresh } = useBeheer()
  const { data, setData, error, setError } = useAnnouncements()
  const location = useLocation()
  const navigate = useNavigate()
  const [message] = useState(() => (location.state as { message?: string } | null)?.message ?? '')

  // Clear the "saved" message from the history entry so it does not return after a reload.
  useEffect(() => {
    if (location.state) navigate('.', { replace: true, state: null })
  }, [location.state, navigate])

  async function remove(item: Announcement) {
    if (!window.confirm(`Weet u zeker dat u de mededeling “${item.title}” wilt verwijderen? Dit kan niet ongedaan worden gemaakt.`)) return
    try {
      await call(`/api/admin/mededelingen/${item.id}`, { method: 'DELETE' })
      setData((d) => (d ? { ...d, items: d.items.filter((i) => i.id !== item.id) } : d))
      void refresh()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verwijderen is niet gelukt.')
    }
  }

  return (
    <Container narrow className="py-8 sm:py-12">
      <BackLink />
      <PageTitle
        title="Mededelingen"
        intro={
          <>
            Deze berichten staan op de pagina{' '}
            <a href="/mededelingen" target="_blank" rel="noopener" className="link">
              Mededelingen
            </a>{' '}
            van de website. De nieuwste staat bovenaan.
          </>
        }
      />

      <ButtonLink to="/beheer/mededelingen/nieuw" size="lg" className="w-full sm:w-auto">
        <Plus aria-hidden="true" className="size-5" />
        Nieuwe mededeling schrijven
      </ButtonLink>

      <div className="mt-8 space-y-4">
        {message && (
          <Notice tone="success" role="status" icon={<CircleCheck aria-hidden="true" className="size-5" />}>
            {message}
          </Notice>
        )}
        {error && (
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        )}
        {!data && !error && <Spinner />}
        {data && data.items.length === 0 && (
          <p className="rounded-xl border border-dashed border-cream-300 p-8 text-center text-lg text-muted">Er staan nog geen mededelingen op de website.</p>
        )}
        {data && data.items.length > 0 && (
          <ul className="space-y-4">
            {data.items.map((item) => (
              <li key={item.id} className="rounded-xl border border-cream-300 bg-white p-5 shadow-soft sm:p-6">
                <AnnouncementDate item={item} className="text-base" />
                <h2 className="mt-1 text-2xl font-semibold">{item.title}</h2>
                {item.html && (
                  <div className="relative mt-3 max-h-40 overflow-hidden">
                    <AnnouncementText html={item.html} />
                    <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-white" />
                  </div>
                )}
                {item.attachments.length > 0 && (
                  <p className="mt-3 flex items-center gap-2 text-muted">
                    <Paperclip aria-hidden="true" className="size-4" />
                    {item.attachments.length === 1 ? '1 bijlage' : `${item.attachments.length} bijlagen`}:{' '}
                    {item.attachments.map((a) => a.name).join(', ')}
                  </p>
                )}
                <div className="mt-5 flex flex-wrap gap-2">
                  <ButtonLink to={`/beheer/mededelingen/${item.id}`} className="min-h-11 px-4">
                    <Pencil aria-hidden="true" className="size-4" />
                    Bewerken<span className="sr-only">: {item.title}</span>
                  </ButtonLink>
                  <Button variant="danger" className="min-h-11 px-4" onClick={() => remove(item)}>
                    <Trash2 aria-hidden="true" className="size-4" />
                    Verwijderen<span className="sr-only">: {item.title}</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Container>
  )
}

// ---------------------------------------------------------------------------
// Write / edit

interface NewAttachment {
  key: string
  file: File
  preview?: string
}

export function MededelingEditor() {
  const { id } = useParams()
  const isNew = !id
  const { call, overview, refresh } = useBeheer()
  const { data, error: loadError } = useAnnouncements()
  const existing = isNew ? null : data?.items.find((i) => i.id === id)

  if (loadError) {
    return (
      <Container narrow className="py-8 sm:py-12">
        <BackToList />
        <Notice tone="error" role="alert" className="mt-6">
          {loadError}
        </Notice>
      </Container>
    )
  }
  if (!data) {
    return (
      <Container narrow className="py-8 sm:py-12">
        <Spinner />
      </Container>
    )
  }
  if (!isNew && !existing) {
    return (
      <Container narrow className="py-8 sm:py-12">
        <BackToList />
        <Notice tone="warning" className="mt-6">
          Deze mededeling bestaat niet (meer). Misschien is hij al verwijderd.
        </Notice>
      </Container>
    )
  }
  return <EditorForm key={id ?? 'nieuw'} existing={existing ?? null} limits={data} maxMb={overview.limits.maxUploadMb} call={call} refresh={refresh} />
}

function BackToList() {
  return (
    <Link to="/beheer/mededelingen" className="link inline-flex min-h-11 items-center gap-2 text-lg">
      ← Terug naar de mededelingen
    </Link>
  )
}

interface EditorFormProps {
  existing: Announcement | null
  limits: ListResponse
  maxMb: number
  call: ReturnType<typeof useBeheer>['call']
  refresh: () => Promise<void>
}

function EditorForm({ existing, limits, maxMb, call, refresh }: EditorFormProps) {
  const navigate = useNavigate()
  const [title, setTitle] = useState(existing?.title ?? '')
  const [html, setHtml] = useState(existing?.html ?? '')
  const [kept, setKept] = useState<AnnouncementFile[]>(existing?.attachments ?? [])
  const [added, setAdded] = useState<NewAttachment[]>([])
  const [errors, setErrors] = useState<{ title?: string; text?: string; files?: string; form?: string }>({})
  const [saving, setSaving] = useState(false)
  const saved = useRef(false)

  const dirty =
    title !== (existing?.title ?? '') ||
    html !== (existing?.html ?? '') ||
    added.length > 0 ||
    kept.length !== (existing?.attachments.length ?? 0)

  // Warn before leaving with unsaved changes (inside the site and when closing the tab).
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && !saved.current && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm('U heeft wijzigingen die nog niet zijn opgeslagen. Wilt u de pagina verlaten zonder op te slaan?')) blocker.proceed()
    else blocker.reset()
  }, [blocker])
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  // Free the photo previews when leaving the page.
  const addedRef = useRef(added)
  addedRef.current = added
  useEffect(() => () => addedRef.current.forEach((a) => a.preview && URL.revokeObjectURL(a.preview)), [])

  const total = kept.length + added.length

  function addFile(file: File) {
    setErrors((e) => ({ ...e, files: undefined }))
    if (file.size > maxMb * 1024 * 1024) {
      setErrors((e) => ({ ...e, files: `“${file.name}” is te groot. Het maximum is ${maxMb} MB per bestand.` }))
      return
    }
    setAdded((list) => {
      if (kept.length + list.length >= limits.maxAttachments) {
        setErrors((e) => ({ ...e, files: `U kunt maximaal ${limits.maxAttachments} foto's of bestanden toevoegen.` }))
        return list
      }
      const preview = IMAGE_FILE.test(file.name) ? URL.createObjectURL(file) : undefined
      return [...list, { key: `${file.name}-${file.size}-${Math.random()}`, file, preview }]
    })
  }

  function removeAdded(item: NewAttachment) {
    if (item.preview) URL.revokeObjectURL(item.preview)
    setAdded((list) => list.filter((a) => a.key !== item.key))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const next: typeof errors = {}
    if (!title.trim()) next.title = 'Vul een titel in.'
    if (!html && total === 0) next.text = 'Schrijf een tekst of voeg hieronder een foto of bestand toe.'
    setErrors(next)
    if (next.title || next.text) {
      document.getElementById(next.title ? 'mededeling-titel' : 'mededeling-tekst')?.focus()
      return
    }

    const form = new FormData()
    form.append('titel', title)
    form.append('inhoud', html)
    if (existing) form.append('behouden', JSON.stringify(kept.map((k) => k.id)))
    for (const a of added) form.append('bestanden', a.file, a.file.name)

    setSaving(true)
    try {
      if (existing) await call(`/api/admin/mededelingen/${existing.id}`, { method: 'PUT', form })
      else await call('/api/admin/mededelingen', { method: 'POST', form })
      saved.current = true
      void refresh()
      navigate('/beheer/mededelingen', {
        state: { message: existing ? 'De wijzigingen zijn opgeslagen en staan op de website.' : 'De mededeling staat nu op de website.' },
      })
    } catch (err) {
      setErrors({ form: err instanceof ApiError ? err.message : 'Opslaan is niet gelukt. Probeer het opnieuw.' })
      setSaving(false)
    }
  }

  return (
    <Container narrow className="py-8 sm:py-12">
      <BackToList />
      <PageTitle
        title={existing ? 'Mededeling bewerken' : 'Nieuwe mededeling'}
        intro="Vul een titel en een tekst in. Met de knoppen boven het tekstvak kunt u tekst dikgedrukt, groter of gekleurd maken: selecteer eerst de tekst en klik dan op een knop."
      />

      <form onSubmit={submit} noValidate className="space-y-8">
        <Field id="mededeling-titel" label="Titel" required error={errors.title}>
          <input
            id="mededeling-titel"
            type="text"
            value={title}
            maxLength={limits.maxTitle}
            onChange={(e) => setTitle(e.target.value)}
            aria-invalid={Boolean(errors.title)}
            aria-describedby={describedBy('mededeling-titel', { error: Boolean(errors.title) })}
            className={inputClasses(Boolean(errors.title), 'text-xl font-semibold')}
            placeholder="Bijvoorbeeld: Kerstdrive op 17 december"
          />
        </Field>

        <div>
          <p id="mededeling-tekst-label" className="block text-lg font-semibold text-navy-900">
            Tekst
          </p>
          <div className="mt-2">
            <Suspense fallback={<Spinner label="Tekstvak wordt geladen…" className="rounded-lg border border-navy-200 bg-white p-6" />}>
              <RichTextEditor
                id="mededeling-tekst"
                initialHtml={existing?.html ?? ''}
                onChange={setHtml}
                invalid={Boolean(errors.text)}
                describedBy={errors.text ? 'mededeling-tekst-fout' : undefined}
              />
            </Suspense>
          </div>
          {errors.text && (
            <p id="mededeling-tekst-fout" className="mt-2 font-semibold text-card-700">
              {errors.text}
            </p>
          )}
        </div>

        <section aria-labelledby="bijlagen-titel">
          <h2 id="bijlagen-titel" className="font-sans text-lg font-semibold text-navy-900">
            Foto's en bestanden <span className="font-normal text-muted">(niet verplicht)</span>
          </h2>
          <p className="mt-1 text-muted">
            Deze worden onder de tekst getoond. Foto's verschijnen groot in beeld; andere bestanden (zoals een PDF of Word-bestand) kunnen bezoekers
            downloaden. Maximaal {limits.maxAttachments} stuks, elk tot {maxMb} MB.
          </p>

          {(kept.length > 0 || added.length > 0) && (
            <ul className="mt-4 space-y-3">
              {kept.map((f) => (
                <AttachmentRow
                  key={f.id}
                  name={f.name}
                  size={f.size}
                  preview={f.kind === 'image' ? apiUrl(f.url) : undefined}
                  onRemove={() => setKept((list) => list.filter((k) => k.id !== f.id))}
                />
              ))}
              {added.map((a) => (
                <AttachmentRow key={a.key} name={a.file.name} size={a.file.size} preview={a.preview} isNew onRemove={() => removeAdded(a)} />
              ))}
            </ul>
          )}

          {errors.files && (
            <Notice tone="error" role="alert" className="mt-4">
              {errors.files}
            </Notice>
          )}

          {total < limits.maxAttachments && (
            <div className="mt-4">
              <FilePicker
                accept={ACCEPT}
                multiple
                onFile={addFile}
                disabled={saving}
                label={total === 0 ? 'Foto of bestand toevoegen' : 'Nog een foto of bestand toevoegen'}
                hint="Klik hier om te kiezen, of sleep bestanden naar dit vak."
              />
            </div>
          )}
        </section>

        {errors.form && (
          <Notice tone="error" role="alert">
            {errors.form}
          </Notice>
        )}

        <div className="flex flex-col-reverse gap-3 border-t border-cream-300 pt-6 sm:flex-row sm:items-center">
          <Link to="/beheer/mededelingen" className={buttonClasses('secondary', 'sm:w-auto', 'lg')}>
            Annuleren
          </Link>
          <Button type="submit" size="lg" loading={saving} className="sm:ml-auto">
            {saving ? 'Bezig met opslaan…' : existing ? 'Wijzigingen opslaan' : 'Mededeling plaatsen'}
          </Button>
        </div>
      </form>

      {(title.trim() || html || total > 0) && (
        <section aria-labelledby="voorbeeld-titel" className="mt-12">
          <h2 id="voorbeeld-titel" className="flex items-center gap-2 font-sans text-lg font-semibold text-navy-900">
            <ExternalLink aria-hidden="true" className="size-5" />
            Zo ziet het eruit op de website
          </h2>
          <p className="text-muted">Nieuwe foto's ziet u hier pas na het opslaan.</p>
          <article className="mt-3 rounded-xl border border-cream-300 bg-white p-6 shadow-soft sm:p-8">
            <h3 className="text-2xl font-semibold sm:text-3xl">{title.trim() || 'Titel'}</h3>
            <AnnouncementText html={html} className="mt-4" />
            <AnnouncementAttachments item={{ id: 'voorbeeld', title, html, createdAt: '', updatedAt: null, attachments: kept }} />
          </article>
        </section>
      )}
    </Container>
  )
}

function AttachmentRow({ name, size, preview, isNew, onRemove }: { name: string; size: number; preview?: string; isNew?: boolean; onRemove: () => void }) {
  return (
    <li className="flex items-center gap-4 rounded-lg border border-cream-300 bg-white p-3">
      {preview ? (
        <img src={preview} alt="" className="size-16 shrink-0 rounded-md border border-cream-300 object-cover" />
      ) : (
        <span className="flex size-16 shrink-0 items-center justify-center rounded-md bg-cream-100 text-navy-700">
          {IMAGE_FILE.test(name) ? <ImageIcon aria-hidden="true" className="size-6" /> : <FileText aria-hidden="true" className="size-6" />}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold break-words text-navy-900">{name}</span>
        <span className="text-sm text-muted">
          {formatSize(size)}
          {isNew && ' · wordt toegevoegd bij opslaan'}
        </span>
      </span>
      <Button variant="danger" className="min-h-11 shrink-0 px-3" onClick={onRemove}>
        <X aria-hidden="true" className="size-4" />
        <span className="max-sm:sr-only">Weghalen</span>
        <span className="sr-only">: {name}</span>
      </Button>
    </li>
  )
}
