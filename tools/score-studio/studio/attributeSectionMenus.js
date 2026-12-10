// The ⋮ menu of each Attributes section: the items come from attributeSectionUi.json (`menus`),
// each item one builder below. The page's own actions arrive through `context`.
import config from './attributeSectionUi.json' with { type: 'json' };

const WORDS = config.words;

/**
 * The entries of section `id`'s menu. kit: entry(word, onPick, options), text(word), toast(word),
 * copyJson, exportJson, readout() and name; context: the page's actions (see
 * CreateSectionHandlers).
 */
export function SectionMenuEntries({
    id,
    context,
    kit,
})
{
    const single = (word, onPick, options) => [kit.entry(word, onPick, options)];
    const builders = {
        [WORDS.addAttribute]: () => single(WORDS.addAttribute, context.addAttribute),
        [WORDS.migrate]: () => single(WORDS.migrate, context.migrate),
        [WORDS.collapseRows]: () => single(WORDS.collapseRows, context.collapseRows),
        [WORDS.addStat]: () => single(WORDS.addStat, context.addStat),
        [WORDS.addRule]: () => single(WORDS.addRule, context.addRule),
        [WORDS.presets]: () => presetEntries(context, kit),
        [WORDS.enableAll]: () => single(WORDS.enableAll, () => context.setAllEnabled(id, true)),
        [WORDS.disableAll]: () => single(WORDS.disableAll, () => context.setAllEnabled(id, false)),
        [WORDS.showDisabled]: () => single(WORDS.showDisabled, context.toggleShowDisabled, {
            hint: context.showsDisabled()
                ? config.checkedHint
                : undefined,
        }),
        [WORDS.expandAll]: () => single(WORDS.expandAll, () => context.setExpanded(id, true)),
        [WORDS.collapseAll]: () => single(WORDS.collapseAll, () => context.setExpanded(id, false)),
        [WORDS.reset]: () => single(WORDS.reset, kit.reset),
        [WORDS.copyJson]: () => single(WORDS.copyJson, kit.copyJson),
        [WORDS.exportSectionJson]: () => single(WORDS.exportSectionJson, kit.exportJson),
        [WORDS.resetInputs]: () => single(WORDS.resetInputs, context.resetInputs),
        [WORDS.copyReadout]: () => single(WORDS.copyReadout, kit.copyReadout),
        [WORDS.copyInputsJson]: () => single(WORDS.copyInputsJson, kit.copyInputsJson),
    };
    return config.menus[id].flatMap(item => builders[item]());
}

function presetEntries(context, kit)
{
    const addRule = kit.text(WORDS.addPreset);
    return context.presets().map(preset => (
        {
            label: addRule + config.presetJoin + preset.label,
            onPick: preset.add,
        }
    ));
}
