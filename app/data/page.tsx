import { ObservatoryShell } from '@/components/observatory-shell'
import { DataExplorer } from '@/components/data-explorer'
import { dossiers } from '@/lib/demo-data'
import { filterDossiers, parseFilters, publicDossier, type SearchParams } from '@/lib/observatory'

export default async function DataPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
 const filters = parseFilters(await searchParams)
 const items = filterDossiers(dossiers, filters)
 return <ObservatoryShell current="/data" filters={filters} count={items.length}><DataExplorer items={items.map(publicDossier)} filters={filters}/></ObservatoryShell>
}
