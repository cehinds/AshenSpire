import config from './spriteStudioConfig.json' with { type: 'json' };
import sourceConfig from './spriteSourcePreviewConfig.json' with { type: 'json' };
import { SpritePlayerSources } from './spriteGameContent.js';
import { CreateSpritePreviewPlayback } from './spritePreviewPlayback.js';
import {
    ActiveSpriteGroup,
    ClearSpritePreviewSource,
    PatchSpritePlaybackFrame,
    PatchSpriteUi,
    SetSpritePreviewSource,
    SpriteStudioState,
} from './spriteStudioStore.js';

class SpriteSourcePaneSession
{
    constructor({
        onChange = () =>
        {},
        onReplace = () =>
        {},
        clockOptions = {},
        controllerOptions = {},
    })
    {
        this.onChange = onChange;
        this.onReplace = onReplace;
        this.controllerOptions = controllerOptions;
        this.provider = null;
        this.factory = null;
        this.profile = null;
        this.profiles = [];
        this.profileKey = null;
        this.defaults = null;
        this.savedInputs = new Map();
        this.disposed = false;
        this.clock = CreateSpritePreviewPlayback({
            ...clockOptions,
            onAdvance: PatchSpritePlaybackFrame,
        });
        this.changed = () =>
        {
            if (!this.disposed)
            {
                this.onChange();
            }
        };
        this.onContentSync = event => this.contentSync(event.detail?.files || []);
        globalThis.window?.addEventListener(sourceConfig.contentSyncEvent, this.onContentSync);
    }

    ensure(actor)
    {
        const factory = SpritePlayerSources();
        const state = SpriteStudioState();
        const profiles = factory?.Profiles(actor.classId) || [];
        const profile = profiles.find(choice => choice.id === state.previewProfileId)
            || profiles[config.defaults.frameIndex] || null;
        if (profile && profile.id !== state.previewProfileId)
        {
            PatchSpriteUi({ previewProfileId: profile.id });
        }
        const key = JSON.stringify([
            actor.id,
            actor.classId,
            profile?.weaponProfile,
            profile?.smashProfile,
        ]);
        if (this.profileKey !== key || this.factory !== factory)
        {
            this.replaceProvider(factory, actor, profile, key);
        }
        this.profiles = profiles;
        this.profile = profile;
        if (this.provider && this.provider.rasterTier !== state.rasterTier)
        {
            void this.provider.refresh(state.rasterTier);
        }
    }

    replaceProvider(factory, actor, profile, key)
    {
        this.onReplace();
        this.clock.stop();
        this.provider?.dispose();
        ClearSpritePreviewSource(this);
        this.profileKey = key;
        this.factory = factory;
        this.defaults = null;
        this.provider = profile
            ? factory.Create({
                classId: actor.classId,
                weaponProfile: profile.weaponProfile,
                smashProfile: profile.smashProfile,
                rasterTier: SpriteStudioState().rasterTier,
                controllerOptions: this.controllerOptions,
                onChange: this.changed,
            })
            : null;
        if (this.provider)
        {
            void this.provider.refresh();
        }
    }

    selection(actor)
    {
        this.ensure(actor);
        const state = SpriteStudioState();
        if (
            !state.playing || state.viewMode !== config.viewModes.stage
            || this.clock.state.playing && this.clock.state.key !== this.playbackKey(state.groupId)
        )
        {
            this.clock.stop();
        }
        const context = this.clock.context || this.provider?.current;
        if (context)
        {
            if (
                this.defaults?.context !== context
                || this.defaults.origin !== state.previewOriginStance
            )
            {
                this.defaults = {
                    context,
                    origin: state.previewOriginStance,
                    value: this.provider.defaults(context, {
                        originStance: state.previewOriginStance,
                    }),
                };
            }
            SetSpritePreviewSource(this, {
                actorId: actor.id,
                context,
                defaults: this.defaults.value,
            });
        }
        else
        {
            ClearSpritePreviewSource(this);
        }
        return ActiveSpriteGroup(actor.classId);
    }

    syncPlayback(selection, durations, ready)
    {
        const state = SpriteStudioState();
        this.clock.sync({
            playing: state.playing && state.viewMode === config.viewModes.stage,
            key: this.playbackKey(selection.groupId),
            frameIndex: state.frameIndex,
            durations,
            speed: state.speed,
            acquire: () =>
            {
                if (!ready)
                {
                    return undefined;
                }
                return this.provider
                    ? this.provider.acquire({ defaultAliases: selection.defaultAliases })
                    : null;
            },
        });
    }

    playbackKey(groupId)
    {
        const state = SpriteStudioState();
        return JSON.stringify([
            state.actorId,
            this.profileKey,
            groupId,
            state.previewOriginStance,
            state.compareStock,
            state.playbackRevision,
        ]);
    }

    beginDrag(selection)
    {
        const ownership = this.provider
            ? this.provider.acquire({ defaultAliases: selection.defaultAliases })
            : null;
        try
        {
            this.clock.stop();
            PatchSpriteUi({ playing: false });
            return ownership;
        }
        catch (error)
        {
            try
            {
                ownership?.release();
            }
            finally
            {
                throw error;
            }
        }
    }

    contentSync(files)
    {
        if (this.disposed || !this.provider)
        {
            return;
        }
        let changed = false;
        for (const file of files)
        {
            if (file.dirty || !file.savedToDisk || !this.factory.sourceFiles.includes(file.path))
            {
                continue;
            }
            if (this.savedInputs.get(file.path) !== file.text)
            {
                this.savedInputs.set(file.path, file.text);
                changed = true;
            }
        }
        if (changed)
        {
            void this.provider.refresh(SpriteStudioState().rasterTier);
        }
    }

    dispose()
    {
        if (!this.disposed)
        {
            this.disposed = true;
            globalThis.window?.removeEventListener(
                sourceConfig.contentSyncEvent,
                this.onContentSync,
            );
            try
            {
                this.clock.dispose();
            }
            finally
            {
                try
                {
                    this.provider?.dispose();
                }
                finally
                {
                    ClearSpritePreviewSource(this);
                    this.savedInputs.clear();
                }
            }
        }
    }
}

/** Creates one pane's profile, prepared bank and native playback owner. */
export function CreateSpriteSourcePaneSession(options = {})
{
    return new SpriteSourcePaneSession(options);
}
