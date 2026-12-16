import type { ReactNode } from 'react'
import { control, errorText, field, fieldLabel, hint as hintText, requirement } from './styles'

export type FieldControlProps = { id: string; className: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean; required?: boolean }

/**
 * Libellé, aide et erreur d'un champ, reliés au contrôle par `id`, `aria-describedby` et `aria-invalid`.
 * Le contrôle est rendu par `children`, qui reçoit ces attributs et sa classe.
 */
export function Field({ id, label, hint, error, required = false, optional = false, children }: { id: string; label: ReactNode; hint?: ReactNode; error?: string; required?: boolean; optional?: boolean; children: (props: FieldControlProps) => ReactNode }) {
  const describedBy = [hint ? `${id}-aide` : '', error ? `${id}-erreur` : ''].filter(Boolean).join(' ') || undefined
  return <div className={field}>
    <label htmlFor={id} className={fieldLabel}>{label}{required && <span className={requirement}> (obligatoire)</span>}{optional && <span className={requirement}> (facultatif)</span>}</label>
    {hint && <p id={`${id}-aide`} className={hintText}>{hint}</p>}
    {children({ id, className: control, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, required: required || undefined })}
    {error && <p id={`${id}-erreur`} className={errorText}>{error}</p>}
  </div>
}

export const fieldId = (field: string) => `decl-${field.replace(/_/g, '-')}`
