// The root notebook handles PKCE with Linking. Keep the callback out of router history.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return /^afterswing:\/\/auth(?:[/?#]|$)/.test(path) ? '/' : path
}
