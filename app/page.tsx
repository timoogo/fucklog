import { ObservatoryShell } from '@/components/observatory-shell'
import { ObservatoryLanding } from '@/components/observatory-views'
import { publicDossiers } from '@/lib/server/data'
export const dynamic = 'force-dynamic'
import { filterDossiers, parseFilters, type SearchParams } from '@/lib/observatory'

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
 const dossiers = publicDossiers()
 const filters = parseFilters(await searchParams)
 const items = filterDossiers(dossiers, filters)
 return <ObservatoryShell allDossiers={dossiers} current="/" filters={filters} count={items.length}><ObservatoryLanding items={items} filters={filters}/></ObservatoryShell>
}
