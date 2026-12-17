# Bleed (`status.bleed`)
Bleed builds up on its holder without fading and bursts at a threshold for a share of its maximum HP and some Poise damage.
- Rules: When it gains this: its build-up rises by what it gains and never fades; at 7 it bursts and drops back to zero, losing any overflow. When its build-up bursts: it loses 15% of its maximum HP, rounded down, at least 8 and at most 35, past Block, then if it is an enemy, it takes 3 Poise damage, then if it is an enemy of a kind that resists, it gains Clotted.
- Values: Burst at 7; Burst share of max HP 15; Least burst damage 8; Most burst damage 35; Burst Poise damage 3
- Edit `games/ashenspire/content/features/buildup/bleed.json` (or Score Studio, Game content, Mechanics). This folder is generated.
