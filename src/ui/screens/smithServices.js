// src/ui/screens/smithServices.js — the smith's card services, opened the
// same way from wherever a smith is standing (the Shrine, a merchant who
// rolled one). The screen that calls this owns the run and what happens
// after a commit; this module owns the reversible selection loop between
// the plan, the model and the modal, and the one commit call.
import {
    extractionPlan,
    installPlan,
    commitExtraction,
    commitInstall,
} from '../../model/cardExtraction.js';
import { mountServiceModel } from '../models/MountServiceModel.js';
import { shopSentence } from '../../model/shopKinds.js';
import { mountMountServiceModal } from '../components/mountServiceModal.js';

const EXTRACT_SERVICE = 'extract';
const DEFAULT_PLACE = 'shrine';
const REFUSAL_SENTENCE_PREFIX = 'blacksmith.refuse.extract.';
const EMPTY_SUMMARIES = Object.freeze({
    extract: 'Nothing you carry lends a card a smith can lift out.',
    install: 'No item has an open mount, or no deck card would fit one.',
});

function plural(count)
{
    return count === 1
        ? ''
        : 's';
}

function isExtract(service)
{
    return service === EXTRACT_SERVICE;
}

function plannerFor(service)
{
    return isExtract(service)
        ? extractionPlan
        : installPlan;
}

function costText(cost)
{
    return cost === 0
        ? 'Free'
        : `${cost} Smithing Stone${plural(cost)}`;
}

function offerSummary(plan, service)
{
    if (plan.refusal)
    {
        return shopSentence(`${REFUSAL_SENTENCE_PREFIX}${plan.refusal}`);
    }
    const candidateCount = plan.candidates.length;
    if (!candidateCount)
    {
        return isExtract(service)
            ? EMPTY_SUMMARIES.extract
            : EMPTY_SUMMARIES.install;
    }
    return `${costText(plan.cost)} · ${candidateCount} item${plural(candidateCount)} to work on.`;
}

function defaultCommit(session, chosen)
{
    const { registries, run } = session;
    if (isExtract(session.service))
    {
        return commitExtraction(
            registries,
            run,
            chosen.itemRef,
            chosen.mountKey,
        );
    }
    return commitInstall(
        registries,
        run,
        chosen.itemRef,
        chosen.mountKey,
        chosen.instanceId,
    );
}

function buildView(session)
{
    const view = mountServiceModel(
        session.registries,
        session.planner(session.registries, session.run),
        session.selection,
        {
            multiUse: session.multiUse,
            place: session.place,
        },
    );
    const properties = view.properties;
    session.displayedQuote = session.quote && properties.canConfirm
        ? session.quote({
            itemRef: properties.selected.itemRef,
            mountKey: properties.selectedMount.mountKey,
            instanceId: properties.selectedCard?.instanceId,
        })
        : null;
    return view;
}

function confirmSelection(session, chosen)
{
    let receipt;
    try
    {
        receipt = session.commit
            ? session.commit(chosen, session.displayedQuote)
            : defaultCommit(session, chosen);
    }
    catch (error)
    {
        if (!session.onError)
        {
            throw error;
        }
        session.onError(error);
        return;
    }
    session.onCommitted(receipt);
}

function selectionHandlers(session, refresh)
{
    return {
        onSelectItem: (itemRef) =>
        {
            session.selection = session.selection.itemRef === itemRef
                ? session.selection
                : { itemRef };
            refresh();
        },
        onSelectMount: (mountKey) =>
        {
            session.selection = { itemRef: session.selection.itemRef, mountKey };
            refresh();
        },
        onSelectCard: (instanceId) =>
        {
            session.selection = { ...session.selection, instanceId };
            refresh();
        },
    };
}

/**
 * How the screen decides whether to show a service at all. A service the
 * run's rules refuse (extraction in a Sealed or Draft run) is shown
 * unavailable with that reason, the blacksmith's sentence.
 */
export function MountServiceOffer(
    registries,
    run,
    service,
)
{
    const plan = plannerFor(service)(registries, run);
    return Object.freeze({
        service,
        plan,
        available: plan.candidates.length > 0,
        stones: plan.stones,
        cost: plan.cost,
        refusal: plan.refusal || null,
        summary: offerSummary(plan, service),
    });
}

function createSession({
    service,
    registries,
    run,
    multiUse = false,
    place = DEFAULT_PLACE,
    onCommitted,
    // A door with its own transaction (the blacksmith's quote-checked commit,
    // SPEC §14.4) hands it in; otherwise the smith's own commit runs.
    commit = null,
    quote = null,
    onError = null,
})
{
    return {
        service,
        registries,
        run,
        multiUse,
        place,
        onCommitted,
        commit,
        quote,
        onError,
        planner: plannerFor(service),
        selection: {},
        displayedQuote: null,
    };
}

/**
 * OpenMountService(host, { service, registries, run, meta, ... }) -> modal
 *
 * Selection is presentation state until Confirm: Back and Escape return with
 * the run byte-for-byte untouched. Confirm is the one commit, revalidated
 * by the model through the same plan the modal was drawn from.
 */
export function OpenMountService(host, options)
{
    const {
        registries,
        meta,
        returnFocusElement,
        onBack = () =>
        {},
    } = options;
    const session = createSession(options);
    const modal = mountMountServiceModal(
        host,
        buildView(session),
        {
            registries,
            meta,
            returnFocusElement,
            ...selectionHandlers(session, () => modal.update(buildView(session))),
            onBack,
            onConfirm: (chosen) => confirmSelection(session, chosen),
        },
    );
    return modal;
}

/** The one-line story of a receipt, for the map log and the merchant's counter. */
export function MountReceiptLine(receipt)
{
    if (!receipt)
    {
        return '';
    }
    const cost = receipt.spent
        ? ` Spent ${receipt.spent} Stone.`
        : '';
    return isExtract(receipt.service)
        ? `Extracted ${receipt.cardName} from ${receipt.itemName}.${cost}`
        : `Seated ${receipt.cardName} in ${receipt.itemName}.${cost}`;
}

/** @deprecated Use MountServiceOffer. */
export const mountServiceOffer = MountServiceOffer;

/** @deprecated Use OpenMountService. */
export const openMountService = OpenMountService;

/** @deprecated Use MountReceiptLine. */
export const mountReceiptLine = MountReceiptLine;
