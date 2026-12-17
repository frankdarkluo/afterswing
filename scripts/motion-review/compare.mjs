// The same published-in-repo takes back both the loopback and the file:// reviewer.
export const baseline = '8d98984b090ec88744e6e786e6d66654ea45bbcd'

// Resolve only the take and its two films. Keep current IDs as the request/bundle keys.
const predecessors = { 'lb.forehand': 'lb.topspin_fh', 'lb.backhand': 'lb.defensive_bh' }
export function archivePath(path) {
  return path.replace(/^(content\/anim3d\/|docs\/design\/v3\/flat\/)(lb\.(?:forehand|backhand))(?=\.json$|-(?:light|dark)\.mp4$)/,
    (_, dir, id) => dir + predecessors[id])
}

// A single time translation, never time warping or a held proxy frame. A missing
// event (notably the first volley after a slice) has no matching window at all.
export function archiveClock(phases, duration, anchor, offset) {
  const event = phases.find(p => p.name === anchor)
  if (!event) return {ms:null, gap:'event'}
  const ms = event.t * duration + offset
  if (ms < -1e-7 || ms > duration + 1e-7) return {ms:null, gap:'range'}
  return {ms:Math.max(0, Math.min(duration, ms))}
}
