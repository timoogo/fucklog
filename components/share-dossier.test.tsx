import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ShareDossier } from '@/components/share-dossier'

describe('ShareDossier', () => {
  it('copies the current URL and announces success in a status region', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    render(<ShareDossier title="Un remboursement promis" organisation="NovaTélécom"/>)

    expect(screen.getByRole('status')).toBeEmptyDOMElement()
    await user.click(screen.getByRole('button', { name: 'Copier le lien' }))

    expect(writeText).toHaveBeenCalledWith(window.location.href)
    expect(screen.getByRole('status')).toHaveTextContent('C’est copié. À partager sans oublier : ce dossier est fictif.')
  })

  it('announces a fallback when the clipboard is unavailable', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    render(<ShareDossier title="Un remboursement promis" organisation="NovaTélécom"/>)

    await user.click(screen.getByRole('button', { name: 'Copier le lien' }))

    expect(screen.getByRole('status')).toHaveTextContent('La copie a raté. Le lien reste disponible dans la barre d’adresse.')
  })

  it('prepares an editable X message and opens the composer without leaking the opener', async () => {
    const user = userEvent.setup()
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    render(<ShareDossier title="Un remboursement promis" organisation="NovaTélécom"/>)

    const message = screen.getByRole('textbox', { name: 'Message pour X' })
    expect(message).toHaveValue('Dossier de test sur FuckLog — NovaTélécom : Un remboursement promis')
    await user.clear(message)
    await user.type(message, 'Mon message')
    expect(screen.getByText('11 / 256 caractères, lien ajouté en plus.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Partager sur X' }))

    const [url, target, features] = open.mock.calls[0]!
    const params = new URL(String(url)).searchParams
    expect(String(url)).toMatch(/^https:\/\/x\.com\/intent\/post\?/)
    expect(params.get('text')).toBe('Mon message')
    expect(params.get('url')).toBe(window.location.href)
    expect(target).toBe('_blank')
    expect(features).toBe('noopener,noreferrer')
  })

  it('blocks a message too long for X and says why', async () => {
    const user = userEvent.setup()
    render(<ShareDossier title="Un remboursement promis" organisation="NovaTélécom"/>)
    const message = screen.getByRole('textbox', { name: 'Message pour X' })
    await user.clear(message)
    await user.click(message)
    await user.paste('x'.repeat(257))
    expect(screen.getByRole('button', { name: 'Partager sur X' })).toBeDisabled()
    expect(message).toHaveAttribute('aria-invalid', 'true')
  })
})
