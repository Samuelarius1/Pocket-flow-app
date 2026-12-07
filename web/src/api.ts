import { supabase } from './supabase'

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function errorResponse(message: string, status = 400): Response {
  return jsonResponse({ error: message }, status)
}

function recordFromRow(row: { id: string; payload: Record<string, string | number>; version: number; updated_at: string }) {
  return { id: row.id, data: row.payload, version: row.version, updatedAt: row.updated_at }
}

function itemFromRow(row: { id: string; name: string; quantity: number; purchased: boolean; version: number; updated_at: string }) {
  return { id: row.id, name: row.name, quantity: row.quantity, purchased: row.purchased, version: row.version, updatedAt: row.updated_at }
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const url = new URL(rawUrl, window.location.origin)
  if (!url.pathname.startsWith('/api/') || url.pathname === '/api/assistant') return fetch(input, init)

  try {
    if (url.pathname === '/api/health') return jsonResponse({ status: 'ok' })

    if (url.pathname === '/api/auth/me') {
      const { data: { user }, error } = await supabase.auth.getUser()
      if (error || !user) return errorResponse('Sign in required.', 401)
      return jsonResponse({ id: user.id, email: user.email ?? '', displayName: user.user_metadata?.display_name ?? '' })
    }

    if (url.pathname === '/api/preferences') {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return errorResponse('Sign in required.', 401)
      if (init?.method === 'PUT') {
        const payload = JSON.parse(String(init.body ?? '{}')) as Record<string, unknown>
        const { error } = await supabase.from('user_preferences').upsert({ user_id: user.id, payload, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
        if (error) return errorResponse('Unable to save preferences.', 400)
        const displayName = typeof payload.displayName === 'string' ? payload.displayName.slice(0, 100) : ''
        if (displayName) await supabase.from('profiles').update({ display_name: displayName, updated_at: new Date().toISOString() }).eq('id', user.id)
        return jsonResponse({ saved: true })
      }
      const { data, error } = await supabase.from('user_preferences').select('payload').eq('user_id', user.id).maybeSingle()
      if (error) return errorResponse('Unable to load preferences.', 400)
      return jsonResponse(data?.payload ?? {})
    }

    if (url.pathname === '/api/categories') {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return errorResponse('Sign in required.', 401)
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body ?? '{}')) as { name?: string; kind?: string; color?: string }
        const name = body.name?.trim()
        if (!name || name.length > 60 || !['income', 'expense', 'transfer'].includes(body.kind ?? '')) return errorResponse('Category details are invalid.')
        const category = { id: crypto.randomUUID(), user_id: user.id, name, kind: body.kind, color: /^#[0-9a-f]{6}$/i.test(body.color ?? '') ? body.color : '#0C8B5B' }
        const { data, error } = await supabase.from('financial_categories').insert(category).select('id,name,kind,color').single()
        if (error) return errorResponse('Unable to add this category.', 400)
        return jsonResponse(data, 201)
      }
      const { data, error } = await supabase.from('financial_categories').select('id,name,kind,color').order('name')
      if (error) return errorResponse('Unable to load categories.', 400)
      return jsonResponse({ items: data ?? [] })
    }

    const financeMatch = url.pathname.match(/^\/api\/finance\/(accounts|transactions|budgets|goals)(?:\/([^/]+))?$/)
    if (financeMatch) {
      const [, resource, encodedId] = financeMatch
      const method = init?.method ?? 'GET'
      const id = encodedId ? decodeURIComponent(encodedId) : undefined
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return errorResponse('Sign in to view your financial records.', 401)
      if (method === 'GET') {
        const { data, error } = await supabase.from('financial_records').select('id,payload,version,updated_at').eq('resource', resource).order('updated_at', { ascending: false }).limit(1000)
        if (error) return errorResponse('Unable to load financial records.', 400)
        return jsonResponse({ items: (data ?? []).map(recordFromRow) })
      }
      const body = init?.body ? JSON.parse(String(init.body)) as { id?: string; data?: Record<string, string | number>; version?: number } : {}
      const operation = method === 'POST' ? 'create' : method === 'PUT' ? 'update' : method === 'DELETE' ? 'delete' : null
      if (!operation) return errorResponse('Unsupported financial operation.', 405)
      const recordId = id ?? body.id
      if (!recordId) return errorResponse('Record ID is required.')
      const { data, error } = await supabase.rpc('mutate_financial_record', {
        p_resource: resource,
        p_operation: operation,
        p_id: recordId,
        p_data: operation === 'delete' ? null : body.data ?? null,
        p_version: body.version ?? 0,
      })
      if (error) {
        if (error.code === 'P0002') return errorResponse('Record not found.', 404)
        if (error.code === '40001') return errorResponse('Record changed on another device.', 409)
        return errorResponse('Unable to save this financial record.', 400)
      }
      return jsonResponse(recordFromRow(data as never), operation === 'create' ? 201 : 200)
    }

    if (url.pathname === '/api/shopping' || url.pathname.startsWith('/api/shopping/')) {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return errorResponse('Sign in required.', 401)
      const method = init?.method ?? 'GET'
      const encodedId = url.pathname.split('/')[3]
      const id = encodedId ? decodeURIComponent(encodedId) : undefined
      if (method === 'GET') {
        const { data, error } = await supabase.from('shopping_items').select('id,name,quantity,purchased,version,updated_at').order('updated_at', { ascending: false }).limit(1000)
        if (error) return errorResponse('Unable to load your shopping list.', 400)
        return jsonResponse({ items: (data ?? []).map(itemFromRow) })
      }
      if (method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { id?: string; name?: string; quantity?: number; purchased?: boolean }
        const name = body.name?.trim()
        if (!body.id || !name || name.length > 120 || !Number.isInteger(body.quantity) || (body.quantity ?? 0) < 1 || (body.quantity ?? 0) > 999) return errorResponse('Shopping item details are invalid.')
        const { data, error } = await supabase.from('shopping_items').insert({ id: body.id, user_id: user.id, name, quantity: body.quantity, purchased: Boolean(body.purchased) }).select('id,name,quantity,purchased,version,updated_at').single()
        if (error) return errorResponse('Unable to add this shopping item.', 400)
        return jsonResponse(itemFromRow(data), 201)
      }
      if (!id) return errorResponse('Shopping item ID is required.')
      if (method === 'PUT') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { name?: string; quantity?: number; purchased?: boolean; version?: number }
        const name = body.name?.trim()
        if (!name || name.length > 120 || !Number.isInteger(body.quantity) || (body.quantity ?? 0) < 1 || (body.quantity ?? 0) > 999 || !Number.isInteger(body.version) || (body.version ?? 0) < 1) return errorResponse('Shopping item details are invalid.')
        const { data, error } = await supabase.from('shopping_items').update({ name, quantity: body.quantity, purchased: Boolean(body.purchased), version: (body.version ?? 0) + 1, updated_at: new Date().toISOString() }).eq('id', id).eq('version', body.version).select('id,name,quantity,purchased,version,updated_at').maybeSingle()
        if (error) return errorResponse('Unable to update this shopping item.', 400)
        if (!data) return errorResponse('Shopping item changed on another device.', 409)
        return jsonResponse(itemFromRow(data))
      }
      if (method === 'DELETE') {
        const { data, error } = await supabase.from('shopping_items').delete().eq('id', id).select('id')
        if (error) return errorResponse('Unable to delete this shopping item.', 400)
        if (!data?.length) return errorResponse('Shopping item not found.', 404)
        return jsonResponse({ deleted: true })
      }
      return errorResponse('Unsupported shopping operation.', 405)
    }

    if (url.pathname === '/api/releases/latest') {
      const { data, error } = await supabase.from('releases').select('version,notes,minimum_version,mandatory,published_at').order('published_at', { ascending: false }).limit(1).maybeSingle()
      if (error) return errorResponse('Release information is unavailable.', 503)
      if (!data) return errorResponse('No release is published.', 404)
      return jsonResponse({ version: data.version, notes: data.notes, minimumVersion: data.minimum_version, mandatory: data.mandatory, publishedAt: data.published_at })
    }

    return errorResponse('Endpoint not found.', 404)
  } catch {
    return errorResponse('The Supabase service is unavailable. Please try again.', 503)
  }
}
