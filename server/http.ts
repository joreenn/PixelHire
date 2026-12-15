import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ZodType } from 'zod'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly retryAfter?: number

  constructor(status: number, code: string, message: string, retryAfter?: number) {
    super(message)
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

export function parse<T>(schema: ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    throw new ApiError(400, 'invalid_request', 'Check the submitted fields and try again.')
  }
  return parsed.data
}

const bodyLimit = 48 * 1024

export async function readJson(request: Request): Promise<unknown> {
  const length = request.headers.get('content-length')
  if (Number(length) > bodyLimit) {
    throw new ApiError(413, 'body_too_large', 'The request is too large.')
  }
  if (!request.body || length === '0') return {}
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new ApiError(415, 'unsupported_media_type', 'Submit the request as JSON.')
  }
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let count = 0
  let source = ''
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) break
      count += chunk.value.byteLength
      if (count > bodyLimit) {
        void reader.cancel().catch(() => undefined)
        throw new ApiError(413, 'body_too_large', 'The request is too large.')
      }
      source += decoder.decode(chunk.value, { stream: true })
    }
    try {
      return source ? JSON.parse(source + decoder.decode()) as unknown : {}
    } catch {
      throw new ApiError(400, 'invalid_json', 'The request contains invalid JSON.')
    }
  } finally {
    reader.releaseLock()
  }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  })
}

export function respondError(error: unknown) {
  if (error instanceof ApiError) {
    const response = json({ error: { code: error.code, message: error.message } }, error.status)
    if (error.retryAfter !== undefined) response.headers.set('Retry-After', String(error.retryAfter))
    return response
  }
  console.error('PixelHire API: unexpected server failure')
  return json({ error: { code: 'internal_error', message: 'Something went wrong. Please try again.' } }, 500)
}

export function checkOrigin(request: Request, appUrl?: string) {
  const origin = request.headers.get('origin')
  if (['GET', 'HEAD'].includes(request.method) || !origin) return
  const accepted = [new URL(request.url).origin]
  try {
    if (appUrl) accepted.push(new URL(appUrl).origin)
  } catch {
    throw new ApiError(503, 'configuration_error', 'The application URL needs attention.')
  }
  if (!accepted.includes(origin)) {
    throw new ApiError(403, 'invalid_origin', 'This request must come from PixelHire.')
  }
}

export function nodeAdapter(handle: (request: Request) => Promise<Response>) {
  return async (incoming: IncomingMessage, outgoing: ServerResponse) => {
    let response: Response
    try {
      const headers = new Headers()
      for (const [key, value] of Object.entries(incoming.headers)) {
        for (const entry of Array.isArray(value) ? value : [value]) {
          if (entry !== undefined) headers.append(key, entry)
        }
      }
      const method = incoming.method || 'GET'
      const address = new URL(incoming.url || '/', `http://${headers.get('host') || 'localhost'}`)
      const init: RequestInit & { duplex?: 'half' } = { method, headers }
      if (!['GET', 'HEAD'].includes(method) && (Number(headers.get('content-length')) > 0 || headers.has('transfer-encoding'))) {
        init.body = incoming as unknown as BodyInit
        init.duplex = 'half'
      }
      response = await handle(new Request(address, init))
    } catch (error) {
      response = respondError(error)
    }
    outgoing.statusCode = response.status
    response.headers.forEach((value, key) => outgoing.setHeader(key, value))
    outgoing.end(Buffer.from(await response.arrayBuffer()))
  }
}
