import { button, heading, hint } from '@/components/ui/account-styles'
import { Banner } from '@/components/ui/banner'

/** Last, optional step of a constituted dossier: sending it to moderation. `missing` lists what it still lacks, `error` why it was not sent. */
export function SubmissionSection({ missing, pending, error, onSubmit }: { missing: string[]; pending: boolean; error: string; onSubmit: () => void }) {
  return <section aria-labelledby="soumission"><h2 className={heading} id="soumission">SOUMISSION</h2>
    <p className={hint}>Facultatif : votre dossier reste privé tant que vous ne le soumettez pas. La modération le relira avant toute publication.</p>
    {missing.length > 0 ? <p>Pour soumettre, complétez : {missing.join(', ')}.</p> : <p>Le dossier est complet. Une fois soumis, il n’est plus modifiable pendant l’examen.</p>}
    {error && <Banner tone="error" live title="Le dossier n’a pas été soumis.">{error}</Banner>}
    {/* aria-disabled rather than disabled: a disabled button would lose the focus. */}
    <button type="button" className={button} aria-disabled={pending || undefined} onClick={() => { if (!pending) onSubmit() }}>{pending ? 'SOUMISSION…' : 'SOUMETTRE À LA MODÉRATION'}</button></section>
}
