'use client'

import React, { useState, useEffect, useRef, useMemo } from 'react'
import { LayoutDashboard, Briefcase, Users, UserX, LogOut, Menu, X, Bell, BellRing, MessageSquare, ChevronLeft, ChevronRight, PlusCircle, UserPlus, Zap, CheckCircle2, Sparkles, Check, Eye, Phone, MapPin, Car, LifeBuoy } from 'lucide-react'
import { useTheme } from 'next-themes'
import { supabase } from '@/lib/supabaseClient'
import { toast } from 'sonner'
import { Driver, Booking, DashboardStats, BookingApplication } from '../types'

import DashboardTab from './DashboardTab'
import BookingsTab from './BookingsTab'
import DriversTab from './DriversTab'
import EnquiriesTab from './EnquiriesTab'
import FakeBookingsTab from './FakeBookingsTab'
import TicketsTab from './TicketsTab'

const READ_APPS_STORAGE_KEY = 'scandriver_admin_read_monthly_apps'
const READ_APPS_SETTING_KEY = 'read_monthly_application_ids'

interface EnrichedMonthlyApplication extends BookingApplication {
  booking?: Booking | null
  driver?: Driver | null
}

const playAdminNotificationSound = () => {
  try {
    if (typeof window === 'undefined') return
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    ;[587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.12)
      gain.gain.setValueAtTime(0.08, now + idx * 0.12)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.25)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.12)
      osc.stop(now + idx * 0.12 + 0.26)
    })
  } catch {
    // Ignore autoplay errors prior to user interaction
  }
}

const formatRelativeTime = (isoStr: string) => {
  try {
    const diffMs = Date.now() - new Date(isoStr).getTime()
    const diffMins = Math.floor(diffMs / 60000)
    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    const diffHrs = Math.floor(diffMins / 60)
    if (diffHrs < 24) return `${diffHrs}h ago`
    return new Date(isoStr).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })
  } catch {
    return 'Recent'
  }
}

interface AdminDashboardProps {
  adminUser: Driver
  onLogout: () => void
}

export default function AdminDashboard({ adminUser, onLogout }: AdminDashboardProps) {
  const { theme, setTheme } = useTheme()
  const [activeTab, setActiveTab] = useState<'dashboard' | 'bookings' | 'history' | 'fake-bookings' | 'drivers' | 'suspended-drivers' | 'enquiries' | 'tickets'>('dashboard')
  const [activeFakeCount, setActiveFakeCount] = useState<number>(0)
  const [ticketsRefreshKey, setTicketsRefreshKey] = useState<number>(0)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(false)

  // Auto Approval State
  const [autoApprovalEnabled, setAutoApprovalEnabled] = useState<boolean>(false)
  const [updatingAutoApproval, setUpdatingAutoApproval] = useState<boolean>(false)

  // System Data State
  const [bookings, setBookings] = useState<Booking[]>([]) // Holds 5 most recent bookings for DashboardTab
  const [drivers, setDrivers] = useState<Driver[]>([])   // Holds 5 most recent drivers for DashboardTab
  const [loading, setLoading] = useState(true)

  // Monthly Booking Applicant Notification State
  const [pendingMonthlyApps, setPendingMonthlyApps] = useState<EnrichedMonthlyApplication[]>([])
  const [readApplicationIds, setReadApplicationIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return []
    try {
      const saved = localStorage.getItem(READ_APPS_STORAGE_KEY)
      const parsed = saved ? JSON.parse(saved) : []
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })
  const [showApplicantPopup, setShowApplicantPopup] = useState(false)
  const [popupDismissed, setPopupDismissed] = useState(false)
  const [requestedReviewBookingId, setRequestedReviewBookingId] = useState<string | null>(null)
  const [applicationsRefreshKey, setApplicationsRefreshKey] = useState(0)
  const [notifPerm, setNotifPerm] = useState<string>(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission
    }
    return 'default'
  })

  const readAppIdsRef = useRef<string[]>(readApplicationIds)
  readAppIdsRef.current = readApplicationIds
  const knownAppIdsRef = useRef<Set<string>>(new Set())
  const initializedAppsRef = useRef(false)
  const popupDismissedRef = useRef(false)
  popupDismissedRef.current = popupDismissed

  // Statistics State
  const [stats, setStats] = useState<DashboardStats>({
    totalBookings: 0,
    availableBookings: 0,
    acceptedBookings: 0,
    completedBookings: 0,
    totalRevenue: 0,
    totalDrivers: 0,
    onlineDrivers: 0,
    pendingDriversCount: 0,
    pendingBookingsCount: 0,
    pendingEnquiriesCount: 0,
    openTicketsCount: 0,
  })

  // Fetch Auto Approval & Read Applications Settings
  const fetchAutoApprovalSetting = async () => {
    try {
      const { data } = await supabase
        .from('system_settings')
        .select('value')
        .eq('key', 'auto_approval_enabled')
        .maybeSingle()

      if (data) {
        setAutoApprovalEnabled(data.value === 'true')
      }
    } catch (err) {
      console.error('Error fetching auto approval setting:', err)
    }
  }

  const syncReadApplicationIds = (nextIds: string[]) => {
    const deduped = Array.from(new Set(nextIds)).slice(-500)
    readAppIdsRef.current = deduped
    setReadApplicationIds(deduped)
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(READ_APPS_STORAGE_KEY, JSON.stringify(deduped))
      } catch {}
    }
    return deduped
  }

  const fetchReadApplicationIdsSetting = async () => {
    try {
      const { data } = await supabase
        .from('system_settings')
        .select('value')
        .eq('key', READ_APPS_SETTING_KEY)
        .maybeSingle()

      if (data?.value) {
        const parsed = JSON.parse(data.value)
        if (Array.isArray(parsed)) {
          const merged = Array.from(new Set([...readAppIdsRef.current, ...parsed]))
          syncReadApplicationIds(merged)
        }
      }
    } catch (err) {
      console.warn('Error fetching read monthly application IDs:', err)
    }
  }

  const handleMarkApplicationsRead = async (appIds: string[]) => {
    if (!appIds || appIds.length === 0) return
    const merged = syncReadApplicationIds([...readAppIdsRef.current, ...appIds])
    try {
      await supabase
        .from('system_settings')
        .upsert(
          {
            key: READ_APPS_SETTING_KEY,
            value: JSON.stringify(merged),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        )
    } catch (err) {
      console.warn('Could not persist read applications to system_settings:', err)
    }
  }

  const handleMarkAllMonthlyAppsRead = async () => {
    const unreadIds = unreadMonthlyApps.map((a) => a.id)
    if (unreadIds.length === 0) {
      setShowApplicantPopup(false)
      return
    }
    await handleMarkApplicationsRead(unreadIds)
    setShowApplicantPopup(false)
    toast.success('All monthly booking applications marked as read.')
  }

  const handleEnableDesktopAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      toast.info('Browser notifications are not supported on this device.')
      return
    }
    try {
      const permission = await Notification.requestPermission()
      setNotifPerm(permission)
      if (permission === 'granted') {
        toast.success('🔔 Desktop alerts enabled for new monthly applicants!')
      } else if (permission === 'denied') {
        toast.error('Notifications are blocked in browser settings.')
      }
    } catch (err) {
      console.warn('Notification permission error:', err)
    }
  }

  // Fetch pending monthly booking applications for live popup & red highlights
  const fetchMonthlyApplications = async (notifyIfNew = false) => {
    try {
      const { data: appsData, error: appsErr } = await supabase
        .from('booking_applications')
        .select('*')
        .eq('status', 'pending')
        .order('created_at', { ascending: false })

      if (appsErr || !appsData) return

      const rawApps = appsData as BookingApplication[]
      if (rawApps.length === 0) {
        setPendingMonthlyApps([])
        initializedAppsRef.current = true
        return
      }

      const bookingIds = Array.from(new Set(rawApps.map((a) => a.booking_id)))
      const driverIds = Array.from(new Set(rawApps.map((a) => a.driver_id)))

      const [bookingsRes, driversRes] = await Promise.all([
        supabase
          .from('bookings')
          .select('*')
          .in('id', bookingIds),
        supabase
          .from('users')
          .select('id, full_name, phone, current_area, verified, is_online, rating, unique_id')
          .in('id', driverIds),
      ])

      const bookingMap = new Map<string, Booking>(
        ((bookingsRes.data || []) as Booking[]).map((b) => [b.id, b])
      )
      const driverMap = new Map<string, Driver>(
        ((driversRes.data || []) as Driver[]).map((d) => [d.id, d])
      )

      const activeEnriched: EnrichedMonthlyApplication[] = rawApps
        .map((app) => ({
          ...app,
          booking: bookingMap.get(app.booking_id) || null,
          driver: driverMap.get(app.driver_id) || null,
        }))
        .filter((item) => {
          const b = item.booking
          if (!b) return false
          return (
            b.type === 'MONTHLY' &&
            !b.is_fake &&
            b.status !== 'completed' &&
            b.trip_status !== 'cancelled' &&
            b.trip_status !== 'cancelled_by_driver' &&
            !b.driver_id
          )
        })

      setPendingMonthlyApps(activeEnriched)

      // Detect newly arrived unread applications
      const newlyArrived = activeEnriched.filter(
        (app) => !knownAppIdsRef.current.has(app.id) && !readAppIdsRef.current.includes(app.id)
      )

      activeEnriched.forEach((app) => knownAppIdsRef.current.add(app.id))

      const currentUnread = activeEnriched.filter((app) => !readAppIdsRef.current.includes(app.id))

      if (!initializedAppsRef.current) {
        initializedAppsRef.current = true
        if (currentUnread.length > 0 && !popupDismissedRef.current) {
          setShowApplicantPopup(true)
        }
      } else if (notifyIfNew && newlyArrived.length > 0) {
        setPopupDismissed(false)
        setShowApplicantPopup(true)
        playAdminNotificationSound()
        setApplicationsRefreshKey((k) => k + 1)

        const latest = newlyArrived[0]
        const driverName = latest.driver?.full_name || 'A driver'
        const bookingLabel = `#${latest.booking_id}`

        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          try {
            const notif = new Notification(`New Monthly Applicant (${bookingLabel})`, {
              body: `${driverName} applied for ${latest.booking?.vehicle || 'Monthly Booking'} (${latest.booking?.pickup || ''}).`,
              icon: '/icons/logo-sd.png',
            })
            notif.onclick = () => {
              window.focus()
              setActiveTab('bookings')
              setRequestedReviewBookingId(latest.booking_id)
              notif.close()
            }
          } catch {}
        }
      }
    } catch (err) {
      console.warn('Error fetching monthly applications for notifications:', err)
    }
  }

  const unreadMonthlyApps = useMemo(() => {
    return pendingMonthlyApps.filter((app) => !readApplicationIds.includes(app.id))
  }, [pendingMonthlyApps, readApplicationIds])

  const unreadBookingIds = useMemo(() => {
    return Array.from(new Set(unreadMonthlyApps.map((app) => app.booking_id)))
  }, [unreadMonthlyApps])

  // Handle Toggle Auto Approval
  const handleToggleAutoApproval = async () => {
    const nextState = !autoApprovalEnabled
    setUpdatingAutoApproval(true)
    try {
      const { error } = await supabase
        .from('system_settings')
        .upsert(
          { key: 'auto_approval_enabled', value: nextState ? 'true' : 'false', updated_at: new Date().toISOString() },
          { onConflict: 'key' }
        )

      if (error) throw error

      setAutoApprovalEnabled(nextState)
      toast.success(
        nextState
          ? '⚡ Auto Approval Enabled! New bookings will be automatically approved and published to drivers.'
          : '🛡️ Manual Approval Enabled. New bookings will require admin approval.'
      )
    } catch (err: any) {
      console.error('Error updating auto approval setting:', err)
      toast.error('Failed to update Auto Approval setting: ' + (err.message || 'Unknown error'))
    } finally {
      setUpdatingAutoApproval(false)
    }
  }

  // Fetch stats and recent previews from backend
  const fetchData = async () => {
    try {
      // 0. Security check: Verify that the current user is still an ADMIN
      const { data: selfCheck, error: selfCheckError } = await supabase
        .from('users')
        .select('role')
        .eq('id', adminUser.id)
        .single()

      if (selfCheckError || !selfCheck || selfCheck.role !== 'ADMIN') {
        toast.error('Session expired or admin privileges revoked.')
        handleLogoutClick()
        return
      }

      // Fetch all stats counts and recent lists in parallel
      const [
        totalBookingsRes,
        availableBookingsRes,
        acceptedBookingsRes,
        completedBookingsRes,
        totalDriversRes,
        onlineDriversRes,
        pendingDriversRes,
        pendingBookingsRes,
        recentBookingsRes,
        recentDriversRes,
        pendingEnquiriesRes,
        suspendedDriversRes,
        activeFakeRes,
        bookingMetaRes,
        driverTicketsRes
      ] = await Promise.all([
        supabase.from('bookings').select('*', { count: 'exact', head: true }).or('is_fake.is.null,is_fake.eq.false'),
        supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('status', 'available').or('is_fake.is.null,is_fake.eq.false'),
        supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('status', 'accepted').or('is_fake.is.null,is_fake.eq.false'),
        supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('status', 'completed').or('is_fake.is.null,is_fake.eq.false'),
        supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'DRIVER').eq('is_suspended', false),
        supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'DRIVER').eq('is_suspended', false).eq('is_online', true),
        supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'DRIVER').eq('is_suspended', false).eq('verified', false),
        supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('admin_approved', false).or('is_fake.is.null,is_fake.eq.false'),
        supabase.from('bookings').select('*').or('is_fake.is.null,is_fake.eq.false').order('created_at', { ascending: false }).limit(5),
        supabase.from('users').select('*, driver_profiles(*)').eq('role', 'DRIVER').eq('is_suspended', false).order('created_at', { ascending: false }).limit(5),
        supabase.from('customer_enquiries').select('*', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'DRIVER').eq('is_suspended', true),
        supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('is_fake', true).eq('status', 'available'),
        supabase.from('system_settings').select('key, value').like('key', 'booking_meta:%'),
        supabase.from('system_settings').select('key, value').like('key', 'driver_ticket:%')
      ])

      if (recentBookingsRes.error) throw recentBookingsRes.error
      if (recentDriversRes.error) throw recentDriversRes.error

      // Compute Total Revenue across all non-fake bookings (from booking_meta:<id> or bookings.revenue fallback)
      let totalRevenue = 0
      try {
        let revenueBookingsRes: { data: Array<{ id: string; revenue?: number | string | null }> | null; error: any } =
          await supabase
            .from('bookings')
            .select('id, revenue')
            .or('is_fake.is.null,is_fake.eq.false')

        if (revenueBookingsRes.error) {
          revenueBookingsRes = await supabase
            .from('bookings')
            .select('id')
            .or('is_fake.is.null,is_fake.eq.false')
        }

        const metaRevenueByBookingId = new Map<string, string>()
        if (bookingMetaRes?.data) {
          bookingMetaRes.data.forEach((row: { key: string; value: string }) => {
            const id = row.key.replace(/^booking_meta:/, '')
            try {
              const parsed = JSON.parse(row.value)
              if (parsed && typeof parsed === 'object' && parsed.revenue !== undefined && parsed.revenue !== null) {
                const revStr = String(parsed.revenue).trim()
                if (revStr !== '') {
                  metaRevenueByBookingId.set(id, revStr)
                }
              }
            } catch {}
          })
        }

        ;(revenueBookingsRes.data || []).forEach((b) => {
          const rawRev = metaRevenueByBookingId.has(b.id) ? metaRevenueByBookingId.get(b.id) : b.revenue
          if (rawRev === undefined || rawRev === null) return
          const trimmed = String(rawRev).trim()
          if (!trimmed) return
          const num = Number(trimmed)
          if (Number.isFinite(num)) {
            totalRevenue += num
          }
        })
      } catch (revErr) {
        console.warn('Error calculating total revenue:', revErr)
      }

      const castedBookings = (recentBookingsRes.data || []) as Booking[]
      const castedDrivers = (recentDriversRes.data || []) as Driver[]

      setBookings(castedBookings)
      setDrivers(castedDrivers)

      let openTicketsCount = 0
      if (driverTicketsRes?.data) {
        driverTicketsRes.data.forEach((row: { key: string; value: string }) => {
          try {
            const parsed = JSON.parse(row.value)
            if (parsed && parsed.status === 'open') {
              openTicketsCount += 1
            }
          } catch {}
        })
      }

      setStats({
        totalBookings: totalBookingsRes.count || 0,
        availableBookings: availableBookingsRes.count || 0,
        acceptedBookings: acceptedBookingsRes.count || 0,
        completedBookings: completedBookingsRes.count || 0,
        totalRevenue,
        totalDrivers: totalDriversRes.count || 0,
        onlineDrivers: onlineDriversRes.count || 0,
        pendingDriversCount: pendingDriversRes.count || 0,
        pendingBookingsCount: pendingBookingsRes.count || 0,
        pendingEnquiriesCount: pendingEnquiriesRes.count || 0,
        suspendedDriversCount: suspendedDriversRes.count || 0,
        openTicketsCount,
      })
      setActiveFakeCount(activeFakeRes?.count || 0)
    } catch (err: any) {
      console.error('Error fetching admin data:', err)
      toast.error('Failed to load real-time database details.')
    } finally {
      setLoading(false)
    }
  }

  // Fetch data on active tab changes (also covers initial mount)
  useEffect(() => {
    fetchData()
    fetchAutoApprovalSetting()
    fetchMonthlyApplications(false)
  }, [activeTab])

  // Real-time Subscriptions + Periodic Applicant Check on Mount
  useEffect(() => {
    fetchReadApplicationIdsSetting().then(() => {
      fetchMonthlyApplications(false)
    })

    // Subscribe to booking changes
    const bookingsChannel = supabase
      .channel('admin-bookings-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings' },
        (payload) => {
          console.log('Real-time bookings update received in admin:', payload)
          fetchData()
          fetchMonthlyApplications(false)
          if (payload.eventType === 'INSERT') {
            toast.info(`New Booking Alert: Ride ${payload.new.id} has been registered!`)
          }
        }
      )
      .subscribe()

    // Subscribe to monthly booking applications in real time
    const applicationsChannel = supabase
      .channel('admin-booking-applications-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'booking_applications' },
        (payload) => {
          console.log('Real-time booking_applications update received in admin:', payload)
          setApplicationsRefreshKey((k) => k + 1)
          fetchMonthlyApplications(payload.eventType === 'INSERT')
        }
      )
      .subscribe()

    // Subscribe to driver changes (public.users)
    const driversChannel = supabase
      .channel('admin-drivers-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'users' },
        (payload) => {
          console.log('Real-time users update received in admin:', payload)
          fetchData()
          if (payload.eventType === 'INSERT' && payload.new.role === 'DRIVER') {
            toast.info(`New Registration: Driver ${payload.new.full_name} registered for verification.`)
          }
        }
      )
      .subscribe()

    // Subscribe to enquiry changes
    const enquiriesChannel = supabase
      .channel('admin-enquiries-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'customer_enquiries' },
        (payload) => {
          console.log('Real-time enquiries update received in admin:', payload)
          fetchData()
          if (payload.eventType === 'INSERT') {
            toast.info(`New Enquiry: Callback request from ${payload.new.name}!`)
          }
        }
      )
      .subscribe()

    // Subscribe to system settings changes
    const settingsChannel = supabase
      .channel('admin-settings-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'system_settings' },
        (payload) => {
          if (payload.new && (payload.new as any).key === 'auto_approval_enabled') {
            setAutoApprovalEnabled((payload.new as any).value === 'true')
          }
          if (payload.new && (payload.new as any).key === READ_APPS_SETTING_KEY) {
            try {
              const parsed = JSON.parse((payload.new as any).value)
              if (Array.isArray(parsed)) {
                syncReadApplicationIds(parsed)
              }
            } catch {}
          }
          const changedKey = (payload.new as any)?.key || (payload.old as any)?.key
          if (typeof changedKey === 'string' && changedKey.startsWith('booking_meta:')) {
            fetchData()
          }
          if (typeof changedKey === 'string' && changedKey.startsWith('driver_ticket:')) {
            fetchData()
            setTicketsRefreshKey((k) => k + 1)
            if (payload.eventType === 'INSERT') {
              toast.info('New Support Ticket raised by a driver!')
            }
          }
        }
      )
      .subscribe()

    // Fallback poll every 15s in case supabase_realtime publication isn't enabled on booking_applications
    const pollInterval = setInterval(() => {
      fetchMonthlyApplications(true)
    }, 15000)

    return () => {
      clearInterval(pollInterval)
      supabase.removeChannel(bookingsChannel)
      supabase.removeChannel(applicationsChannel)
      supabase.removeChannel(driversChannel)
      supabase.removeChannel(enquiriesChannel)
      supabase.removeChannel(settingsChannel)
    }
  }, [])

  const handleLogoutClick = async () => {
    try {
      await supabase.auth.signOut()
      toast.success('Logged out from admin console.')
      onLogout()
    } catch (err) {
      onLogout()
    }
  }

  return (
    <div className="min-h-screen flex bg-slate-950 text-slate-100 relative overflow-hidden">
      {/* BACKGROUND EFFECTS */}
      <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[500px] h-[500px] bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />

      {/* MOBILE SIDEBAR OVERLAY */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 lg:hidden"
        />
      )}

      {/* SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 ${
          isCollapsed ? 'lg:w-20 w-72' : 'w-72'
        } bg-slate-900 border-r border-slate-700/80 z-50 transform lg:translate-x-0 transition-all duration-300 ease-in-out flex flex-col justify-between ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex-1">
          {/* Sidebar Header */}
          <div
            className={`h-16 border-b border-slate-700/80 flex items-center ${
              isCollapsed ? 'lg:justify-center lg:px-2' : 'justify-between px-6'
            } transition-all duration-300`}
          >
            <span className={`font-bold text-sm tracking-wider text-amber-455 ${isCollapsed ? 'lg:hidden' : 'block'}`}>
              SCAN<span className="text-white">DRIVER</span> <span className="text-amber-400">ADMIN</span>
            </span>
            {isCollapsed && (
              <span className="font-extrabold text-sm tracking-wider text-amber-455 lg:block hidden">
                SD
              </span>
            )}

            {/* Collapse toggle button for Desktop */}
            <button
              onClick={() => setIsCollapsed(!isCollapsed)}
              className="hidden lg:flex text-slate-400 hover:text-white p-1.5 rounded-lg bg-slate-800/40 hover:bg-slate-800 transition-all cursor-pointer"
              title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            >
              {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>

            {/* Mobile close button */}
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden text-slate-300 hover:text-white p-1 rounded-md"
            >
              <X size={18} />
            </button>
          </div>

          {/* Nav Items */}
          <nav className="p-3.5 space-y-1.5">
            {[
              { id: 'dashboard' as const, label: 'Overview', icon: LayoutDashboard },
              { id: 'bookings' as const, label: 'Bookings', icon: Briefcase },
              { id: 'history' as const, label: 'Booking History', icon: CheckCircle2 },
              { id: 'fake-bookings' as const, label: 'Test Bookings', icon: Sparkles },
              { id: 'drivers' as const, label: 'Drivers', icon: Users },
              { id: 'suspended-drivers' as const, label: 'Suspended Drivers', icon: UserX },
              { id: 'enquiries' as const, label: 'Enquiries', icon: MessageSquare },
              { id: 'tickets' as const, label: 'Driver Tickets', icon: LifeBuoy },
            ].map((item) => {
              const Icon = item.icon
              const isActive = activeTab === item.id
              
              const className = `w-full flex items-center ${
                isCollapsed ? 'lg:justify-center' : 'lg:justify-start'
              } gap-3 px-3.5 py-2.5 rounded-xl text-[11px] font-extrabold uppercase tracking-wide transition-all cursor-pointer relative ${
                isActive
                  ? 'bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/10'
                  : 'text-slate-330 hover:text-white hover:bg-slate-800/60'
              }`

              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id)
                    setSidebarOpen(false)
                  }}
                  className={className}
                  title={isCollapsed ? item.label : undefined}
                >
                  <Icon size={17} className="shrink-0" />
                  <span className={`${isCollapsed ? 'lg:hidden' : 'inline'} whitespace-nowrap transition-all duration-300`}>
                    {item.label}
                  </span>
                  {item.id === 'bookings' && unreadMonthlyApps.length > 0 ? (
                    <span
                      className={`bg-rose-500 text-white font-extrabold text-[9px] rounded-full transition-all duration-300 flex items-center gap-1 shadow-sm shadow-rose-500/40 ${
                        isCollapsed
                          ? 'lg:absolute lg:top-1 lg:right-1.5 lg:px-1.5 lg:py-0.5'
                          : 'ml-auto px-2 py-0.5'
                      }`}
                      title={`${unreadMonthlyApps.length} unread monthly applicant(s)`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                      <span>{unreadMonthlyApps.length}</span>
                    </span>
                  ) : null}
                  {item.id === 'fake-bookings' && activeFakeCount > 0 ? (
                    <span
                      className={`bg-amber-400 text-slate-950 font-extrabold text-[9px] rounded-full transition-all duration-300 animate-pulse ${
                        isCollapsed
                          ? 'lg:absolute lg:top-1 lg:right-1.5 lg:px-1.5 lg:py-0.5'
                          : 'ml-auto px-2 py-0.5'
                      }`}
                    >
                      {activeFakeCount}
                    </span>
                  ) : null}
                  {item.id === 'suspended-drivers' && stats.suspendedDriversCount && stats.suspendedDriversCount > 0 ? (
                    <span
                      className={`bg-rose-500/20 text-rose-300 border border-rose-500/30 font-extrabold text-[9px] rounded-full transition-all duration-300 ${
                        isCollapsed
                          ? 'lg:absolute lg:top-1 lg:right-1.5 lg:px-1.5 lg:py-0.5'
                          : 'ml-auto px-2 py-0.5'
                      }`}
                    >
                      {stats.suspendedDriversCount}
                    </span>
                  ) : null}
                  {item.id === 'enquiries' && stats.pendingEnquiriesCount && stats.pendingEnquiriesCount > 0 ? (
                    <span
                      className={`bg-amber-400 text-slate-950 font-extrabold text-[9px] rounded-full transition-all duration-300 ${
                        isCollapsed
                          ? 'lg:absolute lg:top-1 lg:right-1.5 lg:px-1.5 lg:py-0.5'
                          : 'ml-auto px-2 py-0.5'
                      }`}
                    >
                      {stats.pendingEnquiriesCount}
                    </span>
                  ) : null}
                  {item.id === 'tickets' && stats.openTicketsCount && stats.openTicketsCount > 0 ? (
                    <span
                      className={`bg-rose-500 text-white font-extrabold text-[9px] rounded-full transition-all duration-300 ${
                        isCollapsed
                          ? 'lg:absolute lg:top-1 lg:right-1.5 lg:px-1.5 lg:py-0.5'
                          : 'ml-auto px-2 py-0.5'
                      }`}
                    >
                      {stats.openTicketsCount}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </nav>
        </div>

        {/* Sidebar Footer (User Info & Logout) */}
        <div className="p-4 border-t border-slate-700/80 space-y-3 bg-slate-900/40">
          <div className={`flex items-center ${isCollapsed ? 'lg:justify-center' : 'lg:justify-start'} gap-3 px-2`}>
            <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-amber-500 to-amber-600 text-slate-950 font-bold text-xs flex items-center justify-center shadow-md shrink-0">
              {adminUser.full_name?.[0] || 'A'}
            </div>
            <div className={`min-w-0 flex-1 ${isCollapsed ? 'lg:hidden' : 'block'}`}>
              <p className="text-xs font-bold text-white truncate">{adminUser.full_name}</p>
              <span className="text-[9px] font-bold text-amber-400 uppercase tracking-widest">Administrator</span>
            </div>
          </div>

          <button
            onClick={handleLogoutClick}
            className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-750 text-xs font-bold text-rose-400 hover:text-rose-355 hover:bg-rose-500/5 transition-all cursor-pointer ${
              isCollapsed ? 'px-2' : 'px-4'
            }`}
            title={isCollapsed ? 'Logout' : undefined}
          >
            <LogOut size={14} className="shrink-0" />
            <span className={`${isCollapsed ? 'lg:hidden' : 'inline'}`}>LOGOUT</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTAINER */}
      <div className={`flex-1 transition-all duration-300 ${isCollapsed ? 'lg:pl-20' : 'lg:pl-72'} flex flex-col min-w-0 min-h-screen`}>
        {/* HEADER */}
        <header className="h-16 px-4 sm:px-6 border-b border-slate-700/80 bg-slate-900/30 backdrop-blur-md flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden text-slate-300 hover:text-white p-1 rounded-md"
            >
              <Menu size={20} />
            </button>
            <span className="text-xs font-bold text-slate-200 capitalize hidden sm:inline-block">
              Root Console / {activeTab === 'history' ? 'Booking History' : activeTab === 'suspended-drivers' ? 'Suspended Drivers' : activeTab === 'tickets' ? 'Driver Tickets' : activeTab}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {/* Monthly Applicants Notification Bell */}
            <button
              type="button"
              onClick={() => {
                setPopupDismissed(false)
                setShowApplicantPopup((prev) => !prev)
              }}
              className={`relative flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                unreadMonthlyApps.length > 0
                  ? 'border-rose-500/50 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 shadow-sm shadow-rose-500/20'
                  : 'border-slate-700 bg-slate-800/60 hover:bg-slate-800 text-slate-300 hover:text-white'
              }`}
              title={
                unreadMonthlyApps.length > 0
                  ? `${unreadMonthlyApps.length} unread monthly booking applicant(s)`
                  : 'Monthly Applicant Alerts'
              }
            >
              {unreadMonthlyApps.length > 0 ? (
                <BellRing size={14} className="text-rose-400 animate-bounce shrink-0" />
              ) : (
                <Bell size={14} className="text-slate-400 shrink-0" />
              )}
              <span className="hidden md:inline">Applicants</span>
              {unreadMonthlyApps.length > 0 && (
                <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold leading-none">
                  {unreadMonthlyApps.length}
                </span>
              )}
            </button>

            {/* Create Booking Button */}
            <a
              href="https://scandriver.in/booking"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 hover:text-amber-300 text-xs font-bold transition-all cursor-pointer shadow-sm shadow-amber-500/5"
              title="Create New Booking"
            >
              <PlusCircle size={14} className="shrink-0" />
              <span className="hidden sm:inline">Create Booking</span>
            </a>

            {/* Onboard Driver Button */}
            <a
              href="https://partner.scandriver.in/driver-app/onboarding"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-800/60 hover:bg-slate-800 hover:border-slate-600 text-slate-200 hover:text-white text-xs font-bold transition-all cursor-pointer"
              title="Onboard New Driver"
            >
              <UserPlus size={14} className="shrink-0 text-amber-400" />
              <span className="hidden sm:inline">Onboard Driver</span>
            </a>

            {/* Auto Approval Toggle Control */}
            <button
              onClick={handleToggleAutoApproval}
              disabled={updatingAutoApproval}
              title={
                autoApprovalEnabled
                  ? 'Auto-Approval is ENABLED. New bookings are auto-accepted and published to drivers immediately.'
                  : 'Auto-Approval is DISABLED. Admin must manually approve each booking.'
              }
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                updatingAutoApproval ? 'opacity-50 cursor-not-allowed' : ''
              } ${
                autoApprovalEnabled
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 shadow-sm shadow-emerald-500/10'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20'
              }`}
            >
              <Zap size={14} className={autoApprovalEnabled ? 'fill-emerald-400 text-emerald-400 animate-pulse' : 'text-amber-400'} />
              <span className="hidden sm:inline">Auto Approve:</span>
              <span className={`px-1.5 py-0.5 rounded-md text-[10px] uppercase font-extrabold ${
                autoApprovalEnabled ? 'bg-emerald-500 text-slate-950' : 'bg-amber-500 text-slate-950'
              }`}>
                {autoApprovalEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>
        </header>

        {/* WORKSPACE */}
        <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
          {loading ? (
            <div className="h-full flex items-center justify-center flex-col gap-3 py-20">
              <div className="h-8 w-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
              <p className="text-xs font-bold text-slate-300 tracking-wider uppercase">Loading database sync…</p>
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardTab
                  stats={stats}
                  recentBookings={bookings}
                  recentDrivers={drivers}
                  onTabChange={(tab) => setActiveTab(tab)}
                  autoApprovalEnabled={autoApprovalEnabled}
                  onToggleAutoApproval={handleToggleAutoApproval}
                  updatingAutoApproval={updatingAutoApproval}
                  unreadApplicationBookingIds={unreadBookingIds}
                  unreadApplicationCount={unreadMonthlyApps.length}
                  onReviewBooking={(bookingId) => {
                    setActiveTab('bookings')
                    setRequestedReviewBookingId(bookingId)
                  }}
                />
              )}

              {activeTab === 'bookings' && (
                <BookingsTab
                  mode="active"
                  onRefresh={() => {
                    fetchData()
                    fetchMonthlyApplications(false)
                  }}
                  autoApprovalEnabled={autoApprovalEnabled}
                  onToggleAutoApproval={handleToggleAutoApproval}
                  updatingAutoApproval={updatingAutoApproval}
                  readApplicationIds={readApplicationIds}
                  onMarkApplicationsRead={handleMarkApplicationsRead}
                  requestedReviewBookingId={requestedReviewBookingId}
                  onClearRequestedReviewBooking={() => setRequestedReviewBookingId(null)}
                  applicationsRefreshKey={applicationsRefreshKey}
                />
              )}

              {activeTab === 'history' && (
                <BookingsTab
                  mode="history"
                  onRefresh={() => {
                    fetchData()
                    fetchMonthlyApplications(false)
                  }}
                  readApplicationIds={readApplicationIds}
                  onMarkApplicationsRead={handleMarkApplicationsRead}
                  applicationsRefreshKey={applicationsRefreshKey}
                />
              )}

              {activeTab === 'fake-bookings' && (
                <FakeBookingsTab
                  onRefresh={fetchData}
                />
              )}

              {activeTab === 'drivers' && (
                <DriversTab
                  mode="active"
                  onRefresh={fetchData}
                />
              )}

              {activeTab === 'suspended-drivers' && (
                <DriversTab
                  mode="suspended"
                  onRefresh={fetchData}
                />
              )}

              {activeTab === 'enquiries' && (
                <EnquiriesTab
                  onRefresh={fetchData}
                />
              )}

              {activeTab === 'tickets' && (
                <TicketsTab
                  onRefresh={fetchData}
                  refreshKey={ticketsRefreshKey}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* FLOATING NOTIFICATION POPUP: New Monthly Booking Applicants */}
      {showApplicantPopup && (
        <div
          role="dialog"
          aria-label="New Monthly Booking Applicants Notification"
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-[9990] w-[calc(100vw-2rem)] sm:w-[420px] bg-slate-900/95 backdrop-blur-xl border-2 border-rose-500/70 rounded-2xl shadow-2xl shadow-rose-950/60 overflow-hidden animate-in slide-in-from-bottom-4 fade-in duration-200"
        >
          {/* Top Accent Bar */}
          <div className="h-1 w-full bg-gradient-to-r from-rose-500 via-amber-500 to-emerald-500" />

          {/* Popup Header */}
          <div className="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative h-9 w-9 rounded-xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                <BellRing size={17} className={unreadMonthlyApps.length > 0 ? 'animate-pulse' : ''} />
                {unreadMonthlyApps.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-rose-500 border-2 border-slate-950">
                    <span className="absolute inset-0 rounded-full bg-rose-500 animate-ping" />
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="text-xs font-extrabold text-white uppercase tracking-wide truncate">
                    {unreadMonthlyApps.length > 0
                      ? `${unreadMonthlyApps.length} New Monthly ${unreadMonthlyApps.length === 1 ? 'Applicant' : 'Applicants'}`
                      : 'Monthly Applicant Alerts'}
                  </h4>
                  {unreadMonthlyApps.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-extrabold leading-none">
                      NEW
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-400 truncate">
                  {unreadMonthlyApps.length > 0
                    ? 'Drivers applied for monthly bookings'
                    : 'All monthly booking applications read'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {notifPerm === 'default' && (
                <button
                  type="button"
                  onClick={handleEnableDesktopAlerts}
                  className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[10px] font-bold cursor-pointer transition-colors"
                  title="Enable browser desktop alerts"
                >
                  Enable Alerts
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPopupDismissed(true)
                  setShowApplicantPopup(false)
                }}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                title="Close popup"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {/* Popup Body */}
          <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-800/80">
            {unreadMonthlyApps.length === 0 ? (
              <div className="py-8 px-4 text-center space-y-2">
                <div className="inline-flex p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                  <CheckCircle2 size={22} />
                </div>
                <p className="text-xs font-bold text-slate-300">You&apos;re all caught up!</p>
                <p className="text-[11px] text-slate-500">No unread applications on active monthly bookings.</p>
              </div>
            ) : (
              unreadMonthlyApps.map((app) => {
                const driverName = app.driver?.full_name || 'Driver Applicant'
                const driverPhone = app.driver?.phone
                const driverArea = app.driver?.current_area
                const booking = app.booking

                return (
                  <div
                    key={app.id}
                    className="p-3.5 bg-rose-950/15 hover:bg-rose-950/25 transition-colors space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0 animate-pulse" />
                          <span className="text-xs font-extrabold text-white truncate">
                            {driverName}
                          </span>
                          {app.driver?.verified && (
                            <span className="text-[8px] font-extrabold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 uppercase">
                              Verified
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 flex-wrap">
                          {driverPhone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone size={10} className="text-slate-500" />
                              {driverPhone}
                            </span>
                          )}
                          {driverArea && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin size={10} className="text-slate-500" />
                              {driverArea}
                            </span>
                          )}
                        </div>
                      </div>

                      <span className="text-[9px] font-bold text-rose-300 bg-rose-500/15 border border-rose-500/30 px-1.5 py-0.5 rounded-md shrink-0">
                        {formatRelativeTime(app.created_at)}
                      </span>
                    </div>

                    {/* Booking Summary Pill */}
                    <div className="px-2.5 py-2 rounded-xl bg-slate-950/80 border border-slate-800 text-[10px] space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-emerald-400 inline-flex items-center gap-1">
                          <Car size={11} />
                          #{app.booking_id} • {booking?.vehicle || 'Monthly'}
                        </span>
                        {booking?.fare ? (
                          <span className="font-extrabold text-amber-400">
                            ₹{booking.fare.toLocaleString('en-IN')}/mo
                          </span>
                        ) : null}
                      </div>
                      {booking?.pickup && (
                        <p className="text-slate-400 truncate">
                          Pickup: <span className="text-slate-200 font-semibold">{booking.pickup}</span>
                        </p>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => handleMarkApplicationsRead([app.id])}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500 text-rose-300 hover:text-white border border-rose-500/40 text-[11px] font-extrabold transition-all cursor-pointer flex items-center gap-1"
                        title="Mark this applicant notification as read"
                      >
                        <Check size={12} />
                        <span>Read</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('bookings')
                          setRequestedReviewBookingId(app.booking_id)
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-extrabold shadow-sm shadow-emerald-500/20 transition-all cursor-pointer flex items-center gap-1"
                      >
                        <Eye size={12} />
                        <span>View Applicants</span>
                      </button>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Popup Footer */}
          {unreadMonthlyApps.length > 0 && (
            <div className="px-4 py-2.5 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('bookings')
                  if (unreadBookingIds[0]) {
                    setRequestedReviewBookingId(unreadBookingIds[0])
                  }
                }}
                className="text-[11px] font-bold text-amber-400 hover:text-amber-300 hover:underline cursor-pointer"
              >
                Go to Bookings ({unreadBookingIds.length})
              </button>
              <button
                type="button"
                onClick={handleMarkAllMonthlyAppsRead}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-emerald-500 text-slate-200 hover:text-slate-950 border border-slate-700 hover:border-emerald-400 text-[11px] font-extrabold transition-all cursor-pointer flex items-center gap-1"
              >
                <CheckCircle2 size={12} />
                <span>Mark All Read</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
