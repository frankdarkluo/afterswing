# content/motion/anim3d: 3D stroke motion

Motion for the 3D viewer (`docs/design/v3/viewer3d/`), one file per stroke. Everything in this folder is
licensed under [CC BY-SA 3.0](LICENSE) (Creative Commons Attribution-ShareAlike 3.0 Unported), because the
motion is adapted from the Tennis-MoCap dataset. This is separate from the CC BY-NC 4.0 licence of the rest of
`content/`. Only Tennis-MoCap data went into these files; no data from non-commercial datasets was mixed in. What
was made by hand (the racket, the ball, ready stances, runs, and the strokes the dataset does not contain) is part
of the same files and shared under the same licence.

## Source and citation

Tennis-MoCap, <https://github.com/jdpulgarin/Tennis-MoCap>, CC BY-SA 3.0: optical motion capture (BVH, 100 Hz)
of 17 league players. Please cite:

> Pulgarin-Giraldo J.D., Alvarez-Meza A.M., Melo-Betancourt L.G., Ramos-Bermudez S., Castellanos-Dominguez G.
> A Similarity Indicator for Differentiating Kinematic Performance Between Qualified Tennis Players.
> LNCS 10125, pp. 309-317, Springer, 2017. doi:10.1007/978-3-319-52277-7_38

Attribution line for reuse: "Motion adapted from Tennis-MoCap (Pulgarin-Giraldo et al. 2017), CC BY-SA 3.0;
changes by 随挥笔记 · AfterSwing."

## Current files · 42 strokes (2026-12-29)

One row per file, in the picker's order. Every file is derived from a Tennis-MoCap take and licensed CC BY-SA 3.0;
none is made entirely by hand. Takes carry neutral codes: HP (high-performance player) or RG (regular player) plus a
letter per player, and the player's take number; frames are take frames at 100 Hz. All players are right-handed.
The mapping to the dataset's file names is kept outside this repository. The fourth column lists what was made by
hand for that stroke on top of the items every file shares (next section); each file's `source` field gives the
details.

| File | Stroke | Take, frames | Made by hand for this stroke | Licence |
| :--- | :--- | :--- | :--- | :--- |
| `fh.topspin.json` | 正手上旋 | HP-C take 1, 1655-1850 | net-facing ready, early throat support and release, right swing-foot clearance and deceleration; the 转体不足 variant (`turn_short`) | CC BY-SA 3.0 |
| `fh.flat.json` | 正手平击 | RG-K take 1, 950-1165 | square net-facing ready (left foot moved beside the right); keyed as a flat drive, face square at contact | CC BY-SA 3.0 |
| `fh.passing.json` | 正手穿越 | RG-A take 1, 475-650 | square net-facing ready; face turned crosscourt and closed; low, dipping ball | CC BY-SA 3.0 |
| `fh.defensive.json` | 正手防守 | HP-D take 2, 368-618 | ready pose (the capture starts mid-crossover): right foot set beside the left, body turned back to the net; high, deep ball | CC BY-SA 3.0 |
| `bh.one_handed.json` | 单手反拍 | RG-B take 3, 842-1014 | net-facing ready; supported takeback, small shaft roll before impact and a free follow-through | CC BY-SA 3.0 |
| `bh.two_handed.json` | 双手反拍 | HP-B take 3, 1872-2102 | net-facing ready and a walk back that closes the loop; left hand on the handle; lifted crossover step; back toe pinned through contact | CC BY-SA 3.0 |
| `bh.passing.json` | 反手穿越 | HP-A take 3, 2807-2990 | a passing shot through the ball path and cues only (the dataset has none); ready and walk back; left hand on the handle | CC BY-SA 3.0 |
| `bh.defensive.json` | 反手防守 | HP-B take 3, 1630-1900 | ready and walk back; face slightly open to lift the ball; finish carried to the right by arm IK | CC BY-SA 3.0 |
| `sv.flat.json` | 平击发球 | HP-C take 4, 1748-1973 | trophy: racket elbow raised toward shoulder height; ready turned further side-on; feet held on the ball of the foot | CC BY-SA 3.0 |
| `sv.slice.json` | 侧旋发球 | HP-A take 4, 525-747 | the slice is in the face (turned about 32 degrees left at contact), the toss to the right and the curving ball; the body is an ordinary serve | CC BY-SA 3.0 |
| `sv.kick.json` | 上旋发球 | HP-A take 4, 954-1166 | contact moved 20 ms before the hand's highest point; toss above the head; kicking ball | CC BY-SA 3.0 |
| `sv.pinpoint.json` | 上步式发球 | HP-C take 4, 1375-1576 | body moved forward against the capture's drift until the trophy, so the front foot stays planted while the back foot slides up | CC BY-SA 3.0 |
| `sv.serve_volley.json` | 发球上网 | HP-A take 4, 2302-2471 (serve) and HP-A take 5, 1340-1450 (forehand volley) | run, split step, return feed, forehand volley and recovery to a two-hand ready; the captures do not depict one continuous point | CC BY-SA 3.0 |
| `sl.forehand.json` | 正手切削 | HP-A take 1, 875-1047 (a topspin forehand; the dataset has no slices) | the slice: high-to-low racket path, striking face 3.9 degrees open at contact, descending extension; less hip and shoulder turn; net-facing ready | CC BY-SA 3.0 |
| `sl.backhand.json` | 反手切削 | RG-B take 3, 842-1014 (a topspin one-handed backhand) | the slice: high take-back, high-to-low swing, striking face 4 degrees open at contact; less shoulder turn; net-facing ready | CC BY-SA 3.0 |
| `sl.approach.json` | 切削上网 | RG-B take 3, 842-1014 (upper body only) and HP-A take 6, 2840-2999 (backhand volley) | backhand slice, crossover, run, split step, return feed and a backhand volley with a short finish and gather | CC BY-SA 3.0 |
| `vo.forehand.json` | 正手截击 | HP-A take 5, 1305-1480 | net-facing ready; left-foot step; shortened follow-through and recovery; firm wrist through contact | CC BY-SA 3.0 |
| `vo.backhand.json` | 反手截击 | HP-A take 6, 2840-2999 | net-facing ready; right-foot crossover step; knees bent and forward lean to lower the contact; shortened follow-through | CC BY-SA 3.0 |
| `vo.half_volley.json` | 半截击 | HP-C take 5, 164-339 (a low volley, not a half volley) | crouch and forward lean, a long left-foot lunge, the bounce; contact about 35 cm above the court | CC BY-SA 3.0 |
| `vo.approach_fh.json` | 正手上旋上网球 | HP-C take 1, 1329-1569 | net-facing start; after the stroke three running steps (about 1.6 m), a split step and the racket back to the volley ready | CC BY-SA 3.0 |
| `vo.approach_bh.json` | 反手上旋上网球 | RG-B take 3, 2329-2569 | all footwork; body turned to face the net and turned less in the take-back; about 2.5 m run-in and split step | CC BY-SA 3.0 |
| `vo.drop_volley.json` | 截击放小球 | HP-A take 6, 236-411 (a normal backhand volley) | compact preparation, short absorbing motion and a controlled finish in front; soft short ball | CC BY-SA 3.0 |
| `vo.first_recovery.json` | 第一截击后还原 | HP-A take 5, 1305-1480, from `vo.forehand` | first volley through 1.50 s, then a new recovery and split step | CC BY-SA 3.0 |
| `oh.standing.json` | 原地高压 | RG-G take 2, 198-385 | net-facing ready; racket drop behind the back (upper-arm rotation); left hand on the throat at the start and end | CC BY-SA 3.0 |
| `oh.retreat.json` | 后退高压 | HP-B take 2, 679-889 | retreat lengthened from about 30 to 85 cm by moving the captured steps; racket drop; trunk tilted to the racket side at contact; net-facing ready | CC BY-SA 3.0 |
| `oh.bounce.json` | 落地高压 | RG-I take 2, 694-944 | the bounce (a high lob landing about 3 m in front); contact 50 ms earlier with the elbow straightened; racket drop; net-facing ready | CC BY-SA 3.0 |
| `rt.forehand.json` | 正手接发 | HP-C take 1, 970-1182 (a rally forehand) | net-facing ready, lowered, and a split step; take-back shortened | CC BY-SA 3.0 |
| `rt.backhand.json` | 反手接发 | RG-B take 3, 1800-1975 | net-facing ready and split step; racket-foot step shortened; racket hand raised and drawn in | CC BY-SA 3.0 |
| `rt.block.json` | 挡回 | HP-A take 5, 2600-2795 | net-facing ready and split step; eastern grip kept for a quick block | CC BY-SA 3.0 |
| `rt.chip.json` | 切削接发 | HP-D take 7, 1050-1250 (a backhand volley) | net-facing ready and split step; hands drawn in, take-back re-keyed; follow-through carried toward the target; face open about 27 degrees | CC BY-SA 3.0 |
| `rt.attack.json` | 接发抢攻 | HP-C take 1, 120-345 | net-facing ready and a split step landing forward | CC BY-SA 3.0 |
| `rt.chip_charge.json` | 接发上网 | HP-A take 6, 2530-2802 | net-facing ready and split step; the whole run in: three running steps, a second split step about 1.3 m further in, hips and chest turned toward the net | CC BY-SA 3.0 |
| `lb.forehand.json` | 正手挑高 | HP-A take 1, 875-1047 (a forehand) | supported turn, forward rising drive, high finish, recovery steps, gather and simulated deep flight | CC BY-SA 3.0 |
| `lb.backhand.json` | 反手挑高 | RG-B take 3, 433-623 (a one-handed backhand) | one-handed lift, counterbalancing free arm, moving finish and return to guard before the bounce | CC BY-SA 3.0 |
| `dr.forehand.json` | 正手放小球 | HP-C take 1, 1893-2109 | the drive's preparation, then a high-to-low cut; follow-through slowed and cut short, ending face-up; net-facing ready | CC BY-SA 3.0 |
| `dr.backhand.json` | 反手放小球 | RG-B take 3, 842-970 (the take of 单手反拍) | the same, with the face set by both hands and carried with no roll; net-facing ready | CC BY-SA 3.0 |
| `fw.split_step.json` | 分腿垫步 | RG-D take 6, 1196-1366 | hop made smaller; stance lowered at 蓄势 | CC BY-SA 3.0 |
| `fw.first_step.json` | 启动 | RG-J take 2, 980-1092 | hop made smaller; an earlier second hop cut out | CC BY-SA 3.0 |
| `fw.side_shuffle.json` | 侧滑步 | HP-D take 3, 2560-2702 | heading taken from the shuffle; trailing foot lifted through each push-off | CC BY-SA 3.0 |
| `fw.crossover.json` | 交叉步 | RG-J take 4, 166-294 | end stance lowered | CC BY-SA 3.0 |
| `fw.recovery.json` | 还原 | RG-G take 3, 280-472 | mirrored from a backhand recovery; authored arms and racket; left forefoot plant and crossover clearance | CC BY-SA 3.0 |
| `fw.adjust.json` | 接近来球时缩步 | HP-D take 3, 2560-2702, from `fw.side_shuffle` | alternating shorter steps after 2.08 s, translated incoming feed, no strike | CC BY-SA 3.0 |

## What is captured and what is made by hand

From the mocap: the body's joint rotations and the root path, frame by frame.

Changed or made by hand in every file (no racket, ball or finger markers exist in the source):

- Retargeting: rotations applied to the viewer's own bone lengths (root scaled by the leg-length ratio), legs
  re-solved with two-bone IK so planted feet stay put (a raised heel pivots on the toe), heading, court position
  and phase frames chosen by hand. The viewer holds the finish, fades out, and returns to the start while invisible.
  Captured segments may be retimed to the authored phase clocks, notably `fh.topspin`, the lobs, drop shots
  and both two-hit approaches. The simulated opponent return is not a second mocap performer.
- Racket (all strokes, including the footwork drills): its direction and face keyed by hand at the phase frames
  and interpolated between them, held with the file's named `grip`. The forearm turn (pronation, supination) and
  wrist bend are solved to hold those keys; they are modelled, not measured. At contact the ball sits on the centre
  of the strings of the hitting face (checked from behind, the side, above and the front). Racket-to-forearm angles
  were compared with published numbers of 3DTennisDS (tennisdb.cs.pollub.pl); none of its data is included.
- Backhand-side face: in the one-handed and two-handed strokes, the face the hands set up in the take-back is the
  face that meets the ball. This identifies a material face, not a fixed world-space normal. The one-handed
  backhand allows some roll during the turn; at contact the face is square to the target and closed about 6 degrees.
- Free hand: keyed by hand. `hand_l` "throat" closes it on the racket's throat by IK (backhand-side take-backs and
  many readies), "handle" on the handle above the racket hand (two-handed backhands). `fh.topspin` and `lb.forehand`
  support the throat through the early turn, then release. The other baseline forehands and `dr.forehand` use a
  free arm; release and return timing is specific to the drill. `lb.backhand` is a one-handed shot.
- Ready, split steps and runs: most captures wait side-on or start mid-movement, so most strokes begin from a
  net-facing ready made by hand (feet side by side, knees bent), blended into the captured turn with each foot
  stepping onto the captured track. The split steps of the returns and approach shots and every run to the net are
  made by hand (the dataset has no running).
- Strokes the dataset does not contain (slices, lobs, drop shots, passing shots, the blocked return, the half
  volley and the drop volley) are adapted from the closest captured stroke using coaching
  knowledge; the table and each file's `source` say which.
- Ball: the hitting strokes use `tools/anim3d-ball.mjs` to simulate the incoming ball, contact and outgoing flight
  from `ball_spec`. Five footwork drills have no ball; `fw.adjust` includes an incoming feed.
- `fh.topspin.json` variant `turn_short` (转体不足): made from the forehand by turning the pelvis and chest back
  about 40 % as far at the backswing and letting the racket arm move separately. It blends back to the main take before contact. This is a constructed mistake, not a separate capture.
- Phase names, labels and cues follow the project's 2D keyframes (`content/motion/anim/`) where a 2D version exists and
  were written in the same style for the rest; they are shared under CC BY-SA 3.0 with the motion.

## Teaching edits (2026-12-10)

The five serve takes begin with one authored left-hand dribble: push, floor impact, catch, then the original toss. `ball_spec.toss.bounce` gives the three event times; take duration, dense keys, toss release and the second incoming ball of serve-and-volley are on the extended timeline. The pinpoint rear foot starts farther back and closes toward the planted front foot. The split-step drill adds 3 cm of clearance near the top, not an extra jump at landing. The volley and drop-shot edits retain the measured impact while shaping the support arm and finish. The head and pupils follow the incoming ball, hold the contact area briefly, then turn toward the other court. These are authored teaching demonstrations, not captures of named professional players.

## Motion review (2026-12-14)

This pass keeps all phase times. The `source` blocks describe the base takes; an authored edit does not create a new capture. The initial pass edited 26 takes; with the grip pass 33 differ from the baseline; the opening/closing left palm shares its timed transition across renderers. The table follows the take metadata rather than old screenshot labels. The three extensions at the time included the now-retired `lb.recover_fh`. See [review scope and measurements](../../../docs/motion/motion-quality-report.md) and [reference limits](../../../docs/motion/motion-reference-index.md).

## Format

Full field list: the header of `docs/design/v3/viewer3d/rig.js`. In short (cm; x toward the net, y up, z to the
player's right; skeleton `afterswing-3d-v1`, 19 joints, rest pose standing with arms hanging):

- `duration_ms`, `bones`, `racket_axes`, `grip` (all footwork strokes carry a racket), `court`, optional `side_view`
  and `clock` (serve toss).
- `phases`: `{ name, label, t (0..1), cue, pose: { root, rot: { joint: quaternion local to the parent } }, racket
  (quaternion relative to the racket hand), ball, hand_l? }`; the last phase carries `fade_ms`.
- `frames`: `{ fps, t0, samples: [{ root, rot, racket?, ball?, hand_l? }] }`, dense samples on the same timeline.
- `variants`: `{ turn_short: { label, phases, frames, source } }` (forehand only).
- `source`: the take (or `takes`, for a stroke joined from two captures), its frames, the licence, the citation and
  the list of changes, as `{ dataset, url, take, take_frames, ..., changes }` or `{ motion, licence, cite, changes }`.

## Additional card demonstrations

`vo.first_recovery` and `fw.adjust` extend existing takes, not additional recordings. The latter adds the final 0.8 s of the `fh.topspin` incoming feed translated to the finishing position. `dr-01/02` switch between the two drop shots on their own time axes. `dr-04` and `lb-04` have separate court-scale films for net crossing and first bounce. Independent fitness films are built with `node tools/training-films.cjs`, outside this registry.

The two-hit approaches now end after the first volley and recovery. In `sv.serve_volley`, the opponent plays the ball at 3,760 ms and the player volleys on the forehand side at 4,580.012 ms. In `sl.approach`, the opponent plays at 2,460 ms and the backhand volley follows at 3,200 ms. These are authored timings. The incoming segment starts at the preceding ball's position. Rebuild changed ball paths with `node tools/anim3d-ball.mjs <id>`, then follow the [render and check guide](../../../docs/motion/animation-system.md).

## Stroke list

`index.json` is what the viewer's picker offers: `[{ id, label, category }]`, one row per file in this folder,
sorted by category in the order 正手, 反手, 发球, 切削, 截击, 高压, 接发球, 挑高球, 放小球, 步法 (the picker groups by
that order and keeps the file's order within a category). `?stroke=<id>` opens a current take. Retired links either map to an active exercise without the obsolete crop and clock or offer a replacement in the picker.

## Retired takes and source attribution

The following historical files are available at Git commit `8d98984`, along with their motion data, media and source annotations. They are not in the current picker or film manifest. The historical review notes below describe their own revisions, not the current timing or roster.

| Historical file | Stroke | Take, frames | Earlier adaptation | Licence |
| :--- | :--- | :--- | :--- | :--- |
| `fh.run_around_io.json` | 侧身正手·内外 | HP-D take 1, 125-365 | inside-out: face aimed right of straight, hand path bent to the right through contact | CC BY-SA 3.0 |
| `fh.run_around_ii.json` | 侧身正手·内内 | HP-D take 2, 642-824 | face aimed straight down the line | CC BY-SA 3.0 |
| `oh.backhand.json` | 反手高压 | RG-B take 3, 842-1019 (legs, steps and trunk turn of a one-handed backhand; the dataset has no backhand overhead) | the whole racket arm and wrist snap, the free arm, trunk straightened, hips raised, head turned to the ball; net-facing ready | CC BY-SA 3.0 |
| `lb.defensive_fh.json` | 正手防守挑高 | HP-A take 1, 480-661 (a forehand; the dataset has no lobs) | the lob: smaller backswing, knees bent more, open face, finish above the head; net-facing ready | CC BY-SA 3.0 |
| `lb.defensive_bh.json` | 反手防守挑高 | RG-B take 3, 433-623 (a one-handed backhand) | the lob: high take-back over the left shoulder, open face set by both hands and carried with no roll, lift to a high finish; net-facing ready | CC BY-SA 3.0 |
| `lb.topspin_fh.json` | 正手上旋挑高 | HP-A take 1, 875-1047 (a forehand) | the lob: racket head well under the ball, steep brush up, finish over the head; net-facing ready | CC BY-SA 3.0 |
| `lb.topspin_bh.json` | 反手上旋挑高 | RG-B take 3, 2294-2494 (a one-handed backhand) | the lob: racket head under the ball, steep brush up, face carried with no roll; net-facing ready | CC BY-SA 3.0 |
| `lb.recover_fh.json` | 挑高后回位 | HP-A take 1, 875-1047, from `lb.topspin_fh` | lateral recovery after 1.90 s on the same simulated flight | CC BY-SA 3.0 |

## Contact and recovery pass (2026-12-15)

`throat_release: "outward"` on `fh.topspin` lets the fingers open around the fork before the palm withdraws. Its `turn_short` overlay now has its own sole-clearance correction and is included in the parent stroke's check. `fw.recovery` plants the right forefoot during the short left adjustment. `sv.kick` and `sv.slice` keep the original toss and impact, then bring the trailing foot down and turn the racket back toward the court within the original duration. These finishes are authored, not a second capture. See the [system notes](../../../docs/motion/animation-system.md) for reproduction and the [remaining limits](../../../docs/motion/remaining-issues.md) before treating any movement as signed off.


The grip pass also rounds the wrists, narrows the forearm skin toward the hand and joins the racket fork to the grip. The right forearm surface aims toward the palm heel without changing the sampled joints, strings or ball; the motion checker retains its conservative full-width arm envelope. `throat_release: "outward"` is a shorter arc also used for the backhand slice and bounce overhead. Two-hand backhands use a separate wrap on the upper handle. `tools/anim3d-check.mjs` reports and checks grip mesh intersections separately from the general body capsules.

The next review pass also redistributes right-arm rotation around impact in `oh.backhand`, `oh.retreat`, `oh.bounce`, `sv.pinpoint`, `sl.forehand`, `lb.topspin_fh` and `lb.recover_fh`. It adjusts stance or landing in `sv.kick`, `sv.slice`, `sv.pinpoint` and `sv.serve_volley`. These are authored corrections, not new recordings. Phase clocks and ball samples are unchanged. The [motion report](../../../docs/motion/motion-quality-report.md) distinguishes render checks from reference footage and owner review.

## Grip, clothing and release pass (2026-12-16)

The sixth pass rekeys both run-around forehands, the three slices, the chip return, the recovery step, the retreating overhead, the blocked return and the backhand drop shot. These are authored edits, not additional measured finger or wrist data. Timings and stored ball trajectories are unchanged. The hand and clothing geometry is shared by the viewer and the orthographic exports. See the [measurement notes](../../../docs/motion/biomechanics-review.md) and [reference limitations](../../../docs/motion/remaining-issues.md). The attribution and CC BY-SA 3.0 terms above still apply.

## Serve takeback and slice pass (2026-12-16)

All five serve takebacks now pass below the hand before the elbow leads the lift. The three `sl.*` takes use the actual striking side of the string bed, not the absolute inclination. Ball positions for those three were rebuilt with `tools/anim3d-ball.mjs` from their original specifications. The descriptions in `source.changes` are chronological; initial face estimates and reference availability there are historical, not current measurements. See the [review notes](../../../docs/motion/biomechanics-review.md) for the current signed angles, reference limits and release timing.

## Striking side from preparation to impact (2026-12-16, pass 8)

`strikingSide(id)` in `rig.js` fixes a **material** face before ball generation: A = racket-local +X, B = −X. The shaft points down local −Y. In world coordinates +X is toward the net, +Y up, +Z to the right of the unmirrored player. Neither the camera, the outgoing target nor mirroring selects the striking side. `trackedFace` defines the takes with an additional preparation check. A serve can go edge-on and turn away from the net behind the head. Test the toss separately from the drive; check the second hit of `sv.serve_volley` in its own `volley_face` window.

The five serves, three `sl.*` cuts, `rt.chip`, `dr.backhand`, `vo.forehand` and `vo.first_recovery` have new arm keys. The two volley lessons share the first 1.50 s, then recover separately. Only the three cuts need new ball samples; the feed, target, event times and grip types stay fixed. `taper_release` reduces the opening palm's clearance arc after uncurling, while `throat_release` selects geometry at figure construction and belongs in the cache key. The patch is fixed to the drawn forearm, not rotated by the hand. These are authored teaching motions, not measured wrist angles or finger forces.

For rendered media use `filmSamples(duration_ms, motion.phases)`, not `i / 30` for the exposure time. For the playback frame use `filmFrameAt(ms, duration_ms)`. See the [rebuild and review guide](../../../docs/motion/animation-system.md). The original attributions and CC BY-SA 3.0 terms still apply.

## Support hand and arm pass (2026-12-29)

The 28 edited files record the corrections in `source.changes`. Only joint rotations changed; root positions, bone lengths, phase times, grip mounts and ball samples are unchanged. The renderer supplies the fingers, not the capture. The [hand references](../../../docs/motion/motion-reference-index.md) informed pose and timing checks; no player likenesses or extracted joint tracks were added.
