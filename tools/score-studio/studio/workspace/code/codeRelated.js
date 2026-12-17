// The hook for related code: a provider (the code index) gives the files that use a record, and
// "JSON and related code" opens them beside the record's JSON. With no provider nothing opens.
const providers = [];
const NO_FILES = [];

/** Registers provider({ kind, ref, file }) -> explorer files to open as related; returns its remover. */
export function RegisterRelatedCodeProvider(provider)
{
    providers.push(provider);
    return () =>
    {
        const at = providers.indexOf(provider);
        if (at >= 0)
        {
            providers.splice(at, 1);
        }
    };
}

/** The related files of a record from every provider, each file once. */
export function RelatedCodeFiles(record)
{
    const files = providers.flatMap((provider) => provider(record) ?? NO_FILES);
    return files.filter((file, at) => files.findIndex((other) => other.path === file.path) === at);
}
