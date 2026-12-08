# Figure style

Cartoon player for the stroke animations and pose cards (plan 2.10). `packages/core/src/anim/rig.ts`
draws one pose of the contract in `anim.ts` (`drawFigure(pose, ball, style, options)` returns SVG markup);
`figureSvg` in `anim.ts` interpolates the keyframes and calls it.

The app uses one style, `flat/`: a flat cartoon (colour blocks, no outlines, big head) on the app's light and
dark themes. `themed(style, "light" | "dark")` returns the style with that theme's overrides applied.

## How a style maps onto the pose

The skeleton is fixed in `rig.ts` (`BONES`, cm): the keyframes were tuned to it, so the racket meets the
ball at contact in every style. `style.json` only sets sizes (cm) and colours; every key outside `themes` is required.

- `line`: outline width; `0` draws flat shapes. `ink`: outline colour, also the ball's thin outline.
- `accent`: highlight colour, one colour or `[ring, glow]`.
- `head.r`, `head.neck`: head radius and neck base to head centre (a bigger head gives chibi proportions).
- `width`: stroke widths of `arm`, `leg`, `neck`, `sleeve`, `shorts`, racket `frame` and `grip`; `hand` is the fist diameter.
- `trunk`: half widths of the shirt (`shoulder` chest-on, `chest` in profile) and the shorts (`hip`, `hip_depth`).
  The drawn half width is `hypot(shoulder * sin(turn), chest * cos(turn))` with `turn.torso` for the shirt and
  `turn.pelvis` for the shorts.
- `color`: `[near, far]` pairs for `skin`, `shirt`, `shorts`, `shoe` (the far arm and leg take the second
  shade; so do the shirt's flanks and back); one colour for the rest. `chest` is the front of the shirt (see
  below). The top view uses `disc` (`[fill, edge]`), `guide` (dashed lines) and `error` (a turn short of the target).
- `themes`: per theme, overrides of `ink`, `accent` and any `color` key. The base colours are the dark theme's;
  `light` swaps what vanishes on white (white soles and strings, a light outline on the ball) and takes the light
  theme's accent and error colours.

Layers, back to front: far arm, far leg, near leg, shorts, neck, shirt, racket arm, head, then highlight rings
and the ball. The head is drawn over the racket arm so the face stays clear while the hands carry the racket
through the unit turn (the follow-through passes behind the chin). The racket's butt end lies under the hand,
so its cap shows only where it sticks out past the fist. The racket arm goes behind the body only in the
follow-through (shoulders past the net and forearm pointing back) and switches with a short crossfade while its
forearm overlaps nothing; its sleeve always stays in front. A pose can override this with `layer` (`{ r, l }`: 0 behind
the trunk, 1 in front, 2 also over the head), and `hold_l` puts the far hand on the handle for a two-handed grip (see `anim.ts`). Strings fade out while the racket is seen nearly
edge-on, where they would clump.

## Showing the turn

From the side the shirt's width hardly changes between a short and a full unit turn, so the shirt shows its
front in `chest`, a lighter blue, as the front face of a box-shaped torso: `shoulder * sin(turn)` wide each way
around the chest centre at `chest * cos(turn)`, clipped to the shirt. In profile the shirt is all flank (the far
shade); after a full turn it is all chest; a short turn (the `turn_short` variant, about 40% of the correct turn)
leaves about a third of it dark on the back side, while the arm reaches back on its own.

For turn comparisons (a variant with `"top_view": true`; `figureSvg(..., { top: true })`), `drawTopView(pose,
style, { target })` adds a small top view in the free corner in front of the player: the shoulder bar under the
cap, whose brim and a small ball mark where the ball comes from, a dashed line where the shoulders are square to
the net, and an accent arrow from it to where the front shoulder points now. With `target` (the correct turn,
which `figureSvg` passes for a variant), a turn more than 10 degrees short is drawn in `error`, and a dashed arc
with a tick shows the missing part. Same axes as the side view: the net to the right, the camera below. A hip bar
was tried and left out: shoulders, hips and brim crossing at the centre read as a windmill.

## Highlight

`options.highlight` takes part ids: `head`, `torso`, `pelvis`, `upper_arm_r`, `forearm_r`, `hand_r`,
`racket`, `upper_arm_l`, `forearm_l`, `hand_l`, `thigh_r`, `shin_r`, `foot_r`, `thigh_l`, `shin_l`, `foot_l`.
`hand_r`, `hand_l`, `head` and `racket` get a ring on top; the other parts get a soft glow under them.
`options.accent` is one colour or `[ring, glow]`; without it the (themed) style's `accent` is used. The ball is
drawn last with a thin ink outline, so a ring or glow in a ball-like accent never hides it; at contact
highlight only the racket (a hand ring there crowds the ball). It is to scale (radius 3.8) unless `options.ballR`
says otherwise: the cards draw it at 6.5, as a few pixels would not show.

## Mirror (left-handed player)

`options.mirror = x` reflects every x coordinate about the vertical line at `x` and changes nothing else:
a left-hander filmed from his left side is the mirror image, so near and far shades stay as drawn.
`figureSvg(..., { mirror: true })` mirrors about the middle of `VIEW`, so the figure and its top view stay in the frame.

A set filmed from the non-racket side (like the two-handed backhand cards) sets `"mirrored": true` in its anim JSON:
its keyframes are a native drawing and the engine mirrors it, so the net is on the left. A left-hander's mirror composes
with it (XOR): his version of such a set is the native drawing. In such a set the racket of a one-handed stroke is in
the far hand: `"racket_arm": "l"` draws it on the rig's `l` arm (hand angle `hand_l`, depth `layer.l`).

An anim that reaches above or beside `VIEW` (a serve is about 280 cm tall at contact) sets `"frame": [x, y, w, h]`;
`scripts/anim-gif.ts` warns when the player or racket leaves the frame.

## Serve clock

A serve's anim JSON can carry `"clock": { "toss": 11, "brush": "kick" }`: the toss hour of a right-hander seen from
behind (12 straight above the head; kick 11, flat 12, slice 1; fractions allowed) and how the strings meet the ball.
`drawClock(clock, style, { mirror })` in `clock.ts` draws it on a disc of radius 31.5 (the top view's disc and guide
colours): ticks at 12, 3, 6 and 9, the server's back at the centre (shoulders in the far shirt shade, the back of the
head under the cap over a neck in skin colour, so the hair does not read as a face) and the ball (the rig's, radius 9)
on the rim at the toss hour, 20 out. A dark mark inside the ball, in `face`, shows how the strings meet it: flat a
ring and a dot at its centre (straight through the back of the ball, seen end-on), slice an arc along its edge from 6
to 3 ending in an arrowhead at the right edge, kick a stroke from 7 to an arrowhead on the edge at 1. The clock has no
text: the app writes the hour beside it (a first reader took a number and an accent arrow from the centre for the
hands of a clock), so `mirror`, a left-hander's clock (hour h becomes 12 - h), is the plain mirror image.
`figureSvg(..., { clock: true })` draws it under the figure in the top corner in front of the player, below the top
view if both are on (the review GIFs; the app lays it over the stage at a fixed size, see `docs/design/v3/spec.md`);
only the left-hander's mirror turns it, since it is seen from behind the server, not by the camera.

## Outputs

- `node scripts/figure-pose.ts` writes the static cards for every theme, on a transparent background:
  `pose-fh-<card>-<theme>.svg` (`ready`, `backswing` with hand and racket ringed, `backswing-plain`, `contact`,
  `follow`; one crop for all, centred on the pelvis, ground on the bottom edge) and the 转体不足 comparison at
  the backswing, `cmp-fh-backswing[-turn_short]-<theme>.svg` (side views, their own crop) and
  `top-fh-backswing[-turn_short]-<theme>.svg` (top views).
- `node scripts/anim-gif.ts fh.topspin`, and again with `--variant turn_short`, writes review GIFs and a phase strip
  for each theme to `.review/` (not in git): `fh.topspin-flat-<theme>.gif`, `fh.topspin-phases-flat-<theme>.png`
  and `fh.topspin-compare-flat-<theme>.gif`. An anim with a clock shows it (in the phase strip on the `toss` phase only).
- `node scripts/phase-cards.ts <anim-id>` writes the 分解图 of an animation: `flat/phases/<id>-<phase>-<theme>.svg`, one
  per moving phase, on one crop (ground on the bottom edge, the pelvis at the same place, as far behind and in front of
  it as the set reaches) that reaches up to a ball inside it, drawn at the cards' radius 6.5; a serve's clock goes to
  `flat/phases/<id>-clock-<theme>.svg` (viewBox `-32 -32 64 64`). Cards and clock are a right-hander's; the app
  mirrors them for a left-hander.
- `node scripts/card-poses.ts` (after `figure-pose.ts`) writes the other technique cards to `flat/cards/<card>-<theme>.svg`:
  the forehand 转体 and 前挥 frames, contact in front vs late, the two-handed backhand, the serve, the split step, the warm-up
  lunge and the routine between points.
- `node scripts/tactics-board.ts` writes the top-down tactics boards in `tactics/` from their JSON (format in the script header).

## Adding a style

1. Copy `flat/style.json` to `content/figure/<name>/style.json` and change sizes, colours and theme overrides.
2. `node --test packages/core/src/anim/` (the tests draw every theme of `flat`; point them at the new style if it ships).
3. `node scripts/figure-pose.ts <name>` and `node scripts/anim-gif.ts fh.topspin --style <name>` for review.
