// The same Expo bundle runs at the local root and beside the original V3 design files.
export const designRoot =
  typeof location !== 'undefined' && location.pathname.endsWith('/prototype.html') ? './' : '/docs/design/v3/'
export const previewOnly =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('welcome') === '1'

// The comparison uses the same in-memory notebook as the welcome tour, never a real account.
const preview = previewOnly ? new URLSearchParams(location.search).get('coach') : null
export const coachDesign = preview === 'court' || preview === 'note' || preview === 'offline' ? preview : null
