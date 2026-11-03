import { initializeApp, getApps, getApp } from 'firebase/app'
import { getMessaging, Messaging, getToken } from 'firebase/messaging'

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
}

// Initialize Firebase (safely checks if app is already initialized)
console.log('Firebase Config Loaded:', {
  hasApiKey: !!process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  hasSenderId: !!process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  hasVapidKey: !!process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
})
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp()

let messaging: Messaging | null = null

if (typeof window !== 'undefined') {
  try {
    messaging = getMessaging(app)
  } catch (err) {
    console.error('Firebase messaging is not supported in this browser.', err)
  }
}

/**
 * Constructs the Firebase service worker registration URL with environment variables passed as query parameters.
 */
export const getFirebaseSwUrl = (): string => {
  const params = new URLSearchParams({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '',
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '',
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '',
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || '',
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '',
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '',
  })
  return `/firebase-messaging-sw.js?${params.toString()}`
}

export { app, messaging }

/**
 * Requests browser permission for notifications and generates/returns the FCM token.
 */
export const requestForToken = async (): Promise<string | null> => {
  if (typeof window === 'undefined') return null

  try {
    if (!('Notification' in window)) {
      console.warn('Notifications not supported in this browser.')
      return null
    }

    if (!messaging) {
      try {
        messaging = getMessaging(app)
      } catch (mErr) {
        console.warn('Could not initialize Firebase messaging:', mErr)
      }
    }

    if (!messaging) {
      console.warn('Firebase messaging is not available.')
      return null
    }

    const permission = await Notification.requestPermission()
    if (permission === 'granted') {
      let registration: ServiceWorkerRegistration | undefined = undefined
      if ('serviceWorker' in navigator) {
        try {
          const swUrl = getFirebaseSwUrl()
          registration = await navigator.serviceWorker.register(swUrl, { scope: '/' })
          if (navigator.serviceWorker.ready) {
            const readyReg = await navigator.serviceWorker.ready
            if (readyReg) registration = readyReg
          }
        } catch (swErr) {
          console.warn('Could not retrieve active service worker registration for FCM:', swErr)
        }
      }

      const currentToken = await getToken(messaging, {
        vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
        ...(registration ? { serviceWorkerRegistration: registration } : {}),
      })

      if (currentToken) {
        return currentToken
      } else {
        console.warn('No registration token available. Request permission to generate one.')
        return null
      }
    } else {
      console.warn('Notification permission not granted by user:', permission)
      return null
    }
  } catch (err) {
    console.error('An error occurred while retrieving FCM token:', err)
    return null
  }
}
