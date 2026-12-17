// The toast forms the deploy controls share: success and info lines, an error that stays until
// closed and offers Retry, and a success with one inline action.
import topbarConfig from './deployTopbar.json' with { type: 'json' };
import { Toast } from './toast.js';

const { tones: Tone } = topbarConfig;

export function NotifyInfo(message)
{
    Toast(message, { tone: Tone.info });
}

export function NotifySuccess(message, action = null)
{
    Toast(
        message,
        {
            tone: Tone.success,
            actionLabel: action?.label,
            onAction: action?.run,
        },
    );
}

/** An error toast that stays until closed; `retry` ({ label, run }) adds a Retry button. */
export function NotifyError(message, retry = null)
{
    Toast(
        message,
        {
            tone: Tone.error,
            durationMs: topbarConfig.errorToastDurationMs,
            actionLabel: retry?.label,
            onAction: retry?.run,
        },
    );
}
