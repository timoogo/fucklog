import type { ReactNode } from 'react'

export type FieldControlProps = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean; required?: boolean }

/**
 * Libellé, aide et erreur d'un champ, reliés au contrôle par `id`, `aria-describedby` et `aria-invalid`.
 * Le contrôle est rendu par `children`, qui reçoit ces attributs.
 */
export function Field({ id, label, hint, error, required = false, optional = false, children }: { id: string; label: ReactNode; hint?: ReactNode; error?: string; required?: boolean; optional?: boolean; children: (props: FieldControlProps) => ReactNode }) {
  const describedBy = [hint ? `${id}-aide` : '', error ? `${id}-erreur` : ''].filter(Boolean).join(' ') || undefined
  return <div className={error ? 'decl-field decl-field-invalid' : 'decl-field'}>
    <label htmlFor={id}>{label}{required && <span className="decl-required"> (obligatoire)</span>}{optional && <span className="decl-optional"> (facultatif)</span>}</label>
    {hint && <p id={`${id}-aide`} className="decl-hint">{hint}</p>}
    {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, required: required || undefined })}
    {error && <p id={`${id}-erreur`} className="decl-error">{error}</p>}
  </div>
}

export const fieldId = (field: string) => `decl-${field.replace(/_/g, '-')}`
