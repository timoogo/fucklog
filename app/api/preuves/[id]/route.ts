import { currentUser } from '@/lib/server/auth'
import { CaseServiceError, getEvidenceFile } from '@/lib/server/cases'

const previewable = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf'])

/** Pièce privée : réservée au propriétaire du dossier et aux administrateurs, jamais mise en cache. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser()
  if (!user) return new Response('Non autorisé', { status: 401 })
  let file
  try {
    file = getEvidenceFile({ userId: user.id, isAdmin: user.role === 'admin' }, Number((await params).id))
  } catch (error) {
    if (error instanceof CaseServiceError) return new Response('Introuvable', { status: 404 })
    throw error
  }
  const inline = new URL(request.url).searchParams.get('apercu') === '1' && previewable.has(file.mime)
  return new Response(new Uint8Array(file.content), { headers: {
    'Content-Type': inline ? file.mime : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    // Le lecteur PDF du navigateur ne fonctionne pas dans un document sandboxé ; les images, si.
    ...(file.mime === 'application/pdf' && inline ? {} : { 'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'" }),
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  } })
}
