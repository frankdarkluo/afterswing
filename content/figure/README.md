# Figure styles

Cartoon player for the stroke animations and pose cards (plan 2.10). `packages/core/src/anim/rig.ts`
draws one pose of the contract in `anim.ts` (`drawFigure(pose, ball, style, options)` returns SVG markup);
`figureSvg` in `anim.ts` interpolates the keyframes and calls it.

| style | look | used by |
|---|---|---|
| `line/` | monoline cartoon, one ink colour, white fills | directions A, B |
| `flat/` | chibi colour blocks, no outlines, made for dark backgrounds (white sole and strings vanish on light ones) | direction C |

## How a style maps onto the pose

The skeleton is fixed in `rig.ts` (`BONES`, cm): the keyframes were tuned to it, so the racket meets the
ball at contact in every style. `style.json` only sets sizes (cm) and colours; every key is required.

- `line`: outline width; `0` draws flat shapes. `ink`: outline colour. `accent`: default highlight colour.
- `head.r`, `head.neck`: head radius and neck base to head centre (a bigger head gives chibi proportions).
- `width`: stroke widths of `arm`, `leg`, `neck`, `sleeve`, `shorts`, racket `frame` and `grip`; `hand` is the fist diameter.
- `trunk`: half widths of the shirt (`shoulder` chest-on, `chest` in profile) and the shorts (`hip`, `hip_depth`).
  The drawn half width is `hypot(shoulder * sin(turn), chest * cos(turn))` with `turn.torso` for the shirt and
  `turn.pelvis` for the shorts, so a full unit turn shows broad shoulders and a short turn stays narrow.
- `color`: `[near, far]` pairs for `skin`, `shirt`, `shorts`, `shoe` (the far arm and leg take the second
  shade); one colour for the rest.

Layers, back to front: far arm, far leg, near leg, shorts, neck, shirt, racket arm, head, then highlight rings
and the ball. The head is drawn over the racket arm so the face stays clear while the hands carry the racket
through the unit turn (the follow-through passes behind the chin). The racket's butt end lies under the hand,
so its cap shows only where it sticks out past the fist. The racket arm goes behind the body only in the
follow-through (shoulders past the net and forearm pointing back) and switches with a short crossfade while its
forearm overlaps nothing; its sleeve always stays in front.

## Highlight

`options.highlight` takes part ids: `head`, `torso`, `pelvis`, `upper_arm_r`, `forearm_r`, `hand_r`,
`racket`, `upper_arm_l`, `forearm_l`, `hand_l`, `thigh_r`, `shin_r`, `foot_r`, `thigh_l`, `shin_l`, `foot_l`.
Each listed part gets a soft glow under its outline; `hand_r`, `hand_l`, `head` and `racket` also get a ring
on top. `options.accent` is one colour or `[ring, glow]`; without it the style's `accent` is used. The ball is
drawn last with a thin ink outline, so a ring or glow in a ball-like accent never hides it; at contact highlight
only the racket (a hand ring there crowds the ball).

## Mirror (left-handed player)

`options.mirror = x` reflects every x coordinate about the vertical line at `x` and changes nothing else:
a left-hander filmed from his left side is the mirror image, so near and far shades stay as drawn.
`figureSvg(..., { mirror: true })` mirrors about the middle of `VIEW`, so the figure stays in the frame.

## Adding a style

1. Copy `line/style.json` or `flat/style.json` to `content/figure/<name>/style.json` and change sizes and colours.
2. Add it to the `styles` map in `packages/core/src/anim/rig.test.ts`, then `node --test packages/core/src/anim/`.
3. Add it to the card list in `scripts/figure-pose.ts` and run `node scripts/figure-pose.ts` for the static
   cards (`pose-fh-<phase>.svg`, one crop size for all, centred on the pelvis, ground on the bottom edge).
4. `node scripts/anim-gif.ts fh.topspin --style <name>`, and again with `--variant turn_short`, writes GIFs
   and a phase strip to `.review/` for review.
