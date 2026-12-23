'use client'
import { locationTypeLabels, type LocationType } from '@/lib/dossiers'
import type { DeclarationDraft, FieldErrors } from '@/lib/declaration'
import { Field, fieldId } from './field'
import { choiceInput, errorText, fieldset, fields, hint, legend, requirement, row, subfields } from './styles'
import { cn } from '@/lib/utils'

type Props = { draft: DeclarationDraft; update: (patch: Partial<DeclarationDraft>) => void; errors: FieldErrors; categories: string[]; consequences: string[] }
const locationHints: Record<LocationType, string> = {
  physical: 'Un lieu physique (agence, gare, guichet…) : il pourra apparaître sur la carte, à l’échelle de la ville.',
  digital: 'Un site, une application ou un service en ligne : il n’a pas de position sur la carte.',
  other: 'Ni l’un ni l’autre (courrier, téléphone…) ou sans objet : aucune position n’est créée.',
}

/** Étape 2 : catégorie, conséquences, date et heure, localisation typée. Les listes viennent des référentiels administrables. */
export function IncidentStep({ draft, update, errors, categories, consequences }: Props) {
  // Keep values chosen earlier even if the administration has since removed them from the lists.
  const categoryOptions = draft.category && !categories.includes(draft.category) ? [draft.category, ...categories] : categories
  const consequenceOptions = [...consequences, ...draft.consequences.filter(c => !consequences.includes(c))]
  const toggle = (name: string, checked: boolean) => update({ consequences: checked ? [...draft.consequences, name] : draft.consequences.filter(c => c !== name) })
  const type = draft.location_type as LocationType | ''

  return <div className={fields}>
    <Field id={fieldId('category')} label="Catégorie principale" required error={errors.category}>
      {props => <select {...props} value={draft.category} onChange={e => update({ category: e.target.value })}><option value="">Choisir une catégorie</option>{categoryOptions.map(c => <option key={c}>{c}</option>)}</select>}
    </Field>

    <fieldset className={fieldset}>
      <legend className={legend}>Conséquences <span className={requirement}>(facultatif, plusieurs choix possibles)</span></legend>
      {consequenceOptions.length === 0 ? <p className={hint}>Aucune conséquence proposée pour le moment.</p> : <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-x-4 gap-y-2">{consequenceOptions.map((name, index) =>
        <label key={name} className="flex items-center gap-2"><input type="checkbox" className={choiceInput} id={index === 0 ? fieldId('consequences') : undefined} checked={draft.consequences.includes(name)} onChange={e => toggle(name, e.target.checked)}/> {name}</label>)}</div>}
    </fieldset>

    <div className={row}>
      <Field id={fieldId('incident_date')} label="Date de l’incident" required error={errors.incident_date}>
        {props => <input {...props} type="date" value={draft.incident_date} max={new Date().toISOString().slice(0, 10)} onChange={e => update({ incident_date: e.target.value })}/>}
      </Field>
      <Field id={fieldId('incident_time')} label="Heure" optional hint="Seulement si vous la connaissez. Elle reste privée." error={errors.incident_time}>
        {props => <input {...props} type="time" value={draft.incident_time} onChange={e => update({ incident_time: e.target.value })}/>}
      </Field>
    </div>

    <fieldset className={cn(fieldset, errors.location_type && 'border-primary')} aria-describedby={errors.location_type ? `${fieldId('location_type')}-erreur` : undefined}>
      <legend className={legend}>Où l’incident a-t-il eu lieu ? <span className={requirement}>(obligatoire)</span></legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-[.6rem]">{(Object.keys(locationTypeLabels) as LocationType[]).map((value, index) =>
        <div key={value} className={cn('flex items-start gap-[.6rem] border-2 border-muted p-3 has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-primary', type === value && 'border-foreground shadow-[inset_0_0_0_1px_var(--color-foreground)]')}>
          <input type="radio" className={choiceInput} name="location_type" id={index === 0 ? fieldId('location_type') : `decl-location-${value}`} value={value} checked={type === value} onChange={() => update({ location_type: value })} aria-describedby={`decl-location-${value}-aide`}/>
          <span className="grid gap-[.2rem]"><label className="cursor-pointer font-extrabold" htmlFor={index === 0 ? fieldId('location_type') : `decl-location-${value}`}>{locationTypeLabels[value]}</label><small className="text-[.85rem] text-muted-foreground" id={`decl-location-${value}-aide`}>{locationHints[value]}</small></span>
        </div>)}</div>
      {errors.location_type && <p id={`${fieldId('location_type')}-erreur`} className={errorText}>{errors.location_type}</p>}
    </fieldset>

    {type === 'physical' && <div className={cn(fields, subfields)}>
      <Field id={fieldId('location_name')} label="Nom du lieu" optional hint="Par exemple : agence du centre-ville, gare, guichet." error={errors.location_name}>
        {props => <input {...props} value={draft.location_name} maxLength={200} onChange={e => update({ location_name: e.target.value })}/>}
      </Field>
      <Field id={fieldId('location_address')} label="Adresse" optional hint="Adresse du lieu concerné, jamais la vôtre. Elle reste privée." error={errors.location_address}>
        {props => <input {...props} value={draft.location_address} maxLength={300} autoComplete="off" onChange={e => update({ location_address: e.target.value })}/>}
      </Field>
      <Field id={fieldId('city')} label="Ville" required hint="Publiée avec le dossier, et utilisée pour la carte." error={errors.city}>
        {props => <input {...props} value={draft.city} maxLength={120} onChange={e => update({ city: e.target.value })}/>}
      </Field>
      <fieldset className={fieldset}>
        <legend className={legend}>Coordonnées <span className={requirement}>(facultatif)</span></legend>
        <p id={`${fieldId('latitude')}-aide`} className={hint}>Approximatives, celles de la ville suffisent (48.86 et 2.35 pour Paris). Elles sont arrondies à environ 10 km à la publication.</p>
        <div className={row}>
          <Field id={fieldId('latitude')} label="Latitude" error={errors.latitude}>
            {props => <input {...props} aria-describedby={[`${fieldId('latitude')}-aide`, props['aria-describedby']].filter(Boolean).join(' ')} inputMode="decimal" value={draft.latitude} onChange={e => update({ latitude: e.target.value })}/>}
          </Field>
          <Field id={fieldId('longitude')} label="Longitude" error={errors.longitude}>
            {props => <input {...props} aria-describedby={[`${fieldId('latitude')}-aide`, props['aria-describedby']].filter(Boolean).join(' ')} inputMode="decimal" value={draft.longitude} onChange={e => update({ longitude: e.target.value })}/>}
          </Field>
        </div>
      </fieldset>
    </div>}

    {type === 'digital' && <div className={cn(fields, subfields)}>
      <Field id={fieldId('location_name')} label="Nom du site, de l’application ou du service" required error={errors.location_name}>
        {props => <input {...props} value={draft.location_name} maxLength={200} onChange={e => update({ location_name: e.target.value })}/>}
      </Field>
      <Field id={fieldId('location_url')} label="Adresse web" optional hint="Commençant par https://. Elle reste privée." error={errors.location_url}>
        {props => <input {...props} type="url" value={draft.location_url} maxLength={500} placeholder="https://" onChange={e => update({ location_url: e.target.value })}/>}
      </Field>
    </div>}

    {type === 'other' && <div className={cn(fields, subfields)}>
      <Field id={fieldId('location_note')} label="Précision" optional hint="Par exemple : par téléphone, par courrier. Elle reste privée." error={errors.location_note}>
        {props => <input {...props} value={draft.location_note} maxLength={500} onChange={e => update({ location_note: e.target.value })}/>}
      </Field>
    </div>}
  </div>
}
