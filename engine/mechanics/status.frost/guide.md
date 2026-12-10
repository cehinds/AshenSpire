# Frost (`status.frost`)
Frost builds up on its holder without fading and bursts at a threshold for a share of its maximum HP, leaving it Weak and Frost-Exposed.
- Rules: When it gains this: its build-up rises by what it gains and never fades; at 10 it bursts and drops back to zero, losing any overflow. When its build-up bursts: it loses 8% of its maximum HP, rounded down, at least 4 and at most 20, past Block, then it gains 1 Weak, then it gains 1 Frost-Exposed, then if it is an enemy of a kind that resists, it gains Weathered.
- Values: Burst at 10; Burst share of max HP 8; Least burst damage 4; Most burst damage 20; Weak left by a burst 1; Frost-Exposed left by a burst 1
- Edit `games/ashenspire/content/features/buildup/frost.json` (or Score Studio, Game content, Mechanics). This folder is generated.
