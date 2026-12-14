import { Platform } from 'react-native'
import { designRoot } from './design'
import type { Topic } from './home'

// Metro needs literal native asset paths. Pages uses relative URLs under /afterswing/.
const web = Platform.OS === 'web'
export const illustrations = {
  rally: web ? { uri: designRoot + 'home/rally.png' } : require('../../../docs/design/v3/home/rally.png'),
  serve: web ? { uri: designRoot + 'home/serve.png' } : require('../../../docs/design/v3/home/serve.png'),
  recover: web
    ? { uri: designRoot + 'home/recover.png' }
    : require('../../../docs/design/v3/home/recover.png'),
  court: web ? { uri: designRoot + 'home/court.png' } : require('../../../docs/design/v3/home/court.png'),
}
export const poses = {
  rally: {
    id: 'fh.topspin',
    phases: ['backswing', 'contact', 'follow'],
    light: web
      ? undefined
      : {
          frames: [
            require('../../../docs/design/v3/flat/fh.topspin-backswing-light.png'),
            require('../../../docs/design/v3/flat/fh.topspin-contact-light.png'),
            require('../../../docs/design/v3/flat/fh.topspin-follow-light.png'),
          ],
          video: require('../../../docs/design/v3/flat/fh.topspin-light.mp4'),
        },
    dark: web
      ? undefined
      : {
          frames: [
            require('../../../docs/design/v3/flat/fh.topspin-backswing-dark.png'),
            require('../../../docs/design/v3/flat/fh.topspin-contact-dark.png'),
            require('../../../docs/design/v3/flat/fh.topspin-follow-dark.png'),
          ],
          video: require('../../../docs/design/v3/flat/fh.topspin-dark.mp4'),
        },
  },
  serve: {
    id: 'sv.kick',
    phases: ['trophy', 'contact', 'landing'],
    light: web
      ? undefined
      : {
          frames: [
            require('../../../docs/design/v3/flat/sv.kick-trophy-light.png'),
            require('../../../docs/design/v3/flat/sv.kick-contact-light.png'),
            require('../../../docs/design/v3/flat/sv.kick-landing-light.png'),
          ],
          video: require('../../../docs/design/v3/flat/sv.kick-light.mp4'),
        },
    dark: web
      ? undefined
      : {
          frames: [
            require('../../../docs/design/v3/flat/sv.kick-trophy-dark.png'),
            require('../../../docs/design/v3/flat/sv.kick-contact-dark.png'),
            require('../../../docs/design/v3/flat/sv.kick-landing-dark.png'),
          ],
          video: require('../../../docs/design/v3/flat/sv.kick-dark.mp4'),
        },
  },
  recover: {
    id: 'fw.recovery',
    phases: ['finish', 'shuffle', 'land'],
    light: web
      ? undefined
      : {
          frames: [
            require('../../../docs/design/v3/flat/fw.recovery-finish-light.png'),
            require('../../../docs/design/v3/flat/fw.recovery-shuffle-light.png'),
            require('../../../docs/design/v3/flat/fw.recovery-land-light.png'),
          ],
          video: require('../../../docs/design/v3/flat/fw.recovery-light.mp4'),
        },
    dark: web
      ? undefined
      : {
          frames: [
            require('../../../docs/design/v3/flat/fw.recovery-finish-dark.png'),
            require('../../../docs/design/v3/flat/fw.recovery-shuffle-dark.png'),
            require('../../../docs/design/v3/flat/fw.recovery-land-dark.png'),
          ],
          video: require('../../../docs/design/v3/flat/fw.recovery-dark.mp4'),
        },
  },
}

export function homeMedia(topic: Topic, dark: boolean) {
  const theme = dark ? 'dark' : 'light'
  const pose = poses[topic]
  const base = designRoot + 'flat/' + pose.id + '-'
  return (
    pose[theme] ?? {
      frames: pose.phases.map((phase) => ({ uri: base + phase + '-' + theme + '.png' })),
      video: base + theme + '.mp4',
    }
  )
}
