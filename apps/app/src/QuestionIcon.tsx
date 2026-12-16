import { useId } from 'react'
import { Platform, useColorScheme } from 'react-native'
import Svg, { Defs, Filter, FeColorMatrix, Image } from 'react-native-svg'
import type { Topic } from './home'
import { illustration } from './homeMedia'

// The original transparent artwork has three inks. Reverse the paper/outline
// contrast, keep the yellow-green tennis balls bright, and leave alpha intact.
const nightInk = [
  '0  0.14 -1.03  0  0.89',
  '0  0.10 -1.025 0  1.025',
  '0 -0.82 -0.105 0  0.99',
  '0  0     0     1  0',
].join(' ')

export function QuestionIcon({ topic, compact }: { topic: Topic; compact: boolean }) {
  const id = 'ink' + useId().replace(/[^a-zA-Z0-9]/g, '')
  const dark = useColorScheme() === 'dark'
  const colorSpace = Platform.OS === 'web' ? { colorInterpolationFilters: 'sRGB' } : {}
  return (
    <Svg width={compact ? 48 : 58} height={compact ? 35 : 40}>
      {dark && (
        <Defs>
          <Filter id={id} {...colorSpace}>
            <FeColorMatrix type="matrix" values={nightInk} />
          </Filter>
        </Defs>
      )}
      <Image
        href={illustration(topic)}
        width="100%"
        height="100%"
        preserveAspectRatio="xMidYMid meet"
        filter={dark ? 'url(#' + id + ')' : undefined}
      />
    </Svg>
  )
}
