// Victory — a flame relit, built on top of the game's own victory music.
//
// In-game variant: victory #2 (B, 'calm' minor pentatonic, 1300 ms a note,
// sine, lift 2) → 46.15 BPM (one beat = one in-game note), B root.
// 7 bars of 4 = 28 beats ≈ 36 s.
//
// Lore it carries (docs/LORE.md §4): "Relighting a hearth *finishes the
// reading*: the cinders you feed it are names the fire completes, and the
// things that carried them stop." Whether that is mercy or the old crime again
// the game will not say (Restore: "The marked burn on, finished one by one").
//
// So this is the one place where NAMES is sung COMPLETE, and the one place
// GOLDBOUGH is allowed its octave — the kingdom's warmth, bought with names.
// Then the uneasy close. Solemn, not a fanfare.
//
// The floor (inGameBeat): the current build's victory bed note for note — the
// sine walk and its fifth, and the cello bass on B every fourth step (this bed
// has no game drone). Everything below sits on top of it, in B calm.
//   beat 1      NAMES — complete, choir in octaves: F#4–E4–D4–C#4–B3, the B
//               landing at beat 9 and held (the reading finished).
//   beat 9      GOLDBOUGH — cello, in the key's own major (D, the relative
//               major): D4–F#4–A4–B4–A4–C#5, and this once it reaches the
//               octave, D5, held (beats 18–23), over a brief D major "ah" in
//               the choir (all three notes in the floor's scale).
//   beat 23.5   the uneasy close: the cello lets the D fall to B4 — the warmth
//               was only ever B minor's relative — and fades into the loop.
// Added layers: cello lead, choir (the one extra layer). The earlier bell is gone.
// Original material.
import track from './victory.json' with { type: 'json' };
import { Arrange } from './_motifs.mjs';

export const context = track.context;
export default Arrange(track);
