import { createMcpHandler, McpServer } from '@modelcontextprotocol/server'
import { addKnowledge, type Load } from './knowledge'

interface Env {
  ASSETS: { fetch: (r: Request | URL) => Promise<Response> }
  LIMIT?: { limit: (o: { key: string }) => Promise<{ success: boolean }> }
}

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': '*', 'Access-Control-Max-Age': '86400' }
const MAX_BODY = 64 * 1024

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url)
    if (url.pathname !== '/mcp') return env.ASSETS.fetch(request)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
    // People who open the address in a browser get the explanation instead of a protocol error.
    if (request.method === 'GET' && request.headers.get('accept')?.includes('text/html')) return Response.redirect(`${url.origin}/guide/mcp`, 302)
    const who = request.headers.get('cf-connecting-ip') ?? 'local'
    if (env.LIMIT && !(await env.LIMIT.limit({ key: who })).success) return new Response('Too many requests', { status: 429, headers: { ...CORS, 'Retry-After': '60' } })
    const body = request.method === 'POST' ? await request.arrayBuffer() : undefined
    if (body && body.byteLength > MAX_BODY) return new Response('Request too large', { status: 413, headers: CORS })

    const load: Load = async (path) => {
      const r = await env.ASSETS.fetch(new URL(path, url.origin))
      return r.ok ? r.json() : null
    }
    const handler = createMcpHandler(() => {
      const server = new McpServer({ name: 'bord', version: '1.0.0' }, { instructions: 'Reference data for OBD2 diagnostics and a dashboard builder for obd.ionelul.com. This server has no access to any car; the local Bord MCP program reads one.' })
      addKnowledge(server, load)
      return server
    })
    const res = await handler.fetch(new Request(request.url, { method: request.method, headers: request.headers, body }))
    const headers = new Headers(res.headers)
    for (const [k, v] of Object.entries(CORS)) headers.set(k, v)
    return new Response(res.body, { status: res.status, headers })
  },
}
