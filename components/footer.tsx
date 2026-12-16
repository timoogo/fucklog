import Link from 'next/link'
import { WordRepeat } from '@/components/word-repeat'

const mono = 'font-mono text-sm font-extrabold'
/** Sur le fond rouge, le contour de focus rouge par défaut serait invisible : il passe en couleur papier. */
const link = 'focus-visible:outline-background'

/**
 * Pied de page commun, rendu une seule fois par le layout racine : présent sur toutes les pages, publiques,
 * authentifiées et d'administration. Il reste sous le contenu (aucune position fixe) ; le layout le pousse en bas
 * de l'écran quand la page est courte.
 */
export function Footer() {
  return <footer className="bg-primary text-primary-foreground">
    <div className="border-b-2 border-background py-3 sm:py-5">
      <WordRepeat speed={80} className="text-[length:clamp(4.5rem,15vw,12rem)] text-foreground"/>
      <WordRepeat speed={80} direction="right" variant="outline" className="text-[length:clamp(4.5rem,15vw,12rem)]"/>
    </div>
    <div className="px-[5%] pt-11 pb-6">
      <div className="mx-auto flex max-w-[1600px] flex-col items-start justify-between gap-8 pb-12 sm:flex-row">
        <div>
          <Link href="/" className={`text-[50px] leading-none font-[1000] tracking-[-.08em] ${link}`}>FUCKLOG<span className="text-foreground">.</span></Link>
          <p className={`mt-3.5 ${mono}`}>ON AURAIT PRÉFÉRÉ NE PAS AVOIR À EXISTER.</p>
          <p className={`mt-1.5 ${mono}`}>Observatoire citoyen indépendant.</p>
        </div>
        <a href="#top" className={`${mono} underline underline-offset-4 ${link}`}>REMONTER ↑</a>
      </div>
      <div className={`mx-auto flex max-w-[1600px] flex-col justify-between gap-x-8 gap-y-2 border-t-2 border-background pt-5 leading-normal ${mono} sm:flex-row sm:flex-wrap`}>
        <span>© FUCKLOG — OBSERVATOIRE CITOYEN INDÉPENDANT</span>
        <span>UN TÉMOIGNAGE N’EST PAS UN FAIT VÉRIFIÉ.</span>
        <span>TOUT EST FICTIF DANS CETTE DÉMONSTRATION.</span>
      </div>
    </div>
  </footer>
}
