// Test-only hooks, appended to the Studio module that boots the page, so the test reads its state.
// The seed values come from the comparison fixture JSON, set on the page before it loads.
globalThis.__comparisonQa = {
    capture: () => JSON.parse(SnapshotState()),
    measure: id =>
    {
        const card = state.cards.find(row => row.id === id);
        const face = WithRebalancePreviewRegistry(
            () => CardDefToFace(Clone(card), state.scoring),
        );
        const raw = ScoreCard(face, state.scoring).raw;
        const combatPower = CombatPower(raw, card.rarity, state.scoring);
        return {
            damage: face.dmg,
            cp: combatPower,
            rank: RankOf(combatPower, state.scoring),
        };
    },
    seed: id =>
    {
        const seed = globalThis.__comparisonSeed;
        state.baselineRanks[id] = seed.baselineRank;
        state.scoring.overrides ||= {};
        state.scoring.overrides[id] = {
            rank: seed.overrideRank,
            rarity: seed.rarity,
        };
    },
};
