import 'server-only'
import db from './db'
import { formatDate, type Dossier } from '@/lib/demo-data'
export type RecordRow = {id:number; owner_id:number; title:string; description:string; organisation:string; category:string; incident_date:string; city:string; latitude:number|null; longitude:number|null; status:string; published_at:string|null; created_at:string}
export const slug = (s:string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
export function publicDossiers(): Dossier[] {
 const rows=db.prepare("SELECT id,title,description,organisation,category,incident_date,city,latitude,longitude,published_at FROM dossiers WHERE status='published' ORDER BY published_at DESC").all() as unknown as RecordRow[]
 return rows.map(d=>{const date=(d.published_at ?? '').slice(0,10); const name=d.organisation; return {slug:`${d.id}-${slug(d.title)}`,organisation:name,initials:name.slice(0,2).toUpperCase(),organisationSlug:slug(name),category:d.category,title:d.title,excerpt:d.description.slice(0,200),publicationDate:date,incidentDate:d.incident_date || null,firstResponseDate:null,resolutionDate:null,geography:{country:'France',region:null,city:d.city || null,postalCode:null,latitude:d.latitude,longitude:d.longitude,precision:d.city?'city':'unknown',type:d.city?'physical':'unknown'},evidence:'unknown',statusHistory:[],status:'Publié',supports:0,fucks:0,narrative:[d.description],date:formatDate(date),location:d.city || 'Lieu non renseigné'}})
}
