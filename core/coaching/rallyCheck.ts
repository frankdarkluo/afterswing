import { skillFromId } from './skillChecks.ts'

// A three-ball observation is not the six-round drill on its reference card.
// Give it a separate feedback identity, with no inferred cause or diary text.
export type Side = '反手' | '正手'
export type Watch = keyof typeof cues

const cues = {
  feet: ['落地时看站位', '留意球落地时，自己是不是还在找位置。'],
  adjust: ['最后两步收小', '最后两步稍微收小一点，看看触球时能不能站稳。'],
  prep: ['落地时看引拍', '留意球落地时，拍子是不是已经带到身后了。'],
  pace: ['同速接三球', '看看第二、第三球会不会比第一球更赶。'],
  contrast: ['一慢一快接两球', '看看是不是只有接快球时才觉得赶。'],
}

export function rallyCheck(side: Side, watch: Watch) {
  const prefix = side === '反手' ? 'bh' : 'fh'
  const id = `${prefix}-watch-${watch}`
  const [cue, check] = cues[watch]
  const how = watch === 'contrast' ? `请球友往${side}喂两球，一慢一快，` : `试着接三个速度相近的${side}，`
  return {
    id, topic: side, cue, how, check, guess: '', card: id,
    reference: watch === 'feet' || watch === 'adjust' ? 'fw-04' :
      watch === 'prep' ? (prefix === 'bh' ? 'bh-02' : 'fh-05') : undefined,
  }
}

export function savedCheck(id: string) {
  const match = /^(bh|fh)-watch-(\w+)$/.exec(id)
  const check = match && Object.hasOwn(cues, match[2])
    ? rallyCheck(match[1] === 'bh' ? '反手' : '正手', match[2] as Watch)
    : skillFromId(id)
  if (!check) return
  const { topic, cue, how, check: observation, guess, card } = check
  return { id, topic, cue, how, check: observation, guess, card }
}
