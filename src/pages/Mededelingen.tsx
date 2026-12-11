import { Megaphone, RefreshCw } from 'lucide-react'
import { AnnouncementArticle } from '../components/AnnouncementArticle'
import { PageHeader } from '../components/PageHeader'
import { Button, Container } from '../components/ui'
import { usePageMeta } from '../hooks/usePageMeta'
import { useMededelingen } from '../hooks/useMededelingen'

export default function Mededelingen() {
  usePageMeta('Mededelingen', 'Het laatste nieuws en de mededelingen van bridgeclub BC Kellendonck in Kerk-Avezaath.')
  const state = useMededelingen()

  return (
    <>
      <PageHeader title="Mededelingen" suit="diamond" narrow intro="Nieuws en mededelingen van de club. De nieuwste staat bovenaan." />

      <Container narrow className="py-10 sm:py-14">
        {state.status === 'loading' && (
          <div aria-hidden="true" className="space-y-6">
            {[0, 1].map((i) => (
              <div key={i} className="rounded-xl border border-cream-300 bg-white p-8 shadow-soft">
                <div className="h-4 w-32 animate-pulse rounded bg-cream-200" />
                <div className="mt-4 h-7 w-2/3 animate-pulse rounded bg-cream-200" />
                <div className="mt-5 h-4 w-full animate-pulse rounded bg-cream-200" />
                <div className="mt-3 h-4 w-5/6 animate-pulse rounded bg-cream-200" />
              </div>
            ))}
          </div>
        )}
        {state.status === 'loading' && <p className="sr-only" role="status">Bezig met laden…</p>}

        {state.status === 'error' && (
          <div className="rounded-xl border border-cream-300 bg-white p-8 text-center shadow-soft">
            <p className="text-lg">De mededelingen konden nu niet worden geladen.</p>
            <Button variant="secondary" className="mt-5" onClick={state.retry}>
              <RefreshCw aria-hidden="true" className="size-4" />
              Opnieuw proberen
            </Button>
          </div>
        )}

        {state.status === 'ready' && state.items.length === 0 && (
          <div className="rounded-xl border border-dashed border-cream-300 bg-white/60 p-10 text-center">
            <Megaphone aria-hidden="true" className="mx-auto size-10 text-navy-300" />
            <p className="mt-4 text-xl font-semibold text-navy-900">Er zijn op dit moment geen mededelingen.</p>
            <p className="mt-2 text-muted">Kijk later nog eens terug.</p>
          </div>
        )}

        {state.status === 'ready' && state.items.length > 0 && (
          <ol className="space-y-6" aria-label="Mededelingen, nieuwste eerst">
            {state.items.map((item) => (
              <li key={item.id}>
                <AnnouncementArticle item={item} />
              </li>
            ))}
          </ol>
        )}
      </Container>
    </>
  )
}
