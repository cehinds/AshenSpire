# Poise (`feature.poise`)

Poise is a bar that soaks part of each hit. Hits drain it; at 0 it breaks and the holder is Staggered or Broken.

## Rules
- When it takes damage: Poise softens the hit in a guarding stance, then the weapon's Poise damage drains Poise.
- When its Poise breaks: it gains 2 Staggered.

## Values
- Break status stacks: 2
- Player weapon Poise damage: 2
- Enemy weapon Poise damage: 1
- Smash Poise multiplier: 1.25
- Smash on a guard multiplier: 2

Edit `content/source/features/defense/poise.json` (or Score Studio, Game content, Mechanics). This folder is generated.
