// lib/session.ts — the __session cookie (server only).
//
// It used to hold a Firebase ID token, which dies after one hour: a signed-in
// user coming back later was bounced to the login page. A Firebase session
// cookie lasts up to 14 days and is renewed each time the app is opened.
import { adminAuth } from './firebase-admin'

export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14

export const createSessionCookie = (idToken: string) =>
  adminAuth.createSessionCookie(idToken, { expiresIn: SESSION_MAX_AGE_SECONDS * 1000 })

/** Throws when the cookie is invalid or expired. Pass checkRevoked for admin actions. */
export const verifySession = (cookie: string, checkRevoked = false) =>
  adminAuth.verifySessionCookie(cookie, checkRevoked)
