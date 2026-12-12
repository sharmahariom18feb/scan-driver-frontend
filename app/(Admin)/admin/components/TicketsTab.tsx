'use client'

import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  Search,
  RefreshCw,
  Phone,
  Clock,
  CheckCircle2,
  AlertCircle,
  Trash2,
  ArrowRight,
  LifeBuoy,
  Pencil,
  MessageSquare,
  Briefcase,
} from 'lucide-react'
import { supabase } from '@/lib/supabaseClient'
import { toast } from 'sonner'
import { DriverTicket, TicketCategory, TicketPriority, TicketStatus } from '../types'

interface TicketsTabProps {
  onRefresh: () => void
  refreshKey?: number
}

const CATEGORY_LABELS: Record<TicketCategory, string> = {
  booking_issue: 'Booking / Trip Issue',
  payment_payout: 'Payment / Payout',
  customer_behavior: 'Customer Issue',
  app_technical: 'App / Technical Bug',
  account_documents: 'Account / Documents',
  other: 'Other',
}

export default function TicketsTab({ onRefresh, refreshKey = 0 }: TicketsTabProps) {
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all')
  const [priorityFilter, setPriorityFilter] = useState<'all' | TicketPriority>('all')
  const [tickets, setTickets] = useState<DriverTicket[]>([])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [loading, setLoading] = useState(true)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [editingNote, setEditingNote] = useState<{ ticketId: string; value: string } | null>(null)
  const [savingNote, setSavingNote] = useState(false)

  const fetchTickets = useCallback(async () => {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('system_settings')
        .select('key, value')
        .like('key', 'driver_ticket:%')

      if (error) throw error

      const loaded: DriverTicket[] = []
      ;(data || []).forEach((row: { key: string; value: string }) => {
        try {
          const parsed = JSON.parse(row.value) as DriverTicket
          if (parsed && parsed.id) {
            loaded.push(parsed)
          }
        } catch {}
      })

      loaded.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      setTickets(loaded)
    } catch (err: any) {
      console.error('Error fetching driver tickets:', err)
      toast.error('Failed to load driver tickets.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchTickets()
  }, [fetchTickets, refreshKey])

  const filteredTickets = useMemo(() => {
    return tickets.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false

      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase()
        const haystacks = [
          t.id,
          t.driver_name,
          t.driver_phone,
          t.driver_unique_id || '',
          t.booking_id || '',
          t.subject,
          t.description,
          CATEGORY_LABELS[t.category] || t.category,
        ]
        return haystacks.some((val) => val.toLowerCase().includes(q))
      }
      return true
    })
  }, [tickets, statusFilter, priorityFilter, searchTerm])

  const totalCount = filteredTickets.length
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize))
  const paginatedTickets = filteredTickets.slice((page - 1) * pageSize, page * pageSize)

  const openCount = tickets.filter((t) => t.status === 'open').length
  const inProgressCount = tickets.filter((t) => t.status === 'in_progress').length
  const resolvedCount = tickets.filter((t) => t.status === 'resolved').length

  const refreshAll = () => {
    onRefresh()
    fetchTickets()
  }

  const updateTicket = async (
    ticketId: string,
    updates: { status?: TicketStatus; admin_notes?: string }
  ) => {
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const token = session?.access_token
    if (!token) {
      throw new Error('Admin session expired. Please log in again.')
    }

    const res = await fetch('/api/admin/tickets', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ id: ticketId, ...updates }),
    })

    const data = await res.json()
    if (!res.ok) {
      throw new Error(data.error || 'Failed to update ticket')
    }
    return data.ticket as DriverTicket
  }

  const handleUpdateStatus = async (ticketId: string, newStatus: TicketStatus) => {
    setUpdatingId(ticketId)
    try {
      const updated = await updateTicket(ticketId, { status: newStatus })
      setTickets((prev) => prev.map((t) => (t.id === ticketId ? updated : t)))
      toast.success(`Ticket ${ticketId} marked as ${newStatus.replace('_', ' ')}`)
      onRefresh()
    } catch (err: any) {
      console.error('Error updating ticket status:', err)
      toast.error(err.message || 'Failed to update ticket status')
    } finally {
      setUpdatingId(null)
    }
  }

  const handleSaveNote = async () => {
    if (!editingNote) return
    setSavingNote(true)
    try {
      const updated = await updateTicket(editingNote.ticketId, {
        admin_notes: editingNote.value,
      })
      setTickets((prev) => prev.map((t) => (t.id === editingNote.ticketId ? updated : t)))
      toast.success(`Admin response saved for ${editingNote.ticketId}`)
      setEditingNote(null)
    } catch (err: any) {
      console.error('Error saving ticket note:', err)
      toast.error(err.message || 'Failed to save response')
    } finally {
      setSavingNote(false)
    }
  }

  const handleDeleteTicket = async (ticketId: string) => {
    if (!window.confirm(`Are you sure you want to delete ticket ${ticketId}?`)) return
    setUpdatingId(ticketId)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const token = session?.access_token
      if (!token) throw new Error('Admin session expired.')

      const res = await fetch(`/api/admin/tickets?id=${encodeURIComponent(ticketId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to delete ticket')

      setTickets((prev) => prev.filter((t) => t.id !== ticketId))
      toast.success(`Ticket ${ticketId} deleted`)
      onRefresh()
    } catch (err: any) {
      console.error('Error deleting ticket:', err)
      toast.error(err.message || 'Failed to delete ticket')
    } finally {
      setUpdatingId(null)
    }
  }

  const getStatusBadge = (status: TicketStatus) => {
    switch (status) {
      case 'open':
        return (
          <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 whitespace-nowrap">
            <Clock size={10} /> Open
          </span>
        )
      case 'in_progress':
        return (
          <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-sky-500/10 border border-sky-500/30 text-sky-400 whitespace-nowrap">
            <AlertCircle size={10} /> In Progress
          </span>
        )
      case 'resolved':
        return (
          <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 whitespace-nowrap">
            <CheckCircle2 size={10} /> Resolved
          </span>
        )
    }
  }

  const getPriorityBadge = (priority: TicketPriority) => {
    switch (priority) {
      case 'high':
        return (
          <span className="inline-block text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-400">
            High
          </span>
        )
      case 'medium':
        return (
          <span className="inline-block text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-amber-400">
            Medium
          </span>
        )
      case 'low':
        return (
          <span className="inline-block text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300">
            Low
          </span>
        )
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in-50 duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 shrink-0">
            <LifeBuoy size={20} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white">Driver Support Tickets</h1>
            <p className="text-slate-300 text-xs mt-0.5">
              Track, respond to, and resolve issues raised by drivers in the Driver App.
            </p>
          </div>
        </div>
        <button
          onClick={refreshAll}
          className="self-start sm:self-auto px-3.5 py-2 bg-slate-900 border border-slate-700 text-slate-200 hover:text-white rounded-xl hover:bg-slate-800 transition-all flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Summary Pills */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="bg-slate-900 border border-slate-700/80 rounded-xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Open Tickets
            </span>
            <p className="text-2xl font-black text-amber-400 mt-0.5">{openCount}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-400 flex items-center justify-center">
            <Clock size={18} />
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-700/80 rounded-xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              In Progress
            </span>
            <p className="text-2xl font-black text-sky-400 mt-0.5">{inProgressCount}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-sky-500/10 border border-sky-500/25 text-sky-400 flex items-center justify-center">
            <AlertCircle size={18} />
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-700/80 rounded-xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Resolved
            </span>
            <p className="text-2xl font-black text-emerald-400 mt-0.5">{resolvedCount}</p>
          </div>
          <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 flex items-center justify-center">
            <CheckCircle2 size={18} />
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col lg:flex-row gap-3 bg-slate-900 border border-slate-700/80 p-4 rounded-2xl">
        <div className="relative flex-1">
          <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
            <Search size={16} />
          </span>
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setPage(1)
            }}
            className="w-full pl-10 pr-3 py-2.5 text-xs bg-slate-950 border border-slate-700 focus:border-amber-500 focus:outline-none text-white rounded-xl placeholder:text-slate-500 transition-colors"
            placeholder="Search by ticket ID, driver name, phone, booking ID, subject..."
          />
        </div>

        <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-700 overflow-x-auto">
          {(['all', 'open', 'in_progress', 'resolved'] as const).map((status) => (
            <button
              key={status}
              onClick={() => {
                setStatusFilter(status)
                setPage(1)
              }}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wide transition-all cursor-pointer whitespace-nowrap ${
                statusFilter === status
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {status === 'all' ? 'All Tickets' : status.replace('_', ' ')}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-700 overflow-x-auto">
          {(['all', 'high', 'medium', 'low'] as const).map((prio) => (
            <button
              key={prio}
              onClick={() => {
                setPriorityFilter(prio)
                setPage(1)
              }}
              className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wide transition-all cursor-pointer whitespace-nowrap ${
                priorityFilter === prio
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {prio === 'all' ? 'All Priority' : prio}
            </button>
          ))}
        </div>
      </div>

      {/* Tickets Table / Cards */}
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl overflow-hidden shadow-lg relative min-h-[200px]">
        {loading && (
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center z-10">
            <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-700 px-4 py-2.5 rounded-xl shadow-xl">
              <div className="h-4 w-4 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-[10px] uppercase tracking-wider text-slate-300 font-extrabold">
                Loading tickets...
              </span>
            </div>
          </div>
        )}

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-700 text-[10px] uppercase font-bold tracking-widest text-slate-300 bg-slate-950/30">
                <th className="py-3.5 px-4 whitespace-nowrap">Ticket / Priority</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Driver</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Issue Details</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Admin Response</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Raised At</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {paginatedTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-xs text-slate-400 italic">
                    No driver tickets found matching filters.
                  </td>
                </tr>
              ) : (
                paginatedTickets.map((t) => {
                  const isEditingThisNote = editingNote?.ticketId === t.id
                  return (
                    <tr key={t.id} className="hover:bg-slate-800/30 transition-all text-xs">
                      {/* Ticket ID / Priority / Category */}
                      <td className="py-4 px-4 align-top min-w-[155px]">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-extrabold text-amber-400">{t.id}</span>
                            {getPriorityBadge(t.priority)}
                          </div>
                          <span className="inline-block text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300">
                            {CATEGORY_LABELS[t.category] || t.category}
                          </span>
                          {t.booking_id && (
                            <div className="flex items-center gap-1 text-[10px] font-bold text-sky-400">
                              <Briefcase size={10} />
                              <span>Booking #{t.booking_id}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Driver */}
                      <td className="py-4 px-4 align-top min-w-[160px]">
                        <div className="space-y-1">
                          <p className="font-extrabold text-white">{t.driver_name}</p>
                          {t.driver_unique_id && (
                            <span className="inline-block text-[9px] font-mono px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300">
                              {t.driver_unique_id}
                            </span>
                          )}
                          {t.driver_phone && (
                            <p className="text-[11px] text-slate-300 font-semibold flex items-center gap-1.5 whitespace-nowrap">
                              <Phone size={10} className="text-slate-400 shrink-0" />
                              {t.driver_phone}
                            </p>
                          )}
                          {t.driver_area && (
                            <p className="text-[10px] text-slate-400">{t.driver_area}</p>
                          )}
                        </div>
                      </td>

                      {/* Issue Details */}
                      <td className="py-4 px-4 align-top min-w-[240px] max-w-[320px]">
                        <div className="space-y-1">
                          <p className="font-bold text-white leading-snug">{t.subject}</p>
                          <p className="text-[11px] text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
                            {t.description}
                          </p>
                        </div>
                      </td>

                      {/* Admin Response */}
                      <td className="py-4 px-4 align-top min-w-[190px] max-w-[240px]">
                        {isEditingThisNote ? (
                          <div className="space-y-1.5">
                            <textarea
                              rows={2}
                              autoFocus
                              value={editingNote.value}
                              onChange={(e) =>
                                setEditingNote({ ...editingNote, value: e.target.value })
                              }
                              placeholder="Write resolution or reply..."
                              className="w-full px-2 py-1.5 text-[11px] bg-slate-950 border border-amber-500/60 rounded-lg text-white focus:outline-none resize-none"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={savingNote}
                                onClick={handleSaveNote}
                                className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[9px] font-extrabold uppercase cursor-pointer disabled:opacity-50"
                              >
                                {savingNote ? 'Saving...' : 'Save'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingNote(null)}
                                className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[9px] font-bold uppercase cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {t.admin_notes ? (
                              <p className="text-[11px] text-emerald-300 whitespace-pre-wrap break-words">
                                {t.admin_notes}
                              </p>
                            ) : (
                              <span className="text-[10px] text-slate-500 italic block">
                                No response yet
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                setEditingNote({ ticketId: t.id, value: t.admin_notes || '' })
                              }
                              className="inline-flex items-center gap-1 text-[9px] font-extrabold text-amber-400 hover:text-amber-300 uppercase tracking-wide hover:underline cursor-pointer"
                            >
                              <Pencil size={9} />
                              <span>{t.admin_notes ? 'Edit Response' : '+ Add Response'}</span>
                            </button>
                          </div>
                        )}
                      </td>

                      {/* Raised At */}
                      <td className="py-4 px-4 align-top min-w-[140px]">
                        <p className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5 whitespace-nowrap">
                          <Clock size={11} className="text-slate-400 shrink-0" />
                          {new Date(t.created_at).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </p>
                      </td>

                      {/* Status */}
                      <td className="py-4 px-4 align-top">{getStatusBadge(t.status)}</td>

                      {/* Actions */}
                      <td className="py-4 px-4 align-top text-right whitespace-nowrap space-x-1.5">
                        {t.status === 'open' && (
                          <button
                            onClick={() => handleUpdateStatus(t.id, 'in_progress')}
                            disabled={updatingId === t.id}
                            className="inline-flex items-center gap-1 bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-[9px] py-1.5 px-2.5 rounded-lg transition-all cursor-pointer disabled:opacity-50"
                          >
                            <ArrowRight size={11} /> START
                          </button>
                        )}
                        {t.status !== 'resolved' && (
                          <button
                            onClick={() => handleUpdateStatus(t.id, 'resolved')}
                            disabled={updatingId === t.id}
                            className="inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold text-[9px] py-1.5 px-2.5 rounded-lg transition-all cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 size={11} /> RESOLVE
                          </button>
                        )}
                        {t.status === 'resolved' && (
                          <button
                            onClick={() => handleUpdateStatus(t.id, 'open')}
                            disabled={updatingId === t.id}
                            className="inline-flex items-center gap-1 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[9px] py-1.5 px-2.5 rounded-lg transition-all cursor-pointer border border-slate-700"
                          >
                            REOPEN
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteTicket(t.id)}
                          disabled={updatingId === t.id}
                          className="inline-flex items-center gap-1 bg-rose-950/60 border border-rose-800 text-rose-300 hover:bg-rose-500 hover:text-white font-extrabold text-[9px] py-1.5 px-2.5 rounded-lg transition-all cursor-pointer disabled:opacity-50"
                          title="Delete ticket"
                        >
                          <Trash2 size={11} />
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="block md:hidden divide-y divide-slate-800/80">
          {paginatedTickets.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400 italic">
              No driver tickets found.
            </p>
          ) : (
            paginatedTickets.map((t) => {
              const isEditingThisNote = editingNote?.ticketId === t.id
              return (
                <div key={t.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-extrabold text-amber-400 text-xs">
                          {t.id}
                        </span>
                        {getPriorityBadge(t.priority)}
                      </div>
                      <p className="font-extrabold text-white text-xs">{t.driver_name}</p>
                      <p className="text-[10px] text-slate-400">
                        {t.driver_phone}
                        {t.driver_unique_id ? ` • ${t.driver_unique_id}` : ''}
                      </p>
                    </div>
                    {getStatusBadge(t.status)}
                  </div>

                  <div className="bg-slate-950/50 border border-slate-800 rounded-xl p-3 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap text-[10px] text-slate-400">
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold">
                        {CATEGORY_LABELS[t.category] || t.category}
                      </span>
                      {t.booking_id && (
                        <span className="text-sky-400 font-bold">Booking #{t.booking_id}</span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-white">{t.subject}</p>
                    <p className="text-[11px] text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {t.description}
                    </p>
                  </div>

                  <div className="bg-slate-950/40 border border-slate-800/80 rounded-xl p-2.5 space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                        <MessageSquare size={10} /> Admin Response
                      </span>
                      {!isEditingThisNote && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingNote({ ticketId: t.id, value: t.admin_notes || '' })
                          }
                          className="text-amber-400 text-[9px] font-extrabold uppercase hover:underline cursor-pointer"
                        >
                          {t.admin_notes ? 'Edit' : '+ Add'}
                        </button>
                      )}
                    </div>
                    {isEditingThisNote ? (
                      <div className="space-y-1.5">
                        <textarea
                          rows={2}
                          autoFocus
                          value={editingNote.value}
                          onChange={(e) =>
                            setEditingNote({ ...editingNote, value: e.target.value })
                          }
                          className="w-full px-2 py-1 text-[11px] bg-slate-900 border border-amber-500/60 rounded text-white focus:outline-none resize-none"
                          placeholder="Write response..."
                        />
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={savingNote}
                            onClick={handleSaveNote}
                            className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-extrabold uppercase cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingNote(null)}
                            className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[9px] font-bold uppercase cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : t.admin_notes ? (
                      <p className="text-emerald-300 whitespace-pre-wrap">{t.admin_notes}</p>
                    ) : (
                      <p className="text-slate-500 italic text-[10px]">No response yet</p>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[10px] text-slate-400">
                      {new Date(t.created_at).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {t.status === 'open' && (
                        <button
                          onClick={() => handleUpdateStatus(t.id, 'in_progress')}
                          disabled={updatingId === t.id}
                          className="bg-amber-500 text-slate-950 py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer"
                        >
                          Start
                        </button>
                      )}
                      {t.status !== 'resolved' && (
                        <button
                          onClick={() => handleUpdateStatus(t.id, 'resolved')}
                          disabled={updatingId === t.id}
                          className="bg-emerald-500 text-slate-950 py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer"
                        >
                          Resolve
                        </button>
                      )}
                      {t.status === 'resolved' && (
                        <button
                          onClick={() => handleUpdateStatus(t.id, 'open')}
                          disabled={updatingId === t.id}
                          className="bg-slate-800 border border-slate-700 text-slate-200 py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer"
                        >
                          Reopen
                        </button>
                      )}
                      <button
                        onClick={() => handleDeleteTicket(t.id)}
                        disabled={updatingId === t.id}
                        className="bg-rose-950/60 border border-rose-800 text-rose-300 py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Pagination */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-900 border border-slate-700/80 p-4 rounded-2xl mt-4 text-xs font-semibold text-slate-300">
        <div className="flex items-center gap-2">
          <span>Items per page:</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value))
              setPage(1)
            }}
            className="bg-slate-950 border border-slate-700 text-white rounded-lg px-2.5 py-1.5 font-bold focus:outline-none focus:border-amber-500 cursor-pointer text-[10px]"
          >
            {[5, 10, 20, 50].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <span className="ml-4 text-slate-400">
            Showing {totalCount > 0 ? (page - 1) * pageSize + 1 : 0} -{' '}
            {Math.min(page * pageSize, totalCount)} of {totalCount} tickets
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-600 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed uppercase text-[9px] font-extrabold tracking-wide"
          >
            Previous
          </button>
          <span className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-extrabold">
            {page} / {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-300 hover:text-white hover:border-slate-600 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed uppercase text-[9px] font-extrabold tracking-wide"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  )
}
