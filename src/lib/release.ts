// The opt-in update check: asks GitHub for our latest release and nothing else.
// It never downloads or installs anything; the Device page only offers to open the release page.

export const LATEST_URL = 'https://api.github.com/repos/ContextLab/nuphy-config/releases/latest'

export type Release = { tag: string; url: string } | { error: string }

function parts(v: string): number[] | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(v.trim())
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null
}

/** True when release tag `tag` (e.g. "v0.5.0") is a later version than `current` (e.g. "0.4.1"). */
export function isNewer(tag: string, current: string): boolean {
  const a = parts(tag)
  const b = parts(current)
  if (!a || !b) return false
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return false
}

/** The latest published release, or why it couldn't be found. Never throws. */
export async function latestRelease(url: string = LATEST_URL): Promise<Release> {
  try {
    const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' } })
    if (!res.ok) return { error: `GitHub answered ${res.status}` }
    const body = await res.json()
    if (typeof body?.tag_name !== 'string' || typeof body?.html_url !== 'string') return { error: 'unexpected answer from GitHub' }
    return { tag: body.tag_name, url: body.html_url }
  } catch (e) {
    return { error: `couldn't reach GitHub: ${(e as Error).message ?? e}` }
  }
}
