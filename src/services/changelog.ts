/**
 * The changelog of whatever Bookworm the server has now — read when a newer
 * version is waiting, for the notice's "What's new" lines (lib/changelog).
 * Never from the offline cache: `no-store`, and the file is not precached.
 */
export async function fetchChangelog(): Promise<string | null> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}changelog.md`, { cache: 'no-store' })
    return response.ok ? await response.text() : null
  } catch {
    return null
  }
}
