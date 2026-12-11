import { ObservatoryShell } from '@/components/observatory-shell'
import { DossiersView } from '@/components/observatory-views'
import { dossiers } from '@/lib/demo-data'
import { filterDossiers, parseFilters, type SearchParams } from '@/lib/observatory'

export default async function DossiersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
 const filters = parseFilters(await searchParams)
 const items = filterDossiers(dossiers, filters)
 return <ObservatoryShell current="/dossiers" filters={filters} count={items.length}><DossiersView items={items} filters={filters}/></ObservatoryShell>
}
