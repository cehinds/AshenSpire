// What the Desktop panel shows for each bridge answer: labels, button states and summaries.
import { StudioText } from './studioText.js';

export const UpdateStatus = Object.freeze(
    {
        current: 'current',
        available: 'available',
        shellRequired: 'shell-required',
        error: 'error',
    },
);
export const UpdateStep = Object.freeze(
    {
        check: 'check',
        install: 'install',
    },
);
export const Mode = Object.freeze(
    {
        workspace: 'workspace',
        repo: 'repo',
    },
);
export const Tone = Object.freeze(
    {
        neutral: 'neutral',
        good: 'good',
        warn: 'warn',
    },
);
const HOVER_LINE_SEPARATOR = '\n';

function checkState(text, tone)
{
    return {
        text,
        tone,
        step: UpdateStep.check,
        buttonLabel: StudioText('desktopPanel.update.button'),
    };
}

function availableText(check, channel)
{
    return StudioText(
        'desktopPanel.update.available',
        {
            channel,
            version: check.latest?.version ?? '',
        },
    );
}

export function VersionLabel(info)
{
    return StudioText(
        'desktopPanel.panel.versionValue',
        {
            version: info.version,
            channel: info.installedChannel || info.channel,
        },
    );
}

export function VersionHover(info)
{
    return StudioText('desktopPanel.panel.versionHover', { commit: info.commit });
}

export function ChannelOptions(info)
{
    return (info.channels || []).map((channel) => ({
        value: channel.id,
        label: channel.label || channel.id,
        selected: channel.id === info.channel,
    }));
}

export function ModeLabel(mode)
{
    return mode === Mode.repo
        ? StudioText('desktopPanel.mode.repo')
        : StudioText('desktopPanel.mode.workspace');
}

export function ModeOptions(info)
{
    return [Mode.workspace, Mode.repo].map((mode) => ({
        value: mode,
        label: ModeLabel(mode),
        selected: mode === info.mode,
    }));
}

// The status text, button label, next step and tone for the last check (null before a check).
export function UpdateRowState(check, channel)
{
    if (!check)
    {
        return checkState(StudioText('desktopPanel.update.idle'), Tone.neutral);
    }
    if (check.status === UpdateStatus.current)
    {
        return checkState(StudioText('desktopPanel.update.current'), Tone.good);
    }
    if (check.status === UpdateStatus.available)
    {
        return checkState(availableText(check, channel), Tone.good);
    }
    if (check.status === UpdateStatus.shellRequired)
    {
        return {
            text: StudioText('desktopPanel.update.shellRequired'),
            tone: Tone.warn,
            step: UpdateStep.install,
            buttonLabel: StudioText('desktopPanel.update.installerButton'),
        };
    }
    return checkState(check.message || StudioText('desktopPanel.update.failed'), Tone.warn);
}

export function UpdateConfirmText(check, channel)
{
    return StudioText(
        'desktopPanel.confirm.update',
        {
            channel,
            version: check.latest?.version ?? '',
        },
    );
}

export function RepoFolderLabel(info)
{
    return info.repoFolder || StudioText('desktopPanel.repo.none');
}

// Copy edits needs a linked repo; the reason shows on hover while it is off.
export function CopyButtonState(info)
{
    const disabled = !info.repoFolder;
    return {
        disabled,
        title: disabled
            ? StudioText('desktopPanel.copy.noRepo')
            : '',
    };
}

// The "Copied N, conflicts M" line and the conflicted paths for its hover.
export function CopySummary(result)
{
    const copied = result.copied || [];
    const conflicts = result.conflicts || [];
    return {
        text: StudioText(
            'desktopPanel.copy.result',
            {
                copied: copied.length,
                conflicts: conflicts.length,
            },
        ),
        hover: conflicts.join(HOVER_LINE_SEPARATOR),
        tone: conflicts.length
            ? Tone.warn
            : Tone.good,
    };
}

// "Kept your N edited files" with the paths for the hover; null when nothing was kept.
export function KeptSummary(kept)
{
    const paths = kept || [];
    if (!paths.length)
    {
        return null;
    }
    return {
        text: paths.length === 1
            ? StudioText('desktopPanel.kept.one')
            : StudioText('desktopPanel.kept.many', { count: paths.length }),
        hover: paths.join(HOVER_LINE_SEPARATOR),
    };
}
