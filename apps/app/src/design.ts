// The same Expo bundle runs at the local root and beside the original V3 design files.
export const designRoot =
  typeof location !== 'undefined' && location.pathname.endsWith('/prototype.html') ? './' : '/docs/design/v3/'
export const previewOnly =
  typeof location !== 'undefined' && new URLSearchParams(location.search).get('welcome') === '1'
