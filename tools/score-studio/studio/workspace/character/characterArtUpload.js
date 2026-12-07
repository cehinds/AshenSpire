// Uploads dropped/picked character art images to the local Studio server (/ __studio/upload-art),
// returning a clean relative assets/... path when writable, or falling back to the local data URL.
import config from './characterConfig.json' with { type: 'json' };

const { endpoints, strings } = config;

/** Attempts to save an image data URL on the local Studio server; falls back to dataUrl offline. */
export async function UploadCharacterArt({
    characterId,
    slot,
    fileName,
    dataUrl,
})
{
    if (typeof fetch !== typeof UploadCharacterArt || !dataUrl)
    {
        return {
            file: fileName || strings.empty,
            dataUrl: dataUrl || strings.empty,
            uploaded: false,
        };
    }
    try
    {
        const response = await fetch(endpoints.uploadArt, {
            method: endpoints.postMethod,
            headers: {
                [endpoints.contentTypeHeader]: endpoints.jsonContentType,
            },
            body: JSON.stringify({
                characterId,
                slot,
                fileName,
                dataUrl,
            }),
        });
        if (!response.ok)
        {
            return {
                file: fileName || strings.empty,
                dataUrl,
                uploaded: false,
            };
        }
        const payload = await response.json();
        if (payload?.ok && payload.path)
        {
            return {
                file: payload.path,
                dataUrl: strings.empty,
                uploaded: true,
            };
        }
    }
    catch
    {
        // Offline or read-only server: keep local data URL preview in Studio draft.
    }
    return {
        file: fileName || strings.empty,
        dataUrl,
        uploaded: false,
    };
}
