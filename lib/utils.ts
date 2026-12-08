import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function getMonthlyDutyHours(duration?: string | null): string | null {
  if (!duration) return null
  const match = duration.match(/(?:x\s*|×\s*)?(\d+(?:\.\d+)?\s*(?:hrs?|hours)(?:\/day)?)/i)
  if (match) {
    let hrs = match[1].trim()
    if (!hrs.toLowerCase().includes('/day') && !hrs.toLowerCase().includes('per day')) {
      hrs = `${hrs}/day`
    }
    return hrs
  }
  return null
}

export function getMonthlyDays(duration?: string | null): string | null {
  if (!duration) return null
  const match = duration.match(/(\d+)\s*Days?/i)
  if (match) {
    return `${match[1]} Days`
  }
  return null
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
]

export function formatBookingDateTime(dateTimeStr?: string | null, bookingType?: string | null): string {
  if (!dateTimeStr) return ''
  const trimmed = dateTimeStr.trim()
  if (!trimmed) return ''
  if (trimmed.toLowerCase() === 'immediate') return 'Immediate'

  const isMonthly = (bookingType || '').toUpperCase() === 'MONTHLY' || /^interview:/i.test(trimmed)

  // Preserve or enforce prefix like "Interview: "
  const prefixMatch = trimmed.match(/^([a-zA-Z\s]+:\s*)/i)
  let prefix = prefixMatch ? prefixMatch[1] : ''
  if (!prefix && isMonthly) {
    prefix = 'Interview: '
  }
  let coreStr = prefixMatch ? trimmed.slice(prefixMatch[1].length).trim() : trimmed

  // Handle accidental double dates like "2026-10-17 2026-10-14"
  const doubleDateMatch = coreStr.match(/^(\d{4}-\d{1,2}-\d{1,2})\s+\d{4}-\d{1,2}-\d{1,2}$/)
  if (doubleDateMatch) {
    coreStr = doubleDateMatch[1]
  }

  // 1. Matches YYYY-MM-DD HH:MM (e.g., 2026-10-17 12:30 or 2026-10-20 18:00 or with seconds / am/pm)
  const ymdTimeMatch = coreStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(am|pm))?)?/i)
  if (ymdTimeMatch) {
    const [_, year, month, day, hours, minutes, ampmPart] = ymdTimeMatch
    const monthNum = parseInt(month, 10)
    const dayNum = parseInt(day, 10)
    const monthName = MONTH_NAMES[monthNum - 1] || month

    if (hours !== undefined && minutes !== undefined) {
      let hr = parseInt(hours, 10)
      let ampm = hr >= 12 ? 'pm' : 'am'
      if (ampmPart) {
        ampm = ampmPart.toLowerCase()
      } else {
        hr = hr % 12
        hr = hr ? hr : 12
      }
      return `${prefix}${dayNum} ${monthName} , ${hr}:${minutes} ${ampm}`
    }

    if (isMonthly) {
      return `${prefix}${dayNum} ${monthName} , 10:00 am`
    }
    return `${prefix}${dayNum} ${monthName}`
  }

  // 2. Matches DD-MM-YYYY or DD/MM/YYYY
  const dmyTimeMatch = coreStr.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(am|pm))?)?/i)
  if (dmyTimeMatch) {
    const [_, day, month, year, hours, minutes, ampmPart] = dmyTimeMatch
    const monthNum = parseInt(month, 10)
    const dayNum = parseInt(day, 10)
    const monthName = MONTH_NAMES[monthNum - 1] || month

    if (hours !== undefined && minutes !== undefined) {
      let hr = parseInt(hours, 10)
      let ampm = hr >= 12 ? 'pm' : 'am'
      if (ampmPart) {
        ampm = ampmPart.toLowerCase()
      } else {
        hr = hr % 12
        hr = hr ? hr : 12
      }
      return `${prefix}${dayNum} ${monthName} , ${hr}:${minutes} ${ampm}`
    }

    if (isMonthly) {
      return `${prefix}${dayNum} ${monthName} , 10:00 am`
    }
    return `${prefix}${dayNum} ${monthName}`
  }

  // 3. Fallback to Date parser
  try {
    const parsed = new Date(coreStr.includes('T') ? coreStr : coreStr.replace(' ', 'T'))
    if (!isNaN(parsed.getTime())) {
      const dayNum = parsed.getDate()
      const monthName = MONTH_NAMES[parsed.getMonth()]
      let hr = parsed.getHours()
      const ampm = hr >= 12 ? 'pm' : 'am'
      hr = hr % 12
      hr = hr ? hr : 12
      const min = String(parsed.getMinutes()).padStart(2, '0')
      return `${prefix}${dayNum} ${monthName} , ${hr}:${min} ${ampm}`
    }
  } catch {}

  return trimmed
}

export function isMonthlyBooking(booking?: { type?: string | null; dateTime?: string | null; date_time?: string | null } | null): boolean {
  if (!booking) return false
  const type = (booking.type || '').toUpperCase()
  const dt = (booking.dateTime || booking.date_time || '').trim()
  return type === 'MONTHLY' || /^interview:/i.test(dt)
}

export function parseBookingDateTime(dateTimeStr?: string | null): number {
  if (!dateTimeStr) return Infinity
  const trimmed = String(dateTimeStr).trim()
  if (!trimmed) return Infinity
  if (trimmed.toLowerCase() === 'immediate') return -Infinity

  const cleanStr = trimmed.replace(/^[a-zA-Z\s]+:\s*/i, '').trim()
  const doubleDateMatch = cleanStr.match(/^(\d{4}-\d{1,2}-\d{1,2})\s+\d{4}-\d{1,2}-\d{1,2}$/)
  const coreStr = doubleDateMatch ? doubleDateMatch[1] : cleanStr

  // 1. Matches YYYY-MM-DD
  const ymdMatch = coreStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(am|pm))?)?/i)
  if (ymdMatch) {
    const [_, year, month, day, hours, minutes, ampmPart] = ymdMatch
    let hr = hours !== undefined ? parseInt(hours, 10) : 0
    const min = minutes !== undefined ? parseInt(minutes, 10) : 0
    if (ampmPart) {
      const isPm = ampmPart.toLowerCase() === 'pm'
      if (isPm && hr < 12) hr += 12
      if (!isPm && hr === 12) hr = 0
    }
    return new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10), hr, min).getTime()
  }

  // 2. Matches DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = coreStr.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})(?:[T\s]+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*(am|pm))?)?/i)
  if (dmyMatch) {
    const [_, day, month, year, hours, minutes, ampmPart] = dmyMatch
    let hr = hours !== undefined ? parseInt(hours, 10) : 0
    const min = minutes !== undefined ? parseInt(minutes, 10) : 0
    if (ampmPart) {
      const isPm = ampmPart.toLowerCase() === 'pm'
      if (isPm && hr < 12) hr += 12
      if (!isPm && hr === 12) hr = 0
    }
    return new Date(parseInt(year, 10), parseInt(month, 10) - 1, parseInt(day, 10), hr, min).getTime()
  }

  const isoStr = coreStr.includes('T') ? coreStr : coreStr.replace(' ', 'T')
  const timestamp = Date.parse(isoStr)
  return isNaN(timestamp) ? Infinity : timestamp
}

export function sortDriverBookings<T extends { id?: string; dateTime?: string | null; date_time?: string | null; type?: string | null }>(arr: T[]): T[] {
  return [...arr].sort((a, b) => {
    const aMonthly = isMonthlyBooking(a)
    const bMonthly = isMonthlyBooking(b)

    // All monthly in the end:
    if (!aMonthly && bMonthly) return -1
    if (aMonthly && !bMonthly) return 1

    // Within non-monthly (or within monthly): ascending by date & time
    const timeA = parseBookingDateTime(a.dateTime || a.date_time)
    const timeB = parseBookingDateTime(b.dateTime || b.date_time)

    if (timeA !== timeB) {
      return timeA - timeB
    }

    return (a.id || '').localeCompare(b.id || '')
  })
}



