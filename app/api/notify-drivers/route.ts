import { NextResponse } from 'next/server'
import * as admin from 'firebase-admin'
import { createClient } from '@supabase/supabase-js'

// Initialize Firebase Admin SDK using the credentials from environment variables
if (!admin.apps.length) {
  try {
    const serviceAccountKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY
    if (serviceAccountKey) {
      const serviceAccount = JSON.parse(serviceAccountKey)
      if (typeof serviceAccount.private_key === 'string') {
        serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n')
      }
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
      })
      console.log('Firebase Admin SDK initialized successfully.')
    } else {
      console.warn('FIREBASE_SERVICE_ACCOUNT_KEY environment variable is not defined.')
    }
  } catch (err) {
    console.error('Firebase Admin SDK initialization failed:', err)
  }
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const supabaseServiceKey = process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY ?? ''
const supabaseAdminClient = createClient(supabaseUrl, supabaseServiceKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  }
})

export async function POST(request: Request) {
  try {
    const body = await request.json()
    const { booking_id } = body

    if (!booking_id) {
      return NextResponse.json({ error: 'Missing booking_id' }, { status: 400 })
    }

    const authHeader = request.headers.get('Authorization')
    const token = authHeader?.replace('Bearer ', '')

    const clientToUse = token
      ? createClient(supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '', {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          headers: {
            Authorization: `Bearer ${token}`
          }
        }
      })
      : supabaseAdminClient

    // 1. Fetch booking details from database
    const { data: booking, error: bookingError } = await clientToUse
      .from('bookings')
      .select('*')
      .eq('id', booking_id)
      .single()

    if (bookingError || !booking) {
      console.error('Error fetching booking details:', bookingError)
      return NextResponse.json({ error: 'Booking not found or failed to fetch details' }, { status: 404 })
    }

    // 2. Fetch all eligible drivers regardless of online/offline status
    const { data: eligibleDrivers, error: driversError } = await clientToUse
      .from('users')
      .select('id')
      .eq('role', 'DRIVER')
      .eq('is_suspended', false)

    if (driversError) {
      console.error('Error fetching eligible drivers:', driversError)
      return NextResponse.json({ error: `Failed to fetch eligible drivers: ${driversError.message}` }, { status: 500 })
    }

    if (!eligibleDrivers || eligibleDrivers.length === 0) {
      return NextResponse.json({ success: true, message: 'No eligible drivers found to notify' })
    }

    const driverIds = eligibleDrivers.map((d) => d.id)

    // 3. Insert real-time database notifications for all eligible drivers
    const isOneWay = booking.duration?.toLowerCase().includes('one way')
    const isMonthly = booking.type === 'MONTHLY'
    let tripTypeLabel = booking.type || 'Booking'
    if (isOneWay) {
      tripTypeLabel = booking.type === 'OUTSTATION' ? 'Outstation One Way' : 'One Way'
    } else if (isMonthly) {
      tripTypeLabel = 'Monthly Driver'
    }

    let extraSpec = ''
    if (isMonthly && booking.duration) {
      const match = booking.duration.match(/(?:x\s*|×\s*)?(\d+(?:\.\d+)?\s*(?:hrs?|hours)(?:\/day)?)/i)
      if (match) {
        extraSpec = ` (${match[1]})`
      } else {
        extraSpec = ` (${booking.duration})`
      }
    } else if (booking.distance && booking.distance !== 'N/A' && !booking.duration?.toLowerCase().includes(booking.distance.toLowerCase())) {
      extraSpec = ` (${booking.distance})`
    }

    const description = `${tripTypeLabel}${extraSpec}: ${booking.pickup} to ${booking.drop}`
    const title = 'New Booking Available!'

    const notificationsToInsert = driverIds.map((driverId) => ({
      driver_id: driverId,
      title,
      description,
      time: 'Just now',
      type: 'booking',
      read: false,
    }))

    const { error: insertError } = await clientToUse
      .from('notifications')
      .insert(notificationsToInsert)

    if (insertError) {
      console.error('Error inserting database notifications:', insertError)
    } else {
      console.log(`Inserted ${notificationsToInsert.length} database notifications successfully.`)
    }

    // 4. Fetch FCM tokens for these eligible drivers
    const { data: tokensData, error: tokensError } = await clientToUse
      .from('driver_fcm_tokens')
      .select('fcm_token')
      .in('driver_id', driverIds)

    if (tokensError) {
      console.error('Error fetching FCM tokens:', tokensError)
      return NextResponse.json({ error: `Failed to fetch FCM tokens: ${tokensError.message}` }, { status: 500 })
    }
    console.log("tokensData", tokensData);


    if (!tokensData || tokensData.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'Database notifications inserted, but no active FCM tokens found for eligible drivers.'
      })
    }

    const registrationTokens = Array.from(new Set(tokensData.map((t) => t.fcm_token).filter(Boolean)))

    if (registrationTokens.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'Database notifications inserted, but no valid FCM tokens found.',
        sentCount: 0,
        failureCount: 0,
      })
    }

    // 5. Send multicast FCM notification message (or mock if Firebase Admin SDK is not initialized)
    if (!admin.apps.length) {
      console.warn('[FCM Mock] Firebase Admin SDK is not initialized. Mocking push notifications.')
      console.log('[FCM Mock] Target VAPID/Registration Tokens:', registrationTokens)
      console.log(`[FCM Mock] Notification payload: { title: "${title}", body: "${description}" }`)

      return NextResponse.json({
        success: true,
        message: 'Database notifications inserted. FCM was mocked (Firebase Admin SDK not initialized).',
        mocked: true,
        sentCount: registrationTokens.length,
        failureCount: 0,
      })
    }

    const partnerAppUrl = process.env.NODE_ENV === 'production'
      ? 'https://partner.scandriver.in/'
      : '/'

    // FCM Multicast limit is strictly 500 tokens per request
    const FCM_BATCH_SIZE = 500
    const tokenBatches: string[][] = []
    for (let i = 0; i < registrationTokens.length; i += FCM_BATCH_SIZE) {
      tokenBatches.push(registrationTokens.slice(i, i + FCM_BATCH_SIZE))
    }

    let totalSuccessCount = 0
    let totalFailureCount = 0
    const invalidTokens: string[] = []

    await Promise.all(
      tokenBatches.map(async (batchTokens) => {
        const message: admin.messaging.MulticastMessage = {
          notification: {
            title,
            body: description,
          },
          data: {
            title,
            body: description,
            bookingId: String(booking.id),
            click_action: partnerAppUrl,
          },
          webpush: {
            fcmOptions: {
              link: partnerAppUrl,
            },
            notification: {
              title,
              body: description,
              icon: '/android-chrome-192x192.png',
              badge: '/favicon-32x32.png',
              vibrate: [300, 100, 300, 100, 300],
              tag: 'booking-alert',
              renotify: true,
              requireInteraction: true,
            },
          },
          tokens: batchTokens,
        }

        try {
          const response = await admin.messaging().sendEachForMulticast(message)
          totalSuccessCount += response.successCount
          totalFailureCount += response.failureCount

          if (response.failureCount > 0) {
            response.responses.forEach((resp, idx) => {
              if (!resp.success && resp.error) {
                const errorCode = resp.error.code
                if (
                  errorCode === 'messaging/invalid-registration-token' ||
                  errorCode === 'messaging/registration-token-not-registered'
                ) {
                  invalidTokens.push(batchTokens[idx])
                }
              }
            })
          }
        } catch (batchErr) {
          console.error('Error dispatching FCM batch:', batchErr)
          totalFailureCount += batchTokens.length
        }
      })
    )

    console.log(`Successfully dispatched FCM notifications. Success: ${totalSuccessCount}, Failure: ${totalFailureCount}`)

    // If there are failed/expired tokens, clean them up from the database in batches
    if (invalidTokens.length > 0) {
      for (let i = 0; i < invalidTokens.length; i += 500) {
        const invalidBatch = invalidTokens.slice(i, i + 500)
        await supabaseAdminClient
          .from('driver_fcm_tokens')
          .delete()
          .in('fcm_token', invalidBatch)
      }
      console.log(`Cleaned up ${invalidTokens.length} expired FCM tokens from database.`)
    }

    return NextResponse.json({
      success: true,
      sentCount: totalSuccessCount,
      failureCount: totalFailureCount,
    })
  } catch (err: any) {
    console.error('Error sending push notifications via FCM:', err)
    return NextResponse.json({ error: err.message || 'Internal server error' }, { status: 500 })
  }
}
