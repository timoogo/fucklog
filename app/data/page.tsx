import { ObservatoryShell } from '@/components/observatory-shell'
import { DataExplorer } from '@/components/data-explorer'
import { publicDossiers } from '@/lib/server/data'
export const dynamic = 'force-dynamic'
import { filterDossiers, parseFilters, publicDossier, type SearchParams } from '@/lib/observatory'

export default async function DataPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
 const dossiers = publicDossiers()
 const filters = parseFilters(await searchParams)
 const items = filterDossiers(dossiers, filters)
 return <ObservatoryShell allDossiers={dossiers} current="/data" filters={filters} count={items.length}><DataExplorer items={items.map(publicDossier)} filters={filters}/></ObservatoryShell>
}
