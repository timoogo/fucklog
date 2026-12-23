import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

export type WordRepeatProps = {
  /** Texte répété. */
  word?: string
  /** Nombre de lignes. */
  rows?: number
  /** Défilement continu (désactivé si l'utilisateur préfère réduire les animations). */
  animated?: boolean
  /** Sens de défilement de la première ligne. */
  direction?: 'left' | 'right'
  /** Durée d'un tour complet, en secondes : plus elle est courte, plus le défilement est rapide. */
  speed?: number
  /** Alterne le sens d'une ligne à l'autre. */
  alternate?: boolean
  /** Texte plein ou contour. */
  variant?: 'solid' | 'outline'
  className?: string
}

/**
 * Motif typographique décoratif : un mot répété sur une ou plusieurs lignes, statique ou défilant.
 * Entièrement masqué aux technologies d'assistance ; ajouter un texte accessible à côté s'il porte un sens.
 * La couleur et la taille sont héritées : les fixer par `className`. L'interligne est porté par les lignes,
 * pour qu'une taille de texte passée en `className` ne le remplace pas.
 *
 * Largeur : `contain-inline-size` fait ignorer la longueur du texte dans le calcul de largeur. Le motif prend
 * celle de son conteneur, jamais l'inverse, même dans une grille ou une flexbox : aucun débordement horizontal.
 * Seul l'axe horizontal est rogné (`overflow-x-clip`) : les jambages (g, p) dépassent de l'interligne serré sans être coupés.
 * Chaque ligne contient deux copies identiques ; la boucle les décale de 50 %, sans rupture visible.
 */
export function WordRepeat({ word = 'fucklog', rows = 1, animated = true, direction = 'left', speed = 40, alternate = false, variant = 'solid', className }: WordRepeatProps) {
  // Assez de répétitions pour qu'une copie couvre largement un écran très large, même pour un mot court.
  const copies = Math.max(6, Math.ceil(160 / (word.length + 1)))
  const group = Array.from({ length: copies }, () => word).join(' ') + ' '
  const opposite = direction === 'left' ? 'right' : 'left'
  return <div aria-hidden="true" className={cn('block w-full max-w-full min-w-0 overflow-x-clip contain-inline-size font-[1000] tracking-[-.06em] select-none pointer-events-none', className)} style={{ '--word-repeat-duration': `${Math.max(1, speed)}s` } as CSSProperties}>
    {Array.from({ length: Math.max(1, rows) }, (_, index) => {
      const rowDirection = alternate && index % 2 ? opposite : direction
      return <div key={index} className="overflow-x-clip leading-[.95] whitespace-nowrap" data-direction={rowDirection}>
        <div className={cn('inline-flex w-max', animated && 'motion-safe:animate-word-repeat', rowDirection === 'right' && '[animation-direction:reverse]')}>
          {[0, 1].map(copy => <span key={copy} className={cn('shrink-0 pr-[.3em]', variant === 'outline' && '[-webkit-text-fill-color:transparent] [-webkit-text-stroke:1px_currentColor]')}>{group}</span>)}
        </div>
      </div>
    })}
  </div>
}
