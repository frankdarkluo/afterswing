// Edges are integer pixels of the original, displayed video. Never flip the selection for left-handers or mirrored footage.
export type VideoCrop = { left: number; top: number; right: number; bottom: number }
type Point = { x: number; y: number }

export function videoPoint(
  { clientX, clientY }: { clientX: number; clientY: number },
  bounds: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  width: number, height: number,
): Point {
  const scale = Math.min(bounds.width / width, bounds.height / height)
  const x = (clientX - bounds.left - bounds.width / 2) / scale + width / 2
  const y = (clientY - bounds.top - bounds.height / 2) / scale + height / 2
  return { x: Math.max(0, Math.min(width, Math.round(x))), y: Math.max(0, Math.min(height, Math.round(y))) }
}

export function dragCrop(a: Point, b: Point): VideoCrop {
  return {
    left: Math.min(a.x, b.x), top: Math.min(a.y, b.y),
    right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y),
  }
}

export function validCrop({ left, top, right, bottom }: VideoCrop, width: number, height: number) {
  return [left, top, right, bottom].every(Number.isSafeInteger) && left >= 0 && top >= 0 &&
    right <= width && bottom <= height && right - left >= 32 && bottom - top >= 32
}

export function originalPoint(p: Point, { left, top, right, bottom }: VideoCrop) {
  return [left + p.x * (right - left), top + p.y * (bottom - top)]
}
