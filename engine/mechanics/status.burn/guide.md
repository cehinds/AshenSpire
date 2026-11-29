# Burn (`status.burn`)
Burn takes HP from its holder at the start of each turn, past Block, and burns out one stack a turn.
- Rules: At the start of its turn: 5% chance for each stack to explode, hurting its allies for its stacks and clearing Burn, then lose 1 Burn, then its Ward loses 1 under the newer reaction rules, then lose HP equal to its Burn stacks, past Block. When an attack hits it: attack damage taken +5% for each stack.
- Values: Stacks lost each turn 1; Ward lost each turn 1; Damage taken per stack 0.05; Explode chance per stack 5
- Edit `content/source/features/damageOverTime/burn.json` (or Score Studio, Game content, Mechanics). This folder is generated.
