import { currentUser } from '@/lib/server/auth'
import { addEvidence, CaseServiceError } from '@/lib/server/cases'

/**
 * Upload of one evidence file of a dossier, by its owner, from the declaration page (XMLHttpRequest, for upload progress).
 * Session cookie authentication: the Origin header is required and must be this host, so another site cannot post here.
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
const optionalId = (value: FormDataEntryValue | null) => value === null || value === '' ? undefined : Number(value)

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const origin = request.headers.get('origin'), host = request.headers.get('host')
  let sameHost = false
  try { sameHost = !!origin && !!host && new URL(origin).host === host } catch { /* malformed Origin: refused below */ }
  if (!sameHost) return json({ ok: false, code: 'FORBIDDEN_ORIGIN', message: 'Origine refusée.' }, 403)
  const user = await currentUser()
  if (!user) return json({ ok: false, code: 'UNAUTHORIZED', message: 'Votre session a expiré : reconnectez-vous.' }, 401)

  let form: FormData
  try { form = await request.formData() } catch { return json({ ok: false, code: 'VALIDATION_ERROR', message: 'Envoi invalide.' }, 400) }
  const file = form.get('file'), originalId = optionalId(form.get('originalId')), replacesId = optionalId(form.get('replacesId'))
  if (!(file instanceof File) || [originalId, replacesId].some(id => id !== undefined && !(Number.isSafeInteger(id) && id > 0))) {
    return json({ ok: false, code: 'VALIDATION_ERROR', message: 'Choisissez un fichier.' }, 400)
  }
  try {
    const evidence = addEvidence({ userId: user.id, isAdmin: user.role === 'admin' }, Number((await params).id), {
      name: file.name, declaredType: file.type, content: new Uint8Array(await file.arrayBuffer()), originalId, replacesId,
    })
    return json({ ok: true, evidence }, 201)
  } catch (error) {
    if (error instanceof CaseServiceError) return json({ ok: false, code: error.code, message: error.message }, error.code === 'NOT_FOUND' ? 404 : 422)
    throw error
  }
}
