'use client'

import React, { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Search, Calendar, MapPin, Phone, Car, DollarSign, User, AlertCircle, X, ChevronDown, Check, Zap, ExternalLink, FileSpreadsheet, Users, UserPlus, Trash2, Clock, BellRing, MessageSquare, Pencil } from 'lucide-react'
import { supabase } from '@/lib/supabaseClient'
import { toast } from 'sonner'
import { Booking, Driver, BookingApplication } from '../types'
import { generateInvoiceImage } from '@/lib/invoiceGenerator'
import DriverDetailModal from './DriverDetailModal'
import BookingTimelineModal from './BookingTimelineModal'
import { getMonthlyDutyHours, formatBookingDateTime } from '@/lib/utils'

export const renderBookingTypeBadge = (type?: string, duration?: string | null) => {
  const isOneWay = duration?.toLowerCase().includes('one way') || type === 'ONE WAY'
  const isMonthly = type === 'MONTHLY'
  const isHourly = type === 'HOURLY' && !isOneWay
  const dutyHours = isMonthly ? getMonthlyDutyHours(duration) : null

  let badgeClass = 'bg-slate-800 text-slate-300 border-slate-700'
  let label = type || 'N/A'

  if (isOneWay) {
    badgeClass = 'bg-amber-500/15 text-amber-400 border-amber-500/30 shadow-xs shadow-amber-500/10'
    label = type === 'OUTSTATION' ? 'OUTSTATION ONE WAY' : '➡️ ONE WAY'
  } else if (isMonthly) {
    badgeClass = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 shadow-xs shadow-emerald-500/10'
    label = '📅 MONTHLY'
  } else if (isHourly) {
    badgeClass = 'bg-amber-500/15 text-amber-400 border-amber-500/30 shadow-xs shadow-amber-500/10'
    label = '⏱️ HOURLY'
  } else if (type === 'AIRPORT DROP') {
    badgeClass = 'bg-sky-500/15 text-sky-400 border-sky-500/30'
    label = 'AIRPORT DROP'
  } else if (type === 'OUTSTATION') {
    badgeClass = 'bg-purple-500/15 text-purple-400 border-purple-500/30'
    label = 'OUTSTATION'
  } else if (type === 'WEEKLY') {
    badgeClass = 'bg-teal-500/15 text-teal-400 border-teal-500/30'
    label = 'WEEKLY'
  } else if (type === 'CORPORATE' || type === 'EVENT') {
    badgeClass = 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30'
    label = type
  }

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      <span className={`inline-block text-[9px] font-extrabold px-2 py-0.5 rounded-full border uppercase tracking-wide ${badgeClass}`}>
        {label}
      </span>
      {dutyHours && (
        <span className="inline-block text-[8px] font-bold px-1.5 py-0.5 rounded-md bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 whitespace-nowrap">
          ⏰ {dutyHours}
        </span>
      )}
    </div>
  )
}

interface BookingsTabProps {
  onRefresh: () => void
  autoApprovalEnabled?: boolean
  onToggleAutoApproval?: () => void
  updatingAutoApproval?: boolean
  mode?: 'active' | 'history'
  readApplicationIds?: string[]
  onMarkApplicationsRead?: (applicationIds: string[]) => void
  requestedReviewBookingId?: string | null
  onClearRequestedReviewBooking?: () => void
  applicationsRefreshKey?: number
}

export default function BookingsTab({
  onRefresh,
  autoApprovalEnabled = false,
  onToggleAutoApproval,
  updatingAutoApproval = false,
  mode = 'active',
  readApplicationIds = [],
  onMarkApplicationsRead,
  requestedReviewBookingId = null,
  onClearRequestedReviewBooking,
  applicationsRefreshKey = 0,
}: BookingsTabProps) {
  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'accepted' | 'completed' | 'cancelled'>('all')
  const [approvalFilter, setApprovalFilter] = useState<'all' | 'approved' | 'pending'>('all')
  const [typeFilter, setTypeFilter] = useState<'all' | 'HOURLY' | 'MONTHLY' | 'OUTSTATION'>('all')

  // Pagination & Loading States
  const [bookings, setBookings] = useState<Booking[]>([])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [totalCount, setTotalCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [exportingExcel, setExportingExcel] = useState(false)


  // Local drivers list for ID-to-name lookup and assignment modal
  const [drivers, setDrivers] = useState<Driver[]>([])

  // Client-side mount tracking for React Portal modals
  const [mounted, setMounted] = useState(false)

  // Monthly Booking Applications Review State
  const [applications, setApplications] = useState<BookingApplication[]>([])
  const [reviewingMonthlyBooking, setReviewingMonthlyBooking] = useState<Booking | null>(null)
  const [acceptingApplicationId, setAcceptingApplicationId] = useState<string | null>(null)
  const [showAddApplicant, setShowAddApplicant] = useState(false)
  const [applicantDriverSearch, setApplicantDriverSearch] = useState('')
  const [addApplicantFilter, setAddApplicantFilter] = useState<'all' | 'verified' | 'online'>('all')
  const [addingDriverId, setAddingDriverId] = useState<string | null>(null)
  const [removingApplicationId, setRemovingApplicationId] = useState<string | null>(null)

  // Create Booking Modal State
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [phone, setPhone] = useState('')
  const [pickup, setPickup] = useState('')
  const [drop, setDrop] = useState('')
  const [startDate, setStartDate] = useState('')
  const [startTime, setStartTime] = useState('')
  const [tripType, setTripType] = useState<Booking['type']>('HOURLY')
  const [vehicleClass, setVehicleClass] = useState('Sedan')
  const [vehicleModel, setVehicleModel] = useState('')
  const [durationValue, setDurationValue] = useState('8')
  const [monthlyDailyHours, setMonthlyDailyHours] = useState('8')
  const [fare, setFare] = useState('')
  const [specialInstructions, setSpecialInstructions] = useState('')
  const [bookingComments, setBookingComments] = useState('')
  const [bookingSpoc, setBookingSpoc] = useState('')
  const [bookingRevenue, setBookingRevenue] = useState('')
  const [bookingClientFeedback, setBookingClientFeedback] = useState('')
  const [bookingDriverFeedback, setBookingDriverFeedback] = useState('')
  const [adminApproved, setAdminApproved] = useState(false)

  // Booking Comments, SPOC, Payment Status, Revenue & Feedback metadata state (persisted via system_settings booking_meta:<id>)
  type BookingPaymentStatus = 'completed' | 'driver_pending' | 'customer_pending'
  type BookingMeta = {
    comments?: string
    spoc?: string
    paymentStatus?: BookingPaymentStatus
    revenue?: string
    clientFeedback?: string
    driverFeedback?: string
  }
  type InlineMetaField = 'comments' | 'spoc'

  const isValidPaymentStatus = (val: any): val is BookingPaymentStatus =>
    val === 'completed' || val === 'driver_pending' || val === 'customer_pending'
  const formatPaymentStatusLabel = (val?: string | null) => {
    if (val === 'completed') return 'Completed'
    if (val === 'driver_pending') return 'Driver Pending'
    if (val === 'customer_pending') return 'Customer Pending'
    return ''
  }
  const parseBookingMeta = (rawValue: string): BookingMeta | null => {
    try {
      const parsed = JSON.parse(rawValue)
      if (!parsed || typeof parsed !== 'object') return null
      return {
        comments: typeof parsed.comments === 'string' ? parsed.comments : '',
        spoc: typeof parsed.spoc === 'string' ? parsed.spoc : '',
        paymentStatus: isValidPaymentStatus(parsed.paymentStatus) ? parsed.paymentStatus : undefined,
        revenue:
          typeof parsed.revenue === 'number'
            ? String(parsed.revenue)
            : typeof parsed.revenue === 'string'
              ? parsed.revenue
              : '',
        clientFeedback: typeof parsed.clientFeedback === 'string' ? parsed.clientFeedback : '',
        driverFeedback: typeof parsed.driverFeedback === 'string' ? parsed.driverFeedback : '',
      }
    } catch {
      return null
    }
  }

  const [bookingMetaMap, setBookingMetaMap] = useState<Record<string, BookingMeta>>({})
  const [inlineEdit, setInlineEdit] = useState<{ bookingId: string; field: InlineMetaField; value: string } | null>(null)
  const [savingInlineMeta, setSavingInlineMeta] = useState(false)
  const [creating, setCreating] = useState(false)
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null)
  const [distance, setDistance] = useState('N/A')
  const [status, setStatus] = useState<Booking['status']>('available')
  const [tripStatus, setTripStatus] = useState('not_started')
  const [paymentType, setPaymentType] = useState<BookingPaymentStatus>('customer_pending')
  const [invoiceId, setInvoiceId] = useState('')
  const [driverId, setDriverId] = useState<string | null>(null)

  // Driver Assignment Modal State
  const [assigningBooking, setAssigningBooking] = useState<Booking | null>(null)
  const [assigning, setAssigning] = useState(false)
  const [driverSearchTerm, setDriverSearchTerm] = useState('')

  // Viewing Invoice Modal State
  const [viewingInvoice, setViewingInvoice] = useState<string | null>(null)

  // Viewing Status Timeline Modal State
  const [viewingTimelineBooking, setViewingTimelineBooking] = useState<Booking | null>(null)

  // Viewing Driver Details Modal State
  const [viewingDriverDetail, setViewingDriverDetail] = useState<Driver | null>(null)
  const [viewingDriverBooking, setViewingDriverBooking] = useState<Booking | null>(null)

  // Fetch Drivers for assignment & lookup once (with complete profiles and documents)
  const fetchAllDrivers = async () => {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*, driver_profiles(*), driver_documents(*)')
        .eq('role', 'DRIVER')
      if (error) throw error
      setDrivers((data || []) as Driver[])
    } catch (err) {
      console.error('Error fetching drivers for bookings:', err)
    }
  }

  // Fetch all driver applications for monthly bookings
  const fetchApplications = async () => {
    try {
      const { data, error } = await supabase
        .from('booking_applications')
        .select('*')
        .order('created_at', { ascending: false })

      if (error) {
        console.warn('Note: booking_applications query error or table not yet migrated:', error.message)
        return
      }
      setApplications((data || []) as BookingApplication[])
    } catch (err) {
      console.error('Error fetching booking applications:', err)
    }
  }

  // Open Driver Details Modal and fetch latest updates
  const handleViewDriver = async (driver: Driver, booking?: Booking) => {
    setViewingDriverBooking(booking || null)
    setViewingDriverDetail(driver)
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*, driver_profiles(*), driver_documents(*)')
        .eq('id', driver.id)
        .single()
      if (data && !error) {
        setViewingDriverDetail(data as Driver)
      }
    } catch (err) {
      console.error('Error fetching latest driver details:', err)
    }
  }

  // Fetch booking-specific Comments & SPOC metadata from system_settings
  const fetchBookingMetaForIds = async (bookingIds: string[]) => {
    if (!bookingIds || bookingIds.length === 0) return
    try {
      const keys = bookingIds.map((id) => `booking_meta:${id}`)
      const { data, error } = await supabase
        .from('system_settings')
        .select('key, value')
        .in('key', keys)

      if (error || !data) return
      const nextEntries: Record<string, BookingMeta> = {}
      data.forEach((row: { key: string; value: string }) => {
        const id = row.key.replace(/^booking_meta:/, '')
        const parsed = parseBookingMeta(row.value)
        if (parsed) {
          nextEntries[id] = parsed
        }
      })
      setBookingMetaMap((prev) => ({ ...prev, ...nextEntries }))
    } catch (err) {
      console.warn('Error fetching booking meta:', err)
    }
  }

  const saveBookingMeta = async (
    bookingId: string,
    patch: Partial<BookingMeta>
  ) => {
    const existing = bookingMetaMap[bookingId] || {}
    const merged: BookingMeta = {
      comments: patch.comments !== undefined ? patch.comments.trim() : (existing.comments || ''),
      spoc: patch.spoc !== undefined ? patch.spoc.trim() : (existing.spoc || ''),
      paymentStatus: patch.paymentStatus !== undefined ? patch.paymentStatus : existing.paymentStatus,
      revenue: patch.revenue !== undefined ? patch.revenue.trim() : (existing.revenue || ''),
      clientFeedback: patch.clientFeedback !== undefined ? patch.clientFeedback.trim() : (existing.clientFeedback || ''),
      driverFeedback: patch.driverFeedback !== undefined ? patch.driverFeedback.trim() : (existing.driverFeedback || ''),
    }
    setBookingMetaMap((prev) => ({ ...prev, [bookingId]: merged }))
    const { error } = await supabase
      .from('system_settings')
      .upsert(
        {
          key: `booking_meta:${bookingId}`,
          value: JSON.stringify(merged),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'key' }
      )
    if (error) throw error
    return merged
  }

  const handleSaveInlineMeta = async () => {
    if (!inlineEdit) return
    setSavingInlineMeta(true)
    try {
      await saveBookingMeta(inlineEdit.bookingId, {
        [inlineEdit.field]: inlineEdit.value,
      })
      toast.success(
        inlineEdit.field === 'comments'
          ? `Comments updated for ${inlineEdit.bookingId}`
          : `SPOC updated for ${inlineEdit.bookingId}`
      )
      setInlineEdit(null)
    } catch (err: any) {
      console.error('Error saving inline booking meta:', err)
      toast.error(err.message || 'Failed to save changes')
    } finally {
      setSavingInlineMeta(false)
    }
  }

  const spocSuggestions = Array.from(
    new Set(
      [
        ...drivers.map((d) => {
          const prof = Array.isArray(d.driver_profiles) ? d.driver_profiles[0] : d.driver_profiles
          return d.managed_by || prof?.managed_by || ''
        }),
        ...Object.values(bookingMetaMap).map((m) => m.spoc || ''),
      ]
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).sort()

  // Fetch paginated, filtered bookings
  const fetchBookingsLocal = async () => {
    setLoading(true)
    try {
      let query = supabase
        .from('bookings')
        .select('*', { count: 'exact' })
        .or('is_fake.is.null,is_fake.eq.false')

      // 1. Apply Search Filter
      if (searchTerm.trim()) {
        const term = `%${searchTerm.trim()}%`
        query = query.or(`id.ilike.${term},customer_name.ilike.${term},phone.ilike.${term},vehicle.ilike.${term}`)
      }

      // 2. Apply Status Filter
      if (mode === 'history') {
        if (statusFilter === 'all') {
          // Both completed and cancelled
          query = query.or('status.eq.completed,trip_status.eq.cancelled,trip_status.eq.cancelled_by_driver')
        } else if (statusFilter === 'completed') {
          query = query.eq('status', 'completed')
            .not('trip_status', 'eq', 'cancelled')
            .not('trip_status', 'eq', 'cancelled_by_driver')
        } else if (statusFilter === 'cancelled') {
          query = query.in('trip_status', ['cancelled_by_driver', 'cancelled'])
        }
      } else {
        // Active mode: strictly active rides only (never completed or cancelled)
        if (statusFilter === 'all') {
          query = query
            .not('status', 'eq', 'completed')
            .not('trip_status', 'eq', 'cancelled')
            .not('trip_status', 'eq', 'cancelled_by_driver')
        } else if (statusFilter === 'available') {
          query = query.eq('status', 'available')
        } else if (statusFilter === 'accepted') {
          query = query.eq('status', 'accepted')
            .not('trip_status', 'eq', 'cancelled')
            .not('trip_status', 'eq', 'cancelled_by_driver')
        }
      }

      // 3. Apply Type Filter
      if (typeFilter !== 'all') {
        query = query.eq('type', typeFilter)
      }

      // 4. Apply Approval Filter
      if (approvalFilter !== 'all') {
        query = query.eq('admin_approved', approvalFilter === 'approved')
      }

      // 5. Sorting & Range
      const from = (page - 1) * pageSize
      const to = from + pageSize - 1

      const { data, count, error } = await query
        .order('created_at', { ascending: false })
        .range(from, to)

      if (error) throw error

      const loadedBookings = (data || []) as Booking[]
      setBookings(loadedBookings)
      setTotalCount(count || 0)
      fetchBookingMetaForIds(loadedBookings.map((b) => b.id))
    } catch (err: any) {
      console.error('Error fetching bookings:', err)
      toast.error('Failed to load bookings from database.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setMounted(true)
    fetchAllDrivers()
    fetchApplications()
  }, [])

  // Sync applications whenever AdminDashboard signals a new application update
  useEffect(() => {
    if (applicationsRefreshKey > 0) {
      fetchApplications()
    }
  }, [applicationsRefreshKey])

  // Open Monthly Booking Applications modal when jumped to from Notification Popup or Overview
  useEffect(() => {
    if (!requestedReviewBookingId) return
    let cancelled = false

    const openRequestedBooking = async () => {
      await fetchApplications()
      const existing = bookings.find((b) => b.id === requestedReviewBookingId)
      if (existing) {
        if (!cancelled) {
          setReviewingMonthlyBooking(existing)
          onClearRequestedReviewBooking?.()
        }
        return
      }
      try {
        const { data } = await supabase
          .from('bookings')
          .select('*')
          .eq('id', requestedReviewBookingId)
          .maybeSingle()
        if (!cancelled && data) {
          setReviewingMonthlyBooking(data as Booking)
        }
      } catch (err) {
        console.warn('Could not load requested monthly booking:', err)
      } finally {
        if (!cancelled) onClearRequestedReviewBooking?.()
      }
    }

    openRequestedBooking()
    return () => {
      cancelled = true
    }
  }, [requestedReviewBookingId])

  const getUnreadAppsForBooking = (b: Booking) => {
    if (b.type !== 'MONTHLY') return []
    if (b.driver_id || b.status === 'completed' || b.trip_status === 'cancelled' || b.trip_status === 'cancelled_by_driver') {
      return []
    }
    return applications.filter(
      (a) => a.booking_id === b.id && a.status === 'pending' && !readApplicationIds.includes(a.id)
    )
  }

  // Lock body scroll and listen for Escape key when any modal is open
  useEffect(() => {
    const isModalOpen = Boolean(
      reviewingMonthlyBooking ||
      showCreateModal ||
      assigningBooking ||
      viewingInvoice
    )

    if (isModalOpen) {
      const prevOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (showAddApplicant) setShowAddApplicant(false)
          else if (reviewingMonthlyBooking) setReviewingMonthlyBooking(null)
          else if (assigningBooking) setAssigningBooking(null)
          else if (viewingInvoice) setViewingInvoice(null)
          else if (showCreateModal) handleCloseModal()
        }
      }

      window.addEventListener('keydown', handleKeyDown)
      return () => {
        document.body.style.overflow = prevOverflow
        window.removeEventListener('keydown', handleKeyDown)
      }
    }
  }, [reviewingMonthlyBooking, showAddApplicant, showCreateModal, assigningBooking, viewingInvoice])

  // Reset add applicant view when reviewingMonthlyBooking closes or changes
  useEffect(() => {
    if (!reviewingMonthlyBooking) {
      setShowAddApplicant(false)
      setApplicantDriverSearch('')
      setAddApplicantFilter('all')
    }
  }, [reviewingMonthlyBooking])

  useEffect(() => {
    fetchBookingsLocal()
  }, [page, pageSize, searchTerm, statusFilter, approvalFilter, typeFilter, mode])

  useEffect(() => {
    setStatusFilter('all')
    setTypeFilter('all')
    setPage(1)
  }, [mode])

  useEffect(() => {
    if (!assigningBooking) {
      setDriverSearchTerm('')
    }
  }, [assigningBooking])

  // Custom filters state updater to reset page to 1
  const handleSearchChange = (val: string) => {
    setSearchTerm(val)
    setPage(1)
  }

  const handleStatusFilterChange = (val: typeof statusFilter) => {
    setStatusFilter(val)
    setPage(1)
  }

  const handleApprovalFilterChange = (val: typeof approvalFilter) => {
    setApprovalFilter(val)
    setPage(1)
  }

  const handleTypeFilterChange = (val: typeof typeFilter) => {
    setTypeFilter(val)
    setPage(1)
  }

  // Wrapper to refresh parent statistics and local list
  const refreshAll = () => {
    onRefresh()
    fetchBookingsLocal()
    fetchAllDrivers() // Also keep drivers list updated
    fetchApplications() // Keep monthly applications updated
  }

  const filteredBookings = bookings

  // Format Helper
  const formatTime = (timeStr: string) => {
    try {
      const date = new Date(timeStr)
      if (isNaN(date.getTime())) return timeStr
      return date.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch {
      return timeStr
    }
  }

  // Create Booking Action
  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!customerName || !phone || !pickup || !fare) {
      toast.error('Please fill out all required fields')
      return
    }

    setCreating(true)
    const bookingId = 'SD-' + Math.floor(1000 + Math.random() * 9000)
    const isMonthly = tripType === 'MONTHLY'
    const finalTime = startTime || (isMonthly ? '10:00' : '')
    const formattedDateTime = startDate && finalTime
      ? (isMonthly ? `Interview: ${startDate} ${finalTime}` : `${startDate} ${finalTime}`)
      : (startDate ? (isMonthly ? `Interview: ${startDate} 10:00` : startDate) : 'Immediate')
    const formattedDuration = tripType === 'HOURLY'
      ? `${durationValue} Hours`
      : tripType === 'MONTHLY'
        ? `${durationValue} Days x ${monthlyDailyHours || '8'} hrs/day`
        : `${durationValue} Days`
    const vehicleString = `${vehicleClass}${vehicleModel ? ` (${vehicleModel})` : ''}`

    const payload = {
      id: bookingId,
      customer_name: customerName,
      phone: phone,
      pickup: pickup,
      drop: drop || 'Local Trip',
      date_time: formattedDateTime,
      duration: formattedDuration,
      distance: tripType === 'OUTSTATION' ? 'Estimated' : 'N/A',
      fare: Number(fare),
      vehicle: vehicleString,
      special_instructions: specialInstructions || null,
      status: 'available',
      type: tripType,
      driver_id: null,
      admin_approved: adminApproved,
    }

    try {
      const { error } = await supabase.from('bookings').insert(payload)
      if (error) throw error

      if (
        bookingComments.trim() ||
        bookingSpoc.trim() ||
        bookingRevenue.trim() ||
        bookingClientFeedback.trim() ||
        bookingDriverFeedback.trim()
      ) {
        await saveBookingMeta(bookingId, {
          comments: bookingComments,
          spoc: bookingSpoc,
          revenue: bookingRevenue,
          clientFeedback: bookingClientFeedback,
          driverFeedback: bookingDriverFeedback,
        }).catch((metaErr) => console.warn('Meta save warning:', metaErr))
      }

      toast.success(`Booking ${bookingId} created successfully!`)
      setShowCreateModal(false)

      // Trigger Twilio SMS / WhatsApp Notification to Admin
      fetch('/api/notify-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ booking: payload, booking_id: bookingId }),
      }).catch((notifyErr) => {
        console.error('Failed to trigger admin notification:', notifyErr)
      })

      // If approved immediately, send push notifications to drivers
      if (adminApproved) {
        const getSessionAndNotify = async () => {
          try {
            const sessionResult = await supabase.auth.getSession()
            const token = sessionResult.data.session?.access_token

            const response = await fetch('/api/notify-drivers', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { 'Authorization': `Bearer ${token}` } : {})
              },
              body: JSON.stringify({ booking_id: bookingId }),
            })

            if (!response.ok) {
              const errData = await response.json().catch(() => ({}))
              console.error('Push notification dispatch failed:', errData.error || response.statusText)
            } else {
              const data = await response.json()
              console.log('Push notifications dispatched successfully:', data)
            }
          } catch (err) {
            console.error('Failed to trigger push notifications:', err)
          }
        }

        getSessionAndNotify()
      }

      // Reset Form
      setCustomerName('')
      setPhone('')
      setPickup('')
      setDrop('')
      setStartDate('')
      setStartTime('')
      setVehicleModel('')
      setFare('')
      setSpecialInstructions('')
      setBookingComments('')
      setBookingSpoc('')
      setBookingRevenue('')
      setBookingClientFeedback('')
      setBookingDriverFeedback('')
      setAdminApproved(false)

      refreshAll()
    } catch (err: any) {
      console.error('Error creating booking:', err)
      toast.error(err.message || 'Failed to create booking')
    } finally {
      setCreating(false)
    }
  }

  const handleCloseModal = () => {
    setShowCreateModal(false)
    setEditingBooking(null)
    setCustomerName('')
    setPhone('')
    setPickup('')
    setDrop('')
    setStartDate('')
    setStartTime('')
    setVehicleClass('Sedan')
    setVehicleModel('')
    setDurationValue('8')
    setMonthlyDailyHours('8')
    setFare('')
    setSpecialInstructions('')
    setBookingComments('')
    setBookingSpoc('')
    setBookingRevenue('')
    setBookingClientFeedback('')
    setBookingDriverFeedback('')
    setAdminApproved(false)
    setDistance('N/A')
    setStatus('available')
    setTripStatus('not_started')
    setPaymentType('customer_pending')
    setInvoiceId('')
    setDriverId(null)
  }

  const handleEditBookingClick = (b: Booking) => {
    setEditingBooking(b)
    setCustomerName(b.customer_name || '')
    setPhone(b.phone || '')
    setPickup(b.pickup || '')
    setDrop(b.drop || '')
    setFare(b.fare ? b.fare.toString() : '')
    setSpecialInstructions(b.special_instructions || '')
    setBookingComments(bookingMetaMap[b.id]?.comments ?? b.comments ?? '')
    setBookingSpoc(bookingMetaMap[b.id]?.spoc ?? b.spoc ?? '')
    setBookingRevenue(
      bookingMetaMap[b.id]?.revenue ??
        (b.revenue !== undefined && b.revenue !== null ? String(b.revenue) : '')
    )
    setBookingClientFeedback(bookingMetaMap[b.id]?.clientFeedback ?? b.client_feedback ?? '')
    setBookingDriverFeedback(bookingMetaMap[b.id]?.driverFeedback ?? b.driver_feedback ?? '')
    setAdminApproved(b.admin_approved || false)
    setTripType(b.type || 'HOURLY')
    setDistance(b.distance || 'N/A')
    setStatus(b.status || 'available')
    setTripStatus(b.trip_status || 'not_started')
    const metaPayment = bookingMetaMap[b.id]?.paymentStatus
    if (isValidPaymentStatus(metaPayment)) {
      setPaymentType(metaPayment)
    } else if (
      b.payment_type === 'CASH' ||
      b.payment_type === 'QR' ||
      b.trip_status === 'payment_received' ||
      b.trip_status === 'completed' ||
      b.status === 'completed'
    ) {
      setPaymentType('completed')
    } else {
      setPaymentType('customer_pending')
    }
    setInvoiceId(b.invoice_id || '')
    setDriverId(b.driver_id || null)

    // Parse date and time from b.date_time
    if (b.date_time && b.date_time !== 'Immediate') {
      const isMonthlyBooking = b.type === 'MONTHLY' || /^interview:/i.test(b.date_time)
      const cleanDT = b.date_time.replace(/^[a-zA-Z\s]+:\s*/i, '').trim()
      const match = cleanDT.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s]+(\d{1,2}:\d{2}))?/)
      if (match) {
        setStartDate(match[1])
        setStartTime(match[2] || (isMonthlyBooking ? '10:00' : ''))
      } else {
        const parts = cleanDT.split(' ')
        setStartDate(parts[0] || '')
        setStartTime(parts[1] || (isMonthlyBooking ? '10:00' : ''))
      }
    } else {
      setStartDate('')
      setStartTime('')
    }

    // Parse duration (e.g., "8 Hours" or "2 Days" or "30 Days x 8 hrs/day")
    if (b.duration) {
      const match = b.duration.match(/^(\d+)/)
      if (match) {
        setDurationValue(match[1])
      } else {
        setDurationValue('8')
      }
      const hrsMatch = b.duration.match(/(?:x\s*|×\s*)?(\d+)\s*(?:hrs?|hours)(?:\/day)?/i)
      if (hrsMatch) {
        setMonthlyDailyHours(hrsMatch[1])
      } else {
        setMonthlyDailyHours('8')
      }
    } else {
      setDurationValue('8')
      setMonthlyDailyHours('8')
    }

    // Parse vehicle category and model (e.g. "Sedan (Ciaz)" or "Hatchback")
    if (b.vehicle) {
      const match = b.vehicle.match(/^([^(]+)(?:\s*\(([^)]+)\))?$/)
      if (match) {
        setVehicleClass(match[1].trim())
        setVehicleModel(match[2] ? match[2].trim() : '')
      } else {
        setVehicleClass('Sedan')
        setVehicleModel('')
      }
    } else {
      setVehicleClass('Sedan')
      setVehicleModel('')
    }

    setShowCreateModal(true)
  }

  const handleUpdateBooking = async () => {
    if (!editingBooking) return
    if (!customerName || !phone || !pickup || !fare) {
      toast.error('Please fill out all required fields')
      return
    }

    setCreating(true)
    const isMonthly = tripType === 'MONTHLY'
    const finalTime = startTime || (isMonthly ? '10:00' : '')
    const formattedDateTime = startDate && finalTime
      ? (isMonthly ? `Interview: ${startDate} ${finalTime}` : `${startDate} ${finalTime}`)
      : (startDate ? (isMonthly ? `Interview: ${startDate} 10:00` : startDate) : 'Immediate')
    const formattedDuration = tripType === 'HOURLY'
      ? `${durationValue} Hours`
      : tripType === 'MONTHLY'
        ? `${durationValue} Days x ${monthlyDailyHours || '8'} hrs/day`
        : `${durationValue} Days`
    const vehicleString = `${vehicleClass}${vehicleModel ? ` (${vehicleModel})` : ''}`

    // Automatically set status to 'accepted' if a driver is assigned and status was 'available'
    let finalStatus = status
    if (driverId && status === 'available') {
      finalStatus = 'accepted'
    } else if (!driverId && status === 'accepted') {
      finalStatus = 'available'
    }

    const payload = {
      customer_name: customerName,
      phone: phone,
      pickup: pickup,
      drop: drop || 'Local Trip',
      date_time: formattedDateTime,
      duration: formattedDuration,
      distance: distance || (tripType === 'OUTSTATION' ? 'Estimated' : 'N/A'),
      fare: Number(fare),
      vehicle: vehicleString,
      special_instructions: specialInstructions || null,
      type: tripType,
      admin_approved: adminApproved,
      status: finalStatus,
      trip_status: tripStatus,
      invoice_id: invoiceId || null,
      driver_id: driverId || null,
    }

    try {
      const { error } = await supabase
        .from('bookings')
        .update(payload)
        .eq('id', editingBooking.id)

      if (error) throw error

      await saveBookingMeta(editingBooking.id, {
        comments: bookingComments,
        spoc: bookingSpoc,
        paymentStatus: paymentType,
        revenue: bookingRevenue,
        clientFeedback: bookingClientFeedback,
        driverFeedback: bookingDriverFeedback,
      }).catch((metaErr) => console.warn('Meta update warning:', metaErr))

      toast.success(`Booking ${editingBooking.id} updated successfully!`)
      handleCloseModal()
      refreshAll()
    } catch (err: any) {
      console.error('Error updating booking:', err)
      toast.error(err.message || 'Failed to update booking')
    } finally {
      setCreating(false)
    }
  }

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault()
    if (editingBooking) {
      await handleUpdateBooking()
    } else {
      await handleCreateBooking(e)
    }
  }

  // Assign Driver Action
  const handleAssignDriver = async (driverId: string | null) => {
    if (!assigningBooking) return
    setAssigning(true)

    try {
      // 1. Update Booking
      const { error } = await supabase
        .from('bookings')
        .update({
          driver_id: driverId,
          status: driverId ? 'accepted' : 'available',
        })
        .eq('id', assigningBooking.id)

      if (error) throw error

      // 2. If assigning, insert system notification for driver
      if (driverId) {
        const selectedDriver = drivers.find((d) => d.id === driverId)
        const driverName = selectedDriver ? `${selectedDriver.full_name}` : 'Driver'

        await supabase.from('notifications').insert({
          driver_id: driverId,
          title: 'Booking Assigned by Admin',
          description: `Admin assigned booking ${assigningBooking.id} to you. Trip: ${assigningBooking.pickup} to ${assigningBooking.drop}.`,
          time: 'Just now',
          type: 'booking',
          read: false,
        })

        toast.success(`Booking ${assigningBooking.id} assigned to ${driverName}`)
      } else {
        toast.success(`Driver unassigned. Booking ${assigningBooking.id} is now available.`)
      }

      setAssigningBooking(null)
      refreshAll()
    } catch (err: any) {
      console.error('Error assigning driver:', err)
      toast.error(err.message || 'Failed to update assignment')
    } finally {
      setAssigning(false)
    }
  }

  // Accept Monthly Booking Application Action
  const handleAcceptApplication = async (app: BookingApplication) => {
    if (!reviewingMonthlyBooking) return
    setAcceptingApplicationId(app.id)
    try {
      // 1. Update Booking driver_id and status
      const { error: bookingErr } = await supabase
        .from('bookings')
        .update({
          driver_id: app.driver_id,
          status: 'accepted',
        })
        .eq('id', reviewingMonthlyBooking.id)

      if (bookingErr) throw bookingErr

      // 2. Mark this application as 'accepted'
      await supabase
        .from('booking_applications')
        .update({ status: 'accepted' })
        .eq('id', app.id)

      // 3. Mark all other applications for this booking as 'rejected'
      await supabase
        .from('booking_applications')
        .update({ status: 'rejected' })
        .eq('booking_id', reviewingMonthlyBooking.id)
        .neq('id', app.id)

      // 4. Send notification to the accepted driver
      const selectedDriver = drivers.find((d) => d.id === app.driver_id)
      const driverName = selectedDriver ? selectedDriver.full_name : 'Driver'

      await supabase.from('notifications').insert({
        driver_id: app.driver_id,
        title: 'Monthly Booking Application Accepted! 🎉',
        description: `Congratulations! Admin selected you for monthly booking #${reviewingMonthlyBooking.id} (${reviewingMonthlyBooking.vehicle}). Pickup: ${reviewingMonthlyBooking.pickup}.`,
        time: 'Just now',
        type: 'booking',
        read: false,
      })

      toast.success(`Application accepted! Monthly booking #${reviewingMonthlyBooking.id} assigned to ${driverName}.`)
      const relatedAppIds = applications
        .filter((a) => a.booking_id === reviewingMonthlyBooking.id)
        .map((a) => a.id)
      if (relatedAppIds.length > 0) {
        onMarkApplicationsRead?.(relatedAppIds)
      }
      setReviewingMonthlyBooking(null)
      refreshAll()
    } catch (err: any) {
      console.error('Error accepting application:', err)
      toast.error(err.message || 'Failed to accept application')
    } finally {
      setAcceptingApplicationId(null)
    }
  }

  // Add Driver to Monthly Booking Applicants Action (Admin)
  const handleAddDriverToApplicants = async (driver: Driver) => {
    if (!reviewingMonthlyBooking) return
    setAddingDriverId(driver.id)
    try {
      const sessionResult = await supabase.auth.getSession()
      const token = sessionResult.data.session?.access_token

      const res = await fetch('/api/admin/manage-booking-applicant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          booking_id: reviewingMonthlyBooking.id,
          driver_id: driver.id,
          action: 'add',
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to add driver to applicant list')
      }

      toast.success(`${driver.full_name} added to applicant list!`)
      await fetchApplications()
    } catch (err: any) {
      console.error('Error adding driver to applicant list:', err)
      // Fallback direct attempt via supabase client
      try {
        const { error: directErr } = await supabase.from('booking_applications').insert({
          booking_id: reviewingMonthlyBooking.id,
          driver_id: driver.id,
          status: 'pending',
        })
        if (!directErr) {
          toast.success(`${driver.full_name} added to applicant list!`)
          await fetchApplications()
          return
        }
      } catch (fallbackErr) {}
      toast.error(err.message || 'Failed to add driver to applicant list')
    } finally {
      setAddingDriverId(null)
    }
  }

  // Remove Driver from Monthly Booking Applicants Action (Admin)
  const handleRemoveApplicant = async (app: BookingApplication, driverName: string) => {
    if (!confirm(`Are you sure you want to remove ${driverName} from the applicant list?`)) return
    setRemovingApplicationId(app.id)
    try {
      const sessionResult = await supabase.auth.getSession()
      const token = sessionResult.data.session?.access_token

      const res = await fetch('/api/admin/manage-booking-applicant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          booking_id: app.booking_id,
          driver_id: app.driver_id,
          action: 'remove',
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to remove applicant')
      }

      toast.success(`${driverName} removed from applicant list.`)
      onMarkApplicationsRead?.([app.id])
      await fetchApplications()
    } catch (err: any) {
      console.error('Error removing applicant:', err)
      try {
        const { error: directErr } = await supabase.from('booking_applications').delete().eq('id', app.id)
        if (!directErr) {
          toast.success(`${driverName} removed from applicant list.`)
          onMarkApplicationsRead?.([app.id])
          await fetchApplications()
          return
        }
      } catch (fallbackErr) {}
      toast.error(err.message || 'Failed to remove applicant')
    } finally {
      setRemovingApplicationId(null)
    }
  }

  // Update Status Action
  const handleUpdateStatus = async (bookingId: string, status: Booking['status']) => {
    try {
      const { error } = await supabase
        .from('bookings')
        .update({ status })
        .eq('id', bookingId)

      if (error) throw error
      toast.success(`Booking ${bookingId} status updated to ${status}`)
      refreshAll()
    } catch (err: any) {
      console.error('Error updating status:', err)
      toast.error(err.message || 'Failed to update status')
    }
  }

  // Update Trip Status by Admin Action
  const handleAdminUpdateTripStatus = async (bookingId: string, tripStatus: string) => {
    try {
      const updates: any = { trip_status: tripStatus }

      // Map main status based on selected trip status
      if (tripStatus === 'completed' || tripStatus === 'cancelled_by_driver' || tripStatus === 'cancelled') {
        updates.status = 'completed'
      } else {
        updates.status = 'accepted'
      }

      // Generate invoice_id if transitioning to invoice_generated, payment_received, or completed and none exists
      const booking = bookings.find((b) => b.id === bookingId)
      if (
        (tripStatus === 'invoice_generated' || tripStatus === 'payment_received' || tripStatus === 'completed') &&
        (!booking || !booking.invoice_id)
      ) {
        const generatedInvoiceId = `INV-${bookingId}-${Math.floor(1000 + Math.random() * 9000)}`
        updates.invoice_id = generatedInvoiceId

        if (booking) {
          const assignedDriver = drivers.find((d) => d.id === booking.driver_id)
          updates.invoice_image = await generateInvoiceImage({
            id: booking.id,
            customerName: booking.customer_name,
            phone: booking.phone,
            pickup: booking.pickup,
            drop: booking.drop,
            dateTime: booking.date_time,
            fare: booking.fare,
            vehicle: booking.vehicle,
            invoiceId: generatedInvoiceId,
            driverName: assignedDriver ? assignedDriver.full_name : null,
            duration: booking.duration,
            type: booking.type,
          })
        }
      }

      const { error } = await supabase
        .from('bookings')
        .update(updates)
        .eq('id', bookingId)

      if (error) throw error
      toast.success(`Booking ${bookingId} status updated to ${tripStatus}`)
      refreshAll()
    } catch (err: any) {
      console.error('Error updating trip status:', err)
      toast.error(err.message || 'Failed to update trip status')
    }
  }

  // Approve Booking Action
  const handleApproveBooking = async (bookingId: string) => {
    try {
      const { error } = await supabase
        .from('bookings')
        .update({ admin_approved: true })
        .eq('id', bookingId)

      if (error) throw error
      toast.success(`Booking ${bookingId} approved successfully!`)

      // Trigger push notifications
      const getSessionAndNotify = async () => {
        try {
          const sessionResult = await supabase.auth.getSession()
          const token = sessionResult.data.session?.access_token

          const response = await fetch('/api/notify-drivers', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(token ? { 'Authorization': `Bearer ${token}` } : {})
            },
            body: JSON.stringify({ booking_id: bookingId }),
          })

          if (!response.ok) {
            const errData = await response.json().catch(() => ({}))
            console.error('Push notification dispatch failed:', errData.error || response.statusText)
          } else {
            const data = await response.json()

            console.log('Push notifications dispatched successfully:', data)
          }
        } catch (err) {
          console.error('Failed to trigger push notifications:', err)
        }
      }

      getSessionAndNotify()

      refreshAll()
    } catch (err: any) {
      console.error('Error approving booking:', err)
      toast.error(err.message || 'Failed to approve booking')
    }
  }

  // Unapprove Booking Action
  const handleUnapproveBooking = async (bookingId: string) => {
    try {
      const { error } = await supabase
        .from('bookings')
        .update({ admin_approved: false })
        .eq('id', bookingId)

      if (error) throw error
      toast.success(`Booking ${bookingId} unapproved successfully!`)
      refreshAll()
    } catch (err: any) {
      console.error('Error unapproving booking:', err)
      toast.error(err.message || 'Failed to unapprove booking')
    }
  }

  // Delete Booking Action
  const handleDeleteBooking = async (bookingId: string) => {
    if (!window.confirm(`Are you sure you want to permanently delete booking ${bookingId}?`)) {
      return
    }
    try {
      const { error } = await supabase
        .from('bookings')
        .delete()
        .eq('id', bookingId)

      if (error) throw error
      toast.success(`Booking ${bookingId} deleted successfully!`)
      refreshAll()
    } catch (err: any) {
      console.error('Error deleting booking:', err)
      toast.error(err.message || 'Failed to delete booking')
    }
  }

  // Export Bookings Data to Excel
  const handleExportExcel = async () => {
    setExportingExcel(true)
    const toastId = toast.loading('Generating Excel export...')
    try {
      let query = supabase
        .from('bookings')
        .select('*')
        .or('is_fake.is.null,is_fake.eq.false')

      // 1. Apply Search Filter if entered
      if (searchTerm.trim()) {
        const term = `%${searchTerm.trim()}%`
        query = query.or(`id.ilike.${term},customer_name.ilike.${term},phone.ilike.${term},vehicle.ilike.${term}`)
      }

      // 2. Apply Mode & Status Filter
      if (mode === 'history') {
        if (statusFilter === 'all') {
          query = query.or('status.eq.completed,trip_status.eq.cancelled,trip_status.eq.cancelled_by_driver')
        } else if (statusFilter === 'completed') {
          query = query.eq('status', 'completed')
            .not('trip_status', 'eq', 'cancelled')
            .not('trip_status', 'eq', 'cancelled_by_driver')
        } else if (statusFilter === 'cancelled') {
          query = query.in('trip_status', ['cancelled_by_driver', 'cancelled'])
        }
      } else {
        if (statusFilter === 'all') {
          query = query
            .not('status', 'eq', 'completed')
            .not('trip_status', 'eq', 'cancelled')
            .not('trip_status', 'eq', 'cancelled_by_driver')
        } else if (statusFilter === 'available') {
          query = query.eq('status', 'available')
        } else if (statusFilter === 'accepted') {
          query = query.eq('status', 'accepted')
            .not('trip_status', 'eq', 'cancelled')
            .not('trip_status', 'eq', 'cancelled_by_driver')
        }
      }

      const { data, error } = await query.order('created_at', { ascending: false })

      if (error) throw error

      if (!data || data.length === 0) {
        toast.info('No bookings found to export.', { id: toastId })
        return
      }

      // Fetch booking comments, SPOC, payment status, revenue & feedback metadata for exported rows
      const exportMetaMap: Record<string, BookingMeta> = { ...bookingMetaMap }
      try {
        const { data: metaData } = await supabase
          .from('system_settings')
          .select('key, value')
          .like('key', 'booking_meta:%')
        if (metaData) {
          metaData.forEach((row: { key: string; value: string }) => {
            const id = row.key.replace(/^booking_meta:/, '')
            const parsed = parseBookingMeta(row.value)
            if (parsed) {
              exportMetaMap[id] = parsed
            }
          })
        }
      } catch {}

      const minimalData = data.map((b: Booking) => {
        const assignedDriver = drivers.find((d) => d.id === b.driver_id)
        const meta = exportMetaMap[b.id] || {}
        const resolvedComments = meta.comments || b.comments || b.special_instructions || 'N/A'
        const resolvedSpoc = meta.spoc || b.spoc || assignedDriver?.managed_by || 'Not Assigned'
        const rawRevenue = meta.revenue || (b.revenue !== undefined && b.revenue !== null ? String(b.revenue) : '')
        const resolvedRevenue =
          rawRevenue.trim() !== '' && !Number.isNaN(Number(rawRevenue))
            ? Number(rawRevenue)
            : rawRevenue.trim() || 'N/A'
        const resolvedClientFeedback = meta.clientFeedback || b.client_feedback || 'N/A'
        const resolvedDriverFeedback = meta.driverFeedback || b.driver_feedback || 'N/A'

        let statusLabel = 'Completed'
        if (b.trip_status === 'cancelled_by_driver') {
          statusLabel = 'Cancelled (Driver)'
        } else if (b.trip_status === 'cancelled') {
          statusLabel = 'Cancelled'
        } else if (b.status === 'completed') {
          statusLabel = 'Completed'
        } else if (b.status === 'accepted') {
          statusLabel = 'Accepted'
        } else if (b.status === 'available') {
          statusLabel = 'Available'
        } else {
          statusLabel = b.status || 'N/A'
        }

        return {
          'Booking ID': b.id,
          'Status': statusLabel,
          'Trip Status': b.trip_status || 'N/A',
          'Customer Name': b.customer_name || 'N/A',
          'Customer Phone': b.phone || 'N/A',
          'Trip Type': b.type || 'N/A',
          'Vehicle': b.vehicle || 'N/A',
          'Pickup Location': b.pickup || 'N/A',
          'Drop Location': b.drop || 'N/A',
          'Date & Time': formatBookingDateTime(b.date_time, b.type) || 'N/A',
          'Duration': b.duration || 'N/A',
          'Distance': b.distance || 'N/A',
          'Fare (₹)': b.fare ?? 'N/A',
          'Revenue (₹)': resolvedRevenue,
          'Payment Type': formatPaymentStatusLabel(meta.paymentStatus) || b.payment_type || 'N/A',
          'Invoice ID': b.invoice_id || 'N/A',
          'Driver Name': assignedDriver?.full_name || (b.driver_id ? 'Driver Assigned' : 'Unassigned'),
          'Driver ID': assignedDriver?.unique_id || 'N/A',
          'Driver Phone': assignedDriver?.phone || 'N/A',
          'Comments': resolvedComments,
          'Client Feedback': resolvedClientFeedback,
          'Driver Feedback': resolvedDriverFeedback,
          'Special Instructions': b.special_instructions || 'N/A',
          'SPOC': resolvedSpoc,
          'Booked At': b.created_at ? new Date(b.created_at).toLocaleDateString('en-IN') : 'N/A',
        }
      })

      const XLSX = await import('xlsx')
      const worksheet = XLSX.utils.json_to_sheet(minimalData)

      // Set clean column widths
      worksheet['!cols'] = [
        { wch: 14 }, // Booking ID
        { wch: 20 }, // Status
        { wch: 18 }, // Trip Status
        { wch: 22 }, // Customer Name
        { wch: 16 }, // Customer Phone
        { wch: 16 }, // Trip Type
        { wch: 18 }, // Vehicle
        { wch: 32 }, // Pickup Location
        { wch: 32 }, // Drop Location
        { wch: 22 }, // Date & Time
        { wch: 14 }, // Duration
        { wch: 14 }, // Distance
        { wch: 12 }, // Fare (₹)
        { wch: 14 }, // Revenue (₹)
        { wch: 14 }, // Payment Type
        { wch: 16 }, // Invoice ID
        { wch: 22 }, // Driver Name
        { wch: 14 }, // Driver ID
        { wch: 16 }, // Driver Phone
        { wch: 30 }, // Comments
        { wch: 30 }, // Client Feedback
        { wch: 30 }, // Driver Feedback
        { wch: 28 }, // Special Instructions
        { wch: 20 }, // SPOC
        { wch: 14 }, // Booked At
      ]

      const workbook = XLSX.utils.book_new()
      const sheetName = mode === 'history' ? 'Booking History' : 'Bookings'
      XLSX.utils.book_append_sheet(workbook, worksheet, sheetName)

      const dateStr = new Date().toISOString().split('T')[0]
      const filename = `ScanDriver_${mode === 'history' ? 'Completed_Cancelled_Bookings' : 'Bookings'}_${dateStr}.xlsx`

      XLSX.writeFile(workbook, filename)
      toast.success(`Exported ${minimalData.length} bookings to Excel!`, { id: toastId })
    } catch (err: any) {
      console.error('Error exporting bookings to Excel:', err)
      toast.error(err.message || 'Failed to export Excel file', { id: toastId })
    } finally {
      setExportingExcel(false)
    }
  }

  return (
    <div className="space-y-6 animate-in fade-in-50 duration-300">
      <datalist id="booking-spoc-suggestions">
        {spocSuggestions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">
            {mode === 'history' ? 'Booking History' : 'Bookings'}
          </h1>
          <p className="text-slate-200 text-xs mt-1">
            {mode === 'history'
              ? 'Archive of past completed rides, invoices, and cancelled trips.'
              : 'Create, dispatch, and manage active ride bookings.'}
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={handleExportExcel}
            disabled={exportingExcel}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/20 transition-all cursor-pointer disabled:opacity-50 border border-emerald-500/30"
            title="Export Bookings to Excel (.xlsx)"
          >
            {exportingExcel ? (
              <div className="h-4 w-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <FileSpreadsheet size={15} />
            )}
            <span>{exportingExcel ? 'Exporting...' : 'Export Excel'}</span>
          </button>

          {mode === 'active' && (
            <a
              href="/booking"
              className="flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs py-2 px-4 rounded-xl transition-all shadow-md shadow-amber-500/10 cursor-pointer"
            >
              <Plus size={16} /> CREATE NEW BOOKING
            </a>
          )}
        </div>
      </div>

      {/* Auto Approval Status Bar */}
      {/* <div className={`px-4 py-3 rounded-2xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs font-medium transition-all ${
        autoApprovalEnabled
          ? 'bg-emerald-950/30 border-emerald-800/60 text-emerald-300'
          : 'bg-amber-950/30 border-amber-800/60 text-amber-300'
      }`}>
        <div className="flex items-center gap-2.5">
          <Zap size={16} className={autoApprovalEnabled ? 'fill-emerald-400 text-emerald-400 animate-pulse shrink-0' : 'text-amber-400 shrink-0'} />
          <span>
            <strong className="text-white">Auto-Approval Status:</strong> {autoApprovalEnabled ? 'ENABLED — New bookings are auto-accepted and published to drivers immediately.' : 'DISABLED — Admin must manually review and approve each booking.'}
          </span>
        </div>

        {onToggleAutoApproval && (
          <button
            onClick={onToggleAutoApproval}
            disabled={updatingAutoApproval}
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              autoApprovalEnabled
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30'
                : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400 font-extrabold shadow-sm'
            }`}
          >
            {autoApprovalEnabled ? 'Disable Auto Approval' : 'Enable Auto Approval'}
          </button>
        )}
      </div> */}

      {/* New Monthly Booking Applications Banner */}
      {mode === 'active' && (() => {
        const bookingsWithUnread = bookings.filter((b) => getUnreadAppsForBooking(b).length > 0)
        const totalUnreadOnPage = bookingsWithUnread.reduce((sum, b) => sum + getUnreadAppsForBooking(b).length, 0)
        if (bookingsWithUnread.length === 0) return null
        return (
          <div className="px-4 py-3 rounded-2xl bg-rose-950/40 border border-rose-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-md shadow-rose-950/20">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
              </span>
              <span className="font-extrabold text-rose-200">
                {totalUnreadOnPage} New Monthly {totalUnreadOnPage === 1 ? 'Application' : 'Applications'} Received:
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {bookingsWithUnread.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setReviewingMonthlyBooking(b)}
                    className="px-2 py-0.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/40 text-rose-200 font-extrabold text-[10px] cursor-pointer transition-colors"
                  >
                    #{b.id} ({getUnreadAppsForBooking(b).length})
                  </button>
                ))}
              </div>
            </div>
            {onMarkApplicationsRead && (
              <button
                type="button"
                onClick={() => {
                  const ids = bookingsWithUnread.flatMap((b) => getUnreadAppsForBooking(b).map((a) => a.id))
                  onMarkApplicationsRead(ids)
                }}
                className="px-3 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500 text-rose-200 hover:text-white border border-rose-500/40 text-[10px] font-extrabold uppercase tracking-wide transition-all cursor-pointer shrink-0 flex items-center gap-1 self-start sm:self-auto"
              >
                <Check size={12} />
                <span>Mark All Read</span>
              </button>
            )}
          </div>
        )
      })()}

      {/* Filters bar */}

      <div className="flex flex-col gap-3 bg-slate-900 border border-slate-700/80 p-4 rounded-2xl">
        {/* Top row: Search, Status filters, Approval filters */}
        <div className="flex flex-col lg:flex-row gap-3">
          {/* Search */}
          <div className="relative flex-1">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-450">
              <Search size={16} />
            </span>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="w-full pl-10 pr-3 py-2.5 text-xs bg-slate-950 border border-slate-700 focus:border-amber-500 focus:outline-none text-white rounded-xl placeholder:text-slate-500 transition-colors"
              placeholder="Search by ID, name, phone, vehicle..."
            />
          </div>

          {/* Status filters */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-700 overflow-x-auto">
            {(mode === 'history'
              ? ([
                  { id: 'all', label: 'All History' },
                  { id: 'completed', label: 'Completed' },
                  { id: 'cancelled', label: 'Cancelled' },
                ] as const)
              : ([
                  { id: 'all', label: 'All Active' },
                  { id: 'available', label: 'Available' },
                  { id: 'accepted', label: 'Accepted' },
                ] as const)
            ).map((item) => (
              <button
                key={item.id}
                onClick={() => handleStatusFilterChange(item.id)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wide transition-all cursor-pointer whitespace-nowrap ${statusFilter === item.id
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-350 hover:text-white'
                  }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Approval filters */}
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-700 overflow-x-auto">
            {([
              { id: 'all', label: 'All Approval' },
              { id: 'approved', label: 'Approved Only' },
              { id: 'pending', label: 'Pending Approval' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                onClick={() => handleApprovalFilterChange(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold uppercase tracking-wide transition-all cursor-pointer whitespace-nowrap ${approvalFilter === opt.id
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-350 hover:text-white'
                  }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Bottom row: Booking Type Filters (Hourly vs Monthly differentiating) */}
        <div className="flex items-center gap-2 pt-2 border-t border-slate-800/80 overflow-x-auto">
          <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider shrink-0 pl-1">
            Trip Type:
          </span>
          <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-700">
            {[
              { id: 'all', label: 'All Types' },
              { id: 'HOURLY', label: '⏱️ Hourly' },
              { id: 'MONTHLY', label: '📅 Monthly' },
              { id: 'OUTSTATION', label: 'Outstation' },
            ].map((item) => {
              const isSelected = typeFilter === item.id
              return (
                <button
                  key={item.id}
                  onClick={() => handleTypeFilterChange(item.id as any)}
                  className={`px-3 py-1 rounded-lg text-[10px] font-extrabold uppercase tracking-wide transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                    isSelected
                      ? item.id === 'MONTHLY'
                        ? 'bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/20 font-black'
                        : item.id === 'HOURLY'
                        ? 'bg-amber-500 text-slate-950 shadow-sm shadow-amber-500/20 font-black'
                        : 'bg-amber-500 text-slate-950 shadow-sm font-black'
                      : item.id === 'MONTHLY'
                      ? 'text-emerald-400/90 hover:text-emerald-300 hover:bg-emerald-500/10'
                      : item.id === 'HOURLY'
                      ? 'text-amber-400/90 hover:text-amber-300 hover:bg-amber-500/10'
                      : 'text-slate-350 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Bookings List */}
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl overflow-hidden shadow-lg relative min-h-[200px]">
        {loading && (
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center z-10 transition-all duration-200">
            <div className="flex items-center gap-2 bg-slate-900/90 border border-slate-750 px-4 py-2.5 rounded-xl shadow-xl">
              <div className="h-4 w-4 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
              <span className="text-[10px] uppercase tracking-wider text-slate-300 font-extrabold">Syncing with server...</span>
            </div>
          </div>
        )}
        {/* Table for Desktop */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-700 text-[10px] uppercase font-bold tracking-widest text-slate-300 bg-slate-950/30">
                <th className="py-3.5 px-4 whitespace-nowrap">ID / Type</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Customer</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Details</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Locations</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Driver</th>
                <th className="py-3.5 px-4 whitespace-nowrap">Comments</th>
                <th className="py-3.5 px-4 whitespace-nowrap">SPOC</th>
                <th className="py-3.5 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {filteredBookings.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-xs text-slate-400 italic">
                    No bookings found matching filters.
                  </td>
                </tr>
              ) : (
                filteredBookings.map((b) => {
                  const assignedDriver = drivers.find((d) => d.id === b.driver_id)
                  const isMonthly = b.type === 'MONTHLY'
                  const isHourly = b.type === 'HOURLY'
                  const unreadApps = getUnreadAppsForBooking(b)
                  const hasUnreadApps = unreadApps.length > 0
                  return (
                    <tr
                      key={b.id}
                      className={`transition-all text-xs ${
                        hasUnreadApps
                          ? 'bg-rose-950/30 hover:bg-rose-950/45 border-l-4 border-l-rose-500 ring-1 ring-inset ring-rose-500/35'
                          : isMonthly
                          ? 'bg-emerald-950/[0.12] hover:bg-emerald-950/25 border-l-2 border-l-emerald-500'
                          : isHourly
                          ? 'hover:bg-slate-800/30 border-l-2 border-l-amber-500/50'
                          : 'hover:bg-slate-800/30 border-l-2 border-l-transparent'
                      }`}
                    >
                      {/* ID / Type */}
                      <td className="py-4 px-4 align-top min-w-[140px]">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            {hasUnreadApps && (
                              <span
                                className="relative flex h-2.5 w-2.5 shrink-0"
                                title={`${unreadApps.length} new monthly application(s) received`}
                              >
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
                              </span>
                            )}
                            <p className="font-extrabold text-white whitespace-nowrap">{b.id}</p>
                            {hasUnreadApps && (
                              <span className="inline-flex items-center gap-1 text-[8px] font-extrabold px-1.5 py-0.5 rounded-full bg-rose-500 text-white uppercase tracking-wider shadow-sm shadow-rose-500/40 whitespace-nowrap">
                                {unreadApps.length} NEW {unreadApps.length === 1 ? 'APP' : 'APPS'}
                              </span>
                            )}
                            {!b.admin_approved && (
                              <span className="inline-block text-[8px] font-extrabold px-1.5 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-400 uppercase tracking-wider whitespace-nowrap">
                                PENDING
                              </span>
                            )}
                          </div>
                          {renderBookingTypeBadge(b.type, b.duration)}
                        </div>
                      </td>

                      {/* Customer */}
                      <td className="py-4 px-4 align-top min-w-[150px]">
                        <div className="space-y-1">
                          <p className="font-extrabold text-white leading-snug">{b.customer_name}</p>
                          <p className="text-[11px] text-slate-300 font-semibold flex items-center gap-1.5 whitespace-nowrap">
                            <Phone size={11} className="text-slate-400 shrink-0" /> {b.phone}
                          </p>
                        </div>
                      </td>

                      {/* Details */}
                      <td className="py-4 px-4 align-top min-w-[225px]">
                        <div className="space-y-1.5">
                          <p className="text-slate-100 font-bold leading-snug">{b.vehicle}</p>
                          <p className="text-[11px] text-slate-300 font-semibold flex items-center gap-1.5 whitespace-nowrap">
                            <Calendar size={11} className="text-amber-500 shrink-0" />
                            <span>{formatBookingDateTime(b.date_time, b.type)}</span>
                          </p>
                          <p className="text-xs text-slate-200 font-semibold whitespace-nowrap">
                            <span className="text-sm font-extrabold text-amber-400">₹{b.fare}</span>
                            <span className="text-slate-500 mx-1.5">•</span>
                            <span>{b.duration}</span>
                          </p>
                          {b.invoice_id && (
                            <div className="flex items-center gap-1.5 whitespace-nowrap">
                              <p className="text-[10px] text-amber-400 font-mono">
                                Inv: {b.invoice_id}
                              </p>
                              {b.invoice_image && (
                                <button
                                  onClick={() => setViewingInvoice(b.invoice_image || null)}
                                  className="text-[10px] text-blue-400 hover:text-blue-300 font-bold hover:underline cursor-pointer"
                                >
                                  (View)
                                </button>
                              )}
                            </div>
                          )}
                          {bookingMetaMap[b.id]?.paymentStatus && (
                            <div>
                              <span
                                className={`inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-md border whitespace-nowrap ${
                                  bookingMetaMap[b.id]?.paymentStatus === 'completed'
                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/25'
                                    : bookingMetaMap[b.id]?.paymentStatus === 'driver_pending'
                                    ? 'bg-amber-500/10 text-amber-400 border-amber-500/25'
                                    : 'bg-rose-500/10 text-rose-400 border-rose-500/25'
                                }`}
                              >
                                Payment: {formatPaymentStatusLabel(bookingMetaMap[b.id]?.paymentStatus)}
                              </span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Locations */}
                      <td className="py-4 px-4 align-top min-w-[200px] max-w-[250px]">
                        <div className="space-y-1.5 font-semibold">
                          <p className="text-[11px] text-slate-200 truncate" title={b.pickup}>
                            <span className="text-emerald-400 font-bold">P:</span> {b.pickup}
                          </p>
                          <p className="text-[11px] text-slate-200 truncate" title={b.drop}>
                            <span className="text-rose-400 font-bold">D:</span> {b.drop}
                          </p>
                        </div>
                      </td>

                      {/* Driver Assignment */}
                      <td className="py-4 px-4 align-top min-w-[160px]">
                        {assignedDriver ? (
                          <div className="space-y-1">
                            <button
                              type="button"
                              onClick={() => handleViewDriver(assignedDriver, b)}
                              className="group inline-flex items-center gap-1.5 font-bold text-white hover:text-amber-400 transition-colors cursor-pointer text-left"
                              title="Click to view full driver details & documents"
                            >
                              <span className="underline decoration-dotted underline-offset-4 decoration-amber-500/60 group-hover:decoration-amber-400">
                                {assignedDriver.full_name}
                              </span>
                              <ExternalLink size={12} className="text-amber-500/70 group-hover:text-amber-400 shrink-0 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                            </button>
                            <button
                              onClick={() => setAssigningBooking(b)}
                              className="text-[9px] font-extrabold text-amber-500 hover:text-amber-400 uppercase hover:underline cursor-pointer block"
                            >
                              Change Driver
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setAssigningBooking(b)}
                            disabled={b.status === 'completed'}
                            className="px-2.5 py-1.5 text-[9px] font-extrabold rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:bg-amber-500 hover:text-slate-950 transition-colors uppercase disabled:opacity-40 cursor-pointer"
                          >
                            Assign Driver
                          </button>
                        )}
                        {isMonthly && (
                          <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                            {(() => {
                              const bookingApps = applications.filter((a) => a.booking_id === b.id)
                              return (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setReviewingMonthlyBooking(b)}
                                    className={`relative inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[9px] font-extrabold border transition-all cursor-pointer ${
                                      hasUnreadApps
                                        ? 'bg-rose-500/20 text-rose-200 border-rose-500/60 hover:bg-rose-500/30 shadow-sm shadow-rose-500/20'
                                        : bookingApps.length > 0
                                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30 shadow-xs'
                                        : 'bg-slate-800/80 text-slate-400 border-slate-700 hover:bg-slate-800'
                                    }`}
                                    title="View driver applications for this monthly booking"
                                  >
                                    {hasUnreadApps && (
                                      <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500 border border-slate-900" />
                                      </span>
                                    )}
                                    <Users size={11} className={hasUnreadApps ? "text-rose-400" : bookingApps.length > 0 ? "text-emerald-400" : "text-slate-500"} />
                                    <span>{bookingApps.length} {bookingApps.length === 1 ? 'Applicant' : 'Applicants'}</span>
                                  </button>
                                  {hasUnreadApps && onMarkApplicationsRead && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation()
                                        onMarkApplicationsRead(unreadApps.map((a) => a.id))
                                      }}
                                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/30 text-[8px] font-extrabold uppercase transition-all cursor-pointer"
                                      title="Mark new applicant notification as read"
                                    >
                                      <Check size={9} /> Read
                                    </button>
                                  )}
                                </>
                              )
                            })()}
                          </div>
                        )}
                      </td>

                      {/* Comments */}
                      <td className="py-4 px-4 align-top max-w-[230px] min-w-[175px]">
                        {(() => {
                          const meta = bookingMetaMap[b.id] || {}
                          const adminComment = meta.comments || b.comments || ''
                          const custNotes = b.special_instructions || ''
                          const isEditingThis =
                            inlineEdit?.bookingId === b.id && inlineEdit.field === 'comments'

                          if (isEditingThis) {
                            return (
                              <div className="space-y-1.5">
                                <textarea
                                  rows={2}
                                  autoFocus
                                  value={inlineEdit.value}
                                  onChange={(e) =>
                                    setInlineEdit({ ...inlineEdit, value: e.target.value })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                      e.preventDefault()
                                      handleSaveInlineMeta()
                                    } else if (e.key === 'Escape') {
                                      setInlineEdit(null)
                                    }
                                  }}
                                  placeholder="Enter admin comments..."
                                  className="w-full px-2 py-1.5 text-[11px] bg-slate-950 border border-amber-500/60 rounded-lg text-white focus:outline-none resize-none"
                                />
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={savingInlineMeta}
                                    onClick={handleSaveInlineMeta}
                                    className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-[9px] font-extrabold uppercase cursor-pointer disabled:opacity-50"
                                  >
                                    {savingInlineMeta ? 'Saving...' : 'Save'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInlineEdit(null)}
                                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[9px] font-bold uppercase cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )
                          }

                          return (
                            <div className="space-y-1 group">
                              {adminComment ? (
                                <p
                                  className="text-[11px] text-slate-100 font-medium whitespace-pre-wrap break-words line-clamp-3"
                                  title={adminComment}
                                >
                                  {adminComment}
                                </p>
                              ) : null}
                              {custNotes ? (
                                <p
                                  className="text-[10px] text-slate-400 italic break-words line-clamp-2"
                                  title={custNotes}
                                >
                                  {adminComment ? `Note: ${custNotes}` : custNotes}
                                </p>
                              ) : null}
                              {!adminComment && !custNotes && (
                                <span className="text-[10px] text-slate-500 italic block">No comments</span>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setInlineEdit({
                                    bookingId: b.id,
                                    field: 'comments',
                                    value: adminComment,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-[9px] font-extrabold text-amber-400/90 hover:text-amber-300 uppercase tracking-wide hover:underline cursor-pointer"
                                title="Add or edit booking comments"
                              >
                                <Pencil size={9} />
                                <span>{adminComment ? 'Edit Comment' : '+ Add Comment'}</span>
                              </button>
                            </div>
                          )
                        })()}
                      </td>

                      {/* SPOC */}
                      <td className="py-4 px-4 align-top min-w-[135px]">
                        {(() => {
                          const meta = bookingMetaMap[b.id] || {}
                          const explicitSpoc = meta.spoc || b.spoc || ''
                          const driverProf = assignedDriver
                            ? (Array.isArray(assignedDriver.driver_profiles)
                                ? assignedDriver.driver_profiles[0]
                                : assignedDriver.driver_profiles)
                            : null
                          const driverSpoc = assignedDriver?.managed_by || driverProf?.managed_by || ''
                          const isEditingThis =
                            inlineEdit?.bookingId === b.id && inlineEdit.field === 'spoc'

                          if (isEditingThis) {
                            return (
                              <div className="space-y-1.5">
                                <input
                                  type="text"
                                  autoFocus
                                  list="booking-spoc-suggestions"
                                  value={inlineEdit.value}
                                  onChange={(e) =>
                                    setInlineEdit({ ...inlineEdit, value: e.target.value })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault()
                                      handleSaveInlineMeta()
                                    } else if (e.key === 'Escape') {
                                      setInlineEdit(null)
                                    }
                                  }}
                                  placeholder="SPOC name..."
                                  className="w-full px-2 py-1 text-[11px] bg-slate-950 border border-indigo-500/60 rounded-lg text-white focus:outline-none"
                                />
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={savingInlineMeta}
                                    onClick={handleSaveInlineMeta}
                                    className="px-2 py-0.5 rounded bg-indigo-500 hover:bg-indigo-400 text-white text-[9px] font-extrabold uppercase cursor-pointer disabled:opacity-50"
                                  >
                                    {savingInlineMeta ? 'Saving...' : 'Save'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInlineEdit(null)}
                                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[9px] font-bold uppercase cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            )
                          }

                          return (
                            <div className="space-y-1">
                              {explicitSpoc ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[10px] font-extrabold">
                                  {explicitSpoc}
                                </span>
                              ) : driverSpoc ? (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800/80 border border-slate-700 text-slate-300 text-[10px] font-semibold"
                                  title="Inherited from assigned driver's SPOC"
                                >
                                  {driverSpoc}
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-500 italic block">Not Assigned</span>
                              )}
                              <div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInlineEdit({
                                      bookingId: b.id,
                                      field: 'spoc',
                                      value: explicitSpoc || driverSpoc || '',
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-[9px] font-extrabold text-indigo-400 hover:text-indigo-300 uppercase tracking-wide hover:underline cursor-pointer"
                                  title="Assign or change booking SPOC"
                                >
                                  <Pencil size={9} />
                                  <span>{explicitSpoc ? 'Change SPOC' : '+ Assign SPOC'}</span>
                                </button>
                              </div>
                            </div>
                          )
                        })()}
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-4 align-top text-right whitespace-nowrap">
                        <div className="flex flex-col items-end gap-1.5 w-fit ml-auto">
                          {/* Row 1: Action Controls & Status Badge */}
                          <div className="flex items-center justify-end gap-1.5 flex-nowrap whitespace-nowrap">
                            <button
                              onClick={() => handleEditBookingClick(b)}
                              className="bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[10px] py-1 px-2.5 rounded-lg cursor-pointer transition-all shadow-sm shrink-0"
                            >
                              Edit
                            </button>
                            {b.admin_approved ? (
                              b.status !== 'completed' && (
                                <button
                                  onClick={() => handleUnapproveBooking(b.id)}
                                  className="border border-slate-700 hover:bg-slate-800 text-slate-300 font-extrabold text-[10px] py-1 px-2.5 rounded-lg cursor-pointer transition-all shrink-0"
                                >
                                  Unapprove
                                </button>
                              )
                            ) : (
                              <>
                                <button
                                  onClick={() => handleApproveBooking(b.id)}
                                  className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-extrabold text-[10px] py-1 px-2.5 rounded-lg cursor-pointer transition-all shadow-sm shrink-0"
                                >
                                  Approve
                                </button>
                                <button
                                  onClick={() => handleDeleteBooking(b.id)}
                                  className="bg-rose-500 hover:bg-rose-600 text-white font-extrabold text-[10px] py-1 px-2.5 rounded-lg cursor-pointer transition-all shadow-sm shrink-0"
                                >
                                  Delete
                                </button>
                              </>
                            )}

                            {b.invoice_image && (
                              <button
                                onClick={() => setViewingInvoice(b.invoice_image || null)}
                                className="bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[10px] py-1 px-2.5 rounded-lg cursor-pointer transition-all shadow-sm shrink-0"
                              >
                                View Invoice
                              </button>
                            )}

                            <span
                              className={`text-[9px] font-extrabold uppercase px-2.5 py-0.5 rounded-full shrink-0 ${b.trip_status === 'cancelled_by_driver' || b.trip_status === 'cancelled'
                                  ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                  : b.status === 'completed'
                                    ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                    : b.status === 'accepted'
                                      ? 'bg-sky-950 text-sky-300 border border-sky-800'
                                      : 'bg-amber-950 text-amber-300 border border-amber-800'
                                }`}
                            >
                              {b.trip_status === 'cancelled_by_driver' || b.trip_status === 'cancelled' ? 'cancelled' : b.status}
                            </span>
                          </div>

                          {/* Row 2: Status & Tracking */}
                          <div className="flex items-center justify-end gap-1.5 flex-nowrap whitespace-nowrap">
                            <button
                              onClick={() => setViewingTimelineBooking(b)}
                              title="View status update timeline & timestamps"
                              className="bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-[10px] py-1 px-2.5 rounded-lg cursor-pointer transition-all shadow-sm flex items-center gap-1 shrink-0"
                            >
                              <Clock size={11} /> Timeline
                            </button>

                            <select
                              value={b.trip_status || 'not_started'}
                              onChange={(e) => handleAdminUpdateTripStatus(b.id, e.target.value)}
                              className="bg-slate-950 border border-slate-700 text-white rounded-lg text-[10px] py-1 px-2 font-bold focus:outline-none focus:border-amber-500 cursor-pointer min-w-[145px] shrink-0"
                            >
                              <option value="not_started">Accepted / Not Started</option>
                              <option value="called_customer">Calling Customer</option>
                              <option value="customer_unreachable">Unreachable</option>
                              <option value="customer_confirmed">Confirmed</option>
                              <option value="cancellation_request">Cancellation Req</option>
                              <option value="cancelled_by_driver">Cancelled</option>
                              <option value="on_the_way">On the Way</option>
                              <option value="reached_pickup">At Pickup</option>
                              <option value="started">Trip Started</option>
                              <option value="ended">Trip Ended</option>
                              <option value="invoice_generated">Invoice Generated</option>
                              <option value="payment_received">Payment Received</option>
                              <option value="completed">Completed</option>
                            </select>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Cards for Mobile view */}
        <div className="block md:hidden divide-y divide-slate-800/80">
          {filteredBookings.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400 italic">No bookings found.</p>
          ) : (
            filteredBookings.map((b) => {
              const assignedDriver = drivers.find((d) => d.id === b.driver_id)
              const isMonthly = b.type === 'MONTHLY'
              const isHourly = b.type === 'HOURLY'
              const unreadApps = getUnreadAppsForBooking(b)
              const hasUnreadApps = unreadApps.length > 0
              return (
                <div
                  key={b.id}
                  className={`p-4 space-y-3 transition-all ${
                    hasUnreadApps
                      ? 'bg-rose-950/30 border-l-4 border-l-rose-500 ring-1 ring-inset ring-rose-500/35'
                      : isMonthly
                      ? 'bg-emerald-950/[0.12] border-l-4 border-l-emerald-500'
                      : isHourly
                      ? 'border-l-4 border-l-amber-500/60'
                      : ''
                  }`}
                >
                  <div className="flex justify-between items-start gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      {hasUnreadApps && (
                        <span
                          className="relative flex h-2.5 w-2.5 shrink-0"
                          title={`${unreadApps.length} new monthly application(s) received`}
                        >
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500" />
                        </span>
                      )}
                      <span className="font-extrabold text-white">{b.id}</span>
                      {hasUnreadApps && (
                        <span className="text-[8px] font-extrabold px-1.5 py-0.5 rounded-full bg-rose-500 text-white uppercase tracking-wide shadow-xs">
                          {unreadApps.length} NEW {unreadApps.length === 1 ? 'APP' : 'APPS'}
                        </span>
                      )}
                      {!b.admin_approved && (
                        <span className="text-[8px] font-extrabold px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-400 uppercase tracking-wide">
                          PENDING
                        </span>
                      )}
                      {renderBookingTypeBadge(b.type, b.duration)}
                    </div>
                    <span
                      className={`text-[9px] font-extrabold uppercase px-2.5 py-0.5 rounded-full ${b.trip_status === 'cancelled_by_driver' || b.trip_status === 'cancelled'
                          ? 'bg-rose-950 text-rose-300 border border-rose-850'
                          : b.status === 'completed'
                            ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                            : b.status === 'accepted'
                              ? 'bg-sky-950 text-sky-300 border border-sky-800'
                              : 'bg-amber-950 text-amber-300 border border-amber-800'
                        }`}
                    >
                      {b.trip_status === 'cancelled_by_driver' || b.trip_status === 'cancelled' ? 'cancelled' : b.status}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-slate-200 text-xs">
                    <p className="font-extrabold text-white">{b.customer_name} • {b.phone}</p>
                    <p className="font-bold text-slate-300">{b.vehicle}</p>
                    <p className="text-[10px] text-slate-300 font-semibold">
                      {formatBookingDateTime(b.date_time, b.type)} • <span className="text-xs font-extrabold text-amber-400">₹{b.fare}</span> ({b.duration})
                    </p>
                    {b.invoice_id && (
                      <div className="flex items-center gap-1.5">
                        <p className="text-[9px] text-amber-400 font-mono">Inv: {b.invoice_id}</p>
                        {b.invoice_image && (
                          <button
                            onClick={() => setViewingInvoice(b.invoice_image || null)}
                            className="text-[9px] text-blue-400 hover:text-blue-300 font-bold hover:underline cursor-pointer"
                          >
                            (View Image)
                          </button>
                        )}
                      </div>
                    )}
                    <p className="text-[10px] truncate"><span className="text-emerald-400 font-bold">Pick:</span> {b.pickup}</p>
                    <p className="text-[10px] truncate"><span className="text-rose-455 font-bold">Drop:</span> {b.drop}</p>
                  </div>

                  {/* Mobile Comments & SPOC */}
                  {(() => {
                    const meta = bookingMetaMap[b.id] || {}
                    const adminComment = meta.comments || b.comments || ''
                    const custNotes = b.special_instructions || ''
                    const driverProf = assignedDriver
                      ? (Array.isArray(assignedDriver.driver_profiles)
                          ? assignedDriver.driver_profiles[0]
                          : assignedDriver.driver_profiles)
                      : null
                    const driverSpoc = assignedDriver?.managed_by || driverProf?.managed_by || ''
                    const explicitSpoc = meta.spoc || b.spoc || ''
                    const isEditingComment = inlineEdit?.bookingId === b.id && inlineEdit.field === 'comments'
                    const isEditingSpoc = inlineEdit?.bookingId === b.id && inlineEdit.field === 'spoc'

                    return (
                      <div className="bg-slate-950/60 border border-slate-800/80 rounded-xl p-2.5 space-y-2 text-[10px]">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400 block">
                              SPOC
                            </span>
                            {isEditingSpoc ? (
                              <div className="mt-1 flex items-center gap-1.5">
                                <input
                                  type="text"
                                  autoFocus
                                  list="booking-spoc-suggestions"
                                  value={inlineEdit.value}
                                  onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.value })}
                                  className="flex-1 px-2 py-1 text-[11px] bg-slate-900 border border-indigo-500/60 rounded text-white focus:outline-none"
                                  placeholder="SPOC name..."
                                />
                                <button
                                  type="button"
                                  disabled={savingInlineMeta}
                                  onClick={handleSaveInlineMeta}
                                  className="px-2 py-1 rounded bg-indigo-500 text-white text-[9px] font-extrabold uppercase cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInlineEdit(null)}
                                  className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[9px] font-bold uppercase cursor-pointer"
                                >
                                  X
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                {explicitSpoc || driverSpoc ? (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 font-bold">
                                    {explicitSpoc || driverSpoc}
                                  </span>
                                ) : (
                                  <span className="text-slate-500 italic">Not Assigned</span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInlineEdit({
                                      bookingId: b.id,
                                      field: 'spoc',
                                      value: explicitSpoc || driverSpoc || '',
                                    })
                                  }
                                  className="text-indigo-400 font-extrabold uppercase text-[9px] hover:underline cursor-pointer"
                                >
                                  {explicitSpoc ? 'Edit' : '+ Assign'}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="border-t border-slate-800/70 pt-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[9px] font-extrabold uppercase tracking-wider text-slate-400">
                              Comments
                            </span>
                            {!isEditingComment && (
                              <button
                                type="button"
                                onClick={() =>
                                  setInlineEdit({
                                    bookingId: b.id,
                                    field: 'comments',
                                    value: adminComment,
                                  })
                                }
                                className="text-amber-400 font-extrabold uppercase text-[9px] hover:underline cursor-pointer"
                              >
                                {adminComment ? 'Edit' : '+ Add'}
                              </button>
                            )}
                          </div>
                          {isEditingComment ? (
                            <div className="mt-1 space-y-1.5">
                              <textarea
                                rows={2}
                                autoFocus
                                value={inlineEdit.value}
                                onChange={(e) => setInlineEdit({ ...inlineEdit, value: e.target.value })}
                                className="w-full px-2 py-1 text-[11px] bg-slate-900 border border-amber-500/60 rounded text-white focus:outline-none resize-none"
                                placeholder="Enter comments..."
                              />
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={savingInlineMeta}
                                  onClick={handleSaveInlineMeta}
                                  className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[9px] font-extrabold uppercase cursor-pointer"
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInlineEdit(null)}
                                  className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[9px] font-bold uppercase cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-0.5 space-y-0.5">
                              {adminComment ? (
                                <p className="text-slate-100 whitespace-pre-wrap break-words">{adminComment}</p>
                              ) : null}
                              {custNotes ? (
                                <p className="text-slate-400 italic break-words">{adminComment ? `Note: ${custNotes}` : custNotes}</p>
                              ) : null}
                              {!adminComment && !custNotes && (
                                <p className="text-slate-500 italic">No comments</p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })()}

                  <div className="pt-2.5 border-t border-slate-800 space-y-3">
                    {/* Driver Assignment Row */}
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div>
                        {assignedDriver ? (
                          <p className="text-slate-200 text-[10px] font-semibold flex items-center gap-1.5 flex-wrap">
                            <span>Driver:</span>
                            <button
                              type="button"
                              onClick={() => handleViewDriver(assignedDriver, b)}
                              className="font-extrabold text-white hover:text-amber-400 underline decoration-dotted underline-offset-2 decoration-amber-500/60 transition-colors inline-flex items-center gap-1 cursor-pointer"
                              title="Click to view full driver details & documents"
                            >
                              <span>{assignedDriver.full_name}</span>
                              <ExternalLink size={10} className="text-amber-500 shrink-0" />
                            </button>
                          </p>
                        ) : (
                          <span className="text-[10px] text-slate-400 italic">No driver assigned</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap justify-end">
                        {isMonthly && (
                          <>
                            <button
                              type="button"
                              onClick={() => setReviewingMonthlyBooking(b)}
                              className={`relative py-1 px-2 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer flex items-center gap-1 border ${
                                hasUnreadApps
                                  ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border-rose-500/60'
                                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {hasUnreadApps && (
                                <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500 border border-slate-900" />
                                </span>
                              )}
                              <Users size={10} />
                              <span>
                                {applications.filter((a) => a.booking_id === b.id).length} Apps
                              </span>
                            </button>
                            {hasUnreadApps && onMarkApplicationsRead && (
                              <button
                                type="button"
                                onClick={() => onMarkApplicationsRead(unreadApps.map((a) => a.id))}
                                className="bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 py-1 px-2 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer flex items-center gap-0.5"
                              >
                                <Check size={10} /> Read
                              </button>
                            )}
                          </>
                        )}
                        <button
                          onClick={() => setAssigningBooking(b)}
                          className="bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer"
                        >
                          {assignedDriver ? 'Change' : 'Assign'}
                        </button>
                      </div>
                    </div>

                    {/* Actions and Status Row */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-slate-800/40">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          onClick={() => handleEditBookingClick(b)}
                          className="bg-blue-600 hover:bg-blue-700 text-white py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer"
                        >
                          Edit
                        </button>
                        {b.admin_approved ? (
                          b.status !== 'completed' && (
                            <button
                              onClick={() => handleUnapproveBooking(b.id)}
                              className="bg-slate-855 hover:bg-slate-800 text-slate-300 border border-slate-700 py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer"
                            >
                              Unapprove
                            </button>
                          )
                        ) : (
                          <>
                            <button
                              onClick={() => handleApproveBooking(b.id)}
                              className="bg-amber-500 hover:bg-amber-600 text-slate-950 py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => handleDeleteBooking(b.id)}
                              className="bg-rose-500 hover:bg-rose-600 text-white py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer"
                            >
                              Delete
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => setViewingTimelineBooking(b)}
                          className="bg-indigo-600 hover:bg-indigo-700 text-white py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer flex items-center gap-1"
                        >
                          <Clock size={10} /> Timeline
                        </button>
                        {b.invoice_image && (
                          <button
                            onClick={() => setViewingInvoice(b.invoice_image || null)}
                            className="bg-blue-600 hover:bg-blue-700 text-white py-1.5 px-3 rounded-lg text-[9px] font-extrabold uppercase cursor-pointer"
                          >
                            View Invoice
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 ml-auto sm:ml-0">
                        <span className="text-[9px] font-extrabold text-slate-400 uppercase">Status:</span>
                        <select
                          value={b.trip_status || 'not_started'}
                          onChange={(e) => handleAdminUpdateTripStatus(b.id, e.target.value)}
                          className="bg-slate-950 border border-slate-700 text-white rounded-lg text-[10px] py-1 px-1.5 font-bold focus:outline-none focus:border-amber-500 cursor-pointer"
                        >
                          <option value="not_started">Accepted</option>
                          <option value="called_customer">Calling</option>
                          <option value="customer_unreachable">Unreachable</option>
                          <option value="customer_confirmed">Confirmed</option>
                          <option value="cancellation_request">Cancel Req</option>
                          <option value="cancelled_by_driver">Cancelled</option>
                          <option value="on_the_way">On Way</option>
                          <option value="reached_pickup">At Pickup</option>
                          <option value="started">Started</option>
                          <option value="ended">Ended</option>
                          <option value="invoice_generated">Invoice Gen</option>
                          <option value="payment_received">Payment Recv</option>
                          <option value="completed">Completed</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Pagination Controls */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-slate-900 border border-slate-700/80 p-4 rounded-2xl mt-4 text-xs font-semibold text-slate-350">
        <div className="flex items-center gap-2">
          <span>Items per page:</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value))
              setPage(1)
            }}
            className="bg-slate-950 border border-slate-705 text-white rounded-lg px-2.5 py-1.5 font-bold focus:outline-none focus:border-amber-500 cursor-pointer text-[10px]"
          >
            {[5, 10, 20, 50].map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
          <span className="ml-4 text-slate-400">
            Showing {totalCount > 0 ? (page - 1) * pageSize + 1 : 0} - {Math.min(page * pageSize, totalCount)} of {totalCount} bookings
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page === 1}
            className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-750 text-slate-350 hover:text-white hover:border-slate-600 transition-all cursor-pointer disabled:opacity-40 disabled:hover:text-slate-350 disabled:cursor-not-allowed uppercase text-[9px] font-extrabold tracking-wide"
          >
            Previous
          </button>

          {/* Page Numbers */}
          {Array.from({ length: Math.ceil(totalCount / pageSize) }).map((_, idx) => {
            const pageNum = idx + 1
            if (pageNum === 1 || pageNum === Math.ceil(totalCount / pageSize) || Math.abs(pageNum - page) <= 1) {
              return (
                <button
                  key={pageNum}
                  onClick={() => setPage(pageNum)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer ${page === pageNum
                      ? 'bg-amber-500 text-slate-955 font-extrabold'
                      : 'bg-slate-950 text-slate-350 hover:text-white hover:bg-slate-800/80 border border-slate-850'
                    }`}
                >
                  {pageNum}
                </button>
              )
            }
            if (pageNum === 2 || pageNum === Math.ceil(totalCount / pageSize) - 1) {
              return <span key={pageNum} className="px-1 text-slate-500">...</span>
            }
            return null
          })}

          <button
            onClick={() => setPage((p) => Math.min(Math.ceil(totalCount / pageSize), p + 1))}
            disabled={page >= Math.ceil(totalCount / pageSize)}
            className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-750 text-slate-355 hover:text-white hover:border-slate-600 transition-all cursor-pointer disabled:opacity-40 disabled:hover:text-slate-355 disabled:cursor-not-allowed uppercase text-[9px] font-extrabold tracking-wide"
          >
            Next
          </button>
        </div>
      </div>

      {/* Modal: Create or Edit Booking */}
      {showCreateModal && mounted && createPortal(
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseModal()
          }}
        >
          <div className="bg-slate-900 border border-slate-800 w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col relative my-auto animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-slate-800 flex justify-between items-center">
              <h3 className="font-bold text-white text-sm">
                {editingBooking ? `Edit Booking Details (${editingBooking.id})` : 'Create New Booking'}
              </h3>
              <button
                onClick={handleCloseModal}
                className="text-slate-400 hover:text-white p-1 rounded-full cursor-pointer hover:bg-slate-800"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body (Scrollable) */}
            <form onSubmit={handleSubmitBooking} className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Customer Name */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Customer Name *</label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                    placeholder="e.g. Aman Gupta"
                  />
                </div>

                {/* Phone */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                    placeholder="e.g. +91 9898989898"
                  />
                </div>

                {/* Trip Type */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Trip Type</label>
                  <select
                    value={tripType}
                    disabled={!!editingBooking}
                    onChange={(e) => setTripType(e.target.value as Booking['type'])}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="HOURLY">Hourly</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="OUTSTATION">Outstation</option>
                    <option value="CORPORATE">Corporate</option>
                    <option value="AIRPORT DROP">Airport Drop</option>
                    <option value="EVENT">Event</option>
                  </select>
                </div>

                {/* Vehicle Class */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Vehicle Category</label>
                  <select
                    value={vehicleClass}
                    onChange={(e) => setVehicleClass(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="Hatchback">Hatchback</option>
                    <option value="Sedan">Sedan</option>
                    <option value="SUV">SUV</option>
                    <option value="Luxury">Luxury</option>
                  </select>
                </div>

                {/* Vehicle Model */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Vehicle Model (Optional)</label>
                  <input
                    type="text"
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                    placeholder="e.g. Swift, Ciaz, Fortuner"
                  />
                </div>

                {/* Start / Interview Date */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {tripType === 'MONTHLY' ? 'Interview Date *' : 'Start Date'}
                  </label>
                  <input
                    type="date"
                    required={tripType === 'MONTHLY'}
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                {/* Start / Interview Time */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {tripType === 'MONTHLY' ? 'Interview Time *' : 'Start Time'}
                  </label>
                  <input
                    type="time"
                    required={tripType === 'MONTHLY'}
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                {/* Duration */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Duration ({tripType === 'HOURLY' ? 'Hours' : 'Days'})
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={durationValue}
                    onChange={(e) => setDurationValue(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none"
                  />
                </div>

                {/* Daily Duty Hours for Monthly */}
                {tripType === 'MONTHLY' && (
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                      Daily Duty Hours (hrs/day)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="24"
                      value={monthlyDailyHours}
                      onChange={(e) => setMonthlyDailyHours(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-slate-950 border border-emerald-500/30 rounded-lg text-emerald-400 focus:outline-none focus:border-emerald-500"
                      placeholder="e.g. 8, 10, 12"
                    />
                  </div>
                )}

                {/* Fare */}
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Fare Amount (₹) *</label>
                  <input
                    type="number"
                    required
                    value={fare}
                    onChange={(e) => setFare(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                    placeholder="e.g. 950"
                  />
                </div>

                {/* Admin Approved Checkbox */}
                <div className="flex items-center gap-2.5 sm:col-span-2 py-1.5">
                  <input
                    type="checkbox"
                    id="adminApproved"
                    checked={adminApproved}
                    onChange={(e) => setAdminApproved(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-800 text-amber-500 bg-slate-950 focus:ring-amber-500/20 cursor-pointer"
                  />
                  <label htmlFor="adminApproved" className="text-xs font-bold text-slate-350 hover:text-white cursor-pointer select-none">
                    Approve immediately (make visible to all drivers)
                  </label>
                </div>
              </div>

              {/* Pickup Address */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Pickup Address *</label>
                <textarea
                  required
                  rows={2}
                  value={pickup}
                  onChange={(e) => setPickup(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500 resize-none"
                  placeholder="Enter complete pickup location"
                />
              </div>

              {/* Drop Address */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Destination Address (Optional)</label>
                <textarea
                  rows={2}
                  value={drop}
                  onChange={(e) => setDrop(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500 resize-none"
                  placeholder="Enter destination (required for Outstation)"
                />
              </div>

              {/* Special Instructions */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Special Instructions / Driver Notes</label>
                <textarea
                  rows={2}
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500 resize-none"
                  placeholder="Notes for driver, extra amount, payment details, etc."
                />
              </div>

              {/* Admin Comments & SPOC */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Comments</label>
                  <textarea
                    rows={2}
                    value={bookingComments}
                    onChange={(e) => setBookingComments(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500 resize-none"
                    placeholder="Internal admin comments for this booking..."
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">SPOC (Managed By)</label>
                  <input
                    type="text"
                    list="booking-spoc-suggestions"
                    value={bookingSpoc}
                    onChange={(e) => setBookingSpoc(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                    placeholder="e.g. Operations SPOC name"
                  />
                </div>
              </div>

              {/* Additional fields shown ONLY when editing */}
              {editingBooking && (
                <div className="border-t border-slate-800 pt-4 mt-2 space-y-4">
                  <h4 className="text-xs font-bold text-amber-500 uppercase tracking-wider">Admin Edit Fields</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Booking Status */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Booking Status</label>
                      <select
                        value={status}
                        onChange={(e) => setStatus(e.target.value as Booking['status'])}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                      >
                        <option value="available">Available</option>
                        <option value="accepted">Accepted</option>
                        <option value="passed">Passed</option>
                        <option value="completed">Completed</option>
                      </select>
                    </div>

                    {/* Trip Status */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Trip Status</label>
                      <select
                        value={tripStatus}
                        onChange={(e) => setTripStatus(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                      >
                        <option value="not_started">Accepted / Not Started</option>
                        <option value="called_customer">Calling Customer</option>
                        <option value="customer_unreachable">Unreachable</option>
                        <option value="customer_confirmed">Confirmed</option>
                        <option value="cancellation_request">Cancellation Req</option>
                        <option value="cancelled_by_driver">Cancelled</option>
                        <option value="on_the_way">On the Way</option>
                        <option value="reached_pickup">At Pickup</option>
                        <option value="started">Trip Started</option>
                        <option value="ended">Trip Ended</option>
                        <option value="invoice_generated">Invoice Generated</option>
                        <option value="payment_received">Payment Received</option>
                        <option value="completed">Completed</option>
                      </select>
                    </div>

                    {/* Assigned Driver */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Assigned Driver</label>
                      <select
                        value={driverId || ''}
                        onChange={(e) => setDriverId(e.target.value || null)}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                      >
                        <option value="">No Driver Assigned</option>
                        {drivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.full_name} ({d.phone})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Payment Type */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Payment Type</label>
                      <select
                        value={paymentType}
                        onChange={(e) => setPaymentType(e.target.value as BookingPaymentStatus)}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                      >
                        <option value="completed">Completed</option>
                        <option value="driver_pending">Driver Pending</option>
                        <option value="customer_pending">Customer Pending</option>
                      </select>
                    </div>

                    {/* Distance */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Distance</label>
                      <input
                        type="text"
                        value={distance}
                        onChange={(e) => setDistance(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                        placeholder="e.g. 45 km, N/A"
                      />
                    </div>

                    {/* Invoice ID */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Invoice ID</label>
                      <input
                        type="text"
                        value={invoiceId}
                        onChange={(e) => setInvoiceId(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-amber-500"
                        placeholder="e.g. INV-12345"
                      />
                    </div>

                    {/* Revenue */}
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Revenue (₹)</label>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        value={bookingRevenue}
                        onChange={(e) => setBookingRevenue(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-emerald-500"
                        placeholder="e.g. 500"
                      />
                    </div>

                    {/* Client Feedback */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Client Feedback</label>
                      <textarea
                        rows={2}
                        value={bookingClientFeedback}
                        onChange={(e) => setBookingClientFeedback(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-sky-500 resize-none"
                        placeholder="Feedback from client..."
                      />
                    </div>

                    {/* Driver Feedback */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Driver Feedback</label>
                      <textarea
                        rows={2}
                        value={bookingDriverFeedback}
                        onChange={(e) => setBookingDriverFeedback(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-none focus:border-violet-500 resize-none"
                        placeholder="Feedback from driver..."
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Modal Actions */}
              <div className="pt-4 border-t border-slate-800 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 rounded-xl border border-slate-855 hover:bg-slate-850 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer transition-all"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-6 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-lg transition-all cursor-pointer disabled:opacity-50"
                >
                  {editingBooking ? (creating ? 'SAVING...' : 'SAVE CHANGES') : (creating ? 'CREATING...' : 'CREATE BOOKING')}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Driver Assignment */}
      {assigningBooking && mounted && createPortal(
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAssigningBooking(null)
          }}
        >
          <div className="bg-slate-900 border border-slate-800 w-full max-w-md rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col relative my-auto animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-800 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-white text-sm">Assign Driver</h3>
                <div className="flex items-center gap-2 mt-1">
                  <p className="text-[10px] text-slate-400 font-semibold">Booking {assigningBooking.id}</p>
                  {renderBookingTypeBadge(assigningBooking.type, assigningBooking.duration)}
                </div>
              </div>
              <button
                onClick={() => setAssigningBooking(null)}
                className="text-slate-400 hover:text-white p-1 rounded-full cursor-pointer hover:bg-slate-800"
              >
                <X size={16} />
              </button>
            </div>

            {/* Body (Scrollable Driver List) */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {/* Unassign Driver Button */}
              {assigningBooking.driver_id && (
                <button
                  onClick={() => handleAssignDriver(null)}
                  disabled={assigning}
                  className="w-full py-2.5 px-4 bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500 hover:text-slate-950 font-bold text-xs rounded-xl transition-all text-center cursor-pointer mb-2 disabled:opacity-50"
                >
                  UNASSIGN CURRENT DRIVER
                </button>
              )}

              {/* Driver Search Input */}
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  value={driverSearchTerm}
                  onChange={(e) => setDriverSearchTerm(e.target.value)}
                  placeholder="Search by name or unique ID..."
                  className="w-full pl-9 pr-4 py-2 text-xs bg-slate-950 border border-slate-800 focus:border-amber-500 focus:outline-none text-white rounded-xl placeholder:text-slate-600 transition-colors"
                />
              </div>

              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-1 pt-1">Available & Verified Drivers</p>

              {(() => {
                const verifiedDrivers = drivers.filter((d) => d.verified)
                const filtered = verifiedDrivers.filter((driver) => {
                  if (!driverSearchTerm.trim()) return true
                  const term = driverSearchTerm.toLowerCase()
                  const matchesName = (driver.full_name || '').toLowerCase().includes(term)
                  const matchesUniqueId = (driver.unique_id || '').toLowerCase().includes(term)
                  return matchesName || matchesUniqueId
                })

                if (verifiedDrivers.length === 0) {
                  return <p className="text-xs text-slate-500 py-6 text-center italic">No verified drivers onboarded yet.</p>
                }

                if (filtered.length === 0) {
                  return <p className="text-xs text-slate-500 py-6 text-center italic">No drivers match "{driverSearchTerm}".</p>
                }

                return filtered.map((driver) => {
                  const isSelected = assigningBooking.driver_id === driver.id
                  return (
                    <button
                      key={driver.id}
                      onClick={() => handleAssignDriver(driver.id)}
                      disabled={assigning}
                      className={`w-full p-3.5 rounded-xl border text-left flex justify-between items-center transition-all cursor-pointer disabled:opacity-50 ${isSelected
                          ? 'bg-amber-500/10 border-amber-500 text-white'
                          : 'bg-slate-950/60 border-slate-850 hover:border-slate-700 text-slate-300'
                        }`}
                    >
                      <div className="space-y-0.5">
                        <p className="text-xs font-bold text-white flex items-center gap-1.5 flex-wrap">
                          {driver.full_name}
                          {driver.unique_id && (
                            <span className="text-[8px] font-mono text-slate-300 bg-slate-900 px-1 py-0.5 rounded border border-slate-800">
                              {driver.unique_id}
                            </span>
                          )}
                          <span className={`inline-block h-1.5 w-1.5 rounded-full ${driver.is_online ? 'bg-emerald-500 animate-pulse' : 'bg-slate-600'}`} />
                        </p>
                        <p className="text-[10px] text-slate-500 font-semibold">{driver.phone} • {driver.current_area}</p>
                        <p className="text-[9px] text-slate-400">Rating: {driver.rating}★</p>
                      </div>
                      {isSelected && <Check size={16} className="text-amber-500" />}
                    </button>
                  )
                })
              })()}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Monthly Booking Applications Review */}
      {reviewingMonthlyBooking && mounted && createPortal(
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReviewingMonthlyBooking(null)
          }}
        >
          <div className="bg-slate-900 border border-slate-800 max-w-2xl w-full rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh] relative my-auto animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-800 flex justify-between items-center bg-slate-950/60">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                  <Users size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-extrabold text-white text-sm">Monthly Booking Applications</h3>
                    <span className="text-[9px] font-extrabold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 uppercase">
                      ID: {reviewingMonthlyBooking.id}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {reviewingMonthlyBooking.vehicle} • ₹{reviewingMonthlyBooking.fare} • {reviewingMonthlyBooking.duration}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {(() => {
                  const modalUnreadApps = getUnreadAppsForBooking(reviewingMonthlyBooking)
                  if (modalUnreadApps.length === 0 || !onMarkApplicationsRead) return null
                  return (
                    <button
                      type="button"
                      onClick={() => onMarkApplicationsRead(modalUnreadApps.map((a) => a.id))}
                      className="px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 bg-rose-500/20 hover:bg-rose-500 text-rose-200 hover:text-white border border-rose-500/50 shadow-sm"
                      title="Mark all unread applicants for this booking as read"
                    >
                      <Check size={13} />
                      <span>Mark All Read ({modalUnreadApps.length})</span>
                    </button>
                  )
                })()}
                <button
                  type="button"
                  onClick={() => setShowAddApplicant((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm ${
                    showAddApplicant
                      ? 'bg-amber-500 text-slate-950 shadow-amber-500/20 hover:bg-amber-400'
                      : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                  }`}
                >
                  <UserPlus size={13} />
                  <span>{showAddApplicant ? 'View Applicant List' : '+ Add Driver'}</span>
                </button>
                <button
                  onClick={() => setReviewingMonthlyBooking(null)}
                  className="text-slate-400 hover:text-white p-1.5 rounded-full cursor-pointer hover:bg-slate-800 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Subheader / Booking Route Context */}
            <div className="px-5 py-3 bg-slate-950/30 border-b border-slate-800/80 text-xs flex flex-wrap gap-4 items-center justify-between">
              <div className="space-y-0.5">
                <p className="text-[10px] text-slate-400">
                  <span className="text-emerald-400 font-bold">Pickup:</span> {reviewingMonthlyBooking.pickup}
                </p>
                <p className="text-[10px] text-slate-400">
                  <span className="text-rose-400 font-bold">Drop:</span> {reviewingMonthlyBooking.drop}
                </p>
              </div>
              <div className="space-y-0.5 text-right">
                <p className="text-[10px] text-slate-400">Customer: <strong className="text-white">{reviewingMonthlyBooking.customer_name}</strong></p>
                <p className="text-[10px] text-slate-300 flex items-center justify-end gap-1 font-semibold">
                  <Calendar size={11} className="text-amber-400 shrink-0" />
                  <span>{formatBookingDateTime(reviewingMonthlyBooking.date_time, 'MONTHLY')}</span>
                </p>
                <p className="text-[10px] text-slate-400">Current Status: <strong className="text-amber-400 uppercase">{reviewingMonthlyBooking.status}</strong></p>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
              {(() => {
                const bookingApps = applications.filter((a) => a.booking_id === reviewingMonthlyBooking.id)

                if (showAddApplicant) {
                  const filteredDrivers = drivers.filter((driver) => {
                    if (addApplicantFilter === 'verified' && !driver.verified) return false
                    if (addApplicantFilter === 'online' && !driver.is_online) return false
                    if (applicantDriverSearch.trim()) {
                      const q = applicantDriverSearch.toLowerCase()
                      const matchesName = (driver.full_name || '').toLowerCase().includes(q)
                      const matchesPhone = (driver.phone || '').toLowerCase().includes(q)
                      const matchesUid = (driver.unique_id || '').toLowerCase().includes(q)
                      const matchesArea = (driver.current_area || '').toLowerCase().includes(q)
                      return matchesName || matchesPhone || matchesUid || matchesArea
                    }
                    return true
                  })

                  return (
                    <div className="space-y-4 animate-in fade-in duration-150">
                      {/* Search and Filter Panel */}
                      <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <h4 className="text-xs font-extrabold uppercase tracking-wider text-white flex items-center gap-1.5">
                              <UserPlus size={14} className="text-emerald-400" />
                              Add Driver to Applicants
                            </h4>
                            <p className="text-[11px] text-slate-400">
                              Pick any driver from your fleet who is suitable for this monthly duty to add them directly to this list.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowAddApplicant(false)}
                            className="text-[11px] text-slate-400 hover:text-white px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 font-semibold cursor-pointer shrink-0"
                          >
                            Back to Applicants ({bookingApps.length})
                          </button>
                        </div>

                        {/* Search Input */}
                        <div className="relative">
                          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                          <input
                            type="text"
                            value={applicantDriverSearch}
                            onChange={(e) => setApplicantDriverSearch(e.target.value)}
                            placeholder="Search driver by name, phone, area, or ID..."
                            className="w-full pl-9 pr-4 py-2 text-xs bg-slate-900 border border-slate-800 focus:border-emerald-500 focus:outline-none text-white rounded-xl placeholder:text-slate-600 transition-colors"
                          />
                        </div>

                        {/* Filter tabs */}
                        <div className="flex items-center gap-1.5 pt-1 overflow-x-auto">
                          <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider pr-1 shrink-0">Filter:</span>
                          {(['all', 'verified', 'online'] as const).map((key) => (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setAddApplicantFilter(key)}
                              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
                                addApplicantFilter === key
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : 'text-slate-400 hover:text-white bg-slate-900 border border-slate-800'
                              }`}
                            >
                              {key === 'all' && `All Drivers (${drivers.length})`}
                              {key === 'verified' && `Verified (${drivers.filter((d) => d.verified).length})`}
                              {key === 'online' && `Online (${drivers.filter((d) => d.is_online).length})`}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Drivers List */}
                      <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                        {filteredDrivers.length === 0 ? (
                          <div className="text-center py-8 text-slate-500 text-xs italic bg-slate-950/40 rounded-xl border border-slate-800/60">
                            No drivers match your search or filter.
                          </div>
                        ) : (
                          filteredDrivers.map((driver) => {
                            const isAlreadyApplicant = bookingApps.some((a) => a.driver_id === driver.id)
                            const isCurrentlyAssigned = reviewingMonthlyBooking.driver_id === driver.id
                            const isAdding = addingDriverId === driver.id

                            const docs = Array.isArray(driver?.driver_documents)
                              ? driver.driver_documents[0]
                              : driver?.driver_documents
                            const selfieUrl = docs?.selfie_url

                            const profile = Array.isArray(driver?.driver_profiles)
                              ? driver.driver_profiles[0]
                              : driver?.driver_profiles

                            return (
                              <div
                                key={driver.id}
                                className={`p-3.5 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                                  isAlreadyApplicant
                                    ? 'bg-slate-950/40 border-slate-850 opacity-85'
                                    : 'bg-slate-950/80 border-slate-800 hover:border-slate-700'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className="relative shrink-0">
                                    {selfieUrl ? (
                                      <img
                                        src={selfieUrl}
                                        alt={driver.full_name || 'Driver'}
                                        className="w-10 h-10 rounded-xl object-cover border border-slate-700"
                                      />
                                    ) : (
                                      <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 font-extrabold text-xs">
                                        {(driver.full_name || 'D').slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                    {driver.is_online && (
                                      <span
                                        className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-slate-900"
                                        title="Online"
                                      />
                                    )}
                                  </div>

                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <p className="text-xs font-bold text-white truncate">{driver.full_name}</p>
                                      {driver.unique_id && (
                                        <span className="text-[8px] font-mono text-slate-400 bg-slate-900 px-1 py-0.5 rounded border border-slate-800">
                                          {driver.unique_id}
                                        </span>
                                      )}
                                      {driver.verified ? (
                                        <span className="text-[8px] font-extrabold text-emerald-400 bg-emerald-500/10 px-1 py-0.2 rounded border border-emerald-500/20">
                                          VERIFIED
                                        </span>
                                      ) : (
                                        <span className="text-[8px] font-extrabold text-amber-400 bg-amber-500/10 px-1 py-0.2 rounded border border-amber-500/20">
                                          UNVERIFIED
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-2.5 text-[11px] text-slate-400 flex-wrap">
                                      {driver.phone && <span>{driver.phone}</span>}
                                      {driver.current_area && <span>• {driver.current_area}</span>}
                                      {driver.rating !== undefined && (
                                        <span className="text-amber-400 font-semibold">★ {driver.rating}</span>
                                      )}
                                      {profile?.experience && (
                                        <span className="text-slate-400 text-[10px]">({profile.experience})</span>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                                  <button
                                    type="button"
                                    onClick={() => handleViewDriver(driver, reviewingMonthlyBooking)}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-[11px] font-bold border border-slate-700 cursor-pointer"
                                  >
                                    Profile
                                  </button>

                                  {isAlreadyApplicant ? (
                                    <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-extrabold flex items-center gap-1">
                                      <Check size={12} />
                                      {isCurrentlyAssigned ? 'Assigned' : 'In List'}
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={isAdding}
                                      onClick={() => handleAddDriverToApplicants(driver)}
                                      className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-extrabold shadow-sm shadow-emerald-500/20 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1"
                                    >
                                      {isAdding ? (
                                        <span>Adding...</span>
                                      ) : (
                                        <>
                                          <UserPlus size={12} />
                                          <span>+ Add to List</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>
                            )
                          })
                        )}
                      </div>
                    </div>
                  )
                }

                if (bookingApps.length === 0) {
                  return (
                    <div className="py-12 text-center space-y-3">
                      <div className="inline-flex p-3 rounded-2xl bg-slate-800/60 text-slate-500 border border-slate-700/50">
                        <Users size={28} />
                      </div>
                      <p className="text-sm font-bold text-slate-300">No applications received yet</p>
                      <p className="text-xs text-slate-500 max-w-sm mx-auto">
                        Drivers can view this monthly duty in their driver app and submit an application, or you can directly add any qualified driver from your fleet right now.
                      </p>
                      <div className="pt-2">
                        <button
                          type="button"
                          onClick={() => setShowAddApplicant(true)}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
                        >
                          <UserPlus size={14} />
                          <span>Add Driver to Applicant List</span>
                        </button>
                      </div>
                    </div>
                  )
                }

                return (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                        {bookingApps.length} {bookingApps.length === 1 ? 'Driver Applied' : 'Drivers Applied'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowAddApplicant(true)}
                        className="inline-flex items-center gap-1.5 text-xs text-emerald-400 hover:text-emerald-300 font-extrabold hover:underline cursor-pointer"
                      >
                        <UserPlus size={12} />
                        <span>+ Add Another Driver</span>
                      </button>
                    </div>

                    {bookingApps.map((app) => {
                      const driver = drivers.find((d) => d.id === app.driver_id) || app.driver
                      const isCurrentlyAssigned = reviewingMonthlyBooking.driver_id === app.driver_id
                      const isAccepted = app.status === 'accepted' || isCurrentlyAssigned
                      const isUnreadApp = app.status === 'pending' && !readApplicationIds.includes(app.id) && !isCurrentlyAssigned && reviewingMonthlyBooking.status !== 'completed'

                      // Extract selfie
                      const docs = Array.isArray(driver?.driver_documents)
                        ? driver.driver_documents[0]
                        : driver?.driver_documents
                      const selfieUrl = docs?.selfie_url

                      // Extract profile
                      const profile = Array.isArray(driver?.driver_profiles)
                        ? driver.driver_profiles[0]
                        : driver?.driver_profiles

                      return (
                        <div
                          key={app.id}
                          className={`p-4 rounded-xl border transition-all ${
                            isAccepted
                              ? 'bg-emerald-950/20 border-emerald-500/50 shadow-md shadow-emerald-950/30'
                              : isUnreadApp
                              ? 'bg-rose-950/20 border-rose-500/60 shadow-md shadow-rose-950/30'
                              : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            {/* Driver Info */}
                            <div className="flex items-start gap-3.5">
                              {/* Avatar */}
                              <div className="relative shrink-0">
                                {selfieUrl ? (
                                  <img
                                    src={selfieUrl}
                                    alt={driver?.full_name || 'Driver'}
                                    className="w-12 h-12 rounded-xl object-cover border border-slate-700 shadow-sm"
                                  />
                                ) : (
                                  <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 font-extrabold text-sm">
                                    {(driver?.full_name || 'D').slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                {driver?.is_online && (
                                  <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 border-2 border-slate-900" title="Online" />
                                )}
                              </div>

                              {/* Details */}
                              <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {isUnreadApp && (
                                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" title="New unread applicant" />
                                  )}
                                  <h4 className="font-extrabold text-white text-sm">
                                    {driver?.full_name || 'Unknown Driver'}
                                  </h4>
                                  {isUnreadApp && (
                                    <span className="text-[8px] font-extrabold text-white bg-rose-500 px-1.5 py-0.5 rounded-full uppercase tracking-wider">
                                      NEW
                                    </span>
                                  )}
                                  {driver?.unique_id && (
                                    <span className="text-[9px] font-mono text-slate-300 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800">
                                      {driver.unique_id}
                                    </span>
                                  )}
                                  {driver?.verified ? (
                                    <span className="text-[9px] font-extrabold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                                      VERIFIED
                                    </span>
                                  ) : (
                                    <span className="text-[9px] font-extrabold text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                                      UNVERIFIED
                                    </span>
                                  )}
                                  {isAccepted && (
                                    <span className="text-[9px] font-extrabold text-emerald-300 bg-emerald-500/30 px-2 py-0.5 rounded-full border border-emerald-400 flex items-center gap-1">
                                      <Check size={10} /> ASSIGNED
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap">
                                  {driver?.phone && (
                                    <span className="flex items-center gap-1">
                                      <Phone size={11} className="text-slate-500" /> {driver.phone}
                                    </span>
                                  )}
                                  {driver?.current_area && (
                                    <span className="flex items-center gap-1">
                                      <MapPin size={11} className="text-slate-500" /> {driver.current_area}
                                    </span>
                                  )}
                                  {driver?.rating !== undefined && (
                                    <span className="text-amber-400 font-bold">
                                      ★ {driver.rating}
                                    </span>
                                  )}
                                  {profile?.experience && (
                                    <span className="text-slate-300 bg-slate-900/80 px-1.5 py-0.5 rounded border border-slate-800 text-[10px]">
                                      Exp: {profile.experience}
                                    </span>
                                  )}
                                </div>

                                <p className="text-[10px] text-slate-500 pt-0.5">
                                  Applied: {formatTime(app.created_at)}
                                </p>
                              </div>
                            </div>

                            {/* Actions */}
                            <div className="flex items-center gap-2 self-end sm:self-center shrink-0 flex-wrap justify-end">
                              {isUnreadApp && onMarkApplicationsRead && (
                                <button
                                  type="button"
                                  onClick={() => onMarkApplicationsRead([app.id])}
                                  className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white text-xs font-extrabold border border-rose-500/40 transition-colors cursor-pointer flex items-center gap-1"
                                  title="Mark this applicant notification as read"
                                >
                                  <Check size={12} />
                                  <span>Read</span>
                                </button>
                              )}
                              {driver && (
                                <button
                                  type="button"
                                  onClick={() => handleViewDriver(driver as Driver, reviewingMonthlyBooking)}
                                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-bold border border-slate-700 transition-colors cursor-pointer flex items-center gap-1"
                                >
                                  <span>Profile</span>
                                  <ExternalLink size={12} />
                                </button>
                              )}

                              {isAccepted ? (
                                <span className="px-3.5 py-2 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 text-xs font-extrabold flex items-center gap-1.5">
                                  <Check size={13} /> Selected
                                </span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={acceptingApplicationId === app.id}
                                    onClick={() => handleAcceptApplication(app)}
                                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold shadow-md shadow-emerald-500/20 hover:shadow-emerald-500/30 transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                                  >
                                    {acceptingApplicationId === app.id ? (
                                      <span>Accepting...</span>
                                    ) : (
                                      <>
                                        <Check size={13} />
                                        <span>Accept & Assign</span>
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={removingApplicationId === app.id}
                                    onClick={() => handleRemoveApplicant(app, driver?.full_name || 'Driver')}
                                    className="p-2 rounded-xl bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 border border-slate-700 hover:border-rose-500/30 transition-colors cursor-pointer disabled:opacity-50"
                                    title="Remove from applicant list"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              })()}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-slate-800 flex justify-between items-center bg-slate-950/60">
              {showAddApplicant ? (
                <button
                  type="button"
                  onClick={() => setShowAddApplicant(false)}
                  className="px-3 py-1.5 rounded-xl border border-slate-800 hover:bg-slate-800 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer transition-all"
                >
                  ← Back to Applicants
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAddApplicant(true)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-extrabold cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <UserPlus size={13} />
                  <span>+ Add Driver to List</span>
                </button>
              )}
              <button
                onClick={() => setReviewingMonthlyBooking(null)}
                className="px-4 py-2 rounded-xl border border-slate-800 hover:bg-slate-800 text-xs font-semibold text-slate-300 hover:text-white cursor-pointer transition-all"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: View Invoice */}
      {viewingInvoice && mounted && createPortal(
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setViewingInvoice(null)
          }}
        >
          <div className="bg-slate-900 border border-slate-800 max-w-lg w-full rounded-2xl shadow-2xl overflow-hidden flex flex-col relative my-auto animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-800 flex justify-between items-center bg-slate-950/40">
              <h3 className="font-bold text-white text-sm">Ride Invoice Receipt</h3>
              <button
                onClick={() => setViewingInvoice(null)}
                className="text-slate-400 hover:text-white p-1 rounded-full cursor-pointer hover:bg-slate-800 transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            {/* Body */}
            <div className="p-6 flex flex-col items-center justify-center bg-slate-955/20 overflow-y-auto max-h-[70vh]">
              <img
                src={viewingInvoice}
                alt="Invoice Receipt"
                className="max-w-full h-auto rounded-lg border border-slate-800 shadow-md"
              />
            </div>
            {/* Footer */}
            <div className="px-5 py-3 border-t border-slate-800 flex justify-end gap-3 bg-slate-950/40">
              <a
                href={viewingInvoice}
                download={`Invoice-${Date.now()}.png`}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold shadow-lg transition-all text-center cursor-pointer"
              >
                DOWNLOAD INVOICE
              </a>
              <button
                onClick={() => setViewingInvoice(null)}
                className="px-4 py-2 rounded-xl border border-slate-800 hover:bg-slate-850 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer transition-all"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Comprehensive Driver Details */}
      {viewingDriverDetail && (
        <DriverDetailModal
          driver={viewingDriverDetail}
          booking={viewingDriverBooking}
          onClose={() => {
            setViewingDriverDetail(null)
            setViewingDriverBooking(null)
          }}
        />
      )}

      {/* Modal: Booking Status Tracking Timeline */}
      {viewingTimelineBooking && (
        <BookingTimelineModal
          booking={viewingTimelineBooking}
          driver={drivers.find((d) => d.id === viewingTimelineBooking.driver_id) || null}
          onClose={() => setViewingTimelineBooking(null)}
        />
      )}
    </div>
  )
}
