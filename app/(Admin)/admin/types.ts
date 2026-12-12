export interface DriverProfile {
  experience: string
  license_status: string
  documents_available: string[]
  availability: string
  service_preference: string[]
  vehicle_specialties: string[]
  previous_platforms?: string | null
  additional_comments?: string | null
  current_address?: string | null
  managed_by?: string | null
}

export interface DriverReference {
  fullName: string
  phone: string
  relation: string
}

export interface DriverDocument {
  driver_id: string
  aadhaar_front_url: string
  aadhaar_back_url: string
  driving_license_url: string
  driving_license_back_url?: string | null
  pan_card_url?: string | null
  selfie_url: string
  driver_profile_url?: string | null
  references: DriverReference[]
  payment?: string | null
  created_at: string
}

export interface Driver {
  id: string
  email: string
  full_name: string
  phone: string
  remarks?: string
  license_no?: string
  amount?: number | null
  current_area: string
  current_address?: string | null
  rating: number
  verified: boolean
  is_online: boolean
  is_suspended: boolean
  role: 'ADMIN' | 'DRIVER' | 'CUSTOMER'
  unique_id?: string | null
  managed_by?: string | null
  type?: 'FREE' | 'PREMIUM'
  created_at: string
  driver_profiles?: DriverProfile | DriverProfile[] | null
  driver_documents?: DriverDocument | DriverDocument[] | null
}


export interface Booking {
  id: string
  customer_name: string
  phone: string
  pickup: string
  drop: string
  date_time: string
  duration: string
  distance: string
  fare: number
  vehicle: string
  special_instructions: string | null
  comments?: string | null
  spoc?: string | null
  revenue?: number | string | null
  client_feedback?: string | null
  driver_feedback?: string | null
  status: 'available' | 'accepted' | 'passed' | 'completed'
  type: 'HOURLY' | 'WEEKLY' | 'MONTHLY' | 'OUTSTATION' | 'CORPORATE' | 'AIRPORT DROP' | 'EVENT' | 'ONE WAY'
  driver_id: string | null
  admin_approved: boolean
  created_at: string
  trip_status?: string | null
  invoice_id?: string | null
  payment_type?: 'CASH' | 'QR' | null
  invoice_image?: string | null
  is_fake?: boolean
  attempted_by_driver_id?: string | null
  attempted_at?: string | null
}

export interface BookingStatusLog {
  id: string
  booking_id: string
  driver_id: string | null
  status: string
  trip_status: string
  changed_by?: string | null
  metadata?: Record<string, any>
  created_at: string
  timestamp: string
  driver?: {
    id: string
    full_name: string
    phone: string
  } | null
}

export interface DashboardStats {
  totalBookings: number
  availableBookings: number
  acceptedBookings: number
  completedBookings: number
  totalRevenue: number
  totalDrivers: number
  onlineDrivers: number
  pendingDriversCount: number
  pendingBookingsCount: number
  pendingEnquiriesCount?: number
  suspendedDriversCount?: number
  openTicketsCount?: number
}

export interface Enquiry {
  id: string
  name: string
  phone: string
  email: string | null
  message: string | null
  status: 'pending' | 'in_progress' | 'completed'
  created_at: string
}

export interface BookingApplication {
  id: string
  booking_id: string
  driver_id: string
  status: 'pending' | 'accepted' | 'rejected'
  created_at: string
  driver?: Driver | null
}

export type TicketStatus = 'open' | 'in_progress' | 'resolved'
export type TicketPriority = 'low' | 'medium' | 'high'
export type TicketCategory =
  | 'booking_issue'
  | 'payment_payout'
  | 'customer_behavior'
  | 'app_technical'
  | 'account_documents'
  | 'other'

export interface DriverTicket {
  id: string
  driver_id: string
  driver_name: string
  driver_phone: string
  driver_unique_id?: string | null
  driver_area?: string | null
  category: TicketCategory
  priority: TicketPriority
  booking_id?: string | null
  subject: string
  description: string
  status: TicketStatus
  admin_notes?: string | null
  created_at: string
  updated_at: string
}

