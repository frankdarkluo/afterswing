import { SvgXml } from 'react-native-svg'
import { glyphs } from '../today/homeAssets'
import { useColors } from '../ui'

// Original Afterimage Ledger paths, ghost opacities and category order from V3 app.html.
export function TechniqueGlyph({ category, size = 54 }: { category: string; size?: number }) {
  const c = useColors()
  const palette: Record<string, string> = {
    gt: `stroke="${c.accent}" stroke-width="1.3"`,
    gl: `stroke="${c.ink}" stroke-opacity=".3" stroke-width="1"`,
    gg: `fill="${c.ink}"`,
    gr: `stroke="${c.ink}" stroke-width="1.2"`,
    gp: `fill="${c.accent}"`,
    go: `stroke="${c.accent}" stroke-width="1.3"`,
  }
  const art = glyphs[category]?.replace(/class="(g.)"/g, (_, style) => palette[style])
  if (!art) return null
  return (
    <SvgXml
      width={size}
      height={(size * 2) / 3}
      xml={`<svg viewBox="0 0 48 32" fill="none" stroke-linecap="round" stroke-linejoin="round">${art}</svg>`}
    />
  )
}
