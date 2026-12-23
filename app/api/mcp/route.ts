import { handleMcpRequest } from '@/lib/server/mcp-server'

export const dynamic = 'force-dynamic'

const handle = (request: Request) => handleMcpRequest(request)
export { handle as GET, handle as POST, handle as DELETE }
