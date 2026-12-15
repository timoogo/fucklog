import type { ReactNode } from 'react'

/**
 * Fait défiler horizontalement un tableau trop large pour l'écran, au lieu de toute la page (WCAG 1.4.10).
 * La zone est focalisable et nommée : on peut la faire défiler au clavier et un lecteur d'écran l'annonce.
 * Elle porte la marge du tableau : une zone défilante ne laisse pas fusionner les marges de son contenu.
 */
export function TableScroll({ label, children }: { label: string; children: ReactNode }) {
  return (
    // Une zone qui défile doit recevoir le focus, sinon un utilisateur au clavier ne peut pas la faire défiler (WCAG 2.1.1, règle axe scrollable-region-focusable).
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div role="region" aria-label={label} tabIndex={0} className="my-4 max-w-full overflow-x-auto focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-primary">{children}</div>
  )
}
