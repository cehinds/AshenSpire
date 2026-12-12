// Asks the local Studio server to open the host's folder dialog (route: studio/chooseFolder.json)
// and returns { ok, path } or { ok: false, cancelled } or { ok: false, error }. The server and
// the app's own dialog are not the browser's, so a web page cannot read a real path any other way.
import config from '../../studio/chooseFolder.json' with { type: 'json' };

const {
    http,
    reply,
    request,
} = config;

function failure(message)
{
    return {
        [reply.ok]: false,
        [reply.error]: message,
    };
}

function postOptions(initial)
{
    return {
        method: http.post,
        headers: { [http.typeHeader]: http.jsonType },
        body: JSON.stringify({ [request.initial]: initial }),
    };
}

/** Opens the folder dialog, starting in `initial` when it is a usable folder. fetchFn is for tests. */
export async function ChooseFolder(initial = '', fetchFn = globalThis.fetch)
{
    try
    {
        const response = await fetchFn(config.endpoint, postOptions(initial));
        return await response.json();
    }
    catch (error)
    {
        return failure(error.message);
    }
}
