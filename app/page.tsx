import { ObservatoryShell } from '@/components/observatory-shell'
import { ObservatoryLanding } from '@/components/observatory-views'
import { dossiers } from '@/lib/demo-data'
import { filterDossiers, parseFilters, type SearchParams } from '@/lib/observatory'

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
 const filters = parseFilters(await searchParams)
 const items = filterDossiers(dossiers, filters)
 return <ObservatoryShell current="/" filters={filters} count={items.length}><ObservatoryLanding items={items} filters={filters}/></ObservatoryShell>
}
