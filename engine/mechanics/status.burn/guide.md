# Burn (`status.burn`)
Burn takes HP from its holder at the start of each turn, past Block, and burns out by the shared decay each turn.
- Rules: At the start of its turn: 5% chance per stack that it explodes, hurting its allies for its stacks and clearing Burn, then lose Burn by the shared decay amount, then its Ward loses 1 under the newer reaction rules, then lose HP equal to its Burn stacks, past Block. When an attack hits it: attack damage taken +5% for each stack.
- Values: Ward lost each turn 1; Damage taken per stack 0.05; Explode chance per stack 5
- Edit `games/ashenspire/content/features/damageOverTime/burn.json` (or Score Studio, Game content, Mechanics). This folder is generated.
