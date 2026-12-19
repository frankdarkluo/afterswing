import { useColorScheme, View, Image } from 'react-native'
import Svg, { Circle, Path, Rect, G } from 'react-native-svg'
import type { Route, Exercise } from './drills'
import { exercise } from './drills'
import { homeMedia } from './homeMedia'
import { useColors } from '../ui'

// A plan view of the court, with the player on the near baseline.
const routes: Record<
  Route,
  { path: string; target: [number, number]; zone?: [number, number, number, number]; feet?: boolean }
> = {
  deep: { path: 'M68 180 Q68 102 44 28', target: [44, 28], zone: [21, 12, 78, 37] },
  backhand: { path: 'M66 29 Q15 92 34 145', target: [34, 145] },
  cross: { path: 'M92 180 Q68 92 35 33', target: [35, 33], zone: [21, 12, 37, 38] },
  serve: { path: 'M74 188 Q52 118 40 74', target: [40, 74], zone: [21, 51, 39, 48] },
  short: { path: 'M81 145 Q62 96 42 88', target: [42, 88], zone: [21, 76, 78, 23] },
  return: { path: 'M88 181 Q65 95 60 36', target: [60, 36], zone: [50, 12, 20, 86] },
  recover: { path: 'M93 180 Q84 170 60 180', target: [60, 180], feet: true },
  adjust: { path: 'M60 181 Q87 159 74 134 Q53 138 43 175', target: [43, 175], feet: true },
  run: { path: 'M60 182 Q38 168 21 181', target: [21, 181], feet: true },
  volley: { path: 'M85 126 Q65 82 60 46', target: [60, 46], zone: [50, 12, 20, 86] },
}
export function PracticeArt({ pick, left }: { pick: Exercise; left: boolean }) {
  const dark = useColorScheme() === 'dark'
  const c = useColors()
  const route = exercise(pick).route
  const mirror = { transform: [{ scaleX: left ? -1 : 1 }] }
  if (!route)
    return (
      <Image
        source={homeMedia(pick.topic, dark).frames[1]}
        resizeMode="contain"
        style={[{ width: '100%', aspectRatio: 1 }, mirror]}
      />
    )
  const {
    zone,
    target: [x, y],
    path,
    feet,
  } = routes[route]
  const line = dark ? '#aac6ac' : '#fffef6'
  return (
    <View style={[{ width: '100%', aspectRatio: 0.62 }, mirror]}>
      <Svg width="100%" height="100%" viewBox="0 0 120 200">
        <G transform="rotate(4 60 100)">
          <Rect x={7} y={6} width={106} height={188} rx={3} fill={dark ? '#254436' : '#abc59e'} />
          {zone && (
            <Rect
              x={zone[0]}
              y={zone[1]}
              width={zone[2]}
              height={zone[3]}
              fill={dark ? '#638045' : '#729467'}
            />
          )}
          {route === 'backhand' && (
            <>
              <Circle cx={66} cy={29} r={3.5} fill={dark ? c.ball : c.ink} />
              <Circle cx={x} cy={y} r={9} fill="none" stroke={dark ? c.ball : c.ink} opacity={.55} />
            </>
          )}
          <Path
            d="M9 11 H111 V189 H9 Z M21 11 V189 M99 11 V189 M21 51 H99 M21 149 H99 M60 51 V149"
            stroke={line}
            strokeWidth={1.35}
            fill="none"
          />
          <Path d="M5 100 H115" stroke="#112f24" strokeWidth={6} />
          <Path d="M5 100 H115" stroke={line} strokeDasharray="0.65 2" strokeWidth={5} />
          <Path d="M5 96 H115" stroke={line} strokeWidth={1.5} />
          {route === 'adjust' && !pick.alternate && (
            <>
              <Path
                d="M31 34 Q37 89 74 134"
                fill="none"
                stroke={dark ? '#c5decb' : '#395b41'}
                strokeWidth={1.4}
                strokeDasharray="3 3"
              />
              <Circle cx={31} cy={34} r={3.7} fill={c.ball} stroke="#253e2b" strokeWidth={1} />
              <Circle cx={74} cy={134} r={4} fill={c.ball} stroke="#253e2b" strokeWidth={1} />
            </>
          )}
          <Path
            d={path}
            fill="none"
            stroke={dark ? '#f4f8d2' : '#143729'}
            strokeWidth={feet ? 3 : 1.6}
            strokeLinecap="round"
            strokeDasharray={feet ? '4 6' : '4 4'}
          />
          <Circle cx={x} cy={y} r={feet ? 5 : 4} fill={c.ball} stroke="#253e2b" strokeWidth={1} />
        </G>
      </Svg>
    </View>
  )
}
