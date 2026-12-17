// Reads and writes the card icon rail config file through the Game content API, the same
// path the Game content tab saves by. Without the local server the game's own copy is shown.
import { balance } from '../../../src/content/balance.js';
import { ContentApi } from '../contentEditor/contentApi.js';
import apiConfig from '../contentEditor/contentApi.json' with { type: 'json' };
import viewTable from './cardIconsView.json' with { type: 'json' };
import {
    CloneValue,
    ParseDocument,
    SerializeDocument,
} from './cardIconsModel.js';

export class CardIconsStore
{
    constructor()
    {
        this.api = new ContentApi(apiConfig);
        this.savedText = '';
        this.reachable = false;
    }

    /** The file as the server holds it, or the game's compiled copy when the server is away. */
    async Load()
    {
        try
        {
            this.savedText = await this.api.ReadFile(viewTable.filePath);
            this.reachable = true;
            return ParseDocument(this.savedText);
        }
        catch
        {
            this.reachable = false;
            const compiled = CloneValue(balance.cardIconRail);
            this.savedText = SerializeDocument(compiled);
            return compiled;
        }
    }

    /** The text a document would be written as. */
    TextOf(railDocument)
    {
        return SerializeDocument(railDocument);
    }

    /** Writes the document; refused when the file changed on disk since it was read. */
    async Save(railDocument)
    {
        const text = this.TextOf(railDocument);
        await this.api.SaveFile(viewTable.filePath, text, this.savedText);
        this.savedText = text;
        return ParseDocument(text);
    }
}
