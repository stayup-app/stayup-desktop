import { useState, useEffect, useCallback } from "react"
import { invoke } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { readToken, writeToken, clearToken, readRefreshToken } from "@/lib/store"
import { API_URL } from "@/lib/config"
import { decodeToken, isTokenExpired } from "@/lib/session"
import {
  ApiError,
  deleteSession,
  loginWithPassword,
  refreshSession,
  registerWithPassword,
} from "@/lib/api"
import { openLongSession } from "@/lib/longSession"
import { useLanguage } from "@/context/LanguageContext"
import type { AppSession } from "@/lib/session"

interface UseAuth {
  /** The signed-in user, or null. */
  session: AppSession | null
  token: string | null
  loading: boolean
  error: string | null
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string) => Promise<void>
  loginOAuth: (provider: "github" | "google") => Promise<void>
  logout: () => Promise<void>
  /** The API rejected the token: renew it, sign out only if that is refused. */
  expireSession: () => Promise<void>
}

/** How often, and how long before it expires, the token is renewed. */
const RENEW_CHECK_MS = 5 * 60 * 1000
const RENEW_MARGIN_S = 60 * 60

/** Desktop OAuth: the system window emits `oauth-token` once the user is back. */
async function oauthToken(provider: "github" | "google"): Promise<string> {
  let unlisten: (() => void) | undefined
  try {
    return await new Promise<string>((resolve, reject) => {
      listen<string>("oauth-token", (event) => resolve(event.payload)).then((un) => {
        unlisten = un
      }, reject)
      invoke("open_oauth_window", { provider, apiUrl: API_URL }).catch(reject)
    })
  } finally {
    unlisten?.()
  }
}

export function useAuth(): UseAuth {
  const { t } = useLanguage()
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  /** Trades the refresh token for a new one. Only a refusal from the API signs
   *  the user out: offline or on a server error, the session stays. */
  const renew = useCallback(async (refreshToken: string) => {
    try {
      const next = await refreshSession(refreshToken)
      // The user may have signed out while the request was in flight.
      if ((await readRefreshToken()) !== refreshToken) return
      await writeToken(next)
      setToken(next)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await clearToken()
        setToken(null)
      }
    }
  }, [])

  useEffect(() => {
    ;(async () => {
      const stored = await readToken()
      const refreshToken = await readRefreshToken()
      if (refreshToken) {
        setToken(stored)
        await renew(refreshToken)
      } else if (stored && !isTokenExpired(stored)) {
        setToken(stored)
        void openLongSession(stored)
      }
      setLoading(false)
    })()
  }, [renew])

  useEffect(() => {
    if (!token) return
    const timer = setInterval(async () => {
      if (!isTokenExpired(token, RENEW_MARGIN_S)) return
      const refreshToken = await readRefreshToken()
      if (refreshToken) await renew(refreshToken)
    }, RENEW_CHECK_MS)
    return () => clearInterval(timer)
  }, [token, renew])

  const authErrorMessage = useCallback(
    (err: unknown): string => {
      if (err instanceof ApiError) {
        if (err.status === 401) return t.errors.invalidCredentials
        if (err.status === 409) return t.errors.emailTaken
      }
      return t.errors.serverError
    },
    [t],
  )

  const signIn = useCallback(
    async (run: () => Promise<string>) => {
      setLoading(true)
      setError(null)
      try {
        const next = await run()
        await writeToken(next)
        await openLongSession(next)
        setToken(next)
      } catch (err) {
        setError(authErrorMessage(err))
      } finally {
        setLoading(false)
      }
    },
    [authErrorMessage],
  )

  const login = useCallback(
    (email: string, password: string) => signIn(() => loginWithPassword(email, password)),
    [signIn],
  )

  const register = useCallback(
    (name: string, email: string, password: string) =>
      signIn(() => registerWithPassword(name, email, password)),
    [signIn],
  )

  const loginOAuth = useCallback(
    (provider: "github" | "google") => signIn(() => oauthToken(provider)),
    [signIn],
  )

  const logout = useCallback(async () => {
    const refreshToken = await readRefreshToken()
    await clearToken()
    setToken(null)
    // Signing out works offline too: the revocation is best effort.
    if (refreshToken) await deleteSession(refreshToken).catch(() => {})
  }, [])

  const expireSession = useCallback(async () => {
    const refreshToken = await readRefreshToken()
    // A token that has not expired and is still rejected cannot be renewed away.
    if (refreshToken && token && isTokenExpired(token)) await renew(refreshToken)
    else await logout()
  }, [token, renew, logout])

  const session = token ? decodeToken(token) : null

  return { session, token, loading, error, login, register, loginOAuth, logout, expireSession }
}
