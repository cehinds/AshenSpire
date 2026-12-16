import config from '../models/playerSourcePreviewConfig.json' with { type: 'json' };
import protocol from '../../model/playerSourceContextProtocol.json' with { type: 'json' };
import { playerPlacementRules as rules } from '../../content/generated/playerPlacementRules.js';
import { KnownPlayerFrames, PlayerFramesForClass } from '../models/PlayerFrameCatalog.js';
import { CreateOriginalPlayerSourceContext } from '../models/OriginalPlayerSourceContext.js';
import {
    PlayerPreviewDefaultGroups,
    PlayerPreviewDefaultFrame,
    PlayerPreviewProfileChoices,
} from '../models/PlayerSourcePreviewModel.js';
import { PlayerSourceImage, PlayerSourceResource } from '../models/PlayerSourceResource.js';
import { CreatePlayerSourceController } from './PlayerSourceController.js';
import { LoadOriginalPlayerRaster } from './OriginalPlayerRasterLoader.js';
import { alternativeArtUrl } from '../alternativeArt.js';
import { ART_SOURCE_EVENT } from '../highResArt.js';

/**
 * Owns the same complete source controller used by combat for one explicit Studio profile pair.
 * @param {object} options Class/profile pair, source-state observer and normal loader dependencies.
 * @returns {object|null} Shared bank owner, or null for an unsupported actor.
 */
export function CreatePlayerSourcePreview({
    classId,
    weaponProfile = null,
    smashProfile = null,
    rasterTier = config.fullTier,
    onChange = () =>
    {},
    controllerOptions = {},
})
{
    const raw = CreateOriginalPlayerSourceContext({ classId, weaponProfile, smashProfile });
    if (!raw)
    {
        return null;
    }
    const frames = KnownPlayerFrames();
    const originalPaths = new Set(raw.sourceContext.originalPaths);
    const resolveUrl = controllerOptions.resolveUrl || alternativeArtUrl;
    const loadOriginal = controllerOptions.loadOriginal || LoadOriginalPlayerRaster;
    let tier = rasterTier;
    let disposed = false;
    let controller;

    function requestedOriginal(path)
    {
        return tier === rules.preview.mobileTier && originalPaths.has(path) && frames[path]?.lite
            ? frames[path].lite
            : path;
    }

    function changed()
    {
        if (!disposed)
        {
            onChange();
        }
    }

    controller = CreatePlayerSourceController({
        ...controllerOptions,
        originalContext: raw,
        resolveUrl: path => resolveUrl(requestedOriginal(path)),
        loadOriginal: (descriptor, signal) =>
            loadOriginal({
                ...descriptor,
                fallbackUrl: requestedOriginal(descriptor.path) !== descriptor.path
                    ? resolveUrl(descriptor.path)
                    : descriptor.fallbackUrl,
            }, signal),
        onReady: () => controller.settle(),
        onCommit: changed,
        onState: changed,
    });

    function refresh(nextTier = tier)
    {
        if (disposed)
        {
            return Promise.resolve(false);
        }
        tier = nextTier;
        return controller.refresh({
            rasterTier: tier === rules.preview.mobileTier ? rules.lightArtTier : config.fullTier,
        });
    }

    function decoded(context, frame)
    {
        const image = PlayerSourceImage(PlayerSourceResource(context, frame));
        return image?.naturalWidth > rules.preview.zero
            && image?.naturalHeight > rules.preview.zero;
    }

    function paintable({ defaultAliases } = {})
    {
        const context = controller.current;
        if (!decoded(context, context.assembly.frames[rules.preview.readyPose]))
        {
            return false;
        }
        return !defaultAliases
            || defaultAliases.every((alias, frameIndex) =>
                decoded(
                    context,
                    PlayerPreviewDefaultFrame(context, {
                        groupOrigin: config.groupOrigins.virtual,
                        defaultAliases,
                        frameIndex,
                    }),
                )
            );
    }

    const onArtSource = () =>
    {
        void refresh();
    };
    globalThis.document?.addEventListener?.(ART_SOURCE_EVENT, onArtSource);
    return Object.freeze({
        get current()
        {
            return controller.current;
        },
        get state()
        {
            return controller.state;
        },
        get rasterTier()
        {
            return tier;
        },
        get paintable()
        {
            return paintable();
        },
        canPaint: paintable,
        refresh,
        defaults: (context, options) =>
            PlayerPreviewDefaultGroups(
                context || controller.current,
                options,
            ),
        acquire(selection)
        {
            if (disposed || !paintable(selection))
            {
                return undefined;
            }
            const lease = controller.acquire(config.owner);
            let released = false;
            return lease && {
                context: lease.context,
                release()
                {
                    if (!released)
                    {
                        released = true;
                        controller.release(lease);
                        controller.settle();
                    }
                },
            };
        },
        dispose()
        {
            if (!disposed)
            {
                disposed = true;
                globalThis.document?.removeEventListener?.(ART_SOURCE_EVENT, onArtSource);
                controller.dispose();
            }
        },
    });
}

/** Game-owned Sprite Studio provider; all source planning/loading remains in the combat owners. */
export const PlayerSourcePreview = Object.freeze({
    Create: CreatePlayerSourcePreview,
    Profiles: PlayerPreviewProfileChoices,
    Defaults: PlayerPreviewDefaultGroups,
    RawFrames: PlayerFramesForClass,
    sourceFiles: Object.freeze([protocol.rulesFile, protocol.calibrationFile]),
    groupOrigins: config.groupOrigins,
});
