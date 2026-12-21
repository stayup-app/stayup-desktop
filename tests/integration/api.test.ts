import { describe, it, expect, vi, beforeEach } from "vitest"
import {
  fetchAuthConfig,
  loginWithPassword,
  registerWithPassword,
  updateProfile,
  getUserFeed,
  getConnectorProviders,
  addUserRepository,
  deleteUserRepository,
  getProviderFluxes,
  subscribeFlux,
  unsubscribeFlux,
  getItemState,
  markItemsRead,
  setItemSaved,
  listSavedItems,
  searchItems,
  setRepositoryFolder,
  createSession,
  refreshSession,
  deleteSession,
} from "@/lib/api"

const API_URL = "https://api.example.com"
vi.mock("@/lib/config", () => ({ API_URL: "https://api.example.com" }))
const TOKEN = "test-token"

beforeEach(() => {
  vi.restoreAllMocks()
})

describe("loginWithPassword", () => {
  it("returns the token string on successful login", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ token: "jwt-abc-123" }),
      }),
    )
    const token = await loginWithPassword("user@test.com", "pass123")
    expect(token).toBe("jwt-abc-123")
  })

  // The displayed message is translated by useAuth from the status: here we
  // only check that the status is carried by the error.
  it("throws an ApiError carrying the 401", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 401 }))
    await expect(loginWithPassword("bad@test.com", "wrong")).rejects.toMatchObject({
      status: 401,
    })
  })

  it("throws an ApiError carrying the 5xx", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }))
    await expect(loginWithPassword("u@test.com", "pass")).rejects.toMatchObject({
      status: 500,
    })
  })
})

describe("registerWithPassword", () => {
  it("returns the token on successful registration", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        json: async () => ({ token: "jwt-new-1" }),
      }),
    )
    expect(await registerWithPassword("Alice", "alice@test.com", "pass1234")).toBe("jwt-new-1")
  })

  it("throws an ApiError carrying the 409", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 409 }))
    await expect(registerWithPassword("Alice", "taken@test.com", "pass1234")).rejects.toMatchObject(
      { status: 409 },
    )
  })

  it("throws an ApiError carrying the 5xx", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }))
    await expect(registerWithPassword("Alice", "a@test.com", "pass1234")).rejects.toMatchObject({
      status: 500,
    })
  })
})

describe("updateProfile", () => {
  it("PATCHes the profile payload", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal("fetch", fetchMock)

    await updateProfile("user-1", TOKEN, { email: "new@test.com" })

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/ui/users/user-1`,
      expect.objectContaining({
        method: "PATCH",
        body: JSON.stringify({ email: "new@test.com" }),
      }),
    )
  })
})

describe("getUserFeed", () => {
  it("fetches feed data and includes the bearer token", async () => {
    const mockData = {
      repositories: [],
      connectors: { changelog: [], youtube: [], rss: [], scrap: [] },
    }
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => mockData })
    vi.stubGlobal("fetch", fetchMock)

    const data = await getUserFeed("user-1", TOKEN)
    expect(data).toEqual(mockData)
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/ui/users/user-1/feed`,
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${TOKEN}` }),
      }),
    )
  })

  it("retries once on a 5xx error and succeeds", async () => {
    const mockData = {
      repositories: [],
      connectors: { changelog: [], youtube: [], rss: [], scrap: [] },
    }
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, json: async () => mockData })
    vi.stubGlobal("fetch", fetchMock)

    await getUserFeed("user-1", TOKEN)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("throws after the second 5xx (no more retries)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }),
    )
    await expect(getUserFeed("user-1", TOKEN)).rejects.toThrow("StayUp API error 500")
  })

  it("retries once on a network TypeError", async () => {
    const mockData = {
      repositories: [],
      connectors: { changelog: [], youtube: [], rss: [], scrap: [] },
    }
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Network error"))
      .mockResolvedValueOnce({ ok: true, json: async () => mockData })
    vi.stubGlobal("fetch", fetchMock)

    await getUserFeed("user-1", TOKEN)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe("getConnectorProviders", () => {
  it("fetches the discovered providers and includes the bearer token", async () => {
    const mockData = { providers: [{ name: "youtube", displayName: "YouTube" }] }
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => mockData })
    vi.stubGlobal("fetch", fetchMock)

    const providers = await getConnectorProviders(TOKEN)
    expect(providers).toEqual(mockData.providers)
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/connectors/providers`,
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${TOKEN}` }),
      }),
    )
  })
})

describe("addUserRepository", () => {
  it("POSTs the repository payload", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal("fetch", fetchMock)

    await addUserRepository("user-1", TOKEN, {
      provider: "changelog",
      url: "https://github.com/facebook/react/",
      config: { max_scraps: 5 },
    })

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/ui/users/user-1/repositories`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          provider: "changelog",
          url: "https://github.com/facebook/react/",
          config: { max_scraps: 5 },
        }),
      }),
    )
  })
})

describe("deleteUserRepository", () => {
  it("DELETEs the link id", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal("fetch", fetchMock)

    await deleteUserRepository("user-1", "link-9", TOKEN)

    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/ui/users/user-1/repositories/link-9`,
      expect.objectContaining({ method: "DELETE" }),
    )
  })
})

describe("provider flux endpoints", () => {
  it("getProviderFluxes unwraps the fluxes array", async () => {
    const fluxes = [
      { id: 1, url: "https://example.com", config: {}, created_at: "", is_subscribed: false },
    ]
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ fluxes }) }))
    await expect(getProviderFluxes("rss", TOKEN)).resolves.toEqual(fluxes)
  })

  it("subscribeFlux POSTs to the provider subscribe endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) })
    vi.stubGlobal("fetch", fetchMock)
    await subscribeFlux("rss", 3, TOKEN)
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/providers/rss/fluxes/3/subscribe`,
      expect.objectContaining({ method: "POST" }),
    )
  })

  it("unsubscribeFlux DELETEs the provider subscribe endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true }) })
    vi.stubGlobal("fetch", fetchMock)
    await unsubscribeFlux("rss", 3, TOKEN)
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/providers/rss/fluxes/3/subscribe`,
      expect.objectContaining({ method: "DELETE" }),
    )
  })
})

describe("apiFetch error handling", () => {
  it("does not retry on a 4xx error", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) })
    vi.stubGlobal("fetch", fetchMock)
    await expect(getUserFeed("user-1", TOKEN)).rejects.toThrow("StayUp API error 404")
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  // A POST may have been processed before the cut: replaying it would create a duplicate.
  it("does not replay a write that failed with a 5xx", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) })
    vi.stubGlobal("fetch", fetchMock)
    await expect(
      addUserRepository("user-1", TOKEN, {
        provider: "rss",
        url: "https://x.dev/feed",
        config: {},
      }),
    ).rejects.toThrow()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("surfaces the API error body instead of the raw status line", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({ error: "Already subscribed" }),
      }),
    )
    await expect(getUserFeed("user-1", TOKEN)).rejects.toThrow("Already subscribed")
  })

  it("does not retry on a non-network error", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("boom"))
    vi.stubGlobal("fetch", fetchMock)
    await expect(getUserFeed("user-1", TOKEN)).rejects.toThrow("boom")
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("rethrows when the retry also fails with a network error", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Network error"))
    vi.stubGlobal("fetch", fetchMock)
    await expect(getUserFeed("user-1", TOKEN)).rejects.toThrow("Network error")
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe("fetchAuthConfig", () => {
  const config = { emailPassword: true, oauth: { github: true, google: false } }

  it("returns the config when the shape checks out", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => config })
    vi.stubGlobal("fetch", fetchMock)
    await expect(fetchAuthConfig()).resolves.toEqual(config)
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/auth/config`)
  })

  it("returns null on a non-2xx answer", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    await expect(fetchAuthConfig()).resolves.toBeNull()
  })

  it("returns null when the JSON is not an auth config", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: async () => ({ hello: "world" }) }),
    )
    await expect(fetchAuthConfig()).resolves.toBeNull()
  })

  it("returns null when the request throws", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("unreachable")))
    await expect(fetchAuthConfig()).resolves.toBeNull()
  })
})

describe("item state endpoints", () => {
  function answer(body: unknown = {}) {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => body })
    vi.stubGlobal("fetch", fetchMock)
    return fetchMock
  }

  it("getItemState reads the keys", async () => {
    const fetchMock = answer({ read: ["rss:1"], saved: [] })
    expect(await getItemState("u1", TOKEN)).toEqual({ read: ["rss:1"], saved: [] })
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/ui/users/u1/state`)
  })

  it("markItemsRead POSTs the ids", async () => {
    const fetchMock = answer()
    await markItemsRead("u1", [1, 2], TOKEN)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${API_URL}/ui/users/u1/items/read`)
    expect(init.method).toBe("POST")
    expect(JSON.parse(init.body)).toEqual({ ids: [1, 2] })
  })

  it("setItemSaved PUTs the flag", async () => {
    const fetchMock = answer()
    await setItemSaved("u1", 5, true, TOKEN)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${API_URL}/ui/users/u1/items/5/saved`)
    expect(init.method).toBe("PUT")
    expect(JSON.parse(init.body)).toEqual({ saved: true })
  })

  it("listSavedItems unwraps the items", async () => {
    answer({ items: [{ id: 5, provider: "rss" }] })
    expect(await listSavedItems("u1", TOKEN)).toEqual([{ id: 5, provider: "rss" }])
  })

  it("searchItems encodes the query", async () => {
    const fetchMock = answer({ items: [] })
    await searchItems("u1", "a&b c", TOKEN)
    expect(fetchMock.mock.calls[0][0]).toBe(`${API_URL}/ui/users/u1/search?q=a%26b%20c`)
  })

  it("setRepositoryFolder PATCHes the folder, null to clear", async () => {
    const fetchMock = answer()
    await setRepositoryFolder("u1", "l1", "AI", TOKEN)
    await setRepositoryFolder("u1", "l1", null, TOKEN)
    expect(fetchMock.mock.calls[0][1].method).toBe("PATCH")
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ folder: "AI" })
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ folder: null })
  })
})

describe("long-lived session", () => {
  function stubFetch(body: unknown, status = 200) {
    const fetchMock = vi
      .fn()
      .mockResolvedValue({ ok: status < 400, status, json: async () => body })
    vi.stubGlobal("fetch", fetchMock)
    return fetchMock
  }

  it("opens a session with the current token", async () => {
    const fetchMock = stubFetch({ refreshToken: "r1" }, 201)
    await expect(createSession(TOKEN)).resolves.toBe("r1")
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/auth/session`,
      expect.objectContaining({ method: "POST" }),
    )
  })

  it("exchanges the refresh token for a new token", async () => {
    const fetchMock = stubFetch({ token: "jwt-2" })
    await expect(refreshSession("r1")).resolves.toBe("jwt-2")
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/auth/refresh`,
      expect.objectContaining({ method: "POST", body: '{"refreshToken":"r1"}' }),
    )
  })

  it("revokes a session", async () => {
    const fetchMock = stubFetch({ success: true })
    await deleteSession("r1")
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/auth/session`,
      expect.objectContaining({ method: "DELETE" }),
    )
  })

  it("carries the status of a refusal", async () => {
    stubFetch({}, 401)
    await expect(refreshSession("r1")).rejects.toMatchObject({ status: 401 })
  })
})
