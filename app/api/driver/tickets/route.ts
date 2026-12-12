import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { DriverTicket, TicketCategory, TicketPriority } from '@/app/(Admin)/admin/types'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const supabaseServiceKey = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY ?? ''

const supabaseAdminClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})

const VALID_CATEGORIES = new Set<TicketCategory>([
  'booking_issue',
  'payment_payout',
  'customer_behavior',
  'app_technical',
  'account_documents',
  'other',
])

const VALID_PRIORITIES = new Set<TicketPriority>(['low', 'medium', 'high'])

async function authenticateUser(request: Request) {
  const authHeader = request.headers.get('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { error: 'Missing Authorization header', status: 401 as const, user: null }
  }
  const token = authHeader.slice('Bearer '.length).trim()
  if (!token) {
    return { error: 'Empty Authorization token', status: 401 as const, user: null }
  }

  const {
    data: { user },
    error,
  } = await supabaseAdminClient.auth.getUser(token)

  if (error || !user) {
    return { error: 'Unauthorized: Invalid token', status: 401 as const, user: null }
  }
  return { error: null, status: 200 as const, user }
}

export async function GET(request: Request) {
  try {
    const auth = await authenticateUser(request)
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { data, error } = await supabaseAdminClient
      .from('system_settings')
      .select('key, value')
      .like('key', 'driver_ticket:%')

    if (error) throw error

    const tickets: DriverTicket[] = []
    ;(data || []).forEach((row: { key: string; value: string }) => {
      try {
        const parsed = JSON.parse(row.value) as DriverTicket
        if (parsed && parsed.driver_id === auth.user.id) {
          tickets.push(parsed)
        }
      } catch {}
    })

    tickets.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())

    return NextResponse.json({ success: true, tickets })
  } catch (err: any) {
    console.error('Error fetching driver tickets:', err)
    return NextResponse.json({ error: err.message || 'Failed to load tickets' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  try {
    const auth = await authenticateUser(request)
    if (!auth.user) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('users')
      .select('id, full_name, phone, unique_id, current_area, role')
      .eq('id', auth.user.id)
      .single()

    if (profileError || !profile) {
      return NextResponse.json({ error: 'Driver profile not found' }, { status: 404 })
    }

    const body = await request.json()
    const rawSubject = typeof body.subject === 'string' ? body.subject.trim() : ''
    const rawDescription = typeof body.description === 'string' ? body.description.trim() : ''
    const rawBookingId = typeof body.booking_id === 'string' ? body.booking_id.trim() : ''
    const category: TicketCategory = VALID_CATEGORIES.has(body.category) ? body.category : 'other'
    const priority: TicketPriority = VALID_PRIORITIES.has(body.priority) ? body.priority : 'medium'

    if (!rawSubject) {
      return NextResponse.json({ error: 'Please enter a ticket subject' }, { status: 400 })
    }
    if (!rawDescription) {
      return NextResponse.json({ error: 'Please describe the issue' }, { status: 400 })
    }

    const ticketId = `TKT-${Math.floor(10000 + Math.random() * 90000)}`
    const nowIso = new Date().toISOString()

    const ticket: DriverTicket = {
      id: ticketId,
      driver_id: profile.id,
      driver_name: profile.full_name || 'Driver',
      driver_phone: profile.phone || '',
      driver_unique_id: profile.unique_id || null,
      driver_area: profile.current_area || null,
      category,
      priority,
      booking_id: rawBookingId || null,
      subject: rawSubject,
      description: rawDescription,
      status: 'open',
      admin_notes: null,
      created_at: nowIso,
      updated_at: nowIso,
    }

    const { error: insertErr } = await supabaseAdminClient
      .from('system_settings')
      .upsert(
        {
          key: `driver_ticket:${ticketId}`,
          value: JSON.stringify(ticket),
          updated_at: nowIso,
        },
        { onConflict: 'key' }
      )

    if (insertErr) throw insertErr

    return NextResponse.json({
      success: true,
      ticket,
      message: `Ticket ${ticketId} raised successfully`,
    })
  } catch (err: any) {
    console.error('Error creating driver ticket:', err)
    return NextResponse.json({ error: err.message || 'Failed to raise ticket' }, { status: 500 })
  }
}
