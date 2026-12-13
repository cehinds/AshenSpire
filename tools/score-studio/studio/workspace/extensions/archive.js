import zip from './zip.json' with { type: 'json' };
import config from './designer.json' with { type: 'json' };
import workshop from '../../../workshop/workshop.json' with { type: 'json' };
import { GameTransfer } from '../../../workshop/projects.js';
import { CompileComponent } from './model.js';

const {
    signatures,
    word,
    double,
} = zip;
const encoder = new TextEncoder();
const format = value =>
    JSON.stringify(
        value,
        null,
        workshop.indent,
    ) + workshop.break;

function checksum(bytes)
{
    let crc = zip.start;
    for (const byte of bytes)
    {
        crc ^= byte;
        for (let bit = 0; bit < zip.bits; bit++)
        {
            const mask = crc & 1
                ? zip.polynomial
                : 0;
            crc = (crc >>> 1) ^ mask;
        }
    }
    return (crc ^ zip.start) >>> 0;
}

function header(fields)
{
    const size = fields.reduce((sum, [width]) => sum + width, 0);
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    let offset = 0;
    for (const [width, value] of fields)
    {
        if (width === word)
        {
            view.setUint16(
                offset,
                value,
                true,
            );
        }
        else
        {
            view.setUint32(
                offset,
                value,
                true,
            );
        }
        offset += width;
    }
    return bytes;
}

// Stored ZIP entries are sufficient for small UTF-8 package sources.
function fileHeaders(
    name,
    bytes,
    offset,
)
{
    const attributes = [
        [word, zip.version],
        [word, zip.utf8],
        [word, 0],
        [word, 0],
        [word, zip.date],
        [double, checksum(bytes)],
        [double, bytes.length],
        [double, bytes.length],
        [word, name.length],
        [word, 0],
    ];
    const local = header([[double, signatures.file], ...attributes]);
    const directory = header([
        [double, signatures.directory],
        [word, zip.version],
        ...attributes,
        [word, 0],
        [word, 0],
        [word, 0],
        [double, 0],
        [double, offset],
    ]);
    return { local, directory };
}

function directoryEnd(
    files,
    index,
    offset,
)
{
    return header([
        [double, signatures.end],
        [word, 0],
        [word, 0],
        [word, files.size],
        [word, files.size],
        [double, index.reduce((sum, bytes) => sum + bytes.length, 0)],
        [double, offset],
        [word, 0],
    ]);
}

function archive(files)
{
    const contents = [];
    const index = [];
    let offset = 0;
    for (const [path, text] of files)
    {
        const name = encoder.encode(path);
        const bytes = encoder.encode(text);
        if (name.length > zip.narrowMax || bytes.length > zip.wideMax || offset > zip.wideMax)
        {
            throw new Error(zip.limit);
        }
        const { local, directory } = fileHeaders(
            name,
            bytes,
            offset,
        );
        contents.push(
            local,
            name,
            bytes,
        );
        index.push(directory, name);
        offset += local.length + name.length + bytes.length;
    }
    const end = directoryEnd(
        files,
        index,
        offset,
    );
    return new Blob([
        ...contents,
        ...index,
        end,
    ], { type: config.package.mime });
}

/**
 * Builds an installable package with a constant host loader and an independently editable document.
 * @param {object} data Component definition.
 * @param {object} installed Installed Workshop packages.
 * @returns {Blob} ZIP with catalog entry, example game, instructions and trusted runtime loader.
 */
export function ComponentArchive(data, installed)
{
    const { draft } = CompileComponent(data, installed);
    const paths = config.package;
    const folder = paths.root + data.manifest.id + paths.join;
    const registration = {
        source: paths.prefix + folder + paths.loader,
        style: paths.style,
        group: paths.group,
    };
    const files = new Map([
        [folder + paths.loader, paths.script.join(workshop.break) + workshop.break],
        [folder + paths.file, format(data)],
        [paths.registration, format(registration)],
        [paths.demo, GameTransfer(draft).text],
        [paths.readme, paths.instructions.join(workshop.break)],
    ]);
    return archive(files);
}
