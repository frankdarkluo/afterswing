# content/anim3d: 3D stroke motion

Motion for the 3D viewer (`docs/design/v3/viewer3d/`), one file per stroke. Everything in this folder is
licensed under [CC BY-SA 3.0](LICENSE) (Creative Commons Attribution-ShareAlike 3.0 Unported), because the
motion is adapted from the Tennis-MoCap dataset. This is separate from the CC BY-NC 4.0 licence of the rest of
`content/`. Only Tennis-MoCap data went into these files; no data from non-commercial datasets was mixed in.

## Source and citation

Tennis-MoCap, <https://github.com/jdpulgarin/Tennis-MoCap>, CC BY-SA 3.0: optical motion capture (BVH, 100 Hz)
of 17 league players. Please cite:

> Pulgarin-Giraldo J.D., Alvarez-Meza A.M., Melo-Betancourt L.G., Ramos-Bermudez S., Castellanos-Dominguez G.
> A Similarity Indicator for Differentiating Kinematic Performance Between Qualified Tennis Players.
> LNCS 10125, pp. 309-317, Springer, 2017. doi:10.1007/978-3-319-52277-7_38

Attribution line for reuse: "Motion adapted from Tennis-MoCap (Pulgarin-Giraldo et al. 2017), CC BY-SA 3.0;
changes by 随挥笔记 · AfterSwing."

| File | Take (BVH frames at 100 Hz) | Player |
| :--- | :--- | :--- |
| `fh.topspin.json` | `jarua_Derecha_18seg.bvh`, 875-1047 | jarua, high performance, right-handed |
| `sv.flat.json` | `jarua_Servicio.bvh`, 1385-1595 | jarua, high performance, right-handed |
| `bh.one_handed.json` | `astrejos_Reves.bvh`, 842-1014 | astrejos, regular player, right-handed (no high-performance player in the dataset hits a one-handed backhand) |

Each file's `source` field names the take and lists the changes in detail.

## What is captured and what is made by hand

From the mocap: the body's joint rotations and the root path, frame by frame.

Changed or made by hand (no racket, ball or finger markers exist in the source):

- Retargeting: rotations applied to the viewer's own bone lengths (root scaled by the leg-length ratio), legs
  re-solved with two-bone IK so planted feet stay put; the forehand is time-warped onto the 2D phase times
  (the serve and backhand keep real time), and every loop blends back to the first pose (`fade_ms`).
- Racket: its direction and face are keyed by hand at the phase frames and eased in between, held with a named
  grip (forehand semi-western, one-handed backhand eastern backhand, serve continental). The forearm turn
  (pronation, supination) and wrist bend are solved to hold those keys; they are modelled, not measured.
  Racket-to-forearm angles were compared with published numbers of 3DTennisDS (tennisdb.cs.pollub.pl); none of
  its data is included.
- Free hand: on the racket's throat by IK where `hand_l` is "throat" (backhand take-back only). The forehand's
  free arm is keyed by hand, never on the racket: relaxed in front at ready, raised toward the ball and extended
  along the baseline through the turn and backswing, folded to the chest from contact (the capture's left arm is
  not used).
- Ball: a hand-drawn 3D path per stroke (incoming, bounce, contact on the strings, outgoing), not simulated.
- `fh.topspin.json` variant `turn_short` (转体不足): made from the forehand by turning the pelvis and chest back
  only 40 % as far and letting the racket arm swing back on its own; it is a constructed mistake, not a capture.
- Phase names, labels and cues come from the project's 2D keyframes (`content/anim/`); in these files they are
  shared under CC BY-SA 3.0 with the motion.

## Format

Full field list: the header of `docs/design/v3/viewer3d/rig.js`. In short (cm; x toward the net, y up, z to the
player's right; skeleton `afterswing-3d-v1`, 19 joints, rest pose standing with arms hanging):

- `duration_ms`, `bones`, `racket_axes`, `grip`, optional `court` and `clock` (serve toss).
- `phases`: `{ name, label, t (0..1), cue, pose: { root, rot: { joint: quaternion local to the parent } }, racket
  (quaternion relative to the racket hand), ball, hand_l? }`; the last phase carries `fade_ms`.
- `frames`: `{ fps, t0, samples: [{ root, rot, racket?, ball?, hand_l? }] }`, dense samples on the same timeline.
- `variants`: `{ turn_short: { label, phases, frames, source } }` (forehand only).
