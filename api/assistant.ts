import { generateText } from 'ai'
import { createHmac, timingSafeEqual } from 'node:crypto'

interface FunctionRequest {
  method?: string
  headers: Record<string, string | string[] | undefined>
  body?: unknown
}

interface FunctionResponse {
  setHeader(name: string, value: string): void
  status(code: number): FunctionResponse
  json(payload: Record<string, unknown>): void
  end(): void
}

function sendError(response: FunctionResponse, status: number, message: string) {
  response.status(status).json({ error: message })
}

function decodeBase64Url(value: string): Buffer | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null
  try {
    return Buffer.from(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4), 'base64')
  } catch {
    return null
  }
}

function verifyToken(token: string, secret: string): boolean {
  const parts = token.split('.')
  if (parts.length !== 3) return false
  const [encodedHeader, encodedPayload, encodedSignature] = parts
  const headerBytes = decodeBase64Url(encodedHeader)
  const payloadBytes = decodeBase64Url(encodedPayload)
  const signatureBytes = decodeBase64Url(encodedSignature)
  if (!headerBytes || !payloadBytes || !signatureBytes) return false

  let header: Record<string, unknown>
  let payload: Record<string, unknown>
  try {
    header = JSON.parse(headerBytes.toString('utf8')) as Record<string, unknown>
    payload = JSON.parse(payloadBytes.toString('utf8')) as Record<string, unknown>
  } catch {
    return false
  }

  const expected = createHmac('sha256', secret).update(`${encodedHeader}.${encodedPayload}`).digest()
  if (signatureBytes.length !== expected.length || !timingSafeEqual(signatureBytes, expected)) return false
  const now = Math.floor(Date.now() / 1000)
  return header.alg === 'HS256'
    && payload.iss === 'pocketflow-php'
    && payload.aud === 'pocketflow-ai'
    && typeof payload.sub === 'string'
    && payload.sub.length > 0
    && typeof payload.jti === 'string'
    && typeof payload.iat === 'number'
    && typeof payload.exp === 'number'
    && payload.iat <= now + 5
    && payload.exp > now
    && payload.exp - payload.iat <= 120
}

export default async function handler(request: FunctionRequest, response: FunctionResponse) {
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')

  const allowedOrigins = (process.env.POCKETFLOW_WEB_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
  const originHeader = request.headers.origin
  const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader
  if (!origin || !allowedOrigins.includes(origin)) {
    sendError(response, 403, 'This application origin is not allowed.')
    return
  }
  response.setHeader('Access-Control-Allow-Origin', origin)
  response.setHeader('Vary', 'Origin')
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
  if (request.method === 'OPTIONS') {
    response.status(204).end()
    return
  }
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST, OPTIONS')
    sendError(response, 405, 'Method not allowed.')
    return
  }

  const secret = process.env.POCKETFLOW_AI_AUTH_SECRET || ''
  if (Buffer.byteLength(secret) < 32) {
    sendError(response, 503, 'The AI assistant is not configured yet.')
    return
  }
  const authorization = request.headers.authorization
  const header = Array.isArray(authorization) ? authorization[0] : authorization
  const match = /^Bearer ([A-Za-z0-9._-]{40,2048})$/.exec(header || '')
  if (!match || !verifyToken(match[1], secret)) {
    sendError(response, 401, 'Your secure session expired. Please try again.')
    return
  }

  let body = request.body
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      sendError(response, 400, 'A valid JSON request is required.')
      return
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendError(response, 400, 'A valid JSON request is required.')
    return
  }
  const question = (body as { question?: unknown }).question
  if (typeof question !== 'string' || question.trim().length === 0 || question.length > 2000) {
    sendError(response, 400, 'Enter a question under 2,000 characters.')
    return
  }

  try {
    const result = await generateText({
      model: 'openai/o4-mini',
      system: 'You are PocketFlow’s personal finance education assistant. Offer clear, cautious, practical general guidance. Do not claim to be a financial adviser, guarantee outcomes, or request sensitive account credentials. Explain uncertainty when relevant. The user’s account records are not available to you; do not imply otherwise.',
      prompt: question.trim(),
      maxOutputTokens: 500,
      abortSignal: AbortSignal.timeout(20_000),
    })
    response.status(200).json({ answer: result.text })
  } catch (error) {
    console.error('[PocketFlow AI] Generation failed.')
    sendError(response, 502, 'The assistant could not respond right now. Please try again.')
  }
}
