import { mediaRoot } from '../ui/design'

export function techniqueFilm(id: string, theme: 'light' | 'dark'): string {
  return `${mediaRoot}flat/${id}-${theme}.mp4`
}
