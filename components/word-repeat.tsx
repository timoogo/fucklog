import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'
import '@/app/word-repeat.css'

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
 * Chaque ligne contient deux copies identiques décalées de 50 % : la boucle CSS est continue, sans rupture,
 * et la ligne est rognée par son conteneur, sans débordement horizontal de la page.
 */
export function WordRepeat({ word = 'fucklog', rows = 1, animated = true, direction = 'left', speed = 40, alternate = false, variant = 'solid', className }: WordRepeatProps) {
  // Assez de répétitions pour qu'une copie couvre largement un écran très large, même pour un mot court.
  const copies = Math.max(6, Math.ceil(160 / (word.length + 1)))
  const group = Array.from({ length: copies }, () => word).join(' ') + ' '
  const opposite = direction === 'left' ? 'right' : 'left'
  return <div aria-hidden="true" className={cn('word-repeat', `word-repeat-${variant}`, animated && 'word-repeat-animated', className)} style={{ '--word-repeat-duration': `${speed}s` } as CSSProperties}>
    {Array.from({ length: Math.max(1, rows) }, (_, index) => <div key={index} className="word-repeat-row" data-direction={alternate && index % 2 ? opposite : direction}>
      <div className="word-repeat-track"><span className="word-repeat-group">{group}</span><span className="word-repeat-group">{group}</span></div>
    </div>)}
  </div>
}
