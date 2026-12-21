import { createSession } from "@/lib/api"
import { writeRefreshToken } from "@/lib/store"

/** Gets the refresh token that keeps the user signed in. Best effort: without
 *  it the sign-in still works, for as long as the token lasts. */
export async function openLongSession(token: string): Promise<void> {
  try {
    await writeRefreshToken(await createSession(token))
  } catch {
    // Tried again at the next launch.
  }
}
