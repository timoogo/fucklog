import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ShareDossier } from '@/components/share-dossier'

describe('ShareDossier', () => {
  it('copies the current URL and announces success in a status region', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    render(<ShareDossier title="Un remboursement promis"/>)

    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    await user.click(screen.getByRole('button', { name: 'Copier le lien' }))

    expect(writeText).toHaveBeenCalledWith(window.location.href)
    expect(screen.getByRole('status')).toHaveTextContent('C’est copié. À partager sans oublier : ce dossier est fictif.')
  })

  it('announces a fallback when the clipboard is unavailable', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    render(<ShareDossier title="Un remboursement promis"/>)

    await user.click(screen.getByRole('button', { name: 'Copier le lien' }))

    expect(screen.getByRole('status')).toHaveTextContent('La copie a raté. Le lien reste disponible dans la barre d’adresse.')
  })

  it('opens the X composer in a new tab without leaking the opener', async () => {
    const user = userEvent.setup()
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    render(<ShareDossier title="Un remboursement promis"/>)

    await user.click(screen.getByRole('button', { name: 'Partager sur X' }))

    const [url, target, features] = open.mock.calls[0]!
    const params = new URL(String(url)).searchParams
    expect(String(url)).toMatch(/^https:\/\/x\.com\/intent\/post\?/)
    expect(params.get('text')).toBe('Exemple fictif sur FuckLog : Un remboursement promis')
    expect(params.get('url')).toBe(window.location.href)
    expect(target).toBe('_blank')
    expect(features).toBe('noopener,noreferrer')
  })
})
