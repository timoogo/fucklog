import { ObservatoryShell } from '@/components/observatory-shell'
import { IncidentMap } from '@/components/incident-map'
import { dossiers } from '@/lib/demo-data'
import { filterDossiers, parseFilters, publicDossier, type SearchParams } from '@/lib/observatory'

export default async function MapPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
 const filters = parseFilters(await searchParams)
 const items = filterDossiers(dossiers, filters)
 const allItems = filterDossiers(dossiers, filters, true)
 return <ObservatoryShell current="/map" filters={filters} count={items.length}><IncidentMap allItems={allItems.map(publicDossier)} visibleItems={items.map(publicDossier)} filters={filters}/></ObservatoryShell>
}
