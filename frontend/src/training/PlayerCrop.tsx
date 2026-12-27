import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { View } from 'react-native'
import { Button, Label, styles, useColors } from '../ui'
import { dragCrop, validCrop, videoPoint, type VideoCrop } from './videoCrop'

type Drag = { id: number; start: ReturnType<typeof videoPoint>; before: VideoCrop }
type Pointer = PointerEvent<SVGSVGElement>

export function PlayerCrop({ width, height, displayHeight, editing, crop, close }: {
  width: number; height: number; displayHeight: number; editing: boolean
  crop?: VideoCrop; close: (crop?: VideoCrop) => void
}) {
  const c = useColors()
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [fine, expand] = useState(false)
  const [box, select] = useState(crop ?? { left: 0, top: 0, right: width, bottom: height })
  const { left, top, right, bottom } = box
  const valid = validCrop(box, width, height)
  const full = !left && !top && right === width && bottom === height
  const point = (e: Pointer) => videoPoint(e, e.currentTarget.getBoundingClientRect(), width, height)
  useEffect(() => {
    if (editing) svg.current?.focus({ preventScroll: true })
  }, [editing])
  function begin(e: Pointer) {
    if (!editing || drag.current || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, start: point(e), before: box }
  }
  function draw(e: Pointer) {
    if (drag.current?.id !== e.pointerId) return
    select(dragCrop(drag.current.start, point(e)))
    if (e.type === 'pointerup') drag.current = null
  }
  function cancel(e: Pointer) {
    if (drag.current?.id !== e.pointerId) return
    select(drag.current.before)
    drag.current = null
  }
  function slider(key: keyof VideoCrop, label: string, min: number, max: number) {
    return (
      <View style={[styles.row, { minHeight: 44, flexWrap: 'nowrap' }]}>
        <Label size={14}>{label}</Label>
        <input type="range" aria-label={label} min={min} max={max} value={box[key]}
          style={{ flex: 1, minWidth: 0, height: 40, accentColor: c.accent }}
          onChange={e => select({ ...box, [key]: e.target.valueAsNumber })} />
        <Label size={14}>{box[key]}</Label>
      </View>
    )
  }
  return (
    <>
      <svg ref={svg} role="img" aria-label={editing ? '球员选框' : undefined} aria-hidden={!editing}
        tabIndex={editing ? -1 : undefined} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet"
        style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: displayHeight, borderRadius: 12,
          pointerEvents: editing ? 'auto' : 'none', touchAction: editing ? 'none' : 'auto',
          cursor: editing ? 'crosshair' : undefined, userSelect: 'none' }}
        onPointerDown={begin} onPointerMove={draw} onPointerUp={draw} onPointerCancel={cancel} onLostPointerCapture={cancel}>
        <path d={`M0 0 H${width} V${height} H0 Z M${left} ${top} H${right} V${bottom} H${left} Z`}
          fillRule="evenodd" fill="#0d1210" opacity={editing ? 0.58 : 0.25} />
        <rect x={left} y={top} width={right - left} height={bottom - top} fill="none" stroke={c.ball}
          strokeWidth={editing ? 2.5 : 1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      {editing && (
        <View style={{ gap: 4 }}>
          <Label size={14}>拖框只留一名球员。选框固定，请给整拍的移动和挥拍留出空间。</Label>
          {!valid && <View accessibilityRole="alert"><Label size={14}>选框太小，请重新拖选。</Label></View>}
          <View style={[styles.row, { justifyContent: 'space-between', gap: 2 }]}>
            <Button title="取消" label="取消框选" onPress={() => close(crop)} />
            <Button title="微调边界" active={fine} onPress={() => expand(!fine)} />
            <Button title="确认选框" primary disabled={!valid || full} onPress={() => close(box)} />
          </View>
          {fine && <View>
            {slider('left', '左边界', 0, right)}
            {slider('top', '上边界', 0, bottom)}
            {slider('right', '右边界', left, width)}
            {slider('bottom', '下边界', top, height)}
          </View>}
        </View>
      )}
    </>
  )
}
