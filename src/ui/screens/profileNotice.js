// src/ui/screens/profileNotice.js — the handle on the drawer (#67, property 5).
//
// This is the screen a person sees on the worst morning they will ever have
// with this game: the one where their profile would not read. Saga's floor
// (commons/save-and-loss.md P1/P3/P4) is the contract.
//
// THE WORDS ARE SUNNA'S, pasted from her gate
// (gamedesign/sunna/log/2026/2026-08-07_the-worst-morning-rendered.md). She
// drove this screen at 390 px and found three blocking defects; where her copy
// and my earlier draft disagreed, hers is what shipped. I own the structure and
// which action is wired to what, and every fact on screen still comes from
// saves.profileStatus() / listArchives() rather than being re-derived here.
//
// The three states this renders, and why they differ:
//   corrupt/older — the bytes could not be read. Restore, export, not now.
//   newer         — the bytes are FINE, just from the future. The correct
//                   primary action is TO DO NOTHING, so that is the first
//                   button and it is not destructive (Sunna D1).
//   (empty/ok/migrated/recovered never reach this screen at all.)
//
// ON THE KIT: a decision door standing on the page (body C) — Title·L and
// the ornament ask, Prose says what happened, a DetailCard says what survived
// and where it is, the ButtonRow carries the ways on, a second row the one
// destructive way, a Fold the support detail. The irreversible act opens the
// kit's sm door through openModal. The hooks the instruments read
// (`.profile-notice`, `.restore`/`.export`/`.notnow`/`.keep`/`.fresh`,
// `.result`, `.confirm-fresh`, `.cancel`/`.go`) ride on kit parts.

import {
    el,
    pageDoor,
    decide,
    prose,
    detailCard,
    statusText,
    button,
    buttonRow,
    fold,
    openModal,
} from '../kit/index.js';

const NEWER_STATE = 'newer';
const BYTES_PER_KILOBYTE = 1024;
const OBJECT_URL_REVOKE_DELAY_MS = 1000;
const EXPORT_FILE_PREFIX = 'ashen-spire-profile-';
const EXPORT_FILE_EXTENSION = '.json';
const EXPORT_MIME_TYPE = 'application/json';
const MISSING_COUNT = '—';
const DOOR_SIZE = 'md';
const CONFIRM_SIZE = 'sm';
const CONFIRM_FOOT_SIZE = 'medium';
const NOTICE_CLASSES = Object.freeze({
    screen: 'screen profile-notice',
    keep: 'keep',
    notNow: 'notnow',
    restore: 'restore',
    'export': 'export',
    fresh: 'fresh',
    result: 'result',
    lead: 'lead',
    strongLead: 'as-prose lead',
    kept: 'kept',
    where: 'where',
    actions: 'actions',
    destructiveActions: 'actions destructive',
    support: 'support',
    cancel: 'cancel',
    go: 'danger go',
    confirmBox: 'confirm-box',
    confirmVeil: 'confirm-fresh',
});
const FRESH_SELECTOR = '.fresh';
const WEIGHTS = Object.freeze({
    primary: 'primary',
    danger: 'danger',
});
const ROW_SIZES = Object.freeze({
    long: 'long',
    fill: 'fill',
});
const DATE_FORMAT = Object.freeze({
    day: 'numeric',
    month: 'long',
});
const TIME_FORMAT = Object.freeze({
    hour: 'numeric',
    minute: '2-digit',
});

// Human time, not a log line: "7 August, 5:09 AM" (Sunna). Second-precision and
// locale-ambiguous slashes read as machine output at the worst moment.
function humanTime(isoTime)
{
    if (!isoTime)
    {
        return null;
    }
    const moment = new Date(isoTime);
    if (Number.isNaN(moment.getTime()))
    {
        return null;
    }
    const date = moment.toLocaleDateString(undefined, DATE_FORMAT);
    const time = moment.toLocaleTimeString(undefined, TIME_FORMAT);
    return `${date}, ${time}`;
}

function humanSize(bytes)
{
    if (!bytes)
    {
        return null;
    }
    return bytes < BYTES_PER_KILOBYTE
        ? `${bytes} bytes`
        : `${Math.round(bytes / BYTES_PER_KILOBYTE)} KB`;
}

// What survived, in the player's terms. A partial read is still worth showing:
// "something survived" is the difference between grief and panic (Saga P4b).
function readKept(archive)
{
    if (!archive)
    {
        return null;
    }
    try
    {
        const parsed = JSON.parse(archive.save);
        const progress = parsed && parsed.progress;
        if (!progress)
        {
            return null;
        }
        return {
            runs: progress.runs,
            wins: progress.wins,
            unlocked: (parsed.unlocked || []).length,
        };
    }
    catch
    {
        return null; // unreadable is the NORMAL case here; say nothing rather than guess
    }
}

// The screen must say WHERE (Sunna D6): the fact of preservation is the
// comfort, and it is thin if we can't point at anything.
function whereLine(isNewer, listed)
{
    if (isNewer)
    {
        return 'Stored with this game’s data on this device.';
    }
    const when = humanTime(listed && listed.at);
    const size = humanSize(
        listed
            ? listed.bytes
            : null,
    );
    return [
        when && `Set aside ${when}`,
        size,
        'stored with this game’s data on this device.',
    ]
        .filter(Boolean)
        .join(' · ');
}

function buildActions(isNewer)
{
    const leave = isNewer
        ? button({
            label: 'Keep it and close',
            weight: WEIGHTS.primary,
            className: NOTICE_CLASSES.keep,
        })
        : button({ label: 'Not now', className: NOTICE_CLASSES.notNow });
    const restore = isNewer
        ? null
        : button({
            label: 'Try to restore',
            weight: WEIGHTS.primary,
            className: NOTICE_CLASSES.restore,
        });
    const exportButton = button({
        label: 'Save a copy to a file',
        className: NOTICE_CLASSES.export,
    });
    const fresh = button({
        label: isNewer
            ? 'Start a new profile anyway'
            : 'Start a new profile',
        weight: WEIGHTS.danger,
        className: NOTICE_CLASSES.fresh,
    });
    const result = statusText('', { class: NOTICE_CLASSES.result, role: 'status' });
    return {
        leave,
        restore,
        exportButton,
        fresh,
        result,
    };
}

function leadParagraphs(isNewer)
{
    if (!isNewer)
    {
        return [prose('So we’ve set it aside instead of deleting it. It’s still here.', {
            class: NOTICE_CLASSES.lead,
        })];
    }
    return [
        prose(
            'It was saved by a newer build of Ashen Spire. We’ve left it exactly as it is '
                + 'rather than risk changing it. Nothing has been altered or deleted.',
            { class: NOTICE_CLASSES.lead },
        ),
        el(
            'p',
            { class: NOTICE_CLASSES.strongLead },
            el('strong', { text: 'Update Ashen Spire to open it again.' }),
        ),
    ];
}

function profileCardName(kept, isNewer)
{
    if (kept)
    {
        const runs = kept.runs ?? MISSING_COUNT;
        const wins = kept.wins ?? MISSING_COUNT;
        return `${runs} runs · ${wins} wins · ${kept.unlocked} unlocks`;
    }
    return isNewer
        ? 'Untouched'
        : 'Set aside';
}

function profileCard(
    kept,
    isNewer,
    where,
)
{
    return detailCard({
        eyebrow: 'Your profile',
        name: profileCardName(kept, isNewer),
        line: kept
            ? 'Saved'
            : '',
        meta: where,
        muted: !kept,
        attrs: {
            class: kept
                ? NOTICE_CLASSES.kept
                : NOTICE_CLASSES.where,
        },
    });
}

// The way forward stands alone on its own rung; the two quiet ways share the
// next; the one destructive way is last and never widest.
function actionRows(actions, isNewer)
{
    const quietButtons = [
        actions.exportButton,
        isNewer
            ? null
            : actions.leave,
    ].filter(Boolean);
    return [
        buttonRow({
            size: ROW_SIZES.long,
            buttons: [actions.restore || actions.leave],
            className: NOTICE_CLASSES.actions,
        }),
        buttonRow({
            size: ROW_SIZES.fill,
            buttons: quietButtons,
            className: NOTICE_CLASSES.actions,
        }),
        buttonRow({
            size: ROW_SIZES.long,
            buttons: [actions.fresh],
            className: NOTICE_CLASSES.destructiveActions,
        }),
    ];
}

function supportFold(reason)
{
    if (!reason)
    {
        return null;
    }
    return fold({
        label: 'Details for support',
        className: NOTICE_CLASSES.support,
        children: [el('code', { text: reason })],
    });
}

function noticeBody({
    isNewer,
    kept,
    where,
    actions,
    reason,
})
{
    return decide({
        title: isNewer
            ? 'This profile is from a newer version'
            : 'We couldn’t read your profile',
        children: [
            ...leadParagraphs(isNewer),
            profileCard(
                kept,
                isNewer,
                where,
            ),
            ...actionRows(actions, isNewer),
            actions.result,
            supportFold(reason),
        ],
    });
}

function noticeDoor(body, isNewer)
{
    return pageDoor({
        eyebrow: 'Profile',
        title: isNewer
            ? 'A newer version'
            : 'Couldn’t be read',
        size: DOOR_SIZE,
        body,
        attrs: {
            'aria-label': isNewer
                ? 'This profile is from a newer version'
                : 'We couldn’t read your profile',
        },
    });
}

function wireRestore(notice)
{
    notice.actions.restore.addEventListener('click', async () =>
    {
        const restored = await notice.saves.restoreProfile(notice.status.archiveId);
        if (restored.ok)
        {
            notice.onContinue();
            return;
        }
        // Sunna's line, verbatim — the raw parser error goes to the support
        // disclosure, never into the sentence (her D2).
        notice.say(
            'That didn’t work. Those bytes still can’t be read. Nothing was lost by trying: '
                + 'your copy is exactly where it was, and you can still save it to a file.',
        );
    });
}

function downloadText(text, fileStem)
{
    const blob = new Blob([text], { type: EXPORT_MIME_TYPE });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${EXPORT_FILE_PREFIX}${fileStem}${EXPORT_FILE_EXTENSION}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_REVOKE_DELAY_MS);
}

// Export works in EVERY state: from the archive when there is one, from the
// live profile when there isn't (the newer case — where it matters most).
function wireExport(notice)
{
    const {
        saves,
        archive,
        status,
    } = notice;
    notice.actions.exportButton.addEventListener('click', () =>
    {
        const text = archive
            ? saves.exportArchive(archive.id)
            : saves.exportProfile();
        if (!text)
        {
            notice.say('There’s nothing to save to a file yet.');
            return;
        }
        downloadText(text, (archive && archive.id) || status.state);
        notice.say('Saved. Keep that file somewhere safe.');
    });
}

// A REAL focus trap (Sunna D9): the shell's page lock hides the notice behind
// the dialog and keeps Tab and focus inside it.
function openFreshConfirm(
    notice,
    cancel,
    go,
)
{
    return openModal({
        size: CONFIRM_SIZE,
        className: NOTICE_CLASSES.confirmBox,
        eyebrow: 'Profile',
        title: 'Start a new profile?',
        closeLabel: 'Close',
        body: decide({
            children: [
                prose(
                    'Your old one is set aside. This doesn’t delete it. '
                        + 'You can come back to it any time from Profile on the title screen.',
                ),
            ],
        }),
        secondary: [cancel],
        primary: go,
        footSize: CONFIRM_FOOT_SIZE,
        opener: notice.actions.fresh,
        onClose: () =>
        {
            // The cursor comes back to where it left.
            notice.app.querySelector(FRESH_SELECTOR)?.focus();
        },
    });
}

// The one irreversible action, behind a second act (Sunna D3): it must be
// impossible to do by pressing the obvious button quickly.
function wireFresh(notice)
{
    notice.actions.fresh.addEventListener('click', () =>
    {
        const cancel = button({ label: 'Not yet', className: NOTICE_CLASSES.cancel });
        const go = button({
            label: 'Start fresh',
            weight: WEIGHTS.primary,
            className: NOTICE_CLASSES.go,
        });
        const confirmDoor = openFreshConfirm(
            notice,
            cancel,
            go,
        );
        confirmDoor.veil.classList.add(NOTICE_CLASSES.confirmVeil);
        cancel.addEventListener('click', confirmDoor.close);
        go.addEventListener('click', async () =>
        {
            // Archives the old bytes first (save.js) — Vira D1.
            const created = await notice.saves.startNewProfile();
            if (!created.ok)
            {
                notice.say('The new profile could not be saved. Your existing copy is preserved.');
                return;
            }
            notice.onContinue();
        });
        cancel.focus(); // the safe option holds the cursor
    });
}

function wireActions(notice)
{
    notice.say = (message) =>
    {
        notice.actions.result.textContent = message;
    };
    // "Not now" / "Keep it and close" — the non-destructive exit (Sunna D1/D4).
    // Nothing is written and the quarantine stays on.
    notice.actions.leave.addEventListener('click', () => notice.onContinue());
    if (notice.actions.restore)
    {
        wireRestore(notice);
    }
    wireExport(notice);
    wireFresh(notice);
}

// ONLY this profile's own archive, never "the most recent archive in the
// drawer" (Vira D2). In the newer state there is deliberately no archive.
function ownArchive(saves, status)
{
    if (!status.archiveId)
    {
        return { archive: null, listed: null };
    }
    const archive = saves.getArchive(status.archiveId);
    const listed = saves.listArchives().find((entry) => entry.id === status.archiveId);
    return { archive, listed };
}

function renderNotice(
    app,
    body,
    isNewer,
)
{
    const door = noticeDoor(body, isNewer);
    app.innerHTML = '';
    app.appendChild(el(
        'div',
        { class: NOTICE_CLASSES.screen },
        door,
    ));
}

/**
 * MountProfileNotice(app, { saves, status, onContinue }) → void
 * Rendered only when saves.profileStatus().ok === false.
 */
export function MountProfileNotice(app, {
    saves,
    status,
    onContinue,
})
{
    const isNewer = status.state === NEWER_STATE;
    const { archive, listed } = ownArchive(saves, status);
    const kept = readKept(archive);
    const where = whereLine(isNewer, listed);
    const actions = buildActions(isNewer);
    const body = noticeBody({
        isNewer,
        kept,
        where,
        actions,
        reason: status.reason,
    });
    renderNotice(
        app,
        body,
        isNewer,
    );

    wireActions({
        app,
        saves,
        status,
        onContinue,
        archive,
        actions,
    });

    // Something is ALWAYS focused; restore takes the cursor where it exists, and in
    // the newer state "Keep it and close" does. The destructive button never does.
    (actions.restore || actions.leave || actions.exportButton).focus();
}

/** @deprecated Use MountProfileNotice. */
export const mountProfileNotice = MountProfileNotice;
