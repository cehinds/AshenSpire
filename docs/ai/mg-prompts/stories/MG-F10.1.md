# MG-F10.1 Agent-built Block Drop

Read `docs/ai/mg-prompts/_COMMON.md` first, then do this prompt.
Story acceptance (from the epic):

- AC1 Starting from `npm run new-game blockdrop`, the agent uses only `engine-command` / Studio commands. The transcript is saved as `tests/replays/blockdrop/build-script.json`.
- AC2 Features: the 7 tetrominoes with rotation data with wall kicks, gravity per level, soft and hard drop, lock delay, line clear (1–4), score, level, next preview, hold, game over, restart.
- AC3 All numbers (gravity curve, lock delay, scores, sizes, colors) live in JSON settings.
- AC4 Replaying the build script on a clean template reproduces the build hash; the play replay is green.
- AC5 Playable on keyboard and touch through the input map.

Model: **Sonnet or Opus** as the agent (the point is to prove an agent can do it). Sessions: 5–8. Switch: none.

### Goal

Starting from `npm run new-game blockdrop`, an agent builds Block Drop using only `engine-command` and Studio commands.
No human help.

### Spec for the agent (`docs/games/blockdrop-spec.md`; write this file first, then give it to the agent)

- Board 10×20 visible + 2 hidden rows. Pieces I, O, T, S, Z, J, L as cell-offset data with 4 rotations each.
- Rotation: basic wall kicks (try offsets `[0,0]`, `[-1,0]`, `[1,0]`, `[0,-1]` in that order; list in settings).
- Randomizer: 7-bag using `state.rng`.
- Gravity: ticks per row from a level table in settings. Soft drop: ticks per row from settings. Hard drop: instant.
- Lock delay in ticks from settings; resets on a successful move or rotate, up to a max reset count from settings.
- Line clear 1–4: score table in settings × (level + 1). Level up every N lines (settings).
- Next preview (1 piece), hold (once per piece).
- Game over when a new piece collides at spawn.
- Restart from the game-over screen.
- Keyboard: arrows, Z/X rotate, Space hard drop, C hold. Touch: tap rotate, swipe move, swipe down hard drop.

### Architecture the agent should land on (for reviewers, not given to the agent)

```
modules: grid, score, turns(no), time(tick), blockdrop-pieces (game module, data only)
globals: grid, active { piece, rotation, x, y, lockTicks, resets }, bag, hold, next, level, lines
tick handler: gravity counter → try move down → if blocked, count lock delay → lock → clear rows → spawn
```

Spawn, in core ops plus grid queries:

```
on "blockdrop.spawn":
    if bag is empty → refill bag with 7 piece ids, shuffle with random op
    set active.piece = pop(bag)
    set active.x = settings.spawnX, active.y = settings.spawnY, active.rotation = 0
    if grid.collides(active) → scene.go "lost"
```

### Steps

1. Write the spec file. Commit.
2. Start a fresh agent session with only: `_COMMON.md`, the `engine-command` skill, and the spec.
   Prompt: "Build Block Drop to this spec in games/blockdrop using only engine commands. Save every command you run
   to tests/replays/blockdrop/build-script.json."
3. When the agent hits a missing generic capability, it writes it in `NOW.md`. A separate slice adds the
   capability as a generic story (never Block Drop-only). Then the agent continues.
4. CI job: replay `build-script.json` on a clean template → the build hash matches; replay `play-*.json` → green.
5. Write the retrospective `docs/games/blockdrop-retro.md`: missing commands and how each was added.

### Acceptance

```
npm run game -- replay tests/replays/blockdrop/build-script.json
npm run game -- replay tests/replays/blockdrop/play-1.json
```
