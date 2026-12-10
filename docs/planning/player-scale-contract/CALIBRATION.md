# Player anatomical calibration candidates

**Current visual verdict: rejected by the user ("they are still growing").** The source-reviewed candidates below remain historical inputs to a new critical pass, not an acceptance result. Whole-body broadening visible in actual `final-normal` playback supersedes the earlier coarse projected-segment rationale. No revised scale is applied by this reviewer; proposed values require concrete local playback review.

**Every entry is a candidate. No value in this document is gameplay acceptance.** The measured features are projected painted armor/cloth segments; they are not a recovered 3D skeleton. These candidates must be reviewed in complete real-card sequences at both required viewports. Source-art discrepancies and uncertain projections remain explicit.

## Contract and coordinate units

- Native raster dimensions come from decoded WebP headers; logical dimensions/offsets come from each selected catalog frame. A calibration `scale` multiplies authored logical units uniformly. It never matches opaque bounds or equal posed height.
- `root` is a local **logical** coordinate. For an existing authored family it is the inverse of `drawOffset` at the canonical stage root `[384,464]` before the stage body y16. Thus a scale1 frame reproduces authored placement. A cropped airborne frame may have its root outside the cropped raster; that preserves intended lift rather than pinning its feet to the floor.
- Reaver SW09 has a fresh common source/logical root `[520,734]`; common offset `[-136,-270]` maps it to stage `[384,480]` with y16. Painted supporting soles are ~735 held and ~731 windup/contact/finish, ±5 native px. The old declared held feetY759 is ~24px below support. Horizontal520 is the authored world/root reference, not a claim that every planted boot lies there.
- Identical runtime path means one calibration. Reaver pilot Smash held and Strike opening are the same bitmap. Evade held/Strike5 and Evade3/Strike6 likewise share entries. No action-specific root/scale is assigned to one of those aliases.

## Measurement and uncertainty

Feature endpoints were selected independently from the pinned source images, using the native grids in the external evidence folder. Rear crown/hood depth has moderate confidence; elbow/wrist and visible greave panels have low confidence because armor overlaps, sleeves, pose rotation and occlusion change the visible segment. Shoulder rims were inspected but excluded when orientation/occlusion differs. Torso endpoints are hidden by capes/robes and are not invented.

The default candidate weighting is head/hood0.5, visible forearm0.3, exposed greave0.2; Herald Smash uses0.5/0.2/0.3 because its nonraised arm is especially uncertain. These are initial engineering judgments, not statistical weights. Herald conventional held families have relatively agreeing features; Starseer and Reaver open-arm families have wider disagreement and need explicit visual review.

Endpoint error budget: ±2native px per endpoint in the 256px ready/held rasters, ±4px per endpoint for the 1024px Sweep source. The interval below conservatively permits a segment length error of twice the endpoint budget, applies native→logical conversion, then takes the extreme ratio. It omits extra perspective/occlusion uncertainty, so it is a diagnostic range, not an acceptance tolerance or a confidence interval. The wide intervals explain why numerical ratio equality alone cannot approve the art.

After candidate placement, use stable matched features and source uncertainty to review actual adjacent poses; do not fail intended crouch/jump/projection changes solely on standing head-to-feet height. No universal anatomical percentage is declared from these sources.

## Candidate overview

| Class / family | Candidate uniform logical scale | Raw head / forearm / greave estimates | Root | Status |
|---|---:|---|---|---|
| reaver held-offensive | 0.82 | 0.811 / 0.958 / 0.602 | inverse authored offset; common world root | candidate |
| reaver held-casting | 0.84 | 0.783 / 1.043 / 0.663 | inverse authored offset; common world root | candidate |
| reaver pilot-guard-counter-evade-strike | 0.84 | 0.769 / 0.994 / 0.808 | inverse authored offset; common world root | candidate |
| reaver sweep-sw09 | 0.70 | 0.660 / 0.799 / 0.642 | [520,734] | candidate |
| rogue held-offensive | 0.90 | 0.941 / 0.724 / 1.065 | inverse authored offset; common world root | candidate |
| rogue held-defensive | 0.84 | 0.784 / 0.939 / 0.816 | inverse authored offset; common world root | candidate |
| rogue held-casting | 0.94 | 1.026 / 0.832 / 0.899 | inverse authored offset; common world root | candidate |
| rogue counter | 1.00 | 1.000 / 1.066 / 1.070 | inverse authored offset; common world root | candidate |
| rogue sweep | 0.91 | 0.941 / 0.872 / 0.889 | inverse authored offset; common world root | candidate |
| rogue smash | 1.45 | 1.344 / 1.603 / 1.507 | inverse authored offset; common world root | candidate |
| starseer held-offensive | 0.85 | 0.842 / 1.023 / 0.608 | inverse authored offset; common world root | candidate |
| starseer held-defensive | 0.84 | 0.865 / 0.922 / 0.661 | inverse authored offset; common world root | candidate |
| starseer held-casting | 0.85 | 0.865 / 0.711 / 0.683 | inverse authored offset; common world root | candidate |
| starseer counter | 0.95 | 1.000 / 0.915 / 0.889 | inverse authored offset; common world root | candidate |
| starseer sweep | 0.91 | 0.904 / 1.020 / 0.760 | inverse authored offset; common world root | candidate |
| starseer smash | 1.22 | 1.196 / 1.147 / 1.386 | inverse authored offset; common world root | candidate |
| herald held-offensive | 0.68 | 0.694 / 0.652 / 0.681 | inverse authored offset; common world root | candidate |
| herald held-defensive | 0.66 | 0.694 / 0.617 / 0.628 | inverse authored offset; common world root | candidate |
| herald held-casting | 0.68 | 0.673 / 0.737 / 0.628 | inverse authored offset; common world root | candidate |
| herald counter | 0.84 | 0.840 / 0.794 / 0.913 | inverse authored offset; common world root | candidate |
| herald sweep | 1.00 | 0.932 / 1.098 / 1.000 | inverse authored offset; common world root | candidate |
| herald smash | 1.12 | 1.201 / 0.848 / 1.176 | inverse authored offset; common world root | candidate |

Base ready/action families retain scale1 as source-reviewed, unquantified candidates. Existing base painting identity and authored movement are preserved. This is an explicit pending-measurement state, not a proof of equal anatomy. Unprofiled fallback held families that lack quantified measurements retain scale1 with the same pending status. HURT and defeated art remain separate: their costume identity cannot be repaired by anatomical scale metadata.

## Exact native endpoints and logical measurements

### Reaver

Reference ready endpoints: `[[[130, 102], [121, 116]], [[146, 153], [157, 171]], [[146, 204], [149, 218]]]`. Reference native→logical multiplier2.

**held-offensive** — native→logical `2.00000000`, weighted estimate `0.813`, candidate `0.82`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[130, 102], [121, 116]]` | `[[132, 90], [117, 104]]` | 33.29 | 41.04 | 0.811 | 0.52–1.25 | moderate |
| visible-forearm | `[[146, 153], [157, 171]]` | `[[158, 111], [157, 89]]` | 42.19 | 44.05 | 0.958 | 0.66–1.39 | low |
| exposed-greave-panel | `[[146, 204], [149, 218]]` | `[[170, 193], [176, 216]]` | 28.64 | 47.54 | 0.602 | 0.37–0.93 | low |

**held-casting** — native→logical `2.00000000`, weighted estimate `0.837`, candidate `0.84`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[130, 102], [121, 116]]` | `[[139, 38], [125, 54]]` | 33.29 | 42.52 | 0.783 | 0.50–1.20 | moderate |
| visible-forearm | `[[146, 153], [157, 171]]` | `[[173, 96], [176, 76]]` | 42.19 | 40.45 | 1.043 | 0.71–1.55 | low |
| exposed-greave-panel | `[[146, 204], [149, 218]]` | `[[189, 189], [194, 210]]` | 28.64 | 43.17 | 0.663 | 0.40–1.04 | low |

**pilot-guard-counter-evade-strike** — native→logical `1.00000000`, weighted estimate `0.845`, candidate `0.84`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[130, 102], [121, 116]]` | `[[335, 123], [311, 159]]` | 33.29 | 43.27 | 0.769 | 0.53–1.05 | moderate |
| visible-forearm | `[[146, 153], [157, 171]]` | `[[365, 257], [400, 281]]` | 42.19 | 42.44 | 0.994 | 0.74–1.31 | low |
| exposed-greave-panel | `[[146, 204], [149, 218]]` | `[[375, 391], [385, 425]]` | 28.64 | 35.44 | 0.808 | 0.52–1.17 | low |

Guard seed features transfer only as a coherent-family candidate; each different pilot image still needs playback review.

**sweep-sw09** — native→logical `1.00000000`, weighted estimate `0.698`, candidate `0.70`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[130, 102], [121, 116]]` | `[[570, 405], [531, 437]]` | 33.29 | 50.45 | 0.660 | 0.43–0.97 | moderate |
| visible-forearm | `[[146, 153], [157, 171]]` | `[[485, 534], [437, 556]]` | 42.19 | 52.80 | 0.799 | 0.56–1.12 | low |
| exposed-greave-panel | `[[146, 204], [149, 218]]` | `[[615, 651], [630, 693]]` | 28.64 | 44.60 | 0.642 | 0.39–1.00 | low |

Shared source root[520,734]; original held feetY759 is below support. Crown orientation changes through swing; no per-frame normalization.

### Rogue

Reference ready endpoints: `[[[123, 70], [110, 88]], [[147, 135], [157, 153]], [[151, 197], [156, 220]]]`. Reference native→logical multiplier2.

**held-offensive** — native→logical `2.00000000`, weighted estimate `0.901`, candidate `0.90`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[123, 70], [110, 88]]` | `[[135, 72], [121, 91]]` | 44.41 | 47.20 | 0.941 | 0.66–1.34 | moderate |
| visible-forearm | `[[147, 135], [157, 153]]` | `[[148, 135], [170, 153]]` | 41.18 | 56.85 | 0.724 | 0.51–1.01 | low |
| exposed-greave-panel | `[[151, 197], [156, 220]]` | `[[145, 199], [143, 221]]` | 47.07 | 44.18 | 1.065 | 0.75–1.52 | low |

**held-defensive** — native→logical `2.00000000`, weighted estimate `0.837`, candidate `0.84`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[123, 70], [110, 88]]` | `[[134, 24], [113, 43]]` | 44.41 | 56.64 | 0.784 | 0.56–1.08 | moderate |
| visible-forearm | `[[147, 135], [157, 153]]` | `[[158, 100], [173, 84]]` | 41.18 | 43.86 | 0.939 | 0.64–1.37 | low |
| exposed-greave-panel | `[[151, 197], [156, 220]]` | `[[185, 186], [192, 214]]` | 47.07 | 57.72 | 0.816 | 0.59–1.11 | low |

**held-casting** — native→logical `2.00000000`, weighted estimate `0.943`, candidate `0.94`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[123, 70], [110, 88]]` | `[[128, 44], [116, 62]]` | 44.41 | 43.27 | 1.026 | 0.71–1.49 | moderate |
| visible-forearm | `[[147, 135], [157, 153]]` | `[[151, 99], [169, 82]]` | 41.18 | 49.52 | 0.832 | 0.58–1.18 | low |
| exposed-greave-panel | `[[151, 197], [156, 220]]` | `[[162, 192], [165, 218]]` | 47.07 | 52.35 | 0.899 | 0.65–1.24 | low |

**counter** — native→logical `2.00000000`, weighted estimate `1.034`, candidate `1.00`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[123, 70], [110, 88]]` | `[[135, 69], [122, 87]]` | 44.41 | 44.41 | 1.000 | 0.69–1.44 | moderate |
| visible-forearm | `[[147, 135], [157, 153]]` | `[[180, 105], [187, 87]]` | 41.18 | 38.63 | 1.066 | 0.71–1.61 | low |
| exposed-greave-panel | `[[151, 197], [156, 220]]` | `[[169, 197], [169, 219]]` | 47.07 | 44.00 | 1.070 | 0.75–1.53 | low |

**sweep** — native→logical `2.00000000`, weighted estimate `0.910`, candidate `0.91`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[123, 70], [110, 88]]` | `[[146, 72], [132, 91]]` | 44.41 | 47.20 | 0.941 | 0.66–1.34 | moderate |
| visible-forearm | `[[147, 135], [157, 153]]` | `[[160, 132], [174, 151]]` | 41.18 | 47.20 | 0.872 | 0.60–1.25 | low |
| exposed-greave-panel | `[[151, 197], [156, 220]]` | `[[163, 196], [168, 222]]` | 47.07 | 52.95 | 0.889 | 0.64–1.23 | low |

**smash** — native→logical `0.93142857`, weighted estimate `1.454`, candidate `1.45`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[123, 70], [110, 88]]` | `[[175, 147], [152, 174]]` | 44.41 | 33.04 | 1.344 | 0.99–1.79 | moderate |
| visible-forearm | `[[147, 135], [157, 153]]` | `[[231, 227], [251, 208]]` | 41.18 | 25.69 | 1.603 | 1.13–2.24 | low |
| exposed-greave-panel | `[[151, 197], [156, 220]]` | `[[174, 348], [159, 378]]` | 47.07 | 31.24 | 1.507 | 1.12–2.00 | low |

Native coordinates are the cropped held raster; all phases retain one source-world root, including airborne.

### Starseer

Reference ready endpoints: `[[[129, 85], [117, 100]], [[147, 145], [160, 139]], [[153, 212], [157, 225]]]`. Reference native→logical multiplier2.

**held-offensive** — native→logical `2.00000000`, weighted estimate `0.850`, candidate `0.85`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 85], [117, 100]]` | `[[129, 66], [115, 84]]` | 38.42 | 45.61 | 0.842 | 0.57–1.23 | moderate |
| visible-forearm | `[[147, 145], [160, 139]]` | `[[150, 123], [164, 123]]` | 28.64 | 28.00 | 1.023 | 0.57–1.83 | low |
| exposed-greave-panel | `[[153, 212], [157, 225]]` | `[[174, 200], [184, 220]]` | 27.20 | 44.72 | 0.608 | 0.36–0.96 | low |

**held-defensive** — native→logical `2.00000000`, weighted estimate `0.841`, candidate `0.84`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 85], [117, 100]]` | `[[129, 62], [116, 80]]` | 38.42 | 44.41 | 0.865 | 0.58–1.27 | moderate |
| visible-forearm | `[[147, 145], [160, 139]]` | `[[151, 112], [166, 108]]` | 28.64 | 31.05 | 0.922 | 0.53–1.59 | low |
| exposed-greave-panel | `[[153, 212], [157, 225]]` | `[[174, 202], [184, 220]]` | 27.20 | 41.18 | 0.661 | 0.39–1.06 | low |

**held-casting** — native→logical `2.00000000`, raw weighted estimate `0.783`, head-led candidate `0.85`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 85], [117, 100]]` | `[[126, 70], [113, 88]]` | 38.42 | 44.41 | 0.865 | 0.58–1.27 | moderate |
| visible-forearm | `[[147, 145], [160, 139]]` | `[[150, 121], [168, 112]]` | 28.64 | 40.25 | 0.711 | 0.43–1.14 | low |
| exposed-greave-panel | `[[153, 212], [157, 225]]` | `[[162, 204], [168, 223]]` | 27.20 | 39.85 | 0.683 | 0.40–1.11 | low |

Raised book/cuff occlusion and changed exposed greave length make the limb estimates unsuitable for the final candidate. The head-led .85 was chosen for review; both excluded ratios remain recorded for transparency. Explicit playback review is required.

**counter** — native→logical `2.00000000`, weighted estimate `0.952`, candidate `0.95`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 85], [117, 100]]` | `[[103, 92], [91, 107]]` | 38.42 | 38.42 | 1.000 | 0.66–1.53 | moderate |
| visible-forearm | `[[147, 145], [160, 139]]` | `[[145, 114], [159, 107]]` | 28.64 | 31.30 | 0.915 | 0.53–1.57 | low |
| exposed-greave-panel | `[[153, 212], [157, 225]]` | `[[169, 211], [172, 226]]` | 27.20 | 30.59 | 0.889 | 0.50–1.56 | low |

**sweep** — native→logical `2.00000000`, weighted estimate `0.910`, candidate `0.91`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 85], [117, 100]]` | `[[140, 105], [126, 121]]` | 38.42 | 42.52 | 0.904 | 0.60–1.34 | moderate |
| visible-forearm | `[[147, 145], [160, 139]]` | `[[149, 145], [150, 131]]` | 28.64 | 28.07 | 1.020 | 0.57–1.83 | low |
| exposed-greave-panel | `[[153, 212], [157, 225]]` | `[[182, 207], [190, 223]]` | 27.20 | 35.78 | 0.760 | 0.44–1.27 | low |

**smash** — native→logical `1.36051502`, weighted estimate `1.219`, candidate `1.22`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 85], [117, 100]]` | `[[118, 183], [104, 202]]` | 38.42 | 32.11 | 1.196 | 0.81–1.74 | moderate |
| visible-forearm | `[[147, 145], [160, 139]]` | `[[149, 180], [140, 164]]` | 28.64 | 24.98 | 1.147 | 0.68–1.88 | low |
| exposed-greave-panel | `[[153, 212], [157, 225]]` | `[[170, 336], [178, 348]]` | 27.20 | 19.62 | 1.386 | 0.77–2.48 | low |

Cloak hides shoulder/torso and much of legs. Exposed greave has particularly low confidence.

### Herald

Reference ready endpoints: `[[[129, 81], [119, 97]], [[145, 131], [151, 118]], [[154, 204], [157, 219]]]`. Reference native→logical multiplier2.

**held-offensive** — native→logical `2.00000000`, weighted estimate `0.679`, candidate `0.68`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 81], [119, 97]]` | `[[143, 26], [127, 48]]` | 37.74 | 54.41 | 0.694 | 0.48–0.99 | moderate |
| visible-forearm | `[[145, 131], [151, 118]]` | `[[158, 101], [169, 82]]` | 28.64 | 43.91 | 0.652 | 0.40–1.02 | low |
| exposed-greave-panel | `[[154, 204], [157, 219]]` | `[[178, 194], [186, 215]]` | 30.59 | 44.94 | 0.681 | 0.43–1.04 | low |

**held-defensive** — native→logical `2.00000000`, weighted estimate `0.658`, candidate `0.66`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 81], [119, 97]]` | `[[139, 30], [123, 52]]` | 37.74 | 54.41 | 0.694 | 0.48–0.99 | moderate |
| visible-forearm | `[[145, 131], [151, 118]]` | `[[161, 91], [164, 68]]` | 28.64 | 46.39 | 0.617 | 0.38–0.95 | low |
| exposed-greave-panel | `[[154, 204], [157, 219]]` | `[[176, 193], [184, 216]]` | 30.59 | 48.70 | 0.628 | 0.40–0.95 | low |

**held-casting** — native→logical `2.00000000`, weighted estimate `0.684`, candidate `0.68`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 81], [119, 97]]` | `[[139, 23], [123, 46]]` | 37.74 | 56.04 | 0.673 | 0.46–0.95 | moderate |
| visible-forearm | `[[145, 131], [151, 118]]` | `[[173, 78], [184, 62]]` | 28.64 | 38.83 | 0.737 | 0.44–1.19 | low |
| exposed-greave-panel | `[[154, 204], [157, 219]]` | `[[176, 192], [184, 215]]` | 30.59 | 48.70 | 0.628 | 0.40–0.95 | low |

**counter** — native→logical `2.00000000`, weighted estimate `0.841`, candidate `0.84`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 81], [119, 97]]` | `[[127, 75], [115, 94]]` | 37.74 | 44.94 | 0.840 | 0.56–1.24 | moderate |
| visible-forearm | `[[145, 131], [151, 118]]` | `[[157, 102], [174, 96]]` | 28.64 | 36.06 | 0.794 | 0.47–1.31 | low |
| exposed-greave-panel | `[[154, 204], [157, 219]]` | `[[154, 204], [159, 220]]` | 30.59 | 33.53 | 0.913 | 0.54–1.51 | low |

**sweep** — native→logical `2.00000000`, weighted estimate `0.995`, candidate `1.00`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 81], [119, 97]]` | `[[134, 82], [123, 99]]` | 37.74 | 40.50 | 0.932 | 0.61–1.41 | moderate |
| visible-forearm | `[[145, 131], [151, 118]]` | `[[151, 119], [162, 112]]` | 28.64 | 26.08 | 1.098 | 0.61–2.03 | low |
| exposed-greave-panel | `[[154, 204], [157, 219]]` | `[[146, 205], [149, 220]]` | 30.59 | 30.59 | 1.000 | 0.59–1.71 | low |

**smash** — native→logical `1.22672065`, weighted estimate `1.123`, candidate `1.12`.

| Feature | Ready native endpoints | Family native endpoints | Ready logical length | Family logical length | Ratio | Endpoint-error ratio range | Confidence |
|---|---|---|---:|---:|---:|---|---|
| rear-crown-or-hood-depth | `[[129, 81], [119, 97]]` | `[[162, 73], [146, 93]]` | 37.74 | 31.42 | 1.201 | 0.82–1.73 | moderate |
| visible-forearm | `[[145, 131], [151, 118]]` | `[[64, 166], [38, 175]]` | 28.64 | 33.75 | 0.848 | 0.53–1.27 | low |
| exposed-greave-panel | `[[154, 204], [157, 219]]` | `[[219, 274], [222, 295]]` | 30.59 | 26.02 | 1.176 | 0.73–1.83 | low |

Raised forearm[211,102]→[195,70] excluded: orientation differs and gives .65 versus hood1.20/greave1.18. Nonraised forearm is low confidence.

### Reaver SM03 airborne family

Candidate **0.84**, separate family registration from SW09. Canonical local logical root is `[462,656]` for its common `drawOffset[-78,-192]`. The existing held Smash bitmap is also Strike opening, and receives the same0.84 candidate through its separate local root `[334,464]`. This shared number is supported by the measurements below, not by making their posed heights equal.

| Feature | Takeoff native endpoints | Takeoff logical length | Ready logical length | Ready / takeoff | Confidence |
|---|---|---:|---:|---:|---|
| Rear crown depth | `[453,300]→[425,331]` | 41.77 | 33.29 | 0.797 | moderate |
| Visible forearm | `[529,333]→[511,295]` | 42.05 | 42.19 | 1.003 | low, rotated arm |
| Exposed greave | `[448,568]→[416,597]` | 43.19 | 28.64 | 0.663 | low, folded leg and boot boundary |

Weighted estimate0.832 supports candidate0.84. Airborne crosscheck crown `[450,277]→[429,310]` length39.12 gives0.851; exposed greave `[491,505]→[474,535]` length34.48 gives0.831. Airborne forearm is visibly foreshortened and excluded. Endpoint radial budgets are ±2ready and ±4SM03native px; conservative per-feature ratio ranges are approximately0.51–1.22,0.68–1.48,0.40–1.04 respectively. Perspective adds further uncertainty.

Supporting-foot projection stays authored: takeoff sole about651, airborne sole about576, impact frontboot about668 against source-world root656. The impact's ~12native-pixel downward projection may be deliberate pose/depth or an alignment defect; it remains a playback review item. Root continuity does not require every moving boot's x/y to equal the fixed family root. No per-frame ankle pinning or posed-height compensation is applied.

Source grids: `pilot-smash-{takeoff,airborne,impact}-native-grid.png` in the evidence folder.

## Source-art limitations

- Reaver ready and SW09 have different-looking helmet faceplate proportions; full helmet height is not a stable matched feature. The independent crown-depth/forearm/greave ratios are .660/.799/.642, giving candidate.70. Source variation means those ratios cannot be called exact body growth or prove all source proportions can be reconciled.
- Reaver shoulder-rim example ready `[134,129]→[143,135]`, Sweep `[517,473]→[563,489]` gives .444 after logical conversion; it is explicitly excluded for orientation/occlusion. Ready torso is behind the cape.
- Starseer sleeves/robes conceal limb segments; its held casting candidate.85 follows the hood measurement; the .78 raw weighted estimate includes excluded limb comparisons and is not applied. ClassSmash and Sweep/Counter light-tier sources have different material/detail treatment from the base art; scale cannot fix rendering style.
- Historical HURT registration uses opaque bounds. The four legacy HURT sources retain known outfit differences, especially Starseer and Herald; the explicit default preserveCurrentPose policy now leaves those sources inactive. Their generated alpha-height fit is not promoted into the calibration lookup. Replacing the legacy sources is outside the selected default policy.
- AI-Art source provenance, uniforms and approved crop/pelvis metadata are retained. No unchanged art is declared approved for this task simply because it carried a historical directorApproved flag.

## Evidence

External folder: `C:\Users\const\.codex\visualizations\2026\12\10\01a25dbd-f0dc-7380-8fca-09bec0058e77\player-scale`.

- `family-measurements.json` contains every endpoint, native/logical multiplier, length, weighted estimate, confidence and endpoint-error interval from this report.
- `{class}-stances-native-grid.png` and `{class}-special-native-grid.png` retain native coordinate labels. Different panel zooms are explicitly labelled; compare the numerical logical measurements, not panel appearance.
- `{class}-held-logical-grid.png` uses a fixed logical factor0.8 for direct painted pose comparisons.
- `reaver-sweep-fresh-features.png` annotates the fresh independent Sweep measurements. Its initial rough uncertainty narration is superseded by the explicit endpoint-error model in this report.
- `INVENTORY.md` lists every automatic/default and optional unprofiled asset path, hashes, sequences and source inspection status.

## Required review still open

Complete actual card playback must confirm ready→held→windup→contact→recovery→held→neutral, repeated actions/stance changes/interruptions/reactions, desktop1280×800 and phone390×844, normal/slow/reduced motion and controlled Studio overlays. Confirm no unexplained anatomical pop, correct family roots, identical bitmap placement, intended airborne lift, viewport safety, targeting, outline and overhead UI. All family status remains candidate until those receipts and visual reviews exist.

## Data compilation and focused data checks

`content/source/playerFrameCalibration.json` is the authored source; `node tools/content-build.mjs` produces `src/content/generated/playerFrameCalibration.js`. The public getter precomputes path→family/default merges, so calibration is looked up by bitmap identity and never changes with the active action alias. The data holds159distinct paths/30families, with all status values `candidate`.

Focused import checks covered314default/unprofiled frame references across all four classes: every reference has finite positive uniform scale and a two-number local root; unknown paths returnnull; ready has scale1/root`[256,464]`; all SW09 poses share0.70/root`[520,734]`; identical Smash/Strike-opening aliases return the same calibration object. The new getter has **0counted literals** under the actual game literal-ratchet scanner. These checks and content compilation passed; they do not establish anatomical or gameplay acceptance.

## New reaction-source authoring candidates

Eight replacement reaction masters were generated against the exact ready references in a separate AI-Art checkout at base`8456c98b4a14356c274d10be24a06dc1d58626ad`. Their source folder is `art/player-scale-reactions-2026-12-09`; their complete1254² RGBA canvases are exported losslessly to `common/assets-display/alternative/player-reactions/` with explicit256px siblings. The game pin remainsv31 and the pinned runtime art is unchanged.

Independent identity review finds the intended default class costumes in all four HURT and all four prone candidates. Exact projected feature points, scale/root proposals, uncertainty and exclusions are recorded in that art folder's `annotationcandidate.json`, with an external copy `reaction-annotationcandidate.json`. These are authoring previews, not replacement defaults or accepted gameplay. `reaction-candidate-calibration-preview.png` compares ready/HURT/prone at one logical-to-display factor.

HURT scale/root proposals in logical512 canvas units: Reaver1.15/root`[255.18,436.87]`; Rogue1.00/root`[249.06,451.57]`; Starseer1.12/root`[261.31,432.38]`; Herald0.93/root`[253.14,446.26]`. Prone proposals: Reaver1.22/root`[257.22,331.53]`; Rogue1.17/root`[253.14,343.37]`; Starseer1.00/root`[261.31,340.93]`; Herald0.94/root`[255.18,332.35]`. The prone roots refer to supporting body/hip-cloth ground contact; they are not standing-foot anchors.

Visual review of this source registration finds Rogue and Herald HURT close to ready, and Starseer plausible with excluded limb comparisons. Reaver HURT at1.15 still appears taller/larger overall despite its approximate crown/forearm segment agreement, so uniform scaling/proportion reconciliation remains open. Prone projection is more ambiguous and needs dedicated actual-game review. Rogue's saturated red edge residue has127pixels with alpha≥1 and none with alpha≥16/255; it is unobtrusive on a neutral composite and still needs final rendered-edge inspection. No alpha cleanup or source overwrite was performed.

Subsequent preview review rejected the Reaver HURT **1.15** proposal visually. It remains in the original measurement record as a rejected proposal, not a selected calibration. A separate **1.00** alternative uses the same source and supporting root for an authoring preview: the helmet-width, greave and shoulder comparisons are considered alongside the original projected crown/forearm measurements. Their disagreement remains an unresolved source-proportion/perspective issue. Neither proposal is accepted, and this alternative does not change the pinned game art or runtime calibration.

## Spatial head keepout annotations

The external `player-head-annotations.json` covers all **117** automatically reachable default body rasters: Reaver39, Rogue28, Starseer25 and Herald25. Each path records a manually inspected visible head crown, reference raster dimensions, source hash, candidate confidence and uncertainty. Approximate native Y budgets are +/-2px for 256px rasters and +/-4px for cropped/high sources; X is deliberately less precise and is unsuitable as a targeting landmark. Native-coordinate `{class}-head-audit-N.png` sheets support the inspection. These annotations exclude weapon, cape and effects and do not participate in uniform-scale selection.

`head.point` belongs to `head.nativeSize`, which is the inspected reference raster rather than a guarantee about the loaded asset tier. Project Y with `placed.top + head.point[1] * placed.height / head.nativeSize[1]`, or use `headYLogical` divided by the unscaled authored logical height. Applying the loaded raster's native-to-stage multiplier directly to a point from another resolution is incorrect. Legacy HURT/defeated helpers use a canonical512 canvas plus a separate registration multiplier; folding that multiplier into the logical height again would double-apply it.

The separate `reaction-head-annotations.json` describes eight unpublished replacement masters and their16 full/thumbnail export paths. Those annotations retain1254px reference coordinates and remain authoring candidates. They do not authorize source publication or replacement of the current reaction defaults.

Coverage was extended by18 inspected optional unprofiled paths: Reaver9 and three Smash phases for each other class. `player-head-annotations.json` now preserves135 source records (Reaver48, Rogue31, Starseer28, Herald28), with the18 additions also isolated in `unprofiled-head-annotations-added.json`. Their native reference rasters are256px and their Y budget is +/-2px, except the partly forearm-occluded Reaver Smash-load crown at +/-3px. The `{class}-unprofiled-head-audit-N.png` sheets show each selected crown. Current active default-plus-unprofiled coverage is134 paths because the old Reaver held Casting source remains cataloged but inactive. The128 dormant weapon attack rasters remain unreachable under `DEFAULT_COMBAT_WEAPONS` and are excluded.

## Existing pinned defeated poses: historical source-only review (superseded)

The four existing v31 defeated sources were inspected again against ready, without treating their darker styling as an anatomical defect or selecting replacement art. Native256px sources map to logical512px, then receive the existing `DEFEATED_ART.scale` once inside local placement. The outer rig combat scale remains a separate battlefield multiplier. The paired `{class}-pinned-defeated-native-grid.png` sheets and `pinned-defeated-measurements.json` retain the source evidence.

The table reports **defeated/ready projected panel length**, after that authored scale. It does not establish anatomical growth: prone perspective, different visible faces of armor, cloth slack and occluded elbows/knees prevent exact correspondence. Pixel-only intervals use endpoint radial budgets +/-2ready and +/-4prone native px; perspective/correspondence uncertainty is additional and is not bounded by those intervals. No new scale is proposed from these weak matches.

| Class | Existing scale | Helmet/hood projection | Near forearm/sleeve projection | Greave/boot projection | Source support contact estimate |
|---|---:|---|---|---|---|
| reaver | 1.27361 | 1.16 (0.44-2.33) | 1.32 (0.70-2.22) | 1.81 (0.86-3.51) | native[128, 222], +/-6px |
| rogue | 1.33257 | 1.44 (0.81-2.34) | 1.73 (1.01-2.79) | 1.76 (1.12-2.66) | native[128, 234], +/-6px |
| starseer | 1.21853 | 1.79 (1.06-2.91) | 2.02 (1.05-3.75) | 1.56 (0.66-3.23) | native[128, 235], +/-6px |
| herald | 1.11628 | 1.17 (0.57-2.08) | 1.58 (0.75-3.06) | 1.96 (1.09-3.45) | native[128, 235], +/-6px |

Every row is low-confidence correspondence; in particular the Starseer hood/sleeve contours and Rogue elbow-hidden sleeve are excluded from anatomical scale decisions. Some pixel-only intervals lie above1, which warrants visual playback attention but cannot separate source panel design, perspective and actual scale by itself. These measurements neither certify anatomical equality nor justify replacing unrelated art.

The existing canonical local logical root `[256,464]` corresponds to native `[128,232]`. The inspected support-contact estimates are under the supporting torso/hip cloth, not standing ankle points; their small Y differences from232 remain registration/ground-clearance review items. Keep this root distinct from each projected foot. Reaver has the largest estimated contact clearance (about10nativepx). No per-frame ankle pinning or prone-height fitting is appropriate.

**Superseded by actual postdraw defeat evidence:** the later `postpaint-defeated-default-source-v2/ready-defeated-fixed-canvas-390x844.png` shows gross growth and outfit/identity discontinuity for all four default prone selections at one fixed canvas density. The earlier source-only low-confidence recommendation to retain them is rejected. Fresh source corrections and actual ready-to-defeated previews are required; no asset publication or pin change is authorized.

## Reaver held Casting source selection

The implementation now selects `card-reaver-spell-release.webp` through `playerPlacementRules.heldPoseSelections.reaver.casting`, reusing an existing base-family source already present in the spell sequence. Its candidate remains scale1/root`[256,464]`; no independent scale is assigned to the same bitmap under its held alias. The prior `stances/reaver/casting.webp` candidate0.84 and its measurements remain as inactive legacy data. This is a source-selection change within v31, not a new art pin or acceptance of the old held source.

## Critical actual-screen pass after user rejection

The user rejected the current result as still growing. The previous diagonal crown/foreshortened limb samples do not adequately constrain visible helmet, armor and boot bulk, and the Guard seed cannot justify assigning one scale to every pilot raster. The new pass measures each source exposure separately and projects endpoints through the exact `final-normal` draw/canvas receipt, at unchanged physical screen density. Each critical PNG uses actual nearest-timestamp JPEG captures with one fixed crop and one common3x magnification; it overlays newly selected width/height endpoints. It does not normalize alpha or pose height.

**Superseded exploratory critical-v1 evidence follows.** The19px ready helmet line and20px boot line were interior sections rather than full-piece extents. The table preserves those earlier calculations for audit only; it must not drive current full-shell calibration or source-edit claims. The frozen reference-v2 below supersedes those numeric conclusions.

Initial exploratory evidence in external `critical-pass`:

| Actual selected source | Current scale | Fresh projected ratios relative to ready | Concrete next preview; no acceptance |
|---|---:|---|---|
| Reaver Strike opening / shared held Smash | .84 | helmet width.99, height.86; front greave width1.36, panel height1.17; front boot length1.62, height1.26; pauldron exposed face1.38 with orientation caveat | .65-.70 whole-body preview, explicitly trading helmet width down to about.77-.83ready while boot length remains1.25-1.35. No single exact uniform match; if the preview leaves that conflict, review source greave/boot/pauldron proportions rather than call a compromise fixed. |
| Reaver Counter held | .84 | helmet width1.41, height1.38; near-vertical greave width1.31, panel height1.28 | .63-.65 is supported independently by shell width/height and greave width/height feature targets.594/.610/.640/.656. Boot length asks.556 but heel/toe exposure differs; boot height disagrees and is not averaged in. |
| Reaver SW09 held | .70 | helmet width1.33, full pointed-faceplate height1.57; greave width1.27; boot length1.24 | .55-.60 preview from multiple width/boot targets.528/.552/.563. Full faceplate height is design-confounded; shortened exposed shin length is crouch/foreshortening-confounded and excluded. Every windup/contact/finish source still needs its own exposure measurement before sharing this change. |

The exact endpoints, screen lengths, source hashes, draw rectangles, feature-only scale targets and confidence are in `reaver-strike-opening-critical.json`, `reaver-counter-held-critical.json` and `reaver-sweep-held-critical.json`; each has an annotated actual-game PNG with the same stem. Feature-only targets are separate diagnostics, not a weighted average or committed scale recommendation. The opening PNG concretely identifies the conflicting region: current helmet width is near ready while the foreground boot and plated lower leg are substantially broader. The source correction regions are documented only as a fallback if the tighter uniform preview cannot reconcile the visible body.

Per-frame Strike1-6, SW09 four sources and other class families remain under critical review. Source-root/outer-fit diagnostics stay useful for separating scale from movement, but cannot turn rejected body proportions into a visual pass. Any selected alternative must preserve the intended action phases; switching to an older low-detail clip merely to hide the mismatch is not an accepted correction.

## Frozen full-piece reference-v2 and opening art preview

The shared Reaver ready reference is now frozen in external `critical-pass/ready-reference-v2.json` and its annotated PNG. The independently inspected pixel grid confirms full visible metal helmet bounds native`[120,102,142,122]`, width22/height20, excluding cape/neck; endpoint uncertainty is +/-2nativepx. New measurements must use these full contour extents, not an interior line at another height. The reference also defines the complete foreground lower-leg armor assembly (kneecap/overlapping plates to ankle cuff) at`[140,188,153,219]`, and complete foreground boot at`[144,219,167,231]`. Those smaller-raster armor/boot contours are lower confidence; component definitions are explicit so central greave panels are not substituted for entire assemblies.

The previously generated1254px opening source is an unpublished authoring candidate, SHA256`69af786c9430b335673fae318e66359b0f7cfb450d21fb7c9ac6d5ec1851235b`. It is measured as a complete logical512 canvas, with no alpha-height normalization. `art/player-proportions-critical-pass/annotationcandidate-v2.json` in the separate art worktree provides uniform preview scale **.79**, logical world root **[334,451.5725678]**, native reference root`[818.039,1106]`, and support-Y uncertainty +/-5nativepx. Grounded sole estimates are native1104rear/1107front; worldX transfers the original authored334 and is not a literal boot point. Horizontal confidence is lower (+/-12nativepx). No game default, art pin or publication is changed.

| Complete visible feature | Ready native bounds | Candidate native bounds | Candidate/ready placed extent at.79 (W/H) | Interpretation |
|---|---|---|---|---|
| metal helmet shell | [120,102,142,122] | [673,344,808,454] | .990/.887 | Width-led trial; height/face tilt differs. |
| foreground lower-leg armor assembly | [140,188,153,219] | [861,850,964,1035] | 1.278/.962 | Remaining transverse bulk; length is near ready. Contour/armor orientation remains uncertain. |
| foreground complete boot | [144,219,167,231] | [902,1030,1046,1107] | 1.010/1.035 | At this full-piece width-led trial, the boot is not supported as30%longer. |

Independent full-feature scale targets are helmet width.798, boot width.782/height.763 and lower-leg assembly height.821. They support a reviewable .79 trial without averaging the conflicting lower-leg width target.618. If actual playback still rejects the calf bulk, the concrete source region to review is the foreground lower-leg armor width (about22%narrower at fixed length would match this projection); do not shorten the full pose or treat that tentative region edit as an anatomical proof. The runtime authoring-only preview preserves the other five Strike frames and existing Smash phases, replacing only the shared opening/held/bookend bitmap. Actual preview review remains required; nothing here is acceptance.

## Four-source Reaver Strike authoring trial

These local source candidates remain unpublished and unselected. All use frozen `ready-reference-v2`; source hashes and full-component extents are in their annotation JSONs under the separate AI-Art `art/player-proportions-critical-pass` directory, with external copies in `critical-pass`.

| Source replacement | Annotation | Runtime native/logical basis | Uniform trial | Local logical root | Explicit remaining limitation |
|---|---|---|---:|---|---|
| held Offensive | annotation-held-offensive-v2.json |1254square ->512square | .97 | [256,444.689127] | shellW/H1.017/.901, boot1.042/1.089; leaned complete shin longitudinal extent remains~1.17ready, global width is not diameter. |
| Strike opening / held Smash / same-path bookends | annotationcandidate-v2.json |1254square ->512square | .79 | [334,451.572568] | shell.990/.887, boot1.010/1.035; near-vertical complete lower-leg armor width remains1.278ready. |
| Strike phase2 | annotation-strike-2-v2.json |1536x1024 master padded to1536square atY256, no resampling; logical512square |1.28 | [256,387.947917] | shell1.018/.960, boot.955/.996; complete foreleg1.165/1.149ready. This scale uses a different padded logical basis and is not directly comparable with old native768x512 scale.84. |
| Strike phase3 | annotation-strike-3-v2.json |1254square ->512square | .80 | [300,460.921850] | full shell width/height targets.804/.803 agree. Bent shin and heel-raised/turned boot extents are recorded but excluded from axis-aligned ready comparison; rear support depth changes~3.4logical. |

Roots transfer authored horizontal world registration and explicitly preserve inspected support/depth clearances. Phase3 keeps the foreground heel raised; neither both soles nor every ankle is forced to one floor coordinate. The unknown custom-path Studio preview represents the registration via explicit offsets and reports any subpixel rounding error; it cannot inject the source head annotation into the production lookup, so no HUD acceptance follows from these source trials.

The old selected held Offensive bitmap at.82 has a near-ready full shell width.969ready, while its complete foreground boot is1.212wide/1.093high under the same frozen full-piece definitions. Uniform shrinking to the boot width would undersize its shell. Its leaning shin's global box width is excluded from thickness claims. This motivates the local held source trial while leaving its remaining longitudinal calf discrepancy visible.

## Per-source Defend and SM03 evidence

`critical-pass/reaver-defend-sm03-reference-v2.json` and the matching per-pose PNGs record source contours, exact native/logical dimensions, unchanged local roots, screen-density projection and exclusions. SM03 is native768square **and logical768square**; its source-to-logical multiplier is1, not512/768. These are diagnostic source projections, not actual new gameplay.

| Selected source | Old trial in final-normal | Next source-specific trial | Reason and limits |
|---|---:|---:|---|
| pilot Defend | .79 | .62 | Full shell67x65native gives feature-only targets.657/.615; full boot79x41 gives.582/.585. Independent full shell/boot dimensions justify a reviewable .62 trial. Leaned shin width excluded. |
| SM03 takeoff | .84 | .78 | Visible full shell61x45native; rear rim partly arm-occluded. Width-led trial only; folded/rotated limbs are not a verified multi-feature match. |
| SM03 airborne | .84 | .84 retained for comparison | Full shell51x48 projects.974/1.008ready at.84. Do not shrink it merely by transferring another pilot's scale. Folded/occluded shin/turned boot cannot support a ready-axis width/height comparison. |
| SM03 impact | .84 | .76 | Full shell57x53 gives targets.772/.755, but approximate full foreground boot77x35 asks.597/.686 and the near-vertical knee-to-cuff region remains long. A .76 head-led actual trial is an explicit tradeoff, not a solved body match. |

All SM03 local roots remain `[462,656]`. Source sole projections (~651takeoff,576airborne,668impact) retain authored jump/lift and impact depth; no per-frame re-floor fitting is introduced. If the impact trial still rejects bulk, the concrete source region to review is the foreground boot length/height and knee-to-cuff longitudinal exposure while preserving the shell, pose, effects and root. A blanket family reduction is unsupported by the airborne head measurement.

## Pixel evidence selection correction

The first-rAF/nearest-CDP GAME sheets are retained and explicitly labeled boundary evidence. Some JPEGs show the next/previous raster despite a timestamp falling inside the sampled pose interval; the visible diagonal blade in a cell labeled Strike2 was a concrete example, because the pinned phase2 source has a horizontal blade. Strict interval selection can also leave actual phases UNOBSERVED and must not substitute another frame. Earlier contact-sheet impressions do not establish phase-complete anatomy acceptance.

The stronger source is `postpaint-opening-v2-proof/body-postpaint-review-index.html`: PNGs are captured synchronously from the production stage-painted event **after** draw/composition, with matching draw receipt, canvas rectangle, PNG hash and stable canvas dimensions. Their gallery applies one shared display multiplier rather than fitting each body. Initial ready is separately labeled as an already drawn canvas. This actual pixel evidence confirms all6Strike raster identities and shows that opening-only art does not fix bulk changes in remaining sources; source/phase-specific trials are required. Full-viewport CDP/HUD evidence stays separate. No artwork or anatomical acceptance is claimed.


## Reaver prone replacement: fresh full-component trial

Actual default defeat evidence now supersedes the earlier weak projected-segment source assessment. The replacement master `art/player-scale-reactions-2026-12-09/reaver-defeated-candidate.png` was re-viewed on neutral and native pixel grids, SHA256`36a1486a7317b3ffe31768b4f83b5705e7846c2ee58282d93250a9fd39b0cda4`, native1254square/logical512square. Its red mantle, steel helmet/plate and greatsword preserve the ready identity more directly; this is an unpublished candidate, not an accepted source.

The fresh annotation `annotation-reaver-defeated-v2.json` proposes a **head-led actual preview at uniform1.10**, superseding the historical diagonal-derived1.22. The frozen full-shell bounds are `[260,617,352,710]` (92x93native), projected41.32x41.77logical versus ready44x40: ratios.939/1.044. Separate width/height scale targets1.171/1.053 differ with prone rotation; neither posed height nor body bounds choose scale. The full near boot includes cuff/heel/sole/toe at `[879,754,998,806]` (119x52native), projected53.45x23.35logical: ratios1.162/.973. Its width/height targets.947/1.130 conflict with the head and with each other, and are not averaged into a purported match. The complete knee-to-cuff armor assembly is horizontal and partly cape/other-leg-occluded; its global W/H cannot be compared to the standing assembly. An approximate same-component longitudinal exposure of158native projects71logical versus ready62 (about1.15), with lower correspondence confidence. Boot length and calf exposure therefore remain concrete source-proportion review items if visible in actual preview.

The local world root is native`[630,812]`, logical`[257.224880,331.534290]`, under the prone pelvis/torso cloth support, with +/-20nativeX and +/-10nativeY uncertainty. The inspected cloth contact band spans aboutY808-821; boot sole nearY804 and rear arm contact nearY780 are projected depth differences, not reasons to re-floor individual body parts. The root is not a standing ankle, lowest alpha pixel or sword tip. Source head crown is `[306,617]` in the1254square reference, +/-4nativepx. `critical-pass/reaver-prone-v2-full-components.png` shows the full-component polygons and support reference; it is an annotated source crop, not gameplay proof.

The next evidence must be true defeated-group postdraw pixels alongside ready at unchanged canvas density, with receipt-confirmed scale/root and outer rig applied once. The1.10 trial is unaccepted and does not select a new game default, publish art or advance the pin.


## Fresh SW09 full-component and actual four-take review

The four actual current.56Sweep takes in `finite-reaver-sweep-v1` (source`b60f54eafd`) confirm a remaining windup/contact boot/body-density pop. Initial/returned held pixels, source draw573.44square, root[384,480] and physical canvas are constant. This is not a battlefield fit defect. The external `INDEPENDENT-SWEEP-REVIEW.md` and actual full-component overlays record each phase and uncertainty. Sweep is not accepted as-is.

Fresh `critical-pass/sw09-full-components-reference-v2.json` uses the frozen22x20native full Ready shell and23x12 full boot, not the superseded19px interior line. Held.56 gives helmet width.98Ready/boot.974-1.05. At the same.56, windup/contact complete boots are about1.33Ready wide and visibly larger than held; full helmet and visible forearm exposures also differ.

Proposed diagnostic values are held.56, windup.48, contact.48 and finish.56, keeping root[520,734] unchanged. The action values were derived independently from full helmet contours and forearm shaft/hinge-cuff qualifiers. At.48, windup helmet.916/.936Ready and boot1.137/1.04; contact helmet.949/.972 and boot1.127/1.16. Heads become5-8% smaller and boot residuals remain explicit; these are unaccepted preview tradeoffs, not an anatomical score or game-data edit. Knee contours hidden by baked gold FX are excluded. Finish remains a deep crouch with rolled foot/pitched helmet axes; no posed-height or per-ankle normalization is allowed. Actual replay after any two-path trial is required, and a remaining head/boot conflict must be corrected in source proportions rather than averaged away.

## Additional actual Smash and recorded-video checks

Starseer four actual normal/slow takes and Reaver V4-greatsword two normal takes (source b60f54eafd) have independent fullheight, fixed-density body reviews in their evidence roots finite-starseer-smash-v1 and finite-reaver-v4-weapon-v1. No new gross uniform body-growth P1 was confirmed; local cuff/greave breadth and occluded limb correspondence remain qualified, not accepted. Reaver new V4 slow pixels are not in its two-take batch. All40 recorded-video phase interiors from these two batches match expected actual postpaint phases with PTS inside the intervals, preserving original videos and packet-copy indexing. The prior .56 Sweep four videos were also decoded:24/24 phase identities match, which reinforces its documented windup/contact anatomy FAIL rather than accepting it. Delivery checks do not establish anatomy or weapon approval.

## Actual Evade source-density failure retained

The two actual finite-evade-success-v1 captures (source b60f54eafd) confirm the old .84 Evade1/2 boot/knee growth, not a nine-phase counter return. Independent actual same-density overlays show fullboot46x24Ready versus59.64x37.80Evade1 and63.84x38.64Evade2 at identical worldroot[384,480]. The corrected V4rise6 recovery is visibly smaller before oldheldEvade1 enlarges again. All20 postpaintPNG hashes verify. Existing source measurements using frozenReady-reference-v2 independently predict the same1.30/1.58 and1.39/1.61boot ratios; this is an anatomical continuity FAIL at.84, despite valid placement and genuine avoidance routing.

The proposed .67 per-path diagnostic is still unaccepted: helmets become.93/.87 and.88/.82Ready while bootheights remain1.26/1.28. No uniform convergence is claimed and no height/ankle normalization is permitted. Actual .67 trial or coherent source correction remains required. External INDEPENDENT-EVADE-REVIEW.md and independent-actual-evade-boot-pop.png preserve the finding.
