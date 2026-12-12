// Finds a file of the project's game content by the end of its path, so no game folder is named
// here: the content map holds the full path, the config holds only what the path ends with.

/**
 * The path in the project's content that ends with the given text.
 * @param {object} content The project's game content, path to text.
 * @param {string} ending The end of the wanted path.
 * @returns {string | undefined} The full path, or undefined when no file ends so.
 */
export function ContentPathEnding(content, ending)
{
    return Object.keys(content ?? {}).find((path) => path.endsWith(ending));
}

/**
 * The full paths for a map of names to path endings.
 * @param {object} content The project's game content, path to text.
 * @param {object} endings Name to the end of the file's path.
 * @returns {object} Name to the full path, absent when the project has no such file.
 */
export function ContentPaths(content, endings)
{
    return Object.fromEntries(Object.entries(endings)
        .map(([name, ending]) => [name, ContentPathEnding(content, ending)]));
}
