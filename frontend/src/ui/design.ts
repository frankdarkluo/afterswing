// Keep Web assets relative to the project directory, e.g. /afterswing/.
export const assetRoot = './frontend/assets/'
export const mediaRoot = './content/media/'
export const previewOnly =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('welcome') === '1'
// The viewer opens without a referrer. Give it a fixed return destination, not the page URL.
export const viewerRoot = `./docs/design/v3/viewer3d/?entry=${previewOnly ? 'demo' : 'notebook'}&`

// The comparison uses the same in-memory notebook as the welcome tour, never a real account.
const preview = previewOnly ? new URLSearchParams(location.search).get('coach') : null
export const coachDesign = preview === 'court' || preview === 'note' || preview === 'offline' ? preview : null
