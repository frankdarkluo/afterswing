// Both Web entries can be hosted under a project prefix, e.g. /afterswing/.
const prototype = typeof location !== 'undefined' && location.pathname.endsWith('/prototype.html')
const siteRoot = prototype ? '../../../' : './'
export const designRoot = prototype ? './' : './docs/design/v3/'
export const assetRoot = siteRoot + 'frontend/assets/'
export const mediaRoot = siteRoot + 'content/media/'
export const previewOnly =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('welcome') === '1'

// The comparison uses the same in-memory notebook as the welcome tour, never a real account.
const preview = previewOnly ? new URLSearchParams(location.search).get('coach') : null
export const coachDesign = preview === 'court' || preview === 'note' || preview === 'offline' ? preview : null
