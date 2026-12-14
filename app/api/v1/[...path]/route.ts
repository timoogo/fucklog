import { handleRestRequest } from '@/lib/server/rest-api'

export const dynamic = 'force-dynamic'

type Context = { params: Promise<{ path: string[] }> }
const handle = async (request: Request, { params }: Context) => handleRestRequest(request, (await params).path)
export { handle as GET, handle as POST, handle as PATCH, handle as PUT, handle as DELETE }
