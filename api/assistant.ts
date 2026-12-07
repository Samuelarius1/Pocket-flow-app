import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleAssistant } from './assistant-handler'

export default async function assistant(req: VercelRequest, res: VercelResponse) {
  const headers = new Headers()
  if (req.headers.authorization) headers.set('authorization', String(req.headers.authorization))
  if (req.headers['content-type']) headers.set('content-type', String(req.headers['content-type']))

  const request = new Request(`https://${req.headers.host || 'localhost'}/api/assistant`, {
    method: req.method || 'POST',
    headers,
    body: req.method === 'GET' || req.method === 'HEAD' ? undefined : JSON.stringify(req.body ?? {}),
  })
  const response = await handleAssistant(request, process.env)
  res.status(response.status)
  response.headers.forEach((value, name) => res.setHeader(name, value))
  res.send(await response.text())
}
