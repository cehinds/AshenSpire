# Insanity (`status.insanity`)
Insanity builds up on its holder without fading and bursts at a threshold for a share of its maximum HP, Poise damage and a sure Stagger.
- Rules: When it gains this: its build-up rises by what it gains and never fades; at 14 it bursts and drops back to zero, losing any overflow. When its build-up bursts: it loses 18% of its maximum HP, rounded down, at least 10 and at most 40, past Block, then if it is an enemy, it takes 8 Poise damage, then if it is an enemy, it is Staggered, then it gains 1 Unraveled, then if it is an enemy of a kind that resists, it gains Resolute.
- Values: Burst at 14; Burst share of max HP 18; Least burst damage 10; Most burst damage 40; Burst Poise damage 8; Unraveled left by a burst 1
- Edit `games/ashenspire/content/features/buildup/insanity.json` (or Score Studio, Game content, Mechanics). This folder is generated.
