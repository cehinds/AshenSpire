// Title — the premise of Ashen Spire, built on top of the game's own title music.
//
// In-game variant: title #0 (D, 'calm' minor pentatonic, 2600 ms a note,
// triangle, lift 3) → 23.08 BPM (one beat = one in-game note), D root.
// 8 bars of 4 = 32 beats ≈ 83 s.
//
// Lore it carries (docs/LORE.md, premise and §1–§4): "You are a Forsaken."
// "The flames are cold. The cities are ash." A Forsaken is "a name nobody
// promised to the fire"; the Blight is "a name the fire has not quite finished
// reading". So: the kingdom remembered and put out, the pulse of the world
// going on regardless, the climber setting out alone, the dead answering.
//
// The floor (inGameBeat): the current build's title bed note for note — the
// triangle walk, its fifth, the game drone — plus the strong cello bass on D
// every fourth step. Everything below sits on top of it, in D calm.
//   beat 1      GOLDBOUGH — snuffed(), cello, in the key's own major (F, the
//               relative major): F4–A4–C5–D5–C5–E5, pinched out before the F5.
//   beats 7–14  no lead: the kingdom went out; the game's walk goes on.
//   beat 14     FORSAKEN — cello, alone above the walk: D4–A4–C5–A4.
//   beat 21     NAMES — the choir answers quietly, unfinished: A4–G4–F4–E4, and
//               the D never comes (the reading not finished).
//   beats 29–32 the floor alone into the loop.
// Added layers: cello lead, choir (the one extra layer). EMBER is no longer
// quoted here (the organ it lived in is gone).
// Original material.
import track from './title.json' with { type: 'json' };
import { Arrange } from './_motifs.mjs';

export const context = track.context;
export default Arrange(track);
