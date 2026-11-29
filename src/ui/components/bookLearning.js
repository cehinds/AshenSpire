import { skillBookReadPlan, commitSkillBookRead } from '../../model/consumables.js';
import { el, button } from '../kit/index.js';
import { ModalHead, ModalFooter } from './modalShell.js';
import { ModalController, ReadReturnFocus } from './modalController.js';
import { renderCard } from './card.js';
import { t } from '../strings.js';
import { renderBookArt } from './bookArt.js';
import { bookLessonCard } from '../../model/bookLearning.js';
import { learnedClassIds } from '../../model/classLibraryState.js';
import { UI_COMPONENTS as UI } from '../models/UiComponentId.js';

const LEARNING_DOOR = {
    name: 'book-learning',
    titleId: 'book-learning-title',
};
const RECEIPT_DOOR = {
    name: 'book-receipt',
    titleId: 'book-receipt-title',
};
const TRACK_SELECT_ID = 'book-learning-track';
const CLASSES = {
    veil: 'modal-veil book-learning-veil',
    panel: 'modal book-learning-panel',
    lessonList: 'book-lesson-list',
    lessonDetail: 'book-lesson-detail',
    status: 'book-learning-status',
    confirm: 'book-learning-confirm',
    lessonOption: 'book-lesson-option',
    readingBody: 'modal-body book-learning-body',
    art: 'book-reading-art',
    rarity: 'book-learning-rarity',
    columns: 'book-lesson-columns',
};
const TEXT_IDS = {
    title: 'book.read.title',
    track: 'book.read.track',
    search: 'book.read.search',
    choice: 'book.refuse.choice',
    choose: 'book.read.choose',
    cancel: 'book.read.cancel',
    knownClass: 'book.read.knownClass',
    learnClass: 'book.read.class',
    masteryClassSummary: 'book.read.masteryClassSummary',
    classSummary: 'book.read.classSummary',
    masterySummary: 'book.read.masterySummary',
    summary: 'book.read.summary',
    empty: 'book.read.empty',
    rarity: 'book.read.rarity',
    xpAwarded: 'book.read.xpAwarded',
    classLearned: 'book.read.classLearned',
    cardAwarded: 'book.read.cardAwarded',
    sideboard: 'book.read.sideboard',
    noBonus: 'book.read.noBonus',
    done: 'book.read.done',
    complete: 'book.read.complete',
};
const LESSON_KIND = {
    card: 'card',
    class: 'class',
};
const CLASS_LESSON_MARK = '◇ ';
const SIDEBOARD_DESTINATION = 'sideboard';
const MIN_TRACKS_TO_CHOOSE = 2;
const NO_XP = 0;
const NO_CARD_CHANCE = 0;
const TRUE_TEXT = 'true';
const FOCUSABLE_PANEL = '-1';

let activeClose = null;

function buildDoorPanel(titleId, component)
{
    return el(
        'section',
        {
            class: CLASSES.panel,
            role: 'dialog',
            'aria-modal': TRUE_TEXT,
            'aria-labelledby': titleId,
            tabindex: FOCUSABLE_PANEL,
            dataset: {
                component,
            },
        },
    );
}

function buildBookDoor({
    name,
    titleId,
    component,
})
{
    const veil = el('div', { class: CLASSES.veil });
    const panel = buildDoorPanel(titleId, component);
    let controller = null;
    const close = () => controller?.Close();
    const forget = () =>
    {
        if (activeClose === close)
        {
            activeClose = null;
        }
    };
    activeClose = close;
    function show()
    {
        veil.appendChild(panel);
        document.body.appendChild(veil);
        controller = new ModalController({
            name,
            veil,
            panel,
            returnFocus: ReadReturnFocus(),
            onClosing: forget,
            growsWhenLong: true,
        }).Open();
    }
    return {
        panel,
        close,
        show,
    };
}

function buildTrackSelect(plan)
{
    const trackSelect = el('select', { id: TRACK_SELECT_ID, 'aria-label': t(TEXT_IDS.track) });
    for (const track of plan.tracks)
    {
        trackSelect.appendChild(el('option', { value: track.id, text: track.label }));
    }
    trackSelect.value = plan.skillId || '';
    trackSelect.disabled = plan.tracks.length < MIN_TRACKS_TO_CHOOSE;
    return trackSelect;
}

function buildControls(plan, close)
{
    const trackSelect = buildTrackSelect(plan);
    const searchLabel = t(TEXT_IDS.search);
    const search = el(
        'input',
        {
            type: 'search',
            placeholder: searchLabel,
            'aria-label': searchLabel,
        },
    );
    search.value = '';
    const choices = el(
        'div',
        {
            class: CLASSES.lessonList,
            role: 'group',
            'aria-label': t(TEXT_IDS.choice),
        },
    );
    const detail = el('div', { class: CLASSES.lessonDetail });
    const error = el('p', { class: CLASSES.status, role: 'status' });
    const confirm = button({
        label: t(TEXT_IDS.choose),
        disabled: true,
        className: CLASSES.confirm,
    });
    const cancel = button({ label: t(TEXT_IDS.cancel) });
    cancel.addEventListener('click', close);
    return {
        trackSelect,
        search,
        choices,
        detail,
        error,
        confirm,
        cancel,
    };
}

function classDetailNodes(run, classDefinition)
{
    const isKnown = learnedClassIds(run).includes(classDefinition.id);
    const noteId = isKnown
        ? TEXT_IDS.knownClass
        : TEXT_IDS.learnClass;
    return [
        el('h3', { text: classDefinition.name }),
        el('p', { text: classDefinition.description }),
        el('p', { text: t(noteId) }),
    ];
}

function showDetail(reading, view)
{
    const {
        registries,
        run,
        plan,
        choice,
    } = reading;
    view.detail.replaceChildren();
    if (!choice)
    {
        return;
    }
    if (choice.kind === LESSON_KIND.card)
    {
        const lessonCard = bookLessonCard(
            registries,
            run,
            plan.def,
            plan.skillId,
            choice.id,
        );
        view.detail.appendChild(renderCard(
            registries,
            lessonCard,
            { inspectReadOnly: true },
        ));
        return;
    }
    const classDefinition = registries.classes.get(choice.id);
    view.detail.append(...classDetailNodes(run, classDefinition));
}

function summaryText(plan)
{
    const isMastery = plan.xp === NO_XP;
    if (plan.def?.learnClass)
    {
        const summaryId = isMastery
            ? TEXT_IDS.masteryClassSummary
            : TEXT_IDS.classSummary;
        const tokens = {
            xp: plan.xp,
            card: plan.def.combatCardChance || NO_CARD_CHANCE,
        };
        return t(summaryId, tokens);
    }
    const summaryId = isMastery
        ? TEXT_IDS.masterySummary
        : TEXT_IDS.summary;
    return t(summaryId, { xp: plan.xp });
}

function lessonLabel(lesson)
{
    const mark = lesson.kind === LESSON_KIND.class
        ? CLASS_LESSON_MARK
        : '';
    return `${mark}${lesson.name}`;
}

function buildLessonButton(
    reading,
    view,
    lesson,
)
{
    const isSelected = lesson.kind === reading.choice?.kind && lesson.id === reading.choice?.id;
    const pick = button({
        label: lessonLabel(lesson),
        attrs: {
            'aria-pressed': String(isSelected),
        },
        className: CLASSES.lessonOption,
    });
    pick.dataset.lessonId = lesson.id;
    pick.dataset.lessonKind = lesson.kind;
    pick.addEventListener('click', () =>
    {
        reading.choice = lesson;
        drawLessons(reading, view);
        showDetail(reading, view);
        view.choices.querySelector(`[data-lesson-id="${lesson.id}"]`)?.focus();
    });
    return pick;
}

function drawLessons(reading, view)
{
    const { plan } = reading;
    view.summary.textContent = summaryText(plan);
    view.choices.replaceChildren();
    const query = view.search.value.trim().toLowerCase();
    const shown = plan.lessons.filter((row) => row.name.toLowerCase().includes(query));
    for (const lesson of shown)
    {
        view.choices.appendChild(buildLessonButton(
            reading,
            view,
            lesson,
        ));
    }
    const emptyText = shown.length
        ? ''
        : t(TEXT_IDS.empty);
    view.error.textContent = plan.reason || emptyText;
    view.confirm.disabled = !plan.ok || !reading.choice;
}

function finishReading(
    reading,
    view,
    { close, receipt },
)
{
    const { registries, plan } = reading;
    reading.committed = true;
    view.confirm.disabled = true;
    close();
    reading.onLearn(receipt);
    if (plan.def.learnClass)
    {
        showClassBookReceipt({
            registries,
            def: plan.def,
            receipt,
        });
    }
}

function commitReading(
    reading,
    view,
    close,
)
{
    if (reading.committed || !reading.choice)
    {
        return;
    }
    const readPlan = {
        ...reading.plan,
        choice: reading.choice,
    };
    const commitOptions = {
        inCombat: reading.inCombat,
        settings: reading.settings,
    };
    try
    {
        const receipt = commitSkillBookRead(
            reading.registries,
            reading.run,
            readPlan,
            commitOptions,
        );
        finishReading(
            reading,
            view,
            { close, receipt },
        );
    }
    catch (failure)
    {
        view.error.textContent = failure.message;
    }
}

function wireControls(
    reading,
    view,
    close,
)
{
    view.trackSelect.addEventListener('change', () =>
    {
        const {
            registries,
            run,
            id,
            inCombat,
        } = reading;
        const readOptions = {
            inCombat,
            skillId: view.trackSelect.value,
        };
        reading.plan = skillBookReadPlan(
            registries,
            run,
            id,
            readOptions,
        );
        reading.choice = null;
        drawLessons(reading, view);
        showDetail(reading, view);
    });
    view.search.addEventListener('input', () => drawLessons(reading, view));
    view.confirm.addEventListener('click', () =>
        commitReading(
            reading,
            view,
            close,
        ));
}

function buildReadingBody(plan, view)
{
    return el(
        'div',
        { class: CLASSES.readingBody },
        [
            renderBookArt(plan.def, { className: CLASSES.art }),
            view.summary,
            el('label', { for: TRACK_SELECT_ID, text: t(TEXT_IDS.track) }),
            view.trackSelect,
            el('p', { class: CLASSES.rarity, text: t(TEXT_IDS.rarity) }),
            view.search,
            el(
                'div',
                { class: CLASSES.columns },
                [view.choices, view.detail],
            ),
            view.error,
        ],
    );
}

function receiptBody(
    registries,
    def,
    receipt,
)
{
    const learnedId = receipt.classLearned
        ? TEXT_IDS.classLearned
        : TEXT_IDS.knownClass;
    const body = el(
        'div',
        { class: CLASSES.readingBody },
        [
            renderBookArt(def, { className: CLASSES.art }),
            el('p', { text: t(TEXT_IDS.xpAwarded, { xp: receipt.gained }) }),
            el('p', { text: t(learnedId) }),
        ],
    );
    const bonusCard = receipt.bonuses.card;
    if (!bonusCard)
    {
        body.append(el('p', { text: t(TEXT_IDS.noBonus) }));
        return body;
    }
    body.append(el('p', { text: t(TEXT_IDS.cardAwarded, { name: bonusCard.name }) }));
    const awardedCard = {
        cardId: bonusCard.id,
        upgraded: false,
    };
    body.append(renderCard(
        registries,
        awardedCard,
        { inspectReadOnly: true },
    ));
    if (bonusCard.destination === SIDEBOARD_DESTINATION)
    {
        body.append(el('p', { text: t(TEXT_IDS.sideboard) }));
    }
    return body;
}

function showClassBookReceipt({
    registries,
    def,
    receipt,
})
{
    activeClose?.();
    const {
        panel,
        close,
        show,
    } = buildBookDoor({
        ...RECEIPT_DOOR,
        component: UI.bookReceipt,
    });
    const body = receiptBody(
        registries,
        def,
        receipt,
    );
    const done = button({ label: t(TEXT_IDS.done) });
    done.addEventListener('click', close);
    const head = ModalHead({
        title: t(TEXT_IDS.complete),
        titleId: RECEIPT_DOOR.titleId,
        onClose: close,
    });
    panel.append(
        head,
        body,
        ModalFooter({ primary: done }),
    );
    show();
    done.focus();
}

function createReading({
    registries,
    run,
    id,
    inCombat = false,
    settings = {},
    onLearn = () =>
    {},
})
{
    const plan = skillBookReadPlan(
        registries,
        run,
        id,
        { inCombat },
    );
    return {
        registries,
        run,
        id,
        inCombat,
        settings,
        onLearn,
        plan,
        choice: plan.def?.learnClass
            ? plan.lessons[0]
            : null,
        committed: false,
    };
}

function mountReadingDoor(reading)
{
    const { plan, id } = reading;
    const door = buildBookDoor({
        ...LEARNING_DOOR,
        component: UI.bookLearning,
    });
    const head = ModalHead({
        title: t(TEXT_IDS.title, { name: plan.def?.name || id }),
        titleId: LEARNING_DOOR.titleId,
        onClose: door.close,
    });
    const view = buildControls(plan, door.close);
    wireControls(
        reading,
        view,
        door.close,
    );
    view.summary = el('p');
    const body = buildReadingBody(plan, view);
    const footer = ModalFooter({ secondary: [view.cancel], primary: view.confirm });
    door.panel.append(
        head,
        body,
        footer,
    );
    return {
        ...door,
        view,
    };
}

export function OpenBookLearning(bookOptions)
{
    activeClose?.();
    const reading = createReading(bookOptions);
    const {
        close,
        show,
        view,
    } = mountReadingDoor(reading);
    show();
    drawLessons(reading, view);
    showDetail(reading, view);
    view.search.focus();
    return close;
}
