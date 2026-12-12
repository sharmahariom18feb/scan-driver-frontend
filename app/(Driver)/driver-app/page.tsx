'use client'

import { useState, useEffect } from 'react'
import Image from 'next/image'
import { useDispatch, useSelector } from 'react-redux'
import { useTheme } from 'next-themes'
import { useRouter } from 'next/navigation'
import logoSd from '../../../public/icons/logo-sd.png'
import {
  Home as HomeIcon,
  Briefcase,
  Bell,
  User as UserIcon,
  Moon,
  Sun,
  ArrowLeft,
  LifeBuoy,
} from 'lucide-react'
import { toast, Toaster } from 'sonner'
import { AppDispatch, RootState } from '@/redux/store'
import {
  loginDriver,
  signupDriver,
  checkDriverSession,
  updateDriverProfile,
  toggleOnlineStatus,
  acceptBooking,
  passBooking,
  removeBooking,
  logoutDriver,
  markAllNotificationsAsRead,
  fetchBookings,
  fetchNotifications,
  sendDriverOtp,
  verifyDriverOtp,
  normalizePhone,
  Booking,
  fetchDriverProfile,
  updateTripStatus,
  setDriverInfo,
  applyForMonthlyBooking,
} from '@/redux/slices/driverSlice'
import { cn, sortDriverBookings } from '@/lib/utils'
import { supabase } from '@/lib/supabaseClient'

// Subcomponents
import AuthScreen from '@/components/driver/AuthScreen'
import HomeTab from '@/components/driver/HomeTab'
import BookingsTab from '@/components/driver/BookingsTab'
import AlertsTab from '@/components/driver/AlertsTab'
import ProfileTab from '@/components/driver/ProfileTab'
import BookingDetailModal from '@/components/driver/BookingDetailModal'
import AcceptBookingModal from '@/components/driver/AcceptBookingModal'
import RaiseTicketModal from '@/components/driver/RaiseTicketModal'

export default function DriverApp() {
  const dispatch = useDispatch<AppDispatch>()
  const router = useRouter()
  const {
    isAuthenticated,
    isOnline,
    info,
    bookings,
    notifications,
    stats,
    loading,
    error,
    checkingSession,
    appliedBookingIds = [],
  } = useSelector((state: RootState) => state.driver)
  const { theme, setTheme } = useTheme()
  const [localCheckingSession, setLocalCheckingSession] = useState(true)

  // Tabs: 'home' | 'bookings' | 'alerts' | 'profile'
  const [activeTab, setActiveTab] = useState<'home' | 'bookings' | 'alerts' | 'profile'>('home')

  // Auth local state
  const [isLoginMode, setIsLoginMode] = useState(true)

  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [currentArea, setCurrentArea] = useState('')
  const [licenseNo, setLicenseNo] = useState('')

  // Multi-option login state
  const [loginMethod, setLoginMethod] = useState<'password' | 'otp'>('password')
  const [otpSent, setOtpSent] = useState(false)
  const [otpCode, setOtpCode] = useState('')
  const [resendTimer, setResendTimer] = useState(0)

  // Edit Profile local state
  const [editFullName, setEditFullName] = useState('')
  const [editPhone, setEditPhone] = useState('')

  const [editCurrentArea, setEditCurrentArea] = useState('')
  const [editLicenseNo, setEditLicenseNo] = useState('')

  // Selected Booking for Modal
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)

  // Booking Acceptance Confirmation Modal
  const [bookingToConfirm, setBookingToConfirm] = useState<Booking | null>(null)
  const [isAcceptingBooking, setIsAcceptingBooking] = useState(false)

  // Booking filtering: 'current' | 'history'
  const [bookingFilter, setBookingFilter] = useState<'current' | 'history'>('current')

  // Raise Support Ticket Modal
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false)

  // Initial check with safety timeout to prevent infinite loader
  // (e.g. BFCache / back-button navigation state freezing)
  useEffect(() => {
    Promise.resolve(dispatch(checkDriverSession())).finally(() => {
      setLocalCheckingSession(false)
    })

    const timer = setTimeout(() => {
      setLocalCheckingSession(false)
    }, 10000)

    return () => clearTimeout(timer)
  }, [dispatch])

  // Fetch fresh data when tab changes, excluding when session is still checking
  useEffect(() => {
    if (!isAuthenticated || localCheckingSession) return

    if (activeTab === 'home') {
      dispatch(fetchDriverProfile())
      dispatch(fetchBookings())
      dispatch(fetchNotifications())
    } else if (activeTab === 'bookings') {
      dispatch(fetchBookings())
    } else if (activeTab === 'alerts') {
      dispatch(fetchNotifications())
    } else if (activeTab === 'profile') {
      dispatch(fetchDriverProfile())
    }
  }, [activeTab, isAuthenticated, localCheckingSession, dispatch])

  // Periodic session expiration checker (7 days limit check for drivers)
  useEffect(() => {
    if (!isAuthenticated) return

    const checkSessionExpiry = () => {
      const driverLoginTimeStr = localStorage.getItem('driver_login_time')
      if (driverLoginTimeStr) {
        const loginTime = parseInt(driverLoginTimeStr, 10)
        const now = Date.now()
        const SEVEN_DAYS_IN_MS = 7 * 24 * 60 * 60 * 1000
        if (now - loginTime > SEVEN_DAYS_IN_MS) {
          dispatch(logoutDriver())
          toast.error('Your session has expired. Please log in again.')
        }
      }
    }

    // Run immediately and then every 1 minute
    checkSessionExpiry()
    const interval = setInterval(checkSessionExpiry, 60000)
    return () => clearInterval(interval)
  }, [isAuthenticated, dispatch])

  // Enforce role isolation: drivers only
  useEffect(() => {
    if (isAuthenticated && info) {
      if (info.role !== 'DRIVER') {
        dispatch(logoutDriver())
        toast.error(`Access Denied: Invalid credentials or role mismatched.`)
      }
    }
  }, [isAuthenticated, info, dispatch])

  // Countdown timer for OTP resend
  useEffect(() => {
    let interval: any = null
    if (resendTimer > 0) {
      interval = setInterval(() => {
        setResendTimer((prev) => prev - 1)
      }, 1000)
    } else if (resendTimer === 0 && interval) {
      clearInterval(interval)
    }
    return () => clearInterval(interval)
  }, [resendTimer])

  // Real-time Supabase subscriptions when logged in
  useEffect(() => {
    if (!isAuthenticated || !info) return

    const bookingsSubscription = supabase
      .channel('realtime-bookings')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'bookings' },
        (payload) => {
          console.log('Realtime booking update:', payload)
          dispatch(fetchBookings())
        }
      )
      .subscribe()

    const notificationsSubscription = supabase
      .channel('realtime-notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (payload) => {
          console.log('Realtime notification received:', payload)
          dispatch(fetchNotifications())
          if (payload.new && payload.new.title) {
            toast.info(`Alert: ${payload.new.title}`)
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(bookingsSubscription)
      supabase.removeChannel(notificationsSubscription)
    }
  }, [isAuthenticated, info, dispatch])

  // Initialize edit profile fields when user is loaded
  useEffect(() => {
    if (info) {
      setEditFullName(info.fullName)
      setEditPhone(info.phone)
      setEditCurrentArea(info.currentArea)
      setEditLicenseNo(info.remarks || info.licenseNo || '')
    }
  }, [info])

  // Helper to ensure FCM push token is generated & synced for this driver on every login / status change
  const syncDriverFcmToken = async (targetDriverId?: string, isInteractive = false) => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      if (isInteractive) {
        toast.error('Push notifications are not supported on this browser.')
      }
      return null
    }

    try {
      if (Notification.permission === 'denied') {
        if (isInteractive) {
          toast.error('Notifications are blocked in browser settings. Please allow notifications for partner.scandriver.in')
        }
        return null
      }

      // 1. Request FCM Token (will prompt if permission is 'default', or silently return if 'granted')
      const { requestForToken } = await import('@/lib/firebase')
      const token = await requestForToken()

      if (!token) {
        console.warn('FCM token could not be obtained.')
        return null
      }

      // 2. Resolve Driver User ID (auth user id takes precedence to satisfy RLS)
      let finalDriverId = targetDriverId || info?.id
      const { data: { user } } = await supabase.auth.getUser()
      if (user?.id) {
        finalDriverId = user.id
      }

      if (!finalDriverId) {
        console.warn('FCM registration deferred: No active driver ID found.')
        return null
      }

      // 3. Upsert token into driver_fcm_tokens
      const { error } = await supabase
        .from('driver_fcm_tokens')
        .upsert(
          {
            driver_id: finalDriverId,
            fcm_token: token,
          },
          { onConflict: 'fcm_token' }
        )

      if (error) {
        console.warn('FCM token upsert warning:', error)
      } else {
        console.log(`[FCM] Token synced successfully for driver ${finalDriverId}:`, token)
        if (isInteractive) {
          toast.success('Booking push notifications enabled successfully!')
        }
      }

      return token
    } catch (err) {
      console.error('Failed to sync driver FCM token:', err)
      if (isInteractive) {
        toast.error('Could not activate notifications.')
      }
      return null
    }
  }

  // Register FCM Token for push notifications when authenticated
  useEffect(() => {
    if (!isAuthenticated || !info || !info.id) return

    let unsubscribe: (() => void) | null = null

    const registerFcm = async () => {
      try {
        // Refresh/upsert token on session load if permission already granted
        if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
          await syncDriverFcmToken(info.id, false)
        }

        const { messaging } = await import('@/lib/firebase')
        if (messaging) {
          const { onMessage } = await import('firebase/messaging')
          unsubscribe = onMessage(messaging, (payload) => {
            console.log('Foreground FCM message received:', payload)
            const title = payload.notification?.title || payload.data?.title || '🚨 New Booking Available!'
            const body = payload.notification?.body || payload.data?.body || 'A new ride is waiting for you.'
            toast.success(`🔔 ${title}: ${body}`, { duration: 8000 })
            // Auto-refresh bookings so the ride instantly appears
            dispatch(fetchBookings())
          })
        }
      } catch (err) {
        console.error('Failed to register FCM token or setup notification listener:', err)
      }
    }

    registerFcm()

    return () => {
      if (unsubscribe) unsubscribe()
    }
  }, [isAuthenticated, info, localCheckingSession])

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLoginMode) {
      if (loginMethod === 'password') {
        if (!phone) {
          toast.error('Please enter your mobile number')
          return
        }
        const normalizedPhone = normalizePhone(phone)
        const result = await dispatch(loginDriver({ phone: normalizedPhone, password }))
        if (loginDriver.fulfilled.match(result)) {
          toast.success(`Welcome back, ${result.payload.fullName}!`)
          // Automatically request & sync FCM push notification token on login
          syncDriverFcmToken(result.payload.id, true)
        } else {
          const errMsg = result.payload as string || 'Failed to login'
          toast.error(errMsg)
          setPassword('')
        }
      } else {
        // OTP Mode
        if (!phone) {
          toast.error('Please enter your mobile number')
          return
        }
        const normalizedPhone = normalizePhone(phone)
        if (!otpSent) {
          const result = await dispatch(sendDriverOtp(normalizedPhone))
          if (sendDriverOtp.fulfilled.match(result)) {
            setOtpSent(true)
            setResendTimer(30)
            toast.success('OTP sent successfully to your phone!')
          } else {
            const errMsg = result.payload as string || 'Failed to send OTP'
            toast.error(errMsg)
          }
        } else {
          if (!otpCode) {
            toast.error('Please enter the OTP code')
            return
          }
          const result = await dispatch(verifyDriverOtp({ phone: normalizedPhone, code: otpCode }))
          if (verifyDriverOtp.fulfilled.match(result)) {
            toast.success(`Welcome back, ${result.payload.fullName}!`)
            // Automatically request & sync FCM push notification token on login
            syncDriverFcmToken(result.payload.id, true)
          } else {
            const errMsg = result.payload as string || 'Failed to verify OTP'
            toast.error(errMsg)
            setOtpSent(false)
            setOtpCode('')
          }
        }
      }
    } else {
      if (!fullName || !phone || !licenseNo) {
        toast.error('Please fill out all required fields')
        return
      }
      const normalizedPhone = normalizePhone(phone)
      const result = await dispatch(
        signupDriver({
          fullName,
          phone: normalizedPhone,
          currentArea,
          licenseNo,
          password,
        })
      )
      if (signupDriver.fulfilled.match(result)) {
        toast.success('Registration successful! Please wait for admin approval.')
      } else {
        const errMsg = result.payload as string || 'Failed to register'
        toast.error(errMsg)
      }
    }
  }

  const handleGoogleLogin = async () => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin + '/driver-app',
        }
      })
      if (error) throw error
    } catch (err: any) {
      toast.error(err.message || 'Google Login failed')
    }
  }

  const handleResendOtp = async () => {
    if (!phone) {
      toast.error('Please enter your mobile number')
      return
    }
    const normalizedPhone = normalizePhone(phone)
    setResendTimer(30)
    const result = await dispatch(sendDriverOtp(normalizedPhone))
    if (sendDriverOtp.fulfilled.match(result)) {
      toast.success('OTP resent successfully!')
    } else {
      const errMsg = result.payload as string || 'Failed to resend OTP'
      toast.error(errMsg)
    }
  }

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    const result = await dispatch(
      updateDriverProfile({
        fullName: editFullName,
        phone: editPhone,
        currentArea: editCurrentArea,
        licenseNo: editLicenseNo,
        remarks: editLicenseNo,
      })
    )
    if (updateDriverProfile.fulfilled.match(result)) {
      toast.success('Profile updated successfully!')
    } else {
      toast.error('Failed to update profile')
    }
  }

  const handleRequestNotificationPermission = async (showToast = true) => {
    await syncDriverFcmToken(info?.id, showToast)
  }

  const handleToggleOnline = async () => {
    // If trying to go online (currently offline), fetch latest driver info from DB
    if (!isOnline) {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.user) {
          toast.error('Session expired. Please log in again.')
          return
        }

        const { data: profile, error } = await supabase
          .from('users')
          .select('verified, is_suspended')
          .eq('id', session.user.id)
          .single()

        if (error || !profile) {
          toast.error('Failed to retrieve account status from server.')
          return
        }

        // 1. If not verified, show error
        if (!profile.verified) {
          toast.error('Your account is not approved by the admin yet. Please wait for verification.')
          if (info) {
            dispatch(setDriverInfo({ ...info, verified: false, isSuspended: profile.is_suspended || false }))
          }
          return
        }

        // 2. If verified, check if suspended
        if (profile.is_suspended) {
          toast.error('Your account has been suspended by the administrator.')
          if (info) {
            dispatch(setDriverInfo({ ...info, verified: true, isSuspended: true }))
          }
          return
        }

        // Keep local state in sync
        if (info) {
          dispatch(setDriverInfo({ ...info, verified: true, isSuspended: false }))
        }
      } catch (err) {
        console.error('Error verifying driver status:', err)
        toast.error('Failed to verify status. Please try again.')
        return
      }
    }

    const result = await dispatch(toggleOnlineStatus())
    if (toggleOnlineStatus.fulfilled.match(result)) {
      const online = result.payload
      if (online) {
        toast.success('You are now ONLINE. Searching for bookings...')
        dispatch(fetchBookings())
        // Ensure push notification token is up-to-date and synced
        syncDriverFcmToken(info?.id, false)
      } else {
        toast.info('You are now OFFLINE.')
      }
    } else {
      toast.error('Failed to change online status')
    }
  }

  const handleRefreshBookings = async () => {
    const myPromise = dispatch(fetchBookings())
    toast.promise(myPromise, {
      loading: 'Fetching latest bookings...',
      success: 'Bookings list updated!',
      error: 'Failed to reload bookings. Please try again.',
    })
  }

  const handleOpenDetails = (booking: Booking) => {
    setSelectedBooking(booking)
    setIsModalOpen(true)
  }

  const [isApplyingBooking, setIsApplyingBooking] = useState(false)

  const handleApplyBooking = async (bookingId: string) => {
    setIsApplyingBooking(true)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.user) {
        toast.error('Session expired. Please log in again.')
        return
      }

      const { data: profile, error } = await supabase
        .from('users')
        .select('verified, is_suspended, type')
        .eq('id', session.user.id)
        .single()

      if (error || !profile) {
        toast.error('Failed to verify account status.')
        return
      }

      if (!profile.verified) {
        toast.error('Your account is not approved by the admin yet. Please wait for verification.')
        return
      }

      if (profile.is_suspended) {
        toast.error('Your account has been suspended by the administrator.')
        return
      }

      if ((profile.type || 'FREE').toUpperCase() === 'FREE') {
        toast.error('Your payment is pending,Please contact : +91-9718181498')
        return
      }

      const result = await dispatch(applyForMonthlyBooking(bookingId))
      if (applyForMonthlyBooking.fulfilled.match(result)) {
        toast.success('Application submitted! Admin will evaluate and notify you once selected.', {
          duration: 5000,
        })
        setIsModalOpen(false)
        setSelectedBooking(null)
      } else {
        const errMsg = (result.payload as string) || 'Failed to apply'
        toast.error(errMsg)
      }
    } catch (err) {
      console.error('Error applying for booking:', err)
      toast.error('Failed to submit application. Please try again.')
    } finally {
      setIsApplyingBooking(false)
    }
  }

  const handleRequestAccept = (bookingId: string) => {
    if (info && (info.type || 'FREE').toUpperCase() === 'FREE') {
      toast.error('Your payment is pending,Please contact : +91-9718181498')
      return
    }

    const booking =
      bookings.find((b) => b.id === bookingId) ||
      availableBookings.find((b) => b.id === bookingId) ||
      (selectedBooking?.id === bookingId ? selectedBooking : null)

    if (booking) {
      // Direct monthly bookings to the apply workflow
      if (booking.type === 'MONTHLY') {
        handleApplyBooking(bookingId)
        return
      }
      setBookingToConfirm(booking)
    }
  }

  const handleConfirmAccept = async (bookingId: string) => {
    setIsAcceptingBooking(true)
    // First check that the driver is verified and not suspended
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.user) {
        toast.error('Session expired. Please log in again.')
        return
      }

      const { data: profile, error } = await supabase
        .from('users')
        .select('verified, is_suspended, type')
        .eq('id', session.user.id)
        .single()

      if (error || !profile) {
        toast.error('Failed to verify account status.')
        return
      }

      // 1. Check verified
      if (!profile.verified) {
        toast.error('Your account is not approved by the admin yet. Please wait for verification.')
        if (info) {
          dispatch(setDriverInfo({ ...info, verified: false, isSuspended: profile.is_suspended || false }))
        }
        return
      }

      // 2. Check suspended
      if (profile.is_suspended) {
        toast.error('Your account has been suspended by the administrator.')
        if (info) {
          dispatch(setDriverInfo({ ...info, verified: true, isSuspended: true }))
        }
        return
      }

      // Keep local state in sync
      if (info) {
        dispatch(setDriverInfo({ ...info, verified: true, isSuspended: false, type: (profile.type || 'FREE') as 'FREE' | 'PREMIUM' }))
      }

      const result = await dispatch(acceptBooking(bookingId))
      if (acceptBooking.fulfilled.match(result)) {
        toast.success('Booking accepted! Customer details unlocked.', {
          duration: 5000,
        })
        setBookingToConfirm(null)
        setIsModalOpen(false)
        setSelectedBooking(null)
      } else {
        const errMsg = result.payload as string || 'Failed to accept booking. It may have been accepted by another driver.'
        toast.error(errMsg, { duration: 5000 })
        setBookingToConfirm(null)
        setIsModalOpen(false)
        setSelectedBooking(null)

        const lowerErr = errMsg.toLowerCase()
        if (
          lowerErr.includes('already assigned') ||
          lowerErr.includes('late') ||
          lowerErr.includes('no longer available') ||
          lowerErr.includes('already been accepted')
        ) {
          dispatch(removeBooking(bookingId))
        }
      }
    } catch (err) {
      console.error('Error verifying status before acceptance:', err)
      toast.error('Failed to verify status. Please try again.')
    } finally {
      setIsAcceptingBooking(false)
    }
  }

  const handleUpdateTripStatus = async (
    bookingId: string,
    tripStatus: string,
    paymentType?: 'CASH' | 'QR' | null,
    invoiceId?: string | null,
    invoiceImage?: string | null
  ) => {
    const result = await dispatch(updateTripStatus({ bookingId, tripStatus, paymentType, invoiceId, invoiceImage }))
    if (updateTripStatus.fulfilled.match(result)) {
      toast.success('Trip status updated!')
    } else {
      toast.error('Failed to update trip status.')
    }
  }

  const handlePass = (bookingId: string) => {
    if (appliedBookingIds.includes(bookingId)) {
      toast.error('You cannot pass a booking you have already applied for.')
      return
    }
    dispatch(passBooking(bookingId))
    setIsModalOpen(false)
    setSelectedBooking(null)
    toast.info('Booking ignored.')
  }

  const handleLogout = () => {
    const currentId = info?.id
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted' && currentId) {
      import('@/lib/firebase').then(({ requestForToken }) => {
        requestForToken().then((token) => {
          if (token) {
            Promise.resolve(
              supabase
                .from('driver_fcm_tokens')
                .delete()
                .eq('fcm_token', token)
                .eq('driver_id', currentId)
            )
              .then(() => console.log('Cleaned up FCM token on logout'))
              .catch((err: any) => console.warn('Could not delete FCM token on logout:', err))
          }
        }).catch(() => {})
      }).catch(() => {})
    }
    dispatch(logoutDriver())
    toast.info('Logged out successfully.')
    setActiveTab('home')
  }

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length

  // Filter lists
  const currentDriverId = info?.id

  const sortBookingsByClosestTime = sortDriverBookings

  const availableBookings = sortDriverBookings(bookings.filter((b) => b.status === 'available'))
  const acceptedBookings = sortDriverBookings(
    bookings.filter((b) => b.status === 'accepted' && (!currentDriverId || b.driverId === currentDriverId))
  )
  const completedBookings = bookings.filter((b) => b.status === 'completed' && (!currentDriverId || b.driverId === currentDriverId))
  const myTrips = [...acceptedBookings, ...completedBookings]

  // Calculate statistics dynamically based on driver profile and completed trips earnings
  const derivedStats = {
    trips: completedBookings.filter(b => b.tripStatus !== 'cancelled_by_driver' && b.tripStatus !== 'cancelled').length + acceptedBookings.length, // only non-cancelled completed trips + accepted ones
    earnings: completedBookings
      .filter(b => b.tripStatus !== 'cancelled_by_driver' && b.tripStatus !== 'cancelled')
      .reduce((acc, curr) => acc + curr.fare, 0), // only earnings of successful completed trips
  }

  // Render Loader while checking session (only if not already authenticated to prevent flash of loader)
  if (localCheckingSession && !isAuthenticated) {
    return (
      <div className="flex-1 flex flex-col justify-center items-center min-h-screen bg-slate-950 text-white relative">
        {/* Decorative elements */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full blur-3xl" />
        <div className="absolute bottom-0 left-0 w-64 h-64 bg-primary/5 rounded-full blur-3xl" />

        <div className="z-10 flex flex-col items-center gap-5">
          <div className="w-46 flex items-center justify-center mb-2">
            <Image src={logoSd} alt="ScanDriver Logo" width={200} className="object-contain" loading='eager' />
          </div>

          <div className="flex items-center gap-3">
            <div className="h-5 w-5 border-2 border-gold-light border-t-transparent rounded-full animate-spin" />
            <p className="text-base font-medium tracking-wide text-text-muted">
              Verifying session...
            </p>
          </div>
          <a href="">Reload </a>
        </div>
      </div>
    )
  }

  // Render Auth screen
  if (!isAuthenticated) {
    return (
      <>
        <Toaster position="top-center" richColors />
        <AuthScreen
          handleAuth={handleAuth}
          handleGoogleLogin={handleGoogleLogin}
          handleResendOtp={handleResendOtp}
          password={password}
          setPassword={setPassword}
          showPassword={showPassword}
          setShowPassword={setShowPassword}
          fullName={fullName}
          setFullName={setFullName}
          phone={phone}
          setPhone={setPhone}
          currentArea={currentArea}
          setCurrentArea={setCurrentArea}
          licenseNo={licenseNo}
          setLicenseNo={setLicenseNo}
          isLoginMode={isLoginMode}
          setIsLoginMode={setIsLoginMode}
          loginMethod={loginMethod}
          setLoginMethod={setLoginMethod}
          otpSent={otpSent}
          setOtpSent={setOtpSent}
          otpCode={otpCode}
          setOtpCode={setOtpCode}
          resendTimer={resendTimer}
          loading={loading}
          error={error}
        />
      </>
    )
  }

  // Render Dashboard
  return (
    <div className="flex-1 flex flex-col h-full bg-background relative overflow-hidden">
      <Toaster position="top-center" richColors />

      {/* 1. Header */}
      <header className="px-4 sm:px-5 py-3.5 border-b border-border/10 flex items-center justify-between gap-2 bg-card/50 backdrop-blur-md sticky top-0 z-40">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          {activeTab !== 'home' && (
            <button
              onClick={() => setActiveTab('home')}
              className="p-1 rounded-full text-text-muted hover:text-foreground hover:bg-surface2 transition-all shrink-0"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <span className="font-display font-bold text-lg sm:text-xl tracking-wider text-gold-light truncate">
            SCAN<span className="text-foreground">DRIVER</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {/* Raise Support Ticket */}
          <button
            type="button"
            onClick={() => setIsTicketModalOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-[10px] sm:text-[11px] font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap"
            title="Raise a support ticket"
          >
            <LifeBuoy size={13} className="shrink-0" />
            <span>Raise Ticket</span>
          </button>

          {/* Light/Dark Toggle */}
          <button
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            className="p-2 rounded-full border border-border/10 text-text-muted hover:text-gold-light transition-colors shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {/* Notifications Icon with Badge */}
          <button
            onClick={() => {
              setActiveTab('alerts')
              dispatch(markAllNotificationsAsRead())
            }}
            className="relative p-2 rounded-full hover:bg-surface2 transition-all text-foreground shrink-0 cursor-pointer"
          >
            <Bell size={18} />
            {unreadNotificationsCount > 0 && (
              <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-amber-500 animate-pulse-dot" />
            )}
          </button>

          {/* User profile photo / initials */}
          <button
            onClick={() => setActiveTab('profile')}
            className="h-8 w-8 rounded-full overflow-hidden bg-gradient-to-tr from-gold to-yellow-500 text-black font-semibold text-sm flex items-center justify-center hover:opacity-90 transition-all border border-gold/30 shadow-md shrink-0 cursor-pointer"
            title="Profile"
          >
            {info?.photoUrl ? (
              <img
                src={info.photoUrl}
                alt={info.fullName || 'Profile'}
                className="w-full h-full object-cover"
              />
            ) : (
              info?.avatar || 'RK'
            )}
          </button>
        </div>
      </header>

      {/* 2. Main Scrollable Container */}
      <main className="flex-1 overflow-y-auto pb-24">
        {activeTab === 'home' && (
          <HomeTab
            info={info}
            isOnline={isOnline}
            loading={loading}
            handleToggleOnline={handleToggleOnline}
            onRefresh={handleRefreshBookings}
            stats={derivedStats}
            availableBookings={availableBookings}
            handleOpenDetails={handleOpenDetails}
            onAccept={async (id) => handleRequestAccept(id)}
            onApply={async (id) => handleApplyBooking(id)}
            appliedBookingIds={appliedBookingIds}
            onTotalTripsClick={() => {
              setActiveTab('bookings')
              setBookingFilter('history')
            }}
            onRequestNotificationPermission={() => handleRequestNotificationPermission(true)}
          />
        )}

        {activeTab === 'bookings' && (
          <BookingsTab
            acceptedBookings={acceptedBookings}
            completedBookings={completedBookings}
            bookingFilter={bookingFilter}
            setBookingFilter={setBookingFilter}
            handleOpenDetails={handleOpenDetails}
            handleUpdateTripStatus={handleUpdateTripStatus}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertsTab
            notifications={notifications}
            unreadNotificationsCount={unreadNotificationsCount}
            onMarkAllRead={() => {
              dispatch(markAllNotificationsAsRead())
              toast.success('Marked all notifications as read')
            }}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileTab
            info={info}
            editFullName={editFullName}
            setEditFullName={setEditFullName}
            editPhone={editPhone}
            setEditPhone={setEditPhone}
            editCurrentArea={editCurrentArea}
            setEditCurrentArea={setEditCurrentArea}
            editLicenseNo={editLicenseNo}
            setEditLicenseNo={setEditLicenseNo}
            handleUpdateProfile={handleUpdateProfile}
            handleLogout={handleLogout}
          />
        )}
      </main>

      {/* 3. Bottom Tab Navigator */}
      <nav className="fixed bottom-0 sm:absolute left-0 right-0 z-40 bg-card/80 backdrop-blur-lg border-t border-border/15 px-6 py-2.5 flex items-center justify-between">
        <button
          onClick={() => setActiveTab('home')}
          className={cn(
            'flex flex-col items-center gap-1 transition-colors outline-none cursor-pointer',
            activeTab === 'home' ? 'text-primary' : 'text-text-muted hover:text-foreground'
          )}
        >
          <HomeIcon size={20} />
          <span className="text-[9px] uppercase tracking-wider font-bold">Home</span>
        </button>

        <button
          onClick={() => {
            setActiveTab('bookings')
            setBookingFilter('current')
          }}
          className={cn(
            'flex flex-col items-center gap-1 transition-colors outline-none cursor-pointer',
            activeTab === 'bookings' ? 'text-primary' : 'text-text-muted hover:text-foreground'
          )}
        >
          <Briefcase size={20} />
          <span className="text-[9px] uppercase tracking-wider font-bold">Bookings</span>
        </button>

        {/* <button
          onClick={() => {
            setActiveTab('alerts')
            dispatch(markAllNotificationsAsRead())
          }}
          className={cn(
            'flex flex-col items-center gap-1 transition-colors outline-none cursor-pointer',
            activeTab === 'alerts' ? 'text-primary' : 'text-text-muted hover:text-foreground'
          )}
        >
          <div className="relative">
            <Bell size={20} />
            {unreadNotificationsCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-amber-500" />
            )}
          </div>
          <span className="text-[9px] uppercase tracking-wider font-bold">Alerts</span>
        </button> */}

        <button
          onClick={() => setActiveTab('profile')}
          className={cn(
            'flex flex-col items-center gap-1 transition-colors outline-none cursor-pointer',
            activeTab === 'profile' ? 'text-primary' : 'text-text-muted hover:text-foreground'
          )}
        >
          <UserIcon size={20} />
          <span className="text-[9px] uppercase tracking-wider font-bold">Profile</span>
        </button>
      </nav>

      {/* 4. Booking Details Modal */}
      {isModalOpen && selectedBooking && (
        <BookingDetailModal
          isOpen={isModalOpen}
          booking={selectedBooking}
          onClose={() => setIsModalOpen(false)}
          onAccept={handleRequestAccept}
          onApply={handleApplyBooking}
          onPass={handlePass}
          isApplied={appliedBookingIds.includes(selectedBooking.id)}
        />
      )}

      {/* 5. Accept Booking Confirmation Modal */}
      {bookingToConfirm && (
        <AcceptBookingModal
          isOpen={!!bookingToConfirm}
          booking={bookingToConfirm}
          isLoading={isAcceptingBooking}
          onClose={() => setBookingToConfirm(null)}
          onConfirm={handleConfirmAccept}
        />
      )}

      {/* 6. Raise Support Ticket Modal */}
      <RaiseTicketModal
        isOpen={isTicketModalOpen}
        onClose={() => setIsTicketModalOpen(false)}
        driverBookings={myTrips}
      />
    </div>
  )
}
