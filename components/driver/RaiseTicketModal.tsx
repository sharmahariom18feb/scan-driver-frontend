'use client'

import React, { useState, useEffect, useCallback } from 'react'
import { createPortal } from 'react-dom'
import {
  X,
  LifeBuoy,
  Send,
  Loader2,
  Clock,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  RefreshCw,
} from 'lucide-react'
import { supabase } from '@/lib/supabaseClient'
import { toast } from 'sonner'
import { Booking } from '@/redux/slices/driverSlice'
import type {
  DriverTicket,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from '@/app/(Admin)/admin/types'

interface RaiseTicketModalProps {
  isOpen: boolean
  onClose: () => void
  driverBookings?: Booking[]
}

const CATEGORY_OPTIONS: Array<{ value: TicketCategory; label: string }> = [
  { value: 'booking_issue', label: 'Booking / Trip Issue' },
  { value: 'payment_payout', label: 'Payment / Payout' },
  { value: 'customer_behavior', label: 'Customer Issue' },
  { value: 'app_technical', label: 'App / Technical Bug' },
  { value: 'account_documents', label: 'Account / Documents' },
  { value: 'other', label: 'Other' },
]

const PRIORITY_OPTIONS: Array<{ value: TicketPriority; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
]

const getStatusPill = (status: TicketStatus) => {
  switch (status) {
    case 'open':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
          <Clock size={10} /> Open
        </span>
      )
    case 'in_progress':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30">
          <AlertCircle size={10} /> In Progress
        </span>
      )
    case 'resolved':
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
          <CheckCircle2 size={10} /> Resolved
        </span>
      )
  }
}

export default function RaiseTicketModal({
  isOpen,
  onClose,
  driverBookings = [],
}: RaiseTicketModalProps) {
  const [mounted, setMounted] = useState(false)
  const [modalView, setModalView] = useState<'new' | 'history'>('new')

  // Form state
  const [category, setCategory] = useState<TicketCategory>('booking_issue')
  const [priority, setPriority] = useState<TicketPriority>('medium')
  const [bookingId, setBookingId] = useState('')
  const [subject, setSubject] = useState('')
  const [description, setDescription] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Driver's raised tickets
  const [myTickets, setMyTickets] = useState<DriverTicket[]>([])
  const [loadingTickets, setLoadingTickets] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const fetchMyTickets = useCallback(async () => {
    setLoadingTickets(true)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const token = session?.access_token
      if (!token) return

      const res = await fetch('/api/driver/tickets', {
        headers: { Authorization: `Bearer ${token}` },
      })
      const data = await res.json()
      if (res.ok && Array.isArray(data.tickets)) {
        setMyTickets(data.tickets)
      }
    } catch (err) {
      console.warn('Could not load driver tickets:', err)
    } finally {
      setLoadingTickets(false)
    }
  }, [])

  useEffect(() => {
    if (!isOpen) return
    fetchMyTickets()

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, submitting, onClose, fetchMyTickets])

  if (!isOpen || !mounted) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!subject.trim()) {
      toast.error('Please enter an issue subject')
      return
    }
    if (!description.trim()) {
      toast.error('Please describe the issue')
      return
    }

    setSubmitting(true)
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession()
      const token = session?.access_token
      if (!token) {
        toast.error('Session expired. Please log in again.')
        return
      }

      const res = await fetch('/api/driver/tickets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          category,
          priority,
          booking_id: bookingId.trim() || null,
          subject: subject.trim(),
          description: description.trim(),
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to raise ticket')
      }

      toast.success(`Ticket ${data.ticket?.id || ''} raised! Support team will review it soon.`)
      setSubject('')
      setDescription('')
      setBookingId('')
      setCategory('booking_issue')
      setPriority('medium')
      await fetchMyTickets()
      setModalView('history')
    } catch (err: any) {
      console.error('Error submitting driver ticket:', err)
      toast.error(err.message || 'Could not raise ticket. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
      <div
        className="absolute inset-0"
        onClick={() => {
          if (!submitting) onClose()
        }}
      />

      <div className="relative my-auto w-full max-w-md bg-card border border-border/20 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] z-10 animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 py-4 border-b border-border/15 flex items-center justify-between bg-surface2/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-500 flex items-center justify-center shrink-0">
              <LifeBuoy size={18} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">Driver Help &amp; Support</h3>
              <p className="text-[11px] text-text-muted">Report an issue directly to ScanDriver admin</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => !submitting && onClose()}
            className="p-1.5 text-text-muted hover:text-foreground hover:bg-surface2 rounded-full transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Sub-tabs: New Ticket vs My Tickets */}
        <div className="px-5 pt-3 pb-2 border-b border-border/10 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setModalView('new')}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              modalView === 'new'
                ? 'bg-primary text-black shadow-xs'
                : 'bg-surface2/70 text-text-muted hover:text-foreground'
            }`}
          >
            + Raise Ticket
          </button>
          <button
            type="button"
            onClick={() => {
              setModalView('history')
              fetchMyTickets()
            }}
            className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
              modalView === 'history'
                ? 'bg-primary text-black shadow-xs'
                : 'bg-surface2/70 text-text-muted hover:text-foreground'
            }`}
          >
            <span>My Tickets</span>
            {myTickets.length > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-extrabold ${
                  modalView === 'history'
                    ? 'bg-black/15 text-black'
                    : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {myTickets.length}
              </span>
            )}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {modalView === 'new' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Category & Priority */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                    Issue Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TicketCategory)}
                    className="w-full px-3 py-2 text-xs bg-surface2 border border-border/20 rounded-xl text-foreground focus:outline-none focus:border-primary"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                    Priority
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PRIORITY_OPTIONS.map((opt) => {
                      const active = priority === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setPriority(opt.value)}
                          className={`py-2 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                            active
                              ? opt.value === 'high'
                                ? 'bg-rose-500/20 border-rose-500 text-rose-500'
                                : opt.value === 'medium'
                                ? 'bg-amber-500/20 border-amber-500 text-amber-600 dark:text-amber-400'
                                : 'bg-emerald-500/20 border-emerald-500 text-emerald-600 dark:text-emerald-400'
                              : 'bg-surface2/60 border-border/15 text-text-muted hover:text-foreground'
                          }`}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Related Booking */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Related Booking (Optional)
                </label>
                {driverBookings.length > 0 ? (
                  <select
                    value={bookingId}
                    onChange={(e) => setBookingId(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-surface2 border border-border/20 rounded-xl text-foreground focus:outline-none focus:border-primary"
                  >
                    <option value="">General issue (no specific booking)</option>
                    {driverBookings.map((b) => (
                      <option key={b.id} value={b.id}>
                        #{b.id} • {b.customerName} ({b.type})
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={bookingId}
                    onChange={(e) => setBookingId(e.target.value)}
                    placeholder="e.g. SD-2841 (leave blank if general)"
                    className="w-full px-3 py-2 text-xs bg-surface2 border border-border/20 rounded-xl text-foreground placeholder:text-text-muted/60 focus:outline-none focus:border-primary"
                  />
                )}
              </div>

              {/* Subject */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Issue Subject *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="e.g. Payment not received / Customer unreachable"
                  className="w-full px-3 py-2 text-xs bg-surface2 border border-border/20 rounded-xl text-foreground placeholder:text-text-muted/60 focus:outline-none focus:border-primary"
                />
              </div>

              {/* Description */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-text-muted">
                  Describe Your Issue *
                </label>
                <textarea
                  rows={4}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Please share complete details so our team can resolve it quickly..."
                  className="w-full px-3 py-2 text-xs bg-surface2 border border-border/20 rounded-xl text-foreground placeholder:text-text-muted/60 focus:outline-none focus:border-primary resize-none"
                />
              </div>

              {/* Actions */}
              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 rounded-xl font-semibold text-xs text-text-muted hover:text-foreground bg-surface2 border border-border/15 transition-all cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 rounded-xl font-bold text-xs text-black bg-primary hover:bg-primary/90 shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {submitting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Send size={13} />
                      Submit Ticket
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
                  Your Raised Tickets
                </span>
                <button
                  type="button"
                  onClick={fetchMyTickets}
                  disabled={loadingTickets}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={11} className={loadingTickets ? 'animate-spin' : ''} />
                  Refresh
                </button>
              </div>

              {loadingTickets ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-text-muted">
                  <Loader2 size={20} className="animate-spin text-primary" />
                  <p className="text-xs">Loading your tickets...</p>
                </div>
              ) : myTickets.length === 0 ? (
                <div className="py-10 text-center space-y-2 bg-surface2/40 rounded-xl border border-border/10 p-4">
                  <LifeBuoy size={24} className="mx-auto text-text-muted/60" />
                  <p className="text-xs font-semibold text-foreground">No tickets raised yet</p>
                  <p className="text-[11px] text-text-muted">
                    Facing an issue? Switch to &quot;+ Raise Ticket&quot; to report it.
                  </p>
                </div>
              ) : (
                myTickets.map((t) => (
                  <div
                    key={t.id}
                    className="p-3.5 rounded-xl bg-surface2/50 border border-border/15 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[10px] font-bold text-primary">
                            {t.id}
                          </span>
                          {t.booking_id && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-card border border-border/15 text-text-muted">
                              #{t.booking_id}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-foreground">{t.subject}</p>
                      </div>
                      {getStatusPill(t.status)}
                    </div>

                    <p className="text-[11px] text-text-muted whitespace-pre-wrap leading-relaxed">
                      {t.description}
                    </p>

                    {t.admin_notes && (
                      <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-[11px] space-y-0.5">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <MessageSquare size={10} /> Admin Response
                        </span>
                        <p className="text-foreground whitespace-pre-wrap">{t.admin_notes}</p>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[10px] text-text-muted pt-1 border-t border-border/10">
                      <span className="capitalize">{t.category.replace('_', ' ')} • {t.priority} priority</span>
                      <span>
                        {new Date(t.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
