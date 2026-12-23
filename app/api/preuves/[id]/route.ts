import { currentUser } from '@/lib/server/auth'
import { CaseServiceError, getEvidenceFile } from '@/lib/server/cases'

const previewable = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'video/mp4', 'video/webm'])

/**
 * Pièce d'un dossier : réservée au propriétaire et aux administrateurs, sauf pièce explicitement rendue publique
 * d'un dossier publié. Jamais mise en cache. Un visiteur anonyme reçoit 401 pour une pièce privée.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser(), id = Number((await params).id)
  let file
  try {
    file = getEvidenceFile(user ? { userId: user.id, isAdmin: user.role === 'admin' } : null, id)
  } catch (error) {
    if (error instanceof CaseServiceError) return user ? new Response('Introuvable', { status: 404 }) : new Response('Non autorisé', { status: 401 })
    throw error
  }
  const inline = new URL(request.url).searchParams.get('apercu') === '1' && previewable.has(file.mime)
  return new Response(new Uint8Array(file.content), { headers: {
    'Content-Type': inline ? file.mime : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    // Le lecteur PDF du navigateur ne fonctionne pas dans un document sandboxé ; les images, si.
    ...(file.mime === 'application/pdf' && inline ? {} : { 'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'; media-src 'self'" }),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  } })
}
