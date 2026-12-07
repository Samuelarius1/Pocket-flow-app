import { generateText } from 'ai'

type RuntimeEnv = Record<string, string | undefined>
type AssistantInput = { question?: unknown }

const MAX_QUESTION_LENGTH = 2000
const SYSTEM_PROMPT = `You are PocketFlow's practical personal-finance assistant. Help the signed-in user understand budgeting, everyday spending, saving habits, and financial concepts. Be supportive, specific, and concise. Do not claim to be a licensed financial, tax, or legal professional; do not guarantee returns or recommend risky investments. Never ask for passwords, verification codes, bank logins, or payment credentials. Do not initiate transactions or claim to have changed the user's records. Use only the information in the user's current question; do not imply access to PocketFlow data unless the user included it. For high-stakes decisions, encourage consulting a qualified professional.`

export async function handleAssistant(request: Request, env: RuntimeEnv): Promise<Response> {
  if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405 })

  const authorization = request.headers.get('authorization')
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]
  const supabaseUrl = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = env.SUPABASE_ANON_KEY || env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!token || !supabaseUrl || !supabaseKey) return Response.json({ error: 'Sign in to use the assistant.' }, { status: 401 })

  try {
    const identity = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { apikey: supabaseKey, authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    if (!identity.ok) return Response.json({ error: 'Sign in to use the assistant.' }, { status: 401 })

    const input = await request.json() as AssistantInput
    if (typeof input.question !== 'string' || !input.question.trim() || input.question.length > MAX_QUESTION_LENGTH) {
      return Response.json({ error: 'Write a question of up to 2,000 characters.' }, { status: 400 })
    }

    const result = await generateText({
      model: 'openai/gpt-6.2-sol-fast',
      system: SYSTEM_PROMPT,
      prompt: input.question.trim(),
      maxOutputTokens: 700,
      abortSignal: request.signal,
    })
    return Response.json({ answer: result.text })
  } catch {
    return Response.json({ error: 'The assistant could not respond right now. Please try again.' }, { status: 503 })
  }
}
