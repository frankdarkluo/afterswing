// Keep Web assets relative to the project directory, e.g. /afterswing/.
export const assetRoot = './frontend/assets/'
export const mediaRoot = './content/media/'
export const previewOnly =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('welcome') === '1'

// Web keeps its own origin and subdirectory. Native opens the public viewer, never a notebook URL.
export function viewerHref(query: URLSearchParams, web: boolean) {
  const root = web ? './' : 'https://www.frankgqluo.xyz/afterswing/'
  return `${root}docs/design/v3/viewer3d/?entry=${previewOnly ? 'demo' : 'notebook'}&${query}`
}

// The comparison uses the same in-memory notebook as the welcome tour, never a real account.
const preview = previewOnly ? new URLSearchParams(location.search).get('coach') : null
export const coachDesign = preview === 'court' || preview === 'note' || preview === 'offline' ? preview : null
