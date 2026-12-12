import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { DriverTicket, TicketStatus } from '@/app/(Admin)/admin/types'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const supabaseServiceKey = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY ?? ''

const supabaseAdminClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})

const VALID_STATUSES = new Set<TicketStatus>(['open', 'in_progress', 'resolved'])

async function verifyAdmin(request: Request) {
  const authHeader = request.headers.get('Authorization')
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { error: 'Missing Authorization header', status: 401 as const }
  }

  const token = authHeader.slice('Bearer '.length).trim()
  const {
    data: { user },
    error: authError,
  } = await supabaseAdminClient.auth.getUser(token)

  if (authError || !user) {
    return { error: 'Unauthorized: Invalid token', status: 401 as const }
  }

  const { data: callerProfile, error: profileError } = await supabaseAdminClient
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single()

  if (profileError || !callerProfile || callerProfile.role !== 'ADMIN') {
    return { error: 'Forbidden: Admin access required', status: 403 as const }
  }

  return { error: null, status: 200 as const }
}

export async function PATCH(request: Request) {
  try {
    const auth = await verifyAdmin(request)
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const body = await request.json()
    const ticketId = typeof body.id === 'string' ? body.id.trim() : ''
    if (!ticketId) {
      return NextResponse.json({ error: 'Missing ticket id' }, { status: 400 })
    }

    const settingKey = `driver_ticket:${ticketId}`
    const { data: existingRow, error: fetchError } = await supabaseAdminClient
      .from('system_settings')
      .select('value')
      .eq('key', settingKey)
      .maybeSingle()

    if (fetchError) throw fetchError
    if (!existingRow) {
      return NextResponse.json({ error: 'Ticket not found' }, { status: 404 })
    }

    const existingTicket = JSON.parse(existingRow.value) as DriverTicket
    const nextStatus: TicketStatus = VALID_STATUSES.has(body.status)
      ? body.status
      : existingTicket.status
    const nextNotes =
      body.admin_notes !== undefined
        ? (typeof body.admin_notes === 'string' ? body.admin_notes.trim() : '') || null
        : existingTicket.admin_notes || null

    const nowIso = new Date().toISOString()
    const updatedTicket: DriverTicket = {
      ...existingTicket,
      status: nextStatus,
      admin_notes: nextNotes,
      updated_at: nowIso,
    }

    const { error: upsertError } = await supabaseAdminClient
      .from('system_settings')
      .upsert(
        {
          key: settingKey,
          value: JSON.stringify(updatedTicket),
          updated_at: nowIso,
        },
        { onConflict: 'key' }
      )

    if (upsertError) throw upsertError

    // Notify driver when status changes or admin note is updated
    if (
      existingTicket.driver_id &&
      (existingTicket.status !== nextStatus ||
        (body.admin_notes !== undefined && existingTicket.admin_notes !== nextNotes))
    ) {
      const statusLabel = nextStatus.replace('_', ' ')
      const noteSuffix = nextNotes ? ` Note: ${nextNotes}` : ''
      await supabaseAdminClient
        .from('notifications')
        .insert({
          driver_id: existingTicket.driver_id,
          title: `Ticket ${ticketId} Updated (${statusLabel})`,
          description: `Your ticket "${existingTicket.subject}" is now ${statusLabel}.${noteSuffix}`,
          time: 'Just now',
          type: 'system',
          read: false,
        })
        .then(({ error: notifErr }) => {
          if (notifErr) console.warn('Could not send ticket notification to driver:', notifErr)
        })
    }

    return NextResponse.json({ success: true, ticket: updatedTicket })
  } catch (err: any) {
    console.error('Error updating driver ticket:', err)
    return NextResponse.json({ error: err.message || 'Failed to update ticket' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await verifyAdmin(request)
    if (auth.error) {
      return NextResponse.json({ error: auth.error }, { status: auth.status })
    }

    const { searchParams } = new URL(request.url)
    let ticketId = searchParams.get('id')?.trim() || ''

    if (!ticketId) {
      try {
        const body = await request.json()
        if (typeof body.id === 'string') ticketId = body.id.trim()
      } catch {}
    }

    if (!ticketId) {
      return NextResponse.json({ error: 'Missing ticket id' }, { status: 400 })
    }

    const { error: deleteError } = await supabaseAdminClient
      .from('system_settings')
      .delete()
      .eq('key', `driver_ticket:${ticketId}`)

    if (deleteError) throw deleteError

    return NextResponse.json({ success: true, message: `Ticket ${ticketId} deleted` })
  } catch (err: any) {
    console.error('Error deleting driver ticket:', err)
    return NextResponse.json({ error: err.message || 'Failed to delete ticket' }, { status: 500 })
  }
}
