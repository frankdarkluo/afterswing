// Use the same directions in a coach's public cue and its linked technical demonstration.
export function mirrorCue(text: string) {
  return text
    .replace(/左右|右左|[左右]/g, (m) => (m === '左' ? '右' : m === '右' ? '左' : m))
    .replace(/\d+(?=\s*点)/g, (h) => (+h > 0 && +h < 12 ? String(12 - Number(h)) : h))
}

// Two real poses per cue. Keep the plain-language alternative about the same movement.
export const pictures = {
  height: {
    title: '想象网带上方有扇窗',
    image: '让球从窗里飞过去，再落回场内。',
    plain: '瞄准网带上方约一米，先用慢球试出高度。',
    phases: ['contact', 'follow'],
    stills: ['contact-side'],
    labels: ['碰球', '随挥'],
  },
  early: {
    title: '像接球前先张开手套',
    image: '对方一出球，认准正手就转肩。球弹起时，拍子已经等在那里。',
    plain: '判断方向后先转肩，来球落地前完成准备。',
    phases: ['ready', 'unit_turn'],
    labels: ['看方向', '转肩架拍'],
  },
  space: {
    title: '在身前和球握个手',
    image: '在舒服的位置伸手迎它，别等它跑到身旁。',
    plain: '让拍面在身体侧前方碰球，手肘和腰之间留一点空隙。',
    phases: ['forward', 'contact'],
    labels: ['留出空间', '向前迎球'],
  },
  toss: {
    title: '把球送上高架子',
    image: '手托着球往上送，到了高处再松开手指。',
    plain: '抛球手平稳抬起，手腕保持安静，松开手指让球离手。',
    phases: ['ready', 'toss'],
    labels: ['托住球', '向上送'],
  },
  serve: {
    title: '像甩毛巾，甩完这一程',
    image: '用舒服的速度挥过去，让拍子顺势走完。',
    plain: '放松握拍，保持挥拍连贯，碰到球后自然收拍。',
    phases: ['contact', 'follow'],
    labels: ['向上挥', '自然收拍'],
  },
  bhReady: {
    title: '想象胸前有盏手电筒',
    image: '球落地前，让胸前的光先照向侧网。',
    plain: '一看出来球到反手，两手握住拍，让肩带着拍一起转。',
    phases: ['ready', 'unit_turn'],
    labels: ['准备', '转肩'],
  },
  back: {
    title: '像双手把托盘递出去',
    image: '在身前把托盘递给对方，胳膊别挤在腰旁。',
    plain: '用脚步调好距离，在身体侧前方碰球，双臂留出空间。',
    phases: ['forward', 'contact'],
    labels: ['找距离', '身前碰球'],
  },
  turn: {
    title: '双手搭在方向盘上',
    image: '想象方向盘一直在胸前，肩转到哪儿，双手就跟到哪儿。',
    plain: '双手握拍，肩和手一起转向侧面，别单独往后拉拍。',
    phases: ['ready', 'unit_turn'],
    labels: ['双手在前', '一起转'],
  },
} as const
export type Picture = keyof typeof pictures
export function pictureFor(id?: string) {
  return id && Object.hasOwn(pictures, id) ? (id as Picture) : undefined
}
