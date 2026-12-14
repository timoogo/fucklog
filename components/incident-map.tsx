'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import * as maplibregl from 'maplibre-gl'
import type { GeoJSONSource, Map as MapLibreMap } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Dossier } from '@/lib/demo-data'
import { filterUrl, parseBbox, publicCoordinates, type Filters } from '@/lib/observatory'
import { ViewHeading } from '@/components/observatory-views'

type FeatureCollection = { type: 'FeatureCollection'; features: { type: 'Feature'; properties: { slug: string }; geometry: { type: 'Point'; coordinates: [number, number] } }[] }
const point = publicCoordinates
function geojson(items: Dossier[]): FeatureCollection { return { type: 'FeatureCollection', features: items.flatMap(d => { const coordinates = point(d); return coordinates ? [{ type: 'Feature' as const, properties: { slug: d.slug }, geometry: { type: 'Point' as const, coordinates } }] : [] }) } }
export function IncidentMap({ allItems, visibleItems, filters }: { allItems: Dossier[]; visibleItems: Dossier[]; filters: Filters }) {
 const container = useRef<HTMLDivElement>(null); const mapRef = useRef<MapLibreMap | null>(null); const listRef = useRef<HTMLDivElement>(null); const router = useRouter(); const [ready, setReady] = useState(false); const [mapError, setMapError] = useState(false); const [selected, setSelected] = useState<string | null>(null)
 const unlocated = allItems.filter(d => !point(d));
 // Closing the preview removes its button: return focus to the matching list entry instead of losing it.
 const closePreview = () => { const slug = selected; setSelected(null); if (slug) listRef.current?.querySelector<HTMLButtonElement>(`button[data-slug="${CSS.escape(slug)}"]`)?.focus() }
 const selectedDossier = allItems.find(d => d.slug === selected)
 useEffect(() => {
  if (!container.current) return
  let map: MapLibreMap
  try {
   map = new maplibregl.Map({ container: container.current, center: [2.4, 46.6], zoom: 4.5, style: { version: 8, glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf', sources: { basemap: { type: 'raster', tiles: ['https://basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png'], tileSize: 256, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>' } }, layers: [{ id: 'basemap', type: 'raster', source: 'basemap' }] } })
  } catch {
   // MapLibre throws synchronously when WebGL is unavailable: this is the external system reporting its state.
   // eslint-disable-next-line react-hooks/set-state-in-effect
   setMapError(true)
   return
  }
  mapRef.current = map; map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
  const initial = parseBbox(new URLSearchParams(window.location.search).get('bbox') ?? '')
  if (initial) map.fitBounds([[initial[0], initial[1]],[initial[2], initial[3]]], { duration: 0, padding: 0 })
  const updateBounds = () => { if (window.location.pathname !== '/map') return; const b = map.getBounds(); const bbox = [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()].map(n => n.toFixed(4)).join(','); const params = new URLSearchParams(window.location.search); if (params.get('bbox') !== bbox) { params.set('bbox', bbox); router.replace(`/map?${params.toString()}`, { scroll: false }) } }
  map.on('load', () => {
   map.addSource('incidents', { type: 'geojson', data: geojson(allItems), cluster: true, clusterMaxZoom: 12, clusterRadius: 45 })
   map.addLayer({ id: 'clusters', type: 'circle', source: 'incidents', filter: ['has', 'point_count'], paint: { 'circle-color': '#161616', 'circle-radius': 20, 'circle-stroke-color': '#f1efe6', 'circle-stroke-width': 2 } })
   map.addLayer({ id: 'cluster-count', type: 'symbol', source: 'incidents', filter: ['has', 'point_count'], layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 13 }, paint: { 'text-color': '#f1efe6' } })
   map.addLayer({ id: 'incidents-point', type: 'circle', source: 'incidents', filter: ['!', ['has', 'point_count']], paint: { 'circle-color': '#cf231a', 'circle-radius': 9, 'circle-stroke-color': '#f1efe6', 'circle-stroke-width': 3 } })
   map.on('click', 'incidents-point', event => { const slug = event.features?.[0]?.properties?.slug; if (typeof slug === 'string') setSelected(slug) })
   map.on('click', 'clusters', async event => { const feature = event.features?.[0]; if (!feature || feature.geometry.type !== 'Point') return; const zoom = await (map.getSource('incidents') as GeoJSONSource).getClusterExpansionZoom(Number(feature.properties?.cluster_id)); map.easeTo({ center: feature.geometry.coordinates as [number, number], zoom }) })
   map.on('mouseenter', 'incidents-point', () => { map.getCanvas().style.cursor = 'pointer' }); map.on('mouseleave', 'incidents-point', () => { map.getCanvas().style.cursor = '' })
   setReady(true); map.on('moveend', updateBounds)
  })
  return () => { map.remove(); mapRef.current = null }
 // The map instance persists while URL filters change; its source is updated below.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 }, [router])
 useEffect(() => { if (ready) (mapRef.current?.getSource('incidents') as GeoJSONSource | undefined)?.setData(geojson(allItems)) }, [allItems, ready])
 return <><ViewHeading eyebrow="GÉOGRAPHIE / SIGNALEMENTS FICTIFS" title="La carte" description="Explorer les dossiers dans l’espace. Déplacez la carte pour filtrer la sélection visible." aside={<><strong>LOCALISATIONS APPROXIMATIVES</strong><p>Les points représentent une zone, jamais une adresse personnelle.</p></>}/><div className="map-layout"><aside className="map-sidebar"><div className="map-side-heading"><div><span>SÉLECTION DANS LA CARTE</span><h2>{visibleItems.length} dossier{visibleItems.length === 1 ? '' : 's'}</h2></div><Link href={filterUrl('/dossiers', filters)}>VOIR ↗</Link></div><p>La liste suit la zone visible. Les autres filtres restent actifs.</p><div className="map-list" ref={listRef}>{visibleItems.map(d => <button key={d.slug} data-slug={d.slug} type="button" onClick={() => { setSelected(d.slug); const coordinates = point(d); if (coordinates) mapRef.current?.flyTo({ center: coordinates, zoom: Math.max(6, mapRef.current.getZoom()) }) }} className={selected === d.slug ? 'selected' : ''}><span>{d.organisation} / {d.geography.city || 'LIEU NON RENSEIGNÉ'}</span><strong>{d.title}</strong><small>{d.status} · {d.date} ↗</small></button>)}{!visibleItems.length && <p>Aucun dossier dans cette zone.</p>}</div>{unlocated.length > 0 && <div className="map-unlocated"><strong>HORS CARTE / {unlocated.length}</strong><p>En ligne ou sans coordonnées : ces dossiers ne peuvent pas être placés.</p>{unlocated.map(d => <Link key={d.slug} href={`/dossiers/${d.slug}`}>{d.title} ↗</Link>)}</div>}</aside><div className="map-stage"><div ref={container} className="map-canvas" role="region" aria-label="Carte interactive des dossiers fictifs"/>{mapError && <div className="map-unavailable" role="status"><strong>Carte indisponible sur cet appareil.</strong><p>La carte nécessite WebGL. La liste des dossiers reste accessible.</p><Link href={filterUrl('/dossiers', filters, { bbox: '' })}>VOIR TOUS LES DOSSIERS ↗</Link></div>}<div className="map-legend"><span/> INCIDENT FICTIF · POSITION APPROXIMATIVE</div>{selectedDossier && <div className="map-preview"><button type="button" onClick={closePreview} aria-label="Fermer l’aperçu">×</button><span>{selectedDossier.organisation} / {selectedDossier.geography.city || 'LIEU NON RENSEIGNÉ'}</span><strong>{selectedDossier.title}</strong><p>{selectedDossier.status} · {selectedDossier.date}</p><Link href={`/dossiers/${selectedDossier.slug}`}>LIRE LE DOSSIER ↗</Link></div>}</div></div><p className="map-footnote">Fond de carte © OpenStreetMap et contributeurs, © CARTO. Les positions sont arrondies et ne désignent aucune adresse. Les dossiers en ligne ou sans coordonnées sont listés séparément.</p></>
}
