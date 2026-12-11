// Reads the ids a headless run confirms, so a host can pass them to Dispatch as confirmIds.
import config from './commandsConfig.json' with { type: 'json' };

/**
 * The command ids named by every confirm flag in a command line.
 * @param {string[]} argv Command-line arguments, without node and the script.
 * @returns {string[]} The confirmed ids, in order, without repeats.
 */
export function ConfirmIdsFromArgs(argv)
{
    const confirmIds = argv.flatMap((argument, index) =>
    {
        const value = argv[index + 1];
        const isConfirm = argument === config.confirmFlag && value !== undefined;

        return isConfirm
            ? [value]
            : [];
    });

    return [...new Set(confirmIds)];
}
