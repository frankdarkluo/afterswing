import { designRoot } from './design'

export function techniqueFilm(id: string, theme: 'light' | 'dark'): string {
  return `${designRoot}flat/${id}-${theme}.mp4`
}
