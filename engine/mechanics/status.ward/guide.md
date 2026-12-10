# Ward (`status.ward`)
Ward is a health buffer over HP. Hits meet Block first, then Ward soaks the rest 1:1 before Poise and HP.
- Rules: When it gains this: each new stack adds points to the Ward pool. When it takes damage: Ward health soaks the rest 1:1. At the start of its turn: lose 1 Ward.
- Values: Ward HP per stack 5; Stacks lost each turn 1
- Edit `games/ashenspire/content/features/defense/ward.json` (or Score Studio, Game content, Mechanics). This folder is generated.
