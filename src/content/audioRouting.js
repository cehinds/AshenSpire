import settings from './audioRouting.json' with { type: 'json' };

export const AudioScreens = settings.screens;
export const AudioEvents = settings.events;
export const AudioMix = settings.mixer;

// A sound may use a specific recipe or keep its variant suffix on a new family.
export function RoutedSounds(channel, routes)
{
    if (!routes || typeof routes !== typeof settings)
    {
        return channel;
    }

    return {
        play(cue, ...args)
        {
            const separator = settings.familySeparator;
            const split = cue.indexOf(separator);
            const family = cue.slice(0, split);
            const mapped = Object.hasOwn(routes, cue)
                ? routes[cue]
                : split > 0 && Object.hasOwn(routes, family)
                    ? routes[family] + cue.slice(split)
                    : cue;
            return channel.play(mapped, ...args);
        },
    };
}

// Keep the procedural synth and the score renderer on exactly the same walk.
export function AudioStep(variant, scale, step, mix = AudioMix)
{
    const { note, harmony } = mix;
    const lift = variant.lift || note.defaultLift;
    const skip = step % note.skipCycle
        ? note.skipDegrees
        : 0;
    const degree = scale[(step * lift + skip) % scale.length];
    const octave = step % note.octaveCycle === 0
        ? note.octaveFactor
        : 1;
    const hz = variant.root * octave * Math.pow(settings.octave, degree / settings.semitones);
    return {
        hz,
        wave: variant.wave || note.wave,
        fifth: step % harmony.period === harmony.offset,
    };
}
