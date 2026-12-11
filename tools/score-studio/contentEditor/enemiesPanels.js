// Panel builders for the Game Rules Enemies editor: art/identity hero, stats & CR,
// Act/map-node placement, drop rates, enemy cards & AI weights, and combat features.
import { FillTemplate } from '../../../src/model/textTemplate.js';
import { UploadCharacterArt } from '../studio/workspace/character/characterArtUpload.js';
import { ActiveCatalog } from '../../../src/model/activeCatalog.js';
import { Button, CreateElement, El } from './dom.js';
import {
    AddEnemyEncounter,
    BossLocationFor,
    ComputeEnemySheetCR,
    EnemyArtCandidates,
    EnemyAttributeList,
    EnemyCardSummary,
    EnemyTierId,
    EnsureEnemyDrops,
    FindEnemyEncounters,
    GroupedDeck,
    MoveEncounterToAct,
    ReconcileReserveFromPhases,
    RemoveEnemyFromEncounter,
    SetDeckCardCopies,
    SetEnemyCrOverride,
    SetEnemyTier,
    SetHpOverride,
    SyncReserveAndPhases,
} from './enemiesModel.js';
import ENEMIES_CFG from './enemiesSection.json' with { type: 'json' };
import {
    IsFieldHidden,
    OffFeatureKinds,
    WithoutOffFeature,
} from '../studio/features/offFeatureFilter.js';

const {
    defaults: DEFAULTS,
    dom: DOM,
    flags: FLAGS,
    keys: KEYS,
    meta: META,
    numbers: NUMS,
    strings: STR,
} = ENEMIES_CFG;
const TAGS = DOM.tags;
const ATTRS = DOM.attributes;
const INPUT_TYPES = DOM.inputTypes;
const EVENTS = DOM.events;
const WHITESPACE_RE = new RegExp(STR.whitespacePattern);
const UNDERSCORE_RE = new RegExp(STR.underscorePattern, STR.regexGlobal);

function ensureObject(target, key)
{
    const current = target[key];
    if (!current || typeof current !== KEYS.objectType || Array.isArray(current))
    {
        target[key] = {};
    }
    return target[key];
}

function ensureArray(target, key)
{
    if (!Array.isArray(target[key]))
    {
        target[key] = [];
    }
    return target[key];
}

function initialsOf(name)
{
    return String(name || STR.question)
        .split(WHITESPACE_RE)
        .filter(Boolean)
        .slice(NUMS.zero, NUMS.initialsCount)
        .map((part) => part[NUMS.zero].toUpperCase())
        .join(STR.empty) || STR.question;
}

function sectionCard(title, meta, children, classes, open = FLAGS.yes)
{
    const head = El(TAGS.summary, { className: classes.cardHead }, [
        El(TAGS.span, { className: classes.cardTitle, text: title }),
        El(TAGS.span, { className: classes.cardMeta, text: meta || STR.empty }),
    ]);
    const body = El(TAGS.div, { className: classes.cardBody }, children);
    const details = El(TAGS.details, { className: classes.card }, [head, body]);
    details.open = open;
    return details;
}

function fieldBox(label, control, classes, { full = FLAGS.no, hint = STR.empty } = {})
{
    const parts = [
        El(TAGS.span, { className: classes.fieldLabel, text: label }),
        control,
    ];
    if (hint)
    {
        parts.push(El(TAGS.span, { className: classes.hint, text: hint }));
    }
    return El(TAGS.label, { className: full ? classes.fieldFull : classes.field }, parts);
}

function textControl(value, onCommit, { placeholder = STR.empty, listId = STR.empty } = {})
{
    const attributes = { [ATTRS.type]: INPUT_TYPES.text };
    if (placeholder)
    {
        attributes[ATTRS.placeholder] = placeholder;
    }
    if (listId)
    {
        attributes[ATTRS.list] = listId;
    }
    const input = CreateElement(TAGS.input, {
        className: DOM.controlClass,
        attributes,
        on: {
            [EVENTS.change]: () => onCommit(input.value),
        },
    });
    input.value = value ?? STR.empty;
    return input;
}

function numberControl(
    value,
    onCommit,
    {
        min = null,
        max = null,
        step = null,
        placeholder = STR.empty,
    } = {},
)
{
    const attributes = { [ATTRS.type]: INPUT_TYPES.number };
    if (min !== null)
    {
        attributes[ATTRS.min] = String(min);
    }
    if (max !== null)
    {
        attributes[ATTRS.max] = String(max);
    }
    if (step !== null)
    {
        attributes[ATTRS.step] = String(step);
    }
    if (placeholder)
    {
        attributes[ATTRS.placeholder] = placeholder;
    }
    const input = CreateElement(TAGS.input, {
        className: DOM.controlClass,
        attributes,
        on: {
            [EVENTS.change]: () => onCommit(input.value),
        },
    });
    input.value = value === undefined || value === null
        ? STR.empty
        : String(value);
    return input;
}

function selectControl(options, current, onCommit)
{
    const normalized = options.map((opt) => (typeof opt === KEYS.stringType
        ? { value: opt, label: opt || STR.dash }
        : opt));
    const hasCurrent = current !== undefined && current !== null
        && normalized.some((opt) => String(opt.value) === String(current));
    if (current && !hasCurrent)
    {
        normalized.push({ value: String(current), label: String(current) });
    }
    const nodes = normalized.map((opt) =>
    {
        const option = CreateElement(TAGS.option, {
            text: opt.label,
            attributes: { [ATTRS.value]: String(opt.value) },
        });
        option.selected = String(opt.value) === String(current ?? STR.empty);
        return option;
    });
    const select = CreateElement(TAGS.select, {
        className: DOM.controlClass,
        on: {
            [EVENTS.change]: () => onCommit(select.value),
        },
    }, nodes);
    return select;
}

function attachArtImage(frame, sheet, config, classes)
{
    const fallback = El(TAGS.span, { className: classes.artFallback, text: initialsOf(sheet.name) });
    const candidates = EnemyArtCandidates(sheet, config);
    frame.append(fallback);
    if (candidates.length === NUMS.zero)
    {
        return;
    }
    let index = NUMS.zero;
    const img = CreateElement(TAGS.img, {
        className: classes.artImg,
        attributes: {
            [ATTRS.alt]: sheet.name || sheet.id || STR.empty,
            [ATTRS.src]: candidates[NUMS.zero],
        },
    });
    img.hidden = FLAGS.yes;
    img.addEventListener(EVENTS.load, () =>
    {
        img.hidden = FLAGS.no;
        fallback.hidden = FLAGS.yes;
    });
    img.addEventListener(EVENTS.error, () =>
    {
        index += NUMS.one;
        if (index < candidates.length)
        {
            img.src = candidates[index];
            return;
        }
        img.hidden = FLAGS.yes;
        fallback.hidden = FLAGS.no;
    });
    frame.append(img);
}

function buildArtColumn(ctx)
{
    const { sheet, config, classes, text, onSheetChange, setStatus } = ctx;
    const frame = El(TAGS.div, { className: classes.artFrame });
    attachArtImage(frame, sheet, config, classes);
    const fileInput = CreateElement(TAGS.input, {
        attributes: {
            [ATTRS.type]: INPUT_TYPES.file,
            [ATTRS.accept]: DOM.acceptImage,
            [ATTRS.hidden]: STR.empty,
        },
        on: {
            [EVENTS.change]: async () =>
            {
                const file = fileInput.files?.[NUMS.zero];
                fileInput.value = STR.empty;
                if (!file)
                {
                    return;
                }
                try
                {
                    const dataUrl = await new Promise((resolve, reject) =>
                    {
                        const reader = new FileReader();
                        reader.onload = () => resolve(String(reader.result || STR.empty));
                        reader.onerror = () => reject(reader.error || new Error(STR.readFailed));
                        reader.readAsDataURL(file);
                    });
                    const uploaded = await UploadCharacterArt({
                        characterId: sheet.id,
                        slot: DEFAULTS.artSlot,
                        fileName: file.name,
                        dataUrl,
                    });
                    const behaviour = ensureObject(sheet, KEYS.behaviour);
                    const presentation = ensureObject(behaviour, KEYS.presentation);
                    const uploadedArt = uploaded.uploaded
                        ? uploaded.file
                        : uploaded.dataUrl;
                    presentation.art = uploadedArt || presentation.art;
                    onSheetChange(FLAGS.yes);
                    setStatus?.(FillTemplate(text.uploadArtDone, { name: sheet.name || sheet.id }));
                }
                catch (error)
                {
                    setStatus?.(
                        FillTemplate(text.uploadArtFailed, { error: error.message }),
                        FLAGS.yes,
                    );
                }
            },
        },
    });
    const uploadBtn = Button(text.uploadArt, classes.btnSmall, () => fileInput.click());
    const actions = El(TAGS.div, { className: classes.artActions }, [uploadBtn, fileInput]);
    return El(TAGS.div, { className: classes.artCol }, [frame, actions]);
}

function buildTierControl(ctx)
{
    const { sheet, config, classes, onSheetChange } = ctx;
    const currentTier = EnemyTierId(sheet, config);
    const buttons = config.tiers.map((tier) =>
    {
        const btn = Button(tier.label, classes.tierBtn, () =>
        {
            SetEnemyTier(sheet, tier.id, config);
            onSheetChange(FLAGS.yes);
        });
        btn.classList.toggle(classes.filterActive, tier.id === currentTier);
        btn.setAttribute(ATTRS.ariaPressed, String(tier.id === currentTier));
        return btn;
    });
    return El(TAGS.div, { className: classes.tierSeg }, buttons);
}

// The Poise numbers are not drawn while the project has Poise off; the saved value stays.
function poiseShown()
{
    const owner = ENEMIES_CFG.poiseFieldOwner;

    return !IsFieldHidden(owner.section, owner.path);
}

// The effects a weakness can name: those of switched-off features drop out, a saved one stays.
function weaknessEffectOptions(config, savedEffect)
{
    const shown = WithoutOffFeature(
        config.weaknessEffects,
        OffFeatureKinds.weaknessEffects,
        (effect) => effect,
    );

    return !savedEffect || shown.includes(savedEffect)
        ? shown
        : [...shown, savedEffect];
}

/** Builds the top Identity & Art hero block with portrait, stat pills, role toggle and art controls. */
export function BuildIdentityHero(ctx)
{
    const { sheet, config, classes, text, cr, encounters, onSheetChange } = ctx;
    const tierId = EnemyTierId(sheet, config);
    const tierLabel = config.tiers.find((item) => item.id === tierId)?.label || tierId;
    const actLabels = [...new Set(encounters.map((item) => item.act.shortLabel))];
    const pills = El(TAGS.div, { className: classes.pills }, [
        El(TAGS.span, { className: classes.pillTier, text: tierLabel }),
        El(TAGS.span, { className: classes.pill, text: FillTemplate(text.hpPill, { value: cr.effectiveHp }) }),
        ...(poiseShown()
            ? [El(TAGS.span, { className: classes.pill, text: FillTemplate(text.poisePill, { value: sheet.stats?.poiseMax ?? NUMS.zero }) })]
            : []),
        El(TAGS.span, { className: classes.pillCr, text: FillTemplate(text.crPill, { cr: cr.cr, band: cr.band }) }),
        El(TAGS.span, { className: classes.pill, text: FillTemplate(text.deckPill, { count: (sheet.deck || []).length }) }),
        ...(actLabels.length
            ? [El(TAGS.span, { className: classes.pill, text: actLabels.join(STR.commaSpace) })]
            : []),
    ]);

    const presentation = ensureObject(ensureObject(sheet, KEYS.behaviour), KEYS.presentation);
    const nameInput = textControl(sheet.name, (val) =>
    {
        const clean = val.trim().replace(UNDERSCORE_RE, STR.space);
        if (clean)
        {
            sheet.name = clean;
            onSheetChange(FLAGS.no);
        }
    });
    const artInput = textControl(presentation.art || sheet.id, (val) =>
    {
        presentation.art = val.trim() || sheet.id;
        onSheetChange(FLAGS.yes);
    });
    const sizeSelect = selectControl(config.sizes, presentation.size || DEFAULTS.size, (val) =>
    {
        presentation.size = val;
        onSheetChange(FLAGS.no);
    });
    const facingSelect = selectControl(
        config.facings,
        presentation.artFaces || DEFAULTS.facing,
        (val) =>
        {
            presentation.artFaces = val;
            onSheetChange(FLAGS.no);
        },
    );

    const fieldsGrid = El(TAGS.div, { className: classes.grid }, [
        fieldBox(text.name, nameInput, classes),
        fieldBox(text.roleTier, buildTierControl(ctx), classes),
        fieldBox(text.artKey, artInput, classes),
        fieldBox(text.size, sizeSelect, classes),
        fieldBox(text.facing, facingSelect, classes),
    ]);

    const mainCol = El(TAGS.div, { className: classes.heroMain }, [pills, fieldsGrid]);
    return El(TAGS.div, { className: classes.hero }, [buildArtColumn(ctx), mainCol]);
}

function buildAttributeSteppers(ctx)
{
    const { sheet, config, classes, text, onSheetChange } = ctx;
    const stats = ensureObject(sheet, KEYS.stats);
    const attrMetaList = EnemyAttributeList(config);
    const cells = attrMetaList.map((attr) =>
    {
        const current = Number(stats.attributes?.[attr.id]);
        const shown = Number.isFinite(current)
            ? current
            : STR.empty;
        const commit = (raw) =>
        {
            const attrs = ensureObject(stats, KEYS.attributes);
            if (raw === STR.empty || raw === null || raw === undefined)
            {
                delete attrs[attr.id];
                if (Object.keys(attrs).length === NUMS.zero)
                {
                    delete stats.attributes;
                }
            }
            else
            {
                attrs[attr.id] = Math.max(NUMS.zero, Math.round(Number(raw) || NUMS.zero));
            }
            onSheetChange(FLAGS.yes);
        };
        const input = numberControl(shown, commit, {
            min: NUMS.zero,
            max: NUMS.thirty,
            placeholder: STR.placeholderAuto,
        });
        const dec = Button(STR.minus, classes.btnSmall, () => commit(
            Math.max(NUMS.zero, (Number(shown) || NUMS.zero) - NUMS.one),
        ));
        const inc = Button(STR.plus, classes.btnSmall, () => commit(
            (Number(shown) || NUMS.zero) + NUMS.one,
        ));
        return El(TAGS.div, { className: classes.attrCell, title: attr.sense || attr.label }, [
            El(TAGS.span, { className: classes.fieldLabel, text: attr.label }),
            El(TAGS.div, { className: classes.stepper }, [dec, input, inc]),
        ]);
    });
    return El(TAGS.div, { className: classes.field }, [
        El(TAGS.span, { className: classes.fieldLabel, text: text.attributes }),
        El(TAGS.div, { className: classes.attrGrid }, cells),
    ]);
}

function buildAttributeOrder(ctx)
{
    const { sheet, config, classes, text, onSheetChange } = ctx;
    const stats = ensureObject(sheet, KEYS.stats);
    const order = ensureArray(stats, KEYS.attributePriority);
    const attrIds = EnemyAttributeList(config).map((item) => item.id);
    const chips = order.map((attrId, index) =>
    {
        const chipParts = [
            El(TAGS.span, {
                text: FillTemplate(META.attrOrderItem, {
                    index: index + NUMS.one,
                    id: attrId,
                }),
            }),
        ];
        if (index > NUMS.zero)
        {
            chipParts.push(Button(text.moveUp, STR.empty, () =>
            {
                const [moved] = order.splice(index, NUMS.one);
                order.splice(index - NUMS.one, NUMS.zero, moved);
                onSheetChange(FLAGS.yes);
            }));
        }
        if (index < order.length - NUMS.one)
        {
            chipParts.push(Button(text.moveDown, STR.empty, () =>
            {
                const [moved] = order.splice(index, NUMS.one);
                order.splice(index + NUMS.one, NUMS.zero, moved);
                onSheetChange(FLAGS.yes);
            }));
        }
        chipParts.push(Button(text.remove, STR.empty, () =>
        {
            order.splice(index, NUMS.one);
            onSheetChange(FLAGS.yes);
        }));
        return El(TAGS.span, { className: classes.tagChip }, chipParts);
    });
    const remaining = attrIds.filter((id) => !order.includes(id));
    if (remaining.length > NUMS.zero)
    {
        const picker = selectControl(
            [
                { value: STR.empty, label: text.addAttribute },
                ...remaining.map((id) => ({ value: id, label: id })),
            ],
            STR.empty,
            (val) =>
            {
                if (val && !order.includes(val))
                {
                    order.push(val);
                    onSheetChange(FLAGS.yes);
                }
            },
        );
        chips.push(picker);
    }
    return El(TAGS.div, { className: classes.field }, [
        El(TAGS.span, { className: classes.fieldLabel, text: text.attributeOrder }),
        El(TAGS.div, { className: classes.tagsWrap }, chips),
    ]);
}

/** Builds the Stats, Level & Challenge Rating (CR) card. */
export function BuildStatsCard(ctx)
{
    const { sheet, config, classes, text, cr, balanceLevels, onSheetChange, onFileChange } = ctx;
    const stats = ensureObject(sheet, KEYS.stats);
    const levelProfile = ensureObject(stats, KEYS.levelProfile);
    const minVal = levelProfile.min ?? config.defaults.levelMin;
    const maxVal = levelProfile.max ?? minVal;

    const lvMinInput = numberControl(minVal, (raw) =>
    {
        const nextMin = Math.max(NUMS.one, Math.round(Number(raw) || NUMS.one));
        levelProfile.min = nextMin;
        if ((levelProfile.max ?? nextMin) < nextMin)
        {
            levelProfile.max = nextMin;
        }
        onSheetChange(FLAGS.yes);
    }, { min: NUMS.one, max: NUMS.thirty });

    const lvMaxInput = numberControl(maxVal, (raw) =>
    {
        const nextMax = Math.max(levelProfile.min ?? NUMS.one, Math.round(Number(raw) || NUMS.one));
        levelProfile.max = nextMax;
        onSheetChange(FLAGS.yes);
    }, { min: NUMS.one, max: NUMS.thirty });

    const hpInput = numberControl(stats.hp, (raw) =>
    {
        SetHpOverride(sheet, raw);
        onSheetChange(FLAGS.yes);
    }, { min: NUMS.one, max: NUMS.maxHp, placeholder: String(cr.effectiveHp) });

    const poiseInput = numberControl(stats.poiseMax ?? config.defaults.poiseMax, (raw) =>
    {
        stats.poiseMax = Math.max(NUMS.zero, Math.round(Number(raw) || NUMS.zero));
        onSheetChange(FLAGS.yes);
    }, { min: NUMS.zero, max: NUMS.ninetyNine });

    const spFloorInput = numberControl(stats.spFloor, (raw) =>
    {
        if (raw === STR.empty)
        {
            delete stats.spFloor;
        }
        else
        {
            stats.spFloor = Math.max(NUMS.zero, Math.round(Number(raw) || NUMS.zero));
        }
        onSheetChange(FLAGS.no);
    }, { min: NUMS.zero, max: NUMS.fifteen, placeholder: STR.placeholderDefault });

    const mpFloorInput = numberControl(stats.mpFloor, (raw) =>
    {
        if (raw === STR.empty)
        {
            delete stats.mpFloor;
        }
        else
        {
            stats.mpFloor = Math.max(NUMS.zero, Math.round(Number(raw) || NUMS.zero));
        }
        onSheetChange(FLAGS.no);
    }, { min: NUMS.zero, max: NUMS.fifteen, placeholder: STR.placeholderDefault });

    const manualCr = balanceLevels?.overrides?.[sheet.id];
    const crInput = numberControl(manualCr, (raw) =>
    {
        SetEnemyCrOverride(balanceLevels, sheet.id, raw);
        onFileChange(config.files.balanceLevels, FLAGS.yes);
    }, {
        min: NUMS.one,
        max: NUMS.maxWeight,
        step: NUMS.crStep,
        placeholder: String(cr.rawCr),
    });

    const crRow = El(TAGS.div, { className: classes.addBar }, [
        crInput,
        ...(manualCr !== undefined
            ? [Button(text.clearCr, classes.btnSmall, () =>
            {
                SetEnemyCrOverride(balanceLevels, sheet.id, null);
                onFileChange(config.files.balanceLevels, FLAGS.yes);
            })]
            : []),
    ]);

    const crSummary = El(TAGS.div, { className: classes.crBar }, [
        El(TAGS.span, {
            className: classes.muted,
            text: FillTemplate(text.crFormulaLine, {
                rawCr: cr.rawCr,
                hp: cr.effectiveHp,
                dmg: cr.avgDamage,
                band: cr.band,
            }),
        }),
    ]);

    const topGrid = El(TAGS.div, { className: classes.grid }, [
        fieldBox(text.levelMin, lvMinInput, classes),
        fieldBox(text.levelMax, lvMaxInput, classes),
        ...(poiseShown()
            ? [fieldBox(text.poiseMax, poiseInput, classes)]
            : []),
        fieldBox(text.hpOverride, hpInput, classes, { hint: text.hpOverrideHint }),
        fieldBox(text.spFloor, spFloorInput, classes),
        fieldBox(text.mpFloor, mpFloorInput, classes),
        fieldBox(text.crOverride, crRow, classes, {
            hint: FillTemplate(text.crOverrideHint, { rawCr: cr.rawCr }),
        }),
    ]);

    const meta = FillTemplate(META.levelCr, { min: minVal, max: maxVal, cr: cr.cr });
    return sectionCard(
        text.sectionStats,
        meta,
        [
            topGrid,
            crSummary,
            buildAttributeSteppers(ctx),
            buildAttributeOrder(ctx),
        ],
        classes,
        FLAGS.yes,
    );
}

/** Builds the Act & Map Node Placement card editing Act 1/2/3 encounter files. */
export function BuildPlacementCard(ctx)
{
    const {
        sheet,
        store,
        config,
        classes,
        text,
        encounters,
        allEnemyIds,
        onFileChange,
        onRefresh,
    } = ctx;
    const rows = El(TAGS.div, { className: classes.rows });
    const bossLocation = BossLocationFor(sheet.id, encounters);
    if (bossLocation)
    {
        rows.append(El(TAGS.div, {
            className: classes.pillTier,
            text: FillTemplate(text.bossLocation, { location: bossLocation }),
        }));
    }

    if (encounters.length === NUMS.zero)
    {
        rows.append(El(TAGS.div, { className: classes.muted, text: text.noEncounters }));
    }
    for (const item of encounters)
    {
        const { act, encounter } = item;
        const floorBand = ensureObject(encounter, KEYS.floorBand);
        const targetBand = ensureObject(encounter, KEYS.targetBand);

        const actSelect = selectControl(
            config.acts.map((entry) => ({ value: String(entry.act), label: entry.label })),
            String(act.act),
            (val) =>
            {
                if (MoveEncounterToAct(store, act, encounter, Number(val), config))
                {
                    onRefresh();
                }
            },
        );
        const poolSelect = selectControl(
            config.pools.map((pool) => ({ value: pool.id, label: pool.label })),
            encounter.pool || DEFAULTS.pool,
            (val) =>
            {
                encounter.pool = val;
                onFileChange(act.file, FLAGS.yes);
            },
        );
        const floorMinInput = numberControl(floorBand.min ?? NUMS.one, (raw) =>
        {
            floorBand.min = Math.max(NUMS.one, Math.round(Number(raw) || NUMS.one));
            if ((floorBand.max ?? floorBand.min) < floorBand.min)
            {
                floorBand.max = floorBand.min;
            }
            onFileChange(act.file, FLAGS.yes);
        }, { min: NUMS.one, max: NUMS.twenty });
        const floorMaxInput = numberControl(floorBand.max ?? floorBand.min ?? NUMS.one, (raw) =>
        {
            floorBand.max = Math.max(
                floorBand.min ?? NUMS.one,
                Math.round(Number(raw) || NUMS.one),
            );
            onFileChange(act.file, FLAGS.yes);
        }, { min: NUMS.one, max: NUMS.twenty });
        const weightInput = numberControl(encounter.weight ?? NUMS.one, (raw) =>
        {
            encounter.weight = Math.max(NUMS.zero, Number(raw) || NUMS.zero);
            onFileChange(act.file, FLAGS.no);
        }, { min: NUMS.zero, max: NUMS.maxWeight });
        const targetMinInput = numberControl(targetBand.min ?? NUMS.one, (raw) =>
        {
            targetBand.min = Math.max(NUMS.one, Math.round(Number(raw) || NUMS.one));
            onFileChange(act.file, FLAGS.no);
        }, { min: NUMS.one, max: NUMS.twenty });
        const targetMaxInput = numberControl(targetBand.max ?? NUMS.two, (raw) =>
        {
            targetBand.max = Math.max(
                targetBand.min ?? NUMS.one,
                Math.round(Number(raw) || NUMS.one),
            );
            onFileChange(act.file, FLAGS.no);
        }, { min: NUMS.one, max: NUMS.twenty });

        const companions = (encounter.enemies || []).map((enemyId, enemyIdx) =>
        {
            const chipChildren = [El(TAGS.span, { text: enemyId })];
            if ((encounter.enemies || []).length > NUMS.one)
            {
                chipChildren.push(Button(text.remove, STR.empty, () =>
                {
                    encounter.enemies.splice(enemyIdx, NUMS.one);
                    onFileChange(act.file, FLAGS.yes);
                }));
            }
            return El(TAGS.span, { className: classes.tagChip }, chipChildren);
        });
        const addCompanionSelect = selectControl(
            [
                { value: STR.empty, label: text.addCompanion },
                ...allEnemyIds.map((id) => ({ value: id, label: id })),
            ],
            STR.empty,
            (val) =>
            {
                if (val)
                {
                    ensureArray(encounter, KEYS.enemies).push(val);
                    onFileChange(act.file, FLAGS.yes);
                }
            },
        );
        companions.push(addCompanionSelect);

        const removeBtn = Button(text.remove, classes.btnDanger, () =>
        {
            RemoveEnemyFromEncounter(store, act, encounter, sheet.id);
            onRefresh();
        });

        const rowTop = El(TAGS.div, { className: classes.rowTop }, [
            El(TAGS.strong, { text: encounter.id || DEFAULTS.encounterName }),
            El(TAGS.span, {
                className: classes.badge,
                text: FillTemplate(META.actFloors, {
                    act: act.shortLabel,
                    min: floorBand.min ?? NUMS.one,
                    max: floorBand.max ?? floorBand.min ?? NUMS.one,
                }),
            }),
            removeBtn,
        ]);
        const grid = El(TAGS.div, { className: classes.grid }, [
            fieldBox(text.act, actSelect, classes),
            fieldBox(text.nodeType, poolSelect, classes),
            fieldBox(text.floorMin, floorMinInput, classes),
            fieldBox(text.floorMax, floorMaxInput, classes),
            fieldBox(text.spawnWeight, weightInput, classes),
            fieldBox(text.targetMin, targetMinInput, classes),
            fieldBox(text.targetMax, targetMaxInput, classes),
        ]);
        const squadBlock = El(TAGS.div, { className: classes.field }, [
            El(TAGS.span, { className: classes.fieldLabel, text: text.coEnemies }),
            El(TAGS.div, { className: classes.tagsWrap }, companions),
        ]);
        rows.append(El(TAGS.div, { className: classes.rowCard }, [rowTop, grid, squadBlock]));
    }

    const actPick = selectControl(
        config.acts.map((entry) => ({ value: String(entry.act), label: entry.label })),
        String(encounters[NUMS.zero]?.act?.act || NUMS.one),
        () => {},
    );
    const addBtn = Button(text.addEncounter, classes.btn, () =>
    {
        AddEnemyEncounter(store, sheet, Number(actPick.value) || NUMS.one, config);
        onRefresh();
    });
    const addBar = El(TAGS.div, { className: classes.addBar }, [actPick, addBtn]);
    const meta = encounters.length === NUMS.zero
        ? text.unassignedAct
        : (encounters.length === NUMS.one
            ? META.encountersOne
            : FillTemplate(META.encountersMany, { count: encounters.length }));
    return sectionCard(text.sectionPlacement, meta, [rows, addBar], classes, FLAGS.yes);
}

function buildDropListBlock(title, list, isBonus, ctx)
{
    const { config, classes, text, onFileChange } = ctx;
    const rows = El(TAGS.div, { className: classes.rows });
    if (list.length === NUMS.zero)
    {
        rows.append(El(TAGS.div, { className: classes.muted, text: text.noDrops }));
    }
    list.forEach((drop, index) =>
    {
        const kindSelect = selectControl(
            config.dropKinds,
            drop.kind || DEFAULTS.dropKind,
            (val) =>
            {
                drop.kind = val;
                onFileChange(config.files.balanceRewards, FLAGS.no);
            },
        );
        const idInput = textControl(drop.id || STR.empty, (val) =>
        {
            const clean = val.trim();
            if (clean)
            {
                drop.id = clean;
            }
            else
            {
                delete drop.id;
            }
            onFileChange(config.files.balanceRewards, FLAGS.no);
        }, { placeholder: STR.placeholderOptionalId });
        const raritySelect = selectControl(config.dropRarities, drop.rarity || STR.empty, (val) =>
        {
            if (val)
            {
                drop.rarity = val;
            }
            else
            {
                delete drop.rarity;
            }
            onFileChange(config.files.balanceRewards, FLAGS.no);
        });
        const amountInput = numberControl(drop.amount ?? config.defaults.dropAmount, (raw) =>
        {
            drop.amount = Math.max(NUMS.one, Math.round(Number(raw) || NUMS.one));
            onFileChange(config.files.balanceRewards, FLAGS.no);
        }, { min: NUMS.one, max: NUMS.maxHp });
        const controls = [
            fieldBox(text.dropKind, kindSelect, classes),
            fieldBox(text.dropId, idInput, classes),
            fieldBox(text.dropRarity, raritySelect, classes),
            fieldBox(text.dropAmount, amountInput, classes),
        ];
        if (isBonus)
        {
            const weightInput = numberControl(drop.weight ?? config.defaults.dropWeight, (raw) =>
            {
                drop.weight = Math.max(NUMS.one, Number(raw) || NUMS.one);
                onFileChange(config.files.balanceRewards, FLAGS.no);
            }, { min: NUMS.one, max: NUMS.maxDropWeight });
            controls.push(fieldBox(text.dropWeight, weightInput, classes));
        }
        const removeBtn = Button(text.remove, classes.btnDanger, () =>
        {
            list.splice(index, NUMS.one);
            onFileChange(config.files.balanceRewards, FLAGS.yes);
        });
        rows.append(El(TAGS.div, { className: classes.rowCard }, [
            El(TAGS.div, { className: classes.grid }, controls),
            El(TAGS.div, { className: classes.rowTop }, [removeBtn]),
        ]));
    });
    const addBtn = Button(text.addDrop, classes.btnSmall, () =>
    {
        const item = { kind: DEFAULTS.newDropKind, amount: config.defaults.dropAmount };
        if (isBonus)
        {
            item.weight = config.defaults.dropWeight;
        }
        list.push(item);
        onFileChange(config.files.balanceRewards, FLAGS.yes);
    });
    return El(TAGS.div, { className: classes.field }, [
        El(TAGS.span, { className: classes.fieldLabel, text: title }),
        rows,
        El(TAGS.div, { className: classes.addBar }, [addBtn]),
    ]);
}

/** Builds the Drop Rates & Rewards card editing `balanceRewards` (`enemyDrops[enemyId]`). */
export function BuildDropsCard(ctx)
{
    const { sheet, config, classes, text, balanceRewards, onFileChange } = ctx;
    const tierId = EnemyTierId(sheet, config);
    const tier = config.tiers.find((item) => item.id === tierId) || config.tiers[NUMS.zero];
    const pool = tier.pool;
    const defCinders = balanceRewards?.cinders?.[pool] || [NUMS.zero, NUMS.zero];
    const defCardPct = balanceRewards?.cardRewards?.chancePct?.[pool] ?? NUMS.zero;
    const defaultsNote = El(TAGS.div, {
        className: classes.muted,
        text: FillTemplate(text.tierDefaults, {
            tier: tier.label,
            cinders: `${defCinders[NUMS.zero]}${STR.enDash}${defCinders[NUMS.one]}`,
            cardPct: defCardPct,
        }),
    });

    const override = balanceRewards?.enemyDrops?.[sheet.id] || null;
    const enabledCheck = CreateElement(TAGS.input, {
        attributes: { [ATTRS.type]: INPUT_TYPES.checkbox },
        on: {
            [EVENTS.change]: () =>
            {
                if (enabledCheck.checked)
                {
                    const created = EnsureEnemyDrops(balanceRewards, sheet.id, pool, config);
                    created.enabled = FLAGS.yes;
                }
                else if (balanceRewards?.enemyDrops?.[sheet.id])
                {
                    balanceRewards.enemyDrops[sheet.id].enabled = FLAGS.no;
                }
                onFileChange(config.files.balanceRewards, FLAGS.yes);
            },
        },
    });
    enabledCheck.checked = Boolean(override && override.enabled !== FLAGS.no);
    const toggleRow = El(TAGS.label, { className: classes.rowTop }, [
        enabledCheck,
        El(TAGS.span, { text: text.customDrops }),
    ]);

    const bodyParts = [defaultsNote, toggleRow];
    if (override && override.enabled !== FLAGS.no)
    {
        const cinders = Array.isArray(override.cinders) && override.cinders.length >= NUMS.two
            ? override.cinders
            : [defCinders[NUMS.zero] || NUMS.zero, defCinders[NUMS.one] || NUMS.zero];
        override.cinders = cinders;
        const cindersMin = numberControl(cinders[NUMS.zero], (raw) =>
        {
            cinders[NUMS.zero] = Math.max(NUMS.zero, Math.round(Number(raw) || NUMS.zero));
            if (cinders[NUMS.one] < cinders[NUMS.zero])
            {
                cinders[NUMS.one] = cinders[NUMS.zero];
            }
            onFileChange(config.files.balanceRewards, FLAGS.no);
        }, { min: NUMS.zero, max: NUMS.maxHp });
        const cindersMax = numberControl(cinders[NUMS.one], (raw) =>
        {
            cinders[NUMS.one] = Math.max(
                cinders[NUMS.zero],
                Math.round(Number(raw) || NUMS.zero),
            );
            onFileChange(config.files.balanceRewards, FLAGS.no);
        }, { min: NUMS.zero, max: NUMS.maxHp });
        const xpInput = numberControl(override.xpBonus ?? NUMS.zero, (raw) =>
        {
            override.xpBonus = Math.max(NUMS.zero, Math.round(Number(raw) || NUMS.zero));
            onFileChange(config.files.balanceRewards, FLAGS.no);
        }, { min: NUMS.zero, max: NUMS.maxHp });
        const bonusPctInput = numberControl(override.bonusDropChancePct ?? NUMS.zero, (raw) =>
        {
            override.bonusDropChancePct = Math.min(
                NUMS.hundred,
                Math.max(NUMS.zero, Number(raw) || NUMS.zero),
            );
            onFileChange(config.files.balanceRewards, FLAGS.no);
        }, { min: NUMS.zero, max: NUMS.hundred });
        const resetBtn = Button(text.clearDrops, classes.btnDanger, () =>
        {
            delete balanceRewards.enemyDrops[sheet.id];
            onFileChange(config.files.balanceRewards, FLAGS.yes);
        });
        bodyParts.push(
            El(TAGS.div, { className: classes.grid }, [
                fieldBox(text.cindersMin, cindersMin, classes),
                fieldBox(text.cindersMax, cindersMax, classes),
                fieldBox(text.xpBonus, xpInput, classes),
                fieldBox(text.bonusDropChance, bonusPctInput, classes),
            ]),
            buildDropListBlock(
                text.guaranteedDrops,
                ensureArray(override, KEYS.guaranteedDrops),
                FLAGS.no,
                ctx,
            ),
            buildDropListBlock(
                text.bonusDrops,
                ensureArray(override, KEYS.bonusDrops),
                FLAGS.yes,
                ctx,
            ),
            El(TAGS.div, { className: classes.addBar }, [resetBtn]),
        );
    }

    const meta = override && override.enabled !== FLAGS.no
        ? FillTemplate(META.dropsOverride, {
            min: override.cinders?.[NUMS.zero] ?? NUMS.zero,
            max: override.cinders?.[NUMS.one] ?? NUMS.zero,
            pct: override.bonusDropChancePct ?? NUMS.zero,
        })
        : META.dropsDefault;
    return sectionCard(text.sectionDrops, meta, bodyParts, classes, FLAGS.yes);
}

function sortedCardOptions(enemyId, enemyCards, config)
{
    const prefix = `${enemyId}${STR.dot}`;
    const own = [];
    const others = [];
    for (const card of enemyCards || [])
    {
        const entry = {
            value: `${config.refPrefixes.card}${card.id}`,
            label: FillTemplate(META.cardOptionLabel, {
                name: card.name || card.id,
                id: card.id,
                summary: EnemyCardSummary(card),
            }),
        };
        if (String(card.id).startsWith(prefix))
        {
            own.push(entry);
        }
        else
        {
            others.push(entry);
        }
    }
    return [...own, ...others];
}

function buildDeckCardRow(item, isReserve, ctx)
{
    const { sheet, config, classes, text, cardById, onSheetChange, onEditCard } = ctx;
    const card = cardById.get(item.cardId);
    const aiMap = ensureObject(sheet, KEYS.ai);
    const ai = ensureObject(aiMap, item.ref);

    const topParts = [
        El(TAGS.strong, { text: card?.name || item.cardId }),
        El(TAGS.span, { className: classes.badge, text: EnemyCardSummary(card) || item.cardId }),
    ];
    if (card && onEditCard)
    {
        topParts.push(Button(text.editCard, classes.btnSmall, () => onEditCard(item.cardId)));
    }
    const removeBtn = Button(text.remove, classes.btnDanger, () =>
    {
        if (isReserve)
        {
            SyncReserveAndPhases(sheet, item.ref, FLAGS.no, config);
        }
        else
        {
            SetDeckCardCopies(sheet, item.ref, NUMS.zero, config);
        }
        onSheetChange(FLAGS.yes);
    });
    topParts.push(removeBtn);

    const controls = [];
    if (!isReserve)
    {
        const copiesInput = numberControl(item.copies, (raw) =>
        {
            SetDeckCardCopies(sheet, item.ref, Number(raw), config);
            onSheetChange(FLAGS.yes);
        }, { min: NUMS.zero, max: NUMS.twenty });
        const decBtn = Button(STR.minus, classes.btnSmall, () =>
        {
            SetDeckCardCopies(sheet, item.ref, item.copies - NUMS.one, config);
            onSheetChange(FLAGS.yes);
        });
        const incBtn = Button(STR.plus, classes.btnSmall, () =>
        {
            SetDeckCardCopies(sheet, item.ref, item.copies + NUMS.one, config);
            onSheetChange(FLAGS.yes);
        });
        controls.push(fieldBox(
            text.copies,
            El(TAGS.div, { className: classes.stepper }, [decBtn, copiesInput, incBtn]),
            classes,
        ));
    }
    const weightInput = numberControl(ai.aiWeight ?? config.defaults.aiWeight, (raw) =>
    {
        ai.aiWeight = Math.max(NUMS.zero, Number(raw) || NUMS.zero);
        onSheetChange(FLAGS.yes);
    }, { min: NUMS.zero, max: NUMS.maxWeight });
    const streakInput = numberControl(ai.maxConsecutive ?? STR.empty, (raw) =>
    {
        if (raw === STR.empty)
        {
            delete ai.maxConsecutive;
        }
        else
        {
            ai.maxConsecutive = Math.max(NUMS.one, Math.round(Number(raw) || NUMS.one));
        }
        onSheetChange(FLAGS.no);
    }, { min: NUMS.one, max: NUMS.twenty, placeholder: STR.placeholderAny });
    const chargeInput = numberControl(ai.delay?.turns ?? STR.empty, (raw) =>
    {
        const turns = Math.round(Number(raw) || NUMS.zero);
        if (raw === STR.empty || turns <= NUMS.zero)
        {
            delete ai.delay;
        }
        else
        {
            ai.delay = { ...(ai.delay || {}), turns };
        }
        onSheetChange(FLAGS.no);
    }, { min: NUMS.zero, max: NUMS.five, placeholder: STR.placeholderZero });
    controls.push(
        fieldBox(text.aiWeight, weightInput, classes),
        fieldBox(text.maxConsecutive, streakInput, classes),
        fieldBox(text.chargeTurns, chargeInput, classes),
    );

    const rowParts = [
        El(TAGS.div, { className: classes.rowTop }, topParts),
        El(TAGS.div, { className: classes.grid }, controls),
    ];
    if (card?.textTemplate)
    {
        rowParts.push(El(TAGS.div, { className: classes.muted, text: card.textTemplate }));
    }
    return El(TAGS.div, { className: classes.rowCard }, rowParts);
}

/** Builds the Enemy Cards, Deck & AI Weights card. */
export function BuildDeckCard(ctx)
{
    const { sheet, config, classes, text, enemyCards, cardById, onSheetChange } = ctx;
    const grouped = GroupedDeck(sheet.deck || [], config);
    const reserveGrouped = GroupedDeck(sheet.reserve || [], config);
    const behaviour = ensureObject(sheet, KEYS.behaviour);
    const allRefs = [...new Set([...(sheet.deck || []), ...(sheet.reserve || [])])];

    const firstCardSelect = selectControl(
        [
            { value: STR.empty, label: text.noneOption },
            ...allRefs.map((ref) =>
            {
                const id = ref.replace(config.refPrefixes.card, STR.empty);
                const card = cardById.get(id);
                return {
                    value: ref,
                    label: card
                        ? FillTemplate(META.cardShortOption, { name: card.name, id })
                        : id,
                };
            }),
        ],
        behaviour.firstCard || STR.empty,
        (val) =>
        {
            if (val)
            {
                behaviour.firstCard = val;
            }
            else
            {
                delete behaviour.firstCard;
            }
            onSheetChange(FLAGS.no);
        },
    );

    const deckRows = El(
        TAGS.div,
        { className: classes.rows },
        grouped.length
            ? grouped.map((item) => buildDeckCardRow(item, FLAGS.no, ctx))
            : [El(TAGS.div, { className: classes.muted, text: text.noCards })],
    );

    const cardOptions = sortedCardOptions(sheet.id, enemyCards, config);
    const deckPicker = selectControl(
        [{ value: STR.empty, label: text.addCardPlaceholder }, ...cardOptions],
        STR.empty,
        () => {},
    );
    const addDeckBtn = Button(text.addToDeck, classes.btn, () =>
    {
        if (!deckPicker.value)
        {
            return;
        }
        const existing = grouped.find((item) => item.ref === deckPicker.value);
        SetDeckCardCopies(sheet, deckPicker.value, (existing?.copies || NUMS.zero) + NUMS.one, config);
        onSheetChange(FLAGS.yes);
    });

    const reserveRows = El(
        TAGS.div,
        { className: classes.rows },
        reserveGrouped.length
            ? reserveGrouped.map((item) => buildDeckCardRow(item, FLAGS.yes, ctx))
            : [El(TAGS.div, { className: classes.muted, text: text.noReserve })],
    );
    const reservePicker = selectControl(
        [{ value: STR.empty, label: text.addCardPlaceholder }, ...cardOptions],
        STR.empty,
        () => {},
    );
    const addReserveBtn = Button(text.addToReserve, classes.btnSmall, () =>
    {
        if (!reservePicker.value)
        {
            return;
        }
        SyncReserveAndPhases(sheet, reservePicker.value, FLAGS.yes, config);
        onSheetChange(FLAGS.yes);
    });

    const totalCards = (sheet.deck || []).length;
    const meta = FillTemplate(META.deckCounts, {
        deck: totalCards,
        reserve: reserveGrouped.length,
    });
    return sectionCard(
        text.sectionDeck,
        meta,
        [
            fieldBox(text.firstCard, firstCardSelect, classes),
            El(TAGS.span, {
                className: classes.fieldLabel,
                text: FillTemplate(text.deckTitle, { count: totalCards }),
            }),
            deckRows,
            El(TAGS.div, { className: classes.addBar }, [deckPicker, addDeckBtn]),
            El(TAGS.span, {
                className: classes.fieldLabel,
                text: FillTemplate(text.reserveTitle, { count: reserveGrouped.length }),
            }),
            reserveRows,
            El(TAGS.div, { className: classes.addBar }, [reservePicker, addReserveBtn]),
        ],
        classes,
        FLAGS.yes,
    );
}

function buildEquipmentBlock(ctx)
{
    const { sheet, config, classes, text, gearList, onSheetChange } = ctx;
    const list = ensureArray(sheet, KEYS.equipment);
    const gearOptions = (gearList || []).map((item) => ({
        value: `${config.refPrefixes.gear}${item.id}`,
        label: FillTemplate(META.cardShortOption, { name: item.name || item.id, id: item.id }),
    }));
    const rows = list.map((entry, index) =>
    {
        const slotSelect = selectControl(
            config.equipmentSlots,
            entry.slot || config.equipmentSlots[NUMS.zero],
            (val) =>
            {
                entry.slot = val;
                onSheetChange(FLAGS.no);
            },
        );
        const refSelect = selectControl(gearOptions, entry.ref || STR.empty, (val) =>
        {
            entry.ref = val;
            onSheetChange(FLAGS.no);
        });
        const removeBtn = Button(text.remove, classes.btnDanger, () =>
        {
            list.splice(index, NUMS.one);
            onSheetChange(FLAGS.yes);
        });
        return El(TAGS.div, { className: classes.rowTop }, [
            fieldBox(text.slot, slotSelect, classes),
            fieldBox(text.gearRef, refSelect, classes),
            removeBtn,
        ]);
    });
    const addBtn = Button(text.addEquipment, classes.btnSmall, () =>
    {
        list.push({
            slot: config.equipmentSlots[NUMS.zero],
            ref: gearOptions[NUMS.zero]?.value || STR.empty,
        });
        onSheetChange(FLAGS.yes);
    });
    return El(TAGS.div, { className: classes.field }, [
        El(TAGS.span, { className: classes.fieldLabel, text: text.equipment }),
        El(TAGS.div, { className: classes.rows }, rows),
        El(TAGS.div, { className: classes.addBar }, [addBtn]),
    ]);
}

function buildRelicsBlock(ctx)
{
    const { sheet, config, classes, text, relicList, onSheetChange } = ctx;
    const list = ensureArray(sheet, KEYS.relics);
    const relicOptions = (relicList || []).map((item) => ({
        value: `${config.refPrefixes.relic}${item.id}`,
        label: FillTemplate(META.cardShortOption, { name: item.name || item.id, id: item.id }),
    }));
    const rows = list.map((entry, index) =>
    {
        const slotSelect = selectControl(
            config.relicSlots,
            entry.slot || config.relicSlots[NUMS.zero],
            (val) =>
            {
                entry.slot = val;
                onSheetChange(FLAGS.no);
            },
        );
        const refSelect = selectControl(relicOptions, entry.ref || STR.empty, (val) =>
        {
            entry.ref = val;
            onSheetChange(FLAGS.no);
        });
        const removeBtn = Button(text.remove, classes.btnDanger, () =>
        {
            list.splice(index, NUMS.one);
            onSheetChange(FLAGS.yes);
        });
        return El(TAGS.div, { className: classes.rowTop }, [
            fieldBox(text.slot, slotSelect, classes),
            fieldBox(text.relicRef, refSelect, classes),
            removeBtn,
        ]);
    });
    const addBtn = Button(text.addRelic, classes.btnSmall, () =>
    {
        list.push({
            slot: config.relicSlots[NUMS.zero],
            ref: relicOptions[NUMS.zero]?.value || STR.empty,
        });
        onSheetChange(FLAGS.yes);
    });
    return El(TAGS.div, { className: classes.field }, [
        El(TAGS.span, { className: classes.fieldLabel, text: text.relics }),
        El(TAGS.div, { className: classes.rows }, rows),
        El(TAGS.div, { className: classes.addBar }, [addBtn]),
    ]);
}

function buildWeaknessesBlock(ctx)
{
    const { sheet, config, classes, text, damageTypes, onSheetChange } = ctx;
    const behaviour = ensureObject(sheet, KEYS.behaviour);
    const list = ensureArray(behaviour, KEYS.weaknesses);
    const rows = list.map((item, index) =>
    {
        const toSelect = selectControl(
            damageTypes,
            item.to || damageTypes[NUMS.zero] || DEFAULTS.weaknessTo,
            (val) =>
            {
                item.to = val;
                onSheetChange(FLAGS.no);
            },
        );
        const effSelect = selectControl(
            weaknessEffectOptions(config, item.effect),
            item.effect || DEFAULTS.weaknessEffect,
            (val) =>
            {
                item.effect = val;
                onSheetChange(FLAGS.no);
            },
        );
        const removeBtn = Button(text.remove, classes.btnDanger, () =>
        {
            list.splice(index, NUMS.one);
            if (list.length === NUMS.zero)
            {
                delete behaviour.weaknesses;
            }
            onSheetChange(FLAGS.yes);
        });
        return El(TAGS.div, { className: classes.rowTop }, [
            fieldBox(text.weaknessTo, toSelect, classes),
            fieldBox(text.weaknessEffect, effSelect, classes),
            removeBtn,
        ]);
    });
    const addBtn = Button(text.addWeakness, classes.btnSmall, () =>
    {
        ensureArray(behaviour, KEYS.weaknesses).push({
            to: damageTypes[NUMS.zero] || DEFAULTS.weaknessTo,
            effect: weaknessEffectOptions(config)[NUMS.zero],
        });
        onSheetChange(FLAGS.yes);
    });
    return El(TAGS.div, { className: classes.field }, [
        El(TAGS.span, { className: classes.fieldLabel, text: text.weaknesses }),
        El(TAGS.div, { className: classes.rows }, rows),
        El(TAGS.div, { className: classes.addBar }, [addBtn]),
    ]);
}

function buildPhasesBlock(ctx)
{
    const { sheet, config, classes, text, enemyCards, onSheetChange } = ctx;
    const behaviour = ensureObject(sheet, KEYS.behaviour);
    const phases = behaviour.phases || [];
    const cardOptions = sortedCardOptions(sheet.id, enemyCards, config);
    const rows = phases.length === NUMS.zero
        ? [El(TAGS.div, { className: classes.muted, text: text.noPhases })]
        : phases.map((phase, index) =>
        {
            const onSelect = selectControl(
                config.phaseTriggers,
                phase.on || DEFAULTS.phaseTrigger,
                (val) =>
                {
                    phase.on = val;
                    onSheetChange(FLAGS.no);
                },
            );
            const pctInput = numberControl(phase.pct ?? config.defaults.phasePct, (raw) =>
            {
                phase.pct = Math.min(
                    NUMS.hundred,
                    Math.max(NUMS.one, Math.round(Number(raw) || NUMS.fifty)),
                );
                onSheetChange(FLAGS.no);
            }, { min: NUMS.one, max: NUMS.hundred });
            const unlockChips = (phase.unlockCards || []).map((ref, refIndex) =>
                El(TAGS.span, { className: classes.tagChip }, [
                    El(TAGS.span, { text: ref.replace(config.refPrefixes.card, STR.empty) }),
                    Button(text.remove, STR.empty, () =>
                    {
                        phase.unlockCards.splice(refIndex, NUMS.one);
                        ReconcileReserveFromPhases(sheet);
                        onSheetChange(FLAGS.yes);
                    }),
                ]));
            const addUnlock = selectControl(
                [{ value: STR.empty, label: text.addToReserve }, ...cardOptions],
                STR.empty,
                (val) =>
                {
                    if (!val)
                    {
                        return;
                    }
                    const unlocks = ensureArray(phase, KEYS.unlockCards);
                    if (!unlocks.includes(val))
                    {
                        unlocks.push(val);
                    }
                    ReconcileReserveFromPhases(sheet);
                    const ai = ensureObject(sheet, KEYS.ai);
                    if (!ai[val])
                    {
                        ai[val] = {
                            aiWeight: config.defaults.aiWeight,
                            maxConsecutive: config.defaults.maxConsecutive,
                            costSource: DEFAULTS.costSource,
                        };
                    }
                    onSheetChange(FLAGS.yes);
                },
            );
            unlockChips.push(addUnlock);

            const actionsArea = CreateElement(TAGS.textarea, {
                className: DOM.jsonClass,
                attributes: { [ATTRS.rows]: String(NUMS.phaseActionRows) },
                on: {
                    [EVENTS.change]: () =>
                    {
                        try
                        {
                            const parsed = JSON.parse(actionsArea.value || STR.emptyJsonArray);
                            if (Array.isArray(parsed))
                            {
                                phase.do = parsed;
                                actionsArea.classList.remove(DOM.invalidClass);
                                onSheetChange(FLAGS.no);
                            }
                        }
                        catch
                        {
                            actionsArea.classList.add(DOM.invalidClass);
                        }
                    },
                },
            });
            actionsArea.value = JSON.stringify(phase.do || [], null, NUMS.jsonIndent);

            const removeBtn = Button(text.remove, classes.btnDanger, () =>
            {
                phases.splice(index, NUMS.one);
                if (phases.length === NUMS.zero)
                {
                    delete behaviour.phases;
                }
                ReconcileReserveFromPhases(sheet);
                onSheetChange(FLAGS.yes);
            });
            return El(TAGS.div, { className: classes.rowCard }, [
                El(TAGS.div, { className: classes.rowTop }, [
                    El(TAGS.strong, {
                        text: FillTemplate(META.phaseHeading, { index: index + NUMS.one }),
                    }),
                    removeBtn,
                ]),
                El(TAGS.div, { className: classes.grid }, [
                    fieldBox(text.phaseTrigger, onSelect, classes),
                    fieldBox(text.phasePct, pctInput, classes),
                ]),
                El(TAGS.div, { className: classes.field }, [
                    El(TAGS.span, { className: classes.fieldLabel, text: text.phaseUnlocks }),
                    El(TAGS.div, { className: classes.tagsWrap }, unlockChips),
                ]),
                fieldBox(text.phaseActions, actionsArea, classes, { full: FLAGS.yes }),
            ]);
        });
    const addBtn = Button(text.addPhase, classes.btnSmall, () =>
    {
        ensureArray(behaviour, KEYS.phases).push({
            on: DEFAULTS.phaseTrigger,
            pct: config.defaults.phasePct,
            do: [],
        });
        onSheetChange(FLAGS.yes);
    });
    return El(TAGS.div, { className: classes.field }, [
        El(TAGS.span, { className: classes.fieldLabel, text: text.phases }),
        El(TAGS.div, { className: classes.rows }, rows),
        El(TAGS.div, { className: classes.addBar }, [addBtn]),
    ]);
}

function buildExtraTagsBlock(ctx)
{
    const { sheet, config, classes, text, onSheetChange } = ctx;
    const { enemy, tierPrefix } = config.coreTags;
    const customTags = (sheet.tags || []).filter(
        (tag) => tag !== enemy && !String(tag).startsWith(tierPrefix),
    );
    const chips = customTags.map((tag) => El(TAGS.span, { className: classes.tagChip }, [
        El(TAGS.span, { text: tag }),
        Button(text.remove, STR.empty, () =>
        {
            sheet.tags = (sheet.tags || []).filter((item) => item !== tag);
            onSheetChange(FLAGS.yes);
        }),
    ]));
    const input = textControl(STR.empty, () => {}, { placeholder: text.addTagPlaceholder });
    const addBtn = Button(text.addTag, classes.btnSmall, () =>
    {
        const next = input.value.trim();
        if (!next || (sheet.tags || []).includes(next))
        {
            return;
        }
        ensureArray(sheet, KEYS.tags).push(next);
        onSheetChange(FLAGS.yes);
    });
    return El(TAGS.div, { className: classes.field }, [
        El(TAGS.span, { className: classes.fieldLabel, text: text.customTags }),
        El(TAGS.div, { className: classes.tagsWrap }, chips),
        El(TAGS.div, { className: classes.addBar }, [input, addBtn]),
    ]);
}

/** Builds the Equipment, Relics, Weaknesses, Range, Arcane Exposure, Phases & Tags card. */
export function BuildFeaturesCard(ctx)
{
    const { sheet, config, classes, text, onSheetChange } = ctx;
    const behaviour = ensureObject(sheet, KEYS.behaviour);
    const rangeSelect = selectControl(
        config.ranges,
        behaviour.startingRange || DEFAULTS.range,
        (val) =>
        {
            behaviour.startingRange = val;
            onSheetChange(FLAGS.no);
        },
    );
    const policySelect = selectControl(
        config.routePolicies,
        behaviour.rangeRoutePolicy || DEFAULTS.routePolicy,
        (val) =>
        {
            behaviour.rangeRoutePolicy = val;
            onSheetChange(FLAGS.no);
        },
    );
    const closingInput = textControl(behaviour.rangeClosingMove || STR.empty, (val) =>
    {
        if (val.trim())
        {
            behaviour.rangeClosingMove = val.trim();
        }
        else
        {
            delete behaviour.rangeClosingMove;
        }
        onSheetChange(FLAGS.no);
    });
    const retreatInput = textControl(behaviour.rangeRetreatMove || STR.empty, (val) =>
    {
        if (val.trim())
        {
            behaviour.rangeRetreatMove = val.trim();
        }
        else
        {
            delete behaviour.rangeRetreatMove;
        }
        onSheetChange(FLAGS.no);
    });

    const arcane = behaviour.arcaneExposure || {};
    const updateArcane = (key, val) =>
    {
        const target = ensureObject(behaviour, KEYS.arcaneExposure);
        if (val === STR.empty || val === null || val === undefined)
        {
            delete target[key];
            if (Object.keys(target).length === NUMS.zero)
            {
                delete behaviour.arcaneExposure;
            }
        }
        else
        {
            target[key] = val;
        }
        onSheetChange(FLAGS.no);
    };
    const arcaneThreshold = numberControl(arcane.threshold, (raw) =>
    {
        updateArcane(
            KEYS.threshold,
            raw === STR.empty
                ? STR.empty
                : Math.max(NUMS.zero, Math.round(Number(raw) || NUMS.zero)),
        );
    }, { min: NUMS.zero, max: NUMS.ninetyNine });
    const arcaneMode = selectControl(config.arcaneModes, arcane.mode || STR.empty, (val) =>
    {
        updateArcane(KEYS.mode, val);
    });
    const readBreak = () =>
    {
        const current = behaviour.arcaneExposure?.onBreak;
        return typeof current === KEYS.objectType && current
            ? current
            : {};
    };
    const arcaneBreak = readBreak();
    const updateBreak = (key, val) =>
    {
        const next = { ...readBreak() };
        if (val === STR.empty)
        {
            delete next[key];
        }
        else
        {
            next[key] = val;
        }
        updateArcane(
            KEYS.onBreak,
            next[KEYS.status]
                ? next
                : STR.empty,
        );
    };
    const breakNumber = (key) => (raw) =>
    {
        updateBreak(
            key,
            raw === STR.empty
                ? STR.empty
                : Math.max(NUMS.zero, Math.round(Number(raw) || NUMS.zero)),
        );
    };
    const breakStatuses = [STR.empty, ...(ActiveCatalog().statuses || [])];
    const arcaneBreakStatus = selectControl(
        breakStatuses,
        arcaneBreak.status || STR.empty,
        (val) => updateBreak(KEYS.status, val),
    );
    const arcaneBreakValue = numberControl(
        arcaneBreak.value,
        breakNumber(KEYS.value),
        { min: NUMS.zero },
    );
    const arcaneBreakDuration = numberControl(
        arcaneBreak.duration,
        breakNumber(KEYS.duration),
        { min: NUMS.zero, max: NUMS.ninetyNine },
    );
    const blightedCheck = CreateElement(TAGS.input, {
        attributes: { [ATTRS.type]: INPUT_TYPES.checkbox },
        on: {
            [EVENTS.change]: () =>
            {
                if (blightedCheck.checked)
                {
                    behaviour.blighted = FLAGS.yes;
                }
                else
                {
                    delete behaviour.blighted;
                }
                onSheetChange(FLAGS.no);
            },
        },
    });
    blightedCheck.checked = Boolean(behaviour.blighted);
    const blightedRow = El(TAGS.label, { className: classes.rowTop }, [
        blightedCheck,
        El(TAGS.span, { text: text.blighted }),
    ]);

    const rangeAndArcane = El(TAGS.div, { className: classes.grid }, [
        fieldBox(text.startingRange, rangeSelect, classes),
        fieldBox(text.routePolicy, policySelect, classes),
        fieldBox(text.closingMove, closingInput, classes),
        fieldBox(text.retreatMove, retreatInput, classes),
        fieldBox(text.arcaneThreshold, arcaneThreshold, classes),
        fieldBox(text.arcaneMode, arcaneMode, classes),
        fieldBox(text.arcaneBreakStatus, arcaneBreakStatus, classes),
        fieldBox(text.arcaneBreakValue, arcaneBreakValue, classes),
        fieldBox(text.arcaneBreakDuration, arcaneBreakDuration, classes),
    ]);

    const meta = FillTemplate(META.featuresCounts, {
        gear: (sheet.equipment || []).length,
        relics: (sheet.relics || []).length,
        weak: (behaviour.weaknesses || []).length,
        phases: (behaviour.phases || []).length,
    });
    return sectionCard(
        text.sectionFeatures,
        meta,
        [
            buildEquipmentBlock(ctx),
            buildRelicsBlock(ctx),
            buildWeaknessesBlock(ctx),
            rangeAndArcane,
            blightedRow,
            buildPhasesBlock(ctx),
            buildExtraTagsBlock(ctx),
        ],
        classes,
        FLAGS.yes,
    );
}

/** Builds the complete visual Enemy editor inside an expanded accordion card. */
export function BuildEnemyEditorBody(ctx)
{
    const { sheet, store, config, cardById, balanceLevels, classes } = ctx;
    const cr = ComputeEnemySheetCR(sheet, balanceLevels, cardById, config);
    const encounters = FindEnemyEncounters(store, sheet.id, config);
    const fullCtx = {
        ...ctx,
        cr,
        encounters,
    };
    return El(TAGS.div, { className: classes.root }, [
        BuildIdentityHero(fullCtx),
        BuildStatsCard(fullCtx),
        BuildPlacementCard(fullCtx),
        BuildDropsCard(fullCtx),
        BuildDeckCard(fullCtx),
        BuildFeaturesCard(fullCtx),
    ]);
}
