// src/ui/audio.js — procedural WebAudio engine (SPEC §7.4 audio).
//
// Hybrid design (per product decision): every sound and music bed has a
// synthesized fallback (zero required assets, zero licensing). SFX ids with
// SFX_MANIFEST names the samples that are actually shipped. A synth recipe
// alone does not imply a corresponding audio file; without a manifest sample
// the cue uses its synth immediately and makes no speculative request.
//
// Wiring: `initAudio()` returns an engine; main.js sets `sfx.sink = engine.sfx`
// and calls `engine.music(context)` as screens mount. The AudioContext starts
// suspended (autoplay policy) and resumes on the first user gesture.

import { AudioMix as mix, AudioStep } from '../content/audioRouting.js';
import { balance } from '../content/balance.js';
import { MUSIC_MANIFEST, SCALES, BEDS, MUSIC_TRACK_FALLBACK } from '../content/music.js';
import { SFX_MANIFEST, SFX_PITCH_SPREAD, resolveRecipe } from '../content/sfx.js';
import { MUSIC_SILENCE_WORD } from '../model/schemas.js';
import { assetUrl } from './assetmap.js';

// Default levels for a profile that has never touched the sliders — one source,
// shared with ui/screens/settings.js.
export const AUDIO_DEFAULTS = balance.ui.audio;

// Pitch variance for synthesized tones: every cue is multiplied by
// 1 + (rng() * 2 * spread - spread), drawn once per cue and shared by its
// tone layers, so the same cue never sounds twice the same (spread: sfxVariance.json) and its
// intervals never drift against themselves. `rng` is a hook so a test can pin
// the factor; noise bursts are unaffected. The hold-confirmation phrase is
// exempt: its notes sit exactly where the score puts them (see isPhrase).
export const sfxVariance = { spread: SFX_PITCH_SPREAD, rng: Math.random };
const pitchFactor = (spread = sfxVariance.spread) => 1 + (sfxVariance.rng() * 2 * spread - spread);

// The hold-confirmation phrase (holdTick ×3 then holdCommit, see
// components/holdbeat.js) is one authored line, not a stream of events:
// every crossed mark must sound even inside one frame, and every note sits
// exactly where the score puts it. So it skips the 40 ms dedupe and the
// per-cue pitch draw. `holdTick_endTurn` and the like are the same phrase.
const isPhrase = (id) => /^hold(Tick|Commit)(?:_|$)/.test(String(id));

/** Resolve the sparse music-only preference without deriving it from volume. */
export function resolveMusicEnabled(settings = {}) {
  return typeof settings.musicEnabled === 'boolean'
    ? settings.musicEnabled
    : typeof settings.muteMusic === 'boolean'
      ? settings.muteMusic !== true
    : AUDIO_DEFAULTS.musicEnabled !== false;
}

// Contexts that can be backed by external audio files. A manifest maps each to
// a list of file paths (see configureMusic); missing/failed loads fall back to
// the procedural bed above.
const MUSIC_CONTEXTS = Object.keys(BEDS);

export function initAudio(settings = {}) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return silentEngine();

  const ctx = new Ctx();
  const master = ctx.createGain();
  const musicBus = ctx.createGain();
  const sfxBus = ctx.createGain();
  musicBus.connect(master);
  sfxBus.connect(master);
  master.connect(ctx.destination);

  const state = {
    // Defaults are data (content/balance.js → ui.audio), shared with the
    // settings sliders. They used to live in two files and could silently
    // disagree: this fallback is what an unset setting actually resolves to
    // (settings are stored sparse), while the row `def` only drew the slider.
    musicVol: clampVol(settings.musicVolume, AUDIO_DEFAULTS.musicVolume),
    sfxVol: clampVol(settings.sfxVolume, AUDIO_DEFAULTS.sfxVolume),
    muted: settings.muteAudio === true,
    musicEnabled: resolveMusicEnabled(settings),
    context: null, // current music bed key
    nodes: [], // live music nodes to tear down on switch
    timer: null,
    pulseTimer: null, // rhythmic low-thump layer (battle beds)
    sampleCache: new Map(),
    // Voice cap + per-id dedupe for SFX. `voices` counts live tone/noise nodes
    // (up from start, down in onended); `lastAt` is the audio-clock time each
    // id last played. A cue refused by either is dropped silently.
    sfxVoices: { voices: 0, max: mix.voiceLimit, lastAt: new Map(), dedupeSec: mix.dedupeSeconds },
    folder: '', // external music folder/URL
    tracks: {}, // context → [track urls] from the folder manifest
    mediaEl: null, // currently-playing external <audio>, if any
    mediaSources: new WeakMap(), // <audio> → MediaElementSource (one per element)
    bedGains: [], // the live per-context level stage(s) — see bedGain()
    retireTimers: new Set(), // pending stage releases — see retireStages()
  };
  applyGains();

  function applyGains() {
    const m = state.muted ? 0 : 1;
    master.gain.value = mix.master * m;
    musicBus.gain.value = state.musicVol / 100;
    sfxBus.gain.value = state.sfxVol / 100;
  }

  // The context begins suspended; the first gesture resumes it.
  //
  // THE LIST USED TO BE ['pointerdown', 'keydown'] AND THAT IS A TOUCH BUG.
  // Measured, headless Chromium, 390x844, CDP touch, `navigator.userActivation`
  // sampled inside each listener on a fresh load:
  //
  //   touch:  pointerdown false · touchstart false · pointerup TRUE · touchend TRUE
  //   mouse:  pointerdown TRUE
  //
  // Chromium grants user activation for a TOUCH at the lift, not at the press —
  // deliberately, so that a scroll or a long-press is not an activation. A
  // resume() called with no activation returns a promise that simply does not
  // settle. So on a phone the whole of the first press-and-hold ran against a
  // SUSPENDED context: measured on the shipped event screen, peak amplitude
  // 0.000 across 209 sampled frames of a completed hold, while the same hold
  // driven by a mouse resumed at the press. The one platform named as the
  // priority is the one where it failed, and it failed only on the first
  // gesture of a page — which is why nobody found it by playing.
  //
  // Adding the lift events does NOT make the page's very first hold audible;
  // nothing can, because the browser will not start a context during a gesture
  // it has not yet counted. What it fixes is everything after: any tap that
  // ends anywhere now starts the audio, so the window in which the game is
  // silently mute is one gesture wide instead of open-ended. In real play the
  // title screen is tapped before any hold exists, so that window is normally
  // already closed — `?shot=` boots are where it is not.
  function resume() {
    if (ctx.state === 'running') return;
    // Before the browser has counted a gesture, every resume() is refused and
    // logged ("The AudioContext was not allowed to start") — and every cue on
    // the title screen used to ask again. `userActivation` is the browser's
    // own answer to "has a gesture been counted yet"; where it exists, ask
    // only once it says yes. The lift-event listeners above guarantee the
    // first counted gesture still reaches here.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => {});
    if (state.mediaEl?.paused && state.musicEnabled && !state.muted) state.mediaEl.play()?.catch(() => {});
  }
  ['pointerdown', 'pointerup', 'touchend', 'keydown'].forEach((ev) =>
    addEventListener(ev, resume, { once: false, capture: true })
  );

  // ---- SFX -----------------------------------------------------------------
  // Both tables are plain object literals, so a bare [id] read inherits
  // Object.prototype: sfx('toString') found a function, and iterating it as a
  // recipe THREW where the old switch's default beeped (Vira's gate finding
  // on #46). Own-property reads only — an inherited key is a missing entry.
  const own = (table, id) => (Object.prototype.hasOwnProperty.call(table, id) ? table[id] : undefined);

  // A cue handed a gain of 0 or less is silent; a ramp to 0 would throw, so it plays nothing.
  const isSilentCue = (options) => options?.gain !== undefined && !(options.gain > 0);

  function sfx(id, options) {
    if (state.muted || state.sfxVol <= 0 || isSilentCue(options)) return;
    resume();
    // A CUE THAT ARRIVES AFTER THE THING IT REPORTS IS A LIE, SO IT IS DROPPED.
    //
    // A suspended context does not advance its clock, so anything scheduled at
    // `now()` sits there and fires the instant the context starts. Measured on
    // the shipped event screen, 390x844, fresh load, CDP touch: the whole of a
    // press-and-hold ran suspended (a touch is not an activation until the
    // lift), and all four sounds of the beat — three ticks spread over 600 ms
    // and an arrival — came out AS ONE 0.1687 PEAK AFTER THE FINGER LIFTED.
    // Not lost. Piled up, in the wrong order, describing a gesture that was
    // already over. A player would read that as the game reacting to their
    // RELEASE, which is the opposite of what happened.
    //
    // Silence is the honest answer for the one gesture the browser has not yet
    // counted. This costs the very first cue of a session on desktop too (the
    // resume promise has not settled inside the same listener that called it)
    // and that is the right price: one missing tick beats a phrase that lies
    // about when it happened.
    //
    // MUSIC IS DELIBERATELY NOT DROPPED — a bed that starts a beat late is a
    // bed, not a report about an event, and music() keeps its own path.
    if (ctx.state !== 'running') return;
    // The same id inside 40 ms is one sound (a five-card draw is one draw
    // cue), and a cue whose voices would pass 8 live is refused. Both drop
    // silently: a late or clipped cue is worse than none, same as above.
    const gate = state.sfxVoices;
    const at = now();
    const phrase = isPhrase(id);
    const prev = gate.lastAt.get(id);
    if (!phrase && prev !== undefined && at - prev < gate.dedupeSec) return;
    // Reserve the whole cue by what will actually sound: a cached sample is
    // one voice; anything else (no sample, or one still warming or failed)
    // falls back to the synth, one voice per recipe layer, so a 4-layer burst
    // on 6 live voices is refused, not let through to 10.
    const sampleOverride = own(SFX_MANIFEST, id);
    // The recipe describes a synth, not the existence of a sample file.
    // Explicit manifest samples retain their normal warm/cache/fallback path.
    const sample = sampleOverride ? assetUrl(sampleOverride) : null;
    const cached = sample && state.sampleCache.get(sample)?.status === 'ready';
    const layers = cached ? 1 : Math.max(1, resolveRecipe(id).recipe.length);
    if (gate.voices + layers > gate.max) return;
    gate.lastAt.set(id, at);
    if (cached && playCachedSample(sample, sfxBus)) return;
    synthSfx(id, options);
    if (sample) warmSample(sample);
  }

  const now = () => ctx.currentTime;

  // `k` is the cue's pitch factor: synthSfx draws it once per cue so the
  // intervals inside a cue (holdCommit's octave, the victory arpeggio) hold
  // while the whole cue transposes; a lone tone() draws its own.
  function tone({ type = mix.tone.wave, freq, to, t0 = 0, dur, peak = mix.tone.peak,
    bus = sfxBus, k = pitchFactor(), gain = 1 }) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    const start = now() + t0;
    o.frequency.setValueAtTime(freq * k, start);
    if (to != null) o.frequency.exponentialRampToValueAtTime(Math.max(1, to * k), start + dur);
    g.gain.setValueAtTime(mix.floor, start);
    g.gain.exponentialRampToValueAtTime(peak * gain, start + Math.min(mix.tone.attack, dur * mix.tone.attackShare));
    g.gain.exponentialRampToValueAtTime(mix.floor, start + dur);
    o.connect(g).connect(bus);
    holdVoice(o);
    o.start(start);
    o.stop(start + dur + mix.synthTail);
  }

  // A voice is live from start until its node reports ended.
  function holdVoice(node) {
    state.sfxVoices.voices++;
    node.onended = () => {
      node.onended = null;
      state.sfxVoices.voices = Math.max(0, state.sfxVoices.voices - 1);
    };
  }

  function noise({ dur, peak = mix.noise.peak, t0 = 0, hp = mix.noise.highpass,
    lp = mix.noise.lowpass, bus = sfxBus, gain = 1 }) {
    const frames = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < frames; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hpF = ctx.createBiquadFilter();
    hpF.type = 'highpass';
    hpF.frequency.value = hp;
    const lpF = ctx.createBiquadFilter();
    lpF.type = 'lowpass';
    lpF.frequency.value = lp;
    const g = ctx.createGain();
    const start = now() + t0;
    g.gain.setValueAtTime(peak * gain, start);
    g.gain.exponentialRampToValueAtTime(mix.floor, start + dur);
    src.connect(hpF).connect(lpF).connect(g).connect(bus);
    holdVoice(src);
    src.start(start);
    src.stop(start + dur + mix.synthTail);
  }

  // The recipes are content (src/content/sfx.js, #46) — one entry per feedback
  // hook, validated with the bundle. This engine speaks exactly two words,
  // tone and noise; a recipe is a list of layers in that vocabulary, and an id
  // with no entry plays the table's own `default` — audible, never silent.
  // Ids the fallback has already named once — the warning is for whoever is
  // building, not a per-frame spam channel (`hit` fires dozens of times a
  // combat, and a warning nobody can read is the same silence in a new coat).
  const warnedFallback = new Set();

  function synthSfx(id, options) {
    const { recipe, fellBack } = resolveRecipe(id);
    if (fellBack && !warnedFallback.has(id)) {
      // THE FALLBACK NAMES ITSELF (Sunna's finding at #66): music() has warned
      // by name and pointed at its own file since word 3, while synthSfx —
      // eleven lines away — degraded in total silence. That asymmetry is how
      // three composed ids played the 440 Hz blip through a whole release
      // candidate with nobody's console saying a word.
      warnedFallback.add(id);
      // Name the family ONLY when the id actually has one — for a plain id,
      // split('_')[0] is the id itself and the advice read "author 'x', or a
      // family row named 'x'", which is one row wearing two names (Sunna's
      // nit at #66).
      const cut = String(id).indexOf('_');
      const family = cut > 0 ? String(id).slice(0, cut) : null;
      console.warn(
        `[audio] sfx('${id}'): no recipe answers this id — playing the default blip. ` +
          `Author a row named '${id}'` +
          (family ? `, or a family row named '${family}' that covers every '${family}_*' id` : '') +
          `, in src/content/sfx.js.`
      );
    }
    // One draw per cue keeps its layers in tune with each other. The hold
    // phrase draws none: its notes sit exactly on the score's pitch.
    const k = isPhrase(id) ? 1 : pitchFactor(options?.pitchSpread);
    const gain = options?.gain ?? 1;
    for (const { kind, ...params } of recipe) {
      if (kind === 'noise') noise({ ...params, gain });
      else tone({ ...params, k, gain });
    }
  }

  // ---- Music ---------------------------------------------------------------
  function stopMusic(fade = mix.fade) {
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
    if (state.pulseTimer) {
      clearInterval(state.pulseTimer);
      state.pulseTimer = null;
    }
    // Stop an external track if one is playing.
    if (state.mediaEl) {
      const el = state.mediaEl;
      state.mediaEl = null;
      try {
        el.onended = null;
        el.onerror = null;
        el.pause();
      } catch (e) {
        /* ignore */
      }
    }
    const t = now();
    for (const n of state.nodes) {
      try {
        n.gain.gain.cancelScheduledValues(t);
        n.gain.gain.setValueAtTime(n.gain.gain.value, t);
        n.gain.gain.exponentialRampToValueAtTime(mix.floor, t + fade);
        n.osc.stop(t + fade + mix.releaseTail);
      } catch (e) {
        /* already stopped */
      }
    }
    state.nodes = [];
    retireStages(fade);
  }

  /**
   * retireStages(fade) — RELEASE THE OUTGOING LEVEL STAGE *AFTER* ITS FADE, NOT
   * DURING IT (#296).
   *
   * The defect this exists to stop, measured rather than reasoned about: the
   * ramps above are SCHEDULED — they run for `fade` seconds after this function
   * returns — while `bedGain()` used to disconnect the previous stage
   * SYNCHRONOUSLY on the next playback. A ramp whose downstream path to the bus
   * has already been cut is inaudible, so every context change (map -> combat,
   * combat -> rest) stopped dead instead of fading. Six ramps against zero of
   * one stage still connected, driven on the real engine.
   *
   * ONE NODE, TWO PROPERTIES, AND THEY ARE NOT THE SAME DESIGN. `bedGain`'s job
   * is ROUTING — where `bed.gain` is read, once, for both doors. Its LIFETIME is
   * a separate question and it belongs here, in the function that owns the fade
   * length, because that is the only place that knows when the sound is finally
   * over. Splitting them is the whole fix; keeping the disposal next to the
   * creation is what hid the bug.
   *
   * The timer is tracked so a stage cannot leak: every retirement either fires
   * or is cleared, and `--selftest`'s second plant is the one that watches for
   * an accumulating node nobody released.
   */
  function retireStages(fade) {
    const retiring = state.bedGains;
    state.bedGains = [];
    if (!retiring.length) return;
    const t = now();
    for (const g of retiring) {
      // THE MARGIN IS A FUNCTION OF WHAT THE STAGE CARRIES, NOT OF `fade`.
      //
      // The first version of this computed `fade * 1000 + 120` and its comment
      // claimed the stage "outlives BOTH, by the same margin the voices get."
      // That was true of the voices I had enumerated and false of the ones I
      // had not: `stopMusic` fades only what is in `state.nodes`, which is the
      // DRONE alone — a melodic note runs 1.9s, its harmony 1.7s, a thump
      // 0.36s, and none of them is registered anywhere. A context change one
      // tick after a note began cut that note's tail at 0.72s. Densest in fast
      // combat and boss beds, which is exactly where it would be heard.
      //
      // So every voice now stamps the stage with when it will actually be done
      // (`keepAlive`), and the stage outlives the LATER of its own fade and
      // that stamp. `fade` describes the drones; `endsAt` describes everything.
      const until = Math.max(g.endsAt || 0, t + fade + mix.releaseTail);
      const ms = Math.max(0, (until - t) * 1000) + mix.cleanupDelayMs;
      const timer = setTimeout(() => {
        state.retireTimers.delete(timer);
        try { g.disconnect(); } catch (e) { /* already gone */ }
      }, ms);
      state.retireTimers.add(timer);
    }
  }

  /**
   * keepAlive(stage, until) — a voice declaring when it is genuinely finished.
   *
   * Every source that connects through a stage stamps the latest absolute time
   * it will still be making sound. This is the ONE number retirement reads, and
   * it exists because the two #296 review findings were the same defect at two
   * altitudes: a margin derived from `fade` knows nothing about an envelope
   * nobody registered, and knows nothing about a stage superseded without a
   * context change at all. Both fall out of "a stage outlives what it carries."
   */
  function keepAlive(stage, until) {
    if (!stage) return;
    stage.endsAt = Math.max(stage.endsAt || 0, until);
  }

  const pickRandom = (arr) => arr[Math.floor(Math.random() * arr.length)];

  /**
   * bedGain(bed) → THE ONE PLACE `bed.gain` IS READ (#48).
   *
   * A context's mix level used to be applied by whoever happened to be making
   * sound: the synth multiplied it into four separate voice literals, and the
   * external-track path — the one that matters the moment real music files
   * arrive — never read it at all, connecting straight to the bus at unity. So
   * a shrine track played as loud as a boss track, and the number somebody
   * chose on purpose was silently discarded (Vega, #48).
   *
   * Two readers and no home is the defect; ONE STAGE EVERY SOURCE PASSES
   * THROUGH is the fix. The voices below hand this node their own raw peaks
   * (0.12, 0.16, …) and an external `<audio>` connects to it unchanged, so
   * `bed.gain` is applied exactly once, in one place, to both doors. The
   * synth's shipped levels do not move: `0.16 * gain` into unity and `0.16`
   * into a stage at `gain` are the same product, which is what
   * tools/music-bed-gain-probe.mjs measures per bed rather than asserts.
   *
   * A bed with no gain field plays at unity rather than silently at zero — a
   * missing number is an authoring mistake, and silence is the one failure
   * nobody notices (Law 1 clause 5).
   */
  function bedGain(bed) {
    // THIS FUNCTION ROUTES; IT DOES NOT DISPOSE. It used to do both, and the
    // disposal half was wrong: it disconnected the previous stage synchronously
    // while that stage's voices were still fading, so the fade could not reach
    // the output. The release now lives in `retireStages`, called by
    // `stopMusic`, which is the only function that knows how long the sound has
    // left. See the comment there (#296).
    //
    // THE COMMENT THAT USED TO SIT HERE NAMED THE HAZARD AND THEN TALKED ITSELF
    // OUT OF IT — "its voices were stopped ... rather than mid-fade, where
    // disconnecting would cut the tail the fade exists to produce." The voices
    // were NOT stopped: `stopMusic` schedules their stop 0.65s out. Kept in the
    // record because a confident sentence standing where a check belongs is the
    // defect that produced this bug.
    // A NEW STAGE SUPERSEDES THE OLD ONE, AND SUPERSEDING IS A RETIREMENT.
    // Retirement used to happen only in `stopMusic`, so the path that makes a
    // stage WITHOUT a context change — an external track ending and the
    // playlist advancing to the next one — created a stage per track and
    // released none: an idle title screen, or a manifest of short tracks, grew
    // the graph without bound. Retiring here (at each stage's own `endsAt`,
    // never synchronously) closes that without a second mechanism.
    retireStages(0);
    const g = ctx.createGain();
    g.gain.value = bed && typeof bed.gain === 'number' ? bed.gain : 1;
    g.endsAt = now();
    g.connect(musicBus);
    state.bedGains.push(g);
    return g;
  }

  function drone(freq, gain, out) {
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = mix.drone.cutoff;
    o.type = mix.drone.wave;
    o2.type = mix.drone.secondWave;
    o.frequency.value = freq;
    o2.frequency.value = freq * mix.drone.detuneFactor; // slight detune = movement
    g.gain.setValueAtTime(mix.floor, now());
    g.gain.exponentialRampToValueAtTime(gain, now() + mix.drone.attack);
    // slow filter LFO for an evolving pad
    const lfo = ctx.createOscillator();
    const lfoG = ctx.createGain();
    lfo.frequency.value = mix.drone.modulationRate;
    lfoG.gain.value = mix.drone.modulationDepth;
    lfo.connect(lfoG).connect(lp.frequency);
    o.connect(lp);
    o2.connect(lp);
    lp.connect(g).connect(out);
    keepAlive(out, now() + mix.drone.attack); // the drone's own ramp-in; stopMusic extends it
    o.start();
    o2.start();
    lfo.start();
    state.nodes.push({ osc: o, gain: g }, { osc: o2, gain: g }, { osc: lfo, gain: g });
  }

  // Returns a disposition so a headless probe can tell WHY nothing (or
  // something) is playing: 'bed' | 'external' | 'silence' (deliberate quiet,
  // the word a human typed in BEDS) | 'unknown' (a context with no bed — the
  // bug shape, warned loud) | 'muted' | 'unchanged'. Callers may ignore it.
  function music(context) {
    if (state.context === context && state.musicEnabled) return 'unchanged';
    state.context = context;
    stopMusic();
    const bed = own(BEDS, context);
    if (bed === undefined) {
      // Silence-by-bug, and it says so: a context nobody wrote a bed for is a
      // mistake, never a decision (Law 1 clause 5). Deliberate quiet is the
      // word — `<context>: 'silence'` in content/music.js BEDS.
      console.warn(`[audio] music('${context}'): no bed with this name in content/music.js BEDS — playing nothing. Deliberate quiet is spelled '${MUSIC_SILENCE_WORD}'.`);
      return 'unknown';
    }
    if (!state.musicEnabled) return 'disabled';
    if (state.muted) return 'muted';
    resume();
    // Prefer an external track for this context if the folder provided any —
    // including over a shipped 'silence': the folder manifest is also a word a
    // human typed on purpose, and the more specific intent wins.
    // A context the folder left empty may borrow a broader one's tracks
    // (a region's map music falls back to the plain map list).
    const ext = state.tracks[context]?.length ? state.tracks[context] : state.tracks[own(MUSIC_TRACK_FALLBACK, context)];
    if (ext && ext.length) {
      playExternal(context, ext, bed);
      return 'external';
    }
    if (bed === MUSIC_SILENCE_WORD) return MUSIC_SILENCE_WORD;
    playProcedural(context, bed);
    return 'bed';
  }

  // A failed external track falls back to what the SHIPPED table says — a bed
  // plays, the silence word stays quiet. Without this guard the word itself
  // would have been handed to playProcedural as if it were a bed object.
  function proceduralFallback(context) {
    if (!state.musicEnabled || state.muted || state.context !== context) return; // Music owns fallback scheduling.
    const bed = own(BEDS, context);
    if (bed && bed !== MUSIC_SILENCE_WORD) playProcedural(context, bed);
  }

  // Stream a random track from the context's list; when it ends, play another
  // (fresh random pick → variety). Any load/decode error → the shipped bed
  // (or shipped silence) via proceduralFallback.
  //
  // THE TRACK PASSES THROUGH THE SAME LEVEL STAGE THE SYNTH DOES (#48): it is
  // the shipped table that says a shrine is quieter than a boss, and a file on
  // disk is not a reason for that sentence to stop being true. The bed is
  // handed in rather than looked up again — the caller already resolved it,
  // and resolving it twice is how two readers of one number get born.
  function playExternal(context, urls, bed) {
    if (!state.musicEnabled || state.muted || state.context !== context) return;
    const url = pickRandom(urls);
    let el;
    try {
      el = new Audio(url);
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      // One track: let the element loop it natively. Waiting for `ended` and
      // building a fresh element costs a load and a gap at every boundary,
      // which undoes a score rendered to loop seamlessly (tools/score/).
      el.loop = urls.length === 1;
      if (!state.mediaSources.has(el)) {
        const src = ctx.createMediaElementSource(el);
        src.connect(bedGain(bed));
        state.mediaSources.set(el, src);
      }
    } catch (e) {
      return proceduralFallback(context);
    }
    el.addEventListener('ended', () => {
      if (state.musicEnabled && !state.muted && state.context === context) playExternal(context, urls, bed);
    });
    el.addEventListener('error', () => {
      if (state.musicEnabled && !state.muted && state.context === context) {
        state.mediaEl = null;
        proceduralFallback(context);
      }
    });
    const p = el.play();
    if (p && p.catch) p.catch(() => {}); // autoplay-block is handled by resume()
    state.mediaEl = el;
  }

  function playProcedural(context, bed) {
    if (!state.musicEnabled || state.muted || state.context !== context) return; // Music owns procedural scheduling.
    const variant = pickRandom(bed.variants);
    // Every voice below carries its own RAW peak and meets the bed's level at
    // one shared stage — see bedGain().
    const out = bedGain(bed);
    if (bed.drone) drone(variant.root / mix.drone.rootDivisor, mix.drone.level, out);
    const scale = SCALES[variant.scale];
    const { note, harmony, pulse } = mix;
    let step = 0;
    const playNote = () => {
      const { hz, wave, fifth } = AudioStep(variant, scale, step, mix);
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = wave;
      o.frequency.value = hz;
      const t = now();
      g.gain.setValueAtTime(mix.floor, t);
      g.gain.exponentialRampToValueAtTime(note.level, t + note.attack);
      g.gain.exponentialRampToValueAtTime(mix.floor, t + note.release);
      o.connect(g).connect(out);
      keepAlive(out, t + note.stop);
      o.start(t);
      o.stop(t + note.stop);
      // Every few notes, lay a soft harmony a perfect fifth above — adds body
      // and variety without a second melodic line to manage.
      if (fifth) {
        const h = ctx.createOscillator();
        const hg = ctx.createGain();
        h.type = harmony.wave;
        h.frequency.value = hz * harmony.ratio; // ~perfect fifth
        hg.gain.setValueAtTime(mix.floor, t);
        hg.gain.exponentialRampToValueAtTime(harmony.level, t + harmony.attack);
        hg.gain.exponentialRampToValueAtTime(mix.floor, t + harmony.release);
        h.connect(hg).connect(out);
        keepAlive(out, t + harmony.stop);
        h.start(t);
        h.stop(t + harmony.stop);
      }
      step++;
    };
    playNote();
    state.timer = setInterval(playNote, variant.cadence);

    // Battle beds get a rhythmic low thump — a heartbeat under the melody. It
    // pulses at roughly two beats per melodic note, so tenser (faster-cadence)
    // variants throb harder. Tears down with the rest via state.pulseTimer.
    if (bed.pulse) {
      const thump = () => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = pulse.wave;
        const t = now();
        o.frequency.setValueAtTime(variant.root / pulse.rootDivisor, t);
        o.frequency.exponentialRampToValueAtTime(variant.root / pulse.targetDivisor, t + pulse.slide);
        g.gain.setValueAtTime(mix.floor, t);
        g.gain.exponentialRampToValueAtTime(pulse.level, t + pulse.attack);
        g.gain.exponentialRampToValueAtTime(mix.floor, t + pulse.release);
        o.connect(g).connect(out);
        keepAlive(out, t + pulse.stop);
        o.start(t);
        o.stop(t + pulse.stop);
      };
      thump();
      state.pulseTimer = setInterval(thump, Math.max(pulse.minimumMs, variant.cadence / pulse.beatsPerStep));
    }
  }

  /**
   * configureMusic({ folder }) — point the engine at a folder/URL of music.
   * `indexed` (the shipped score only) resolves those paths as asset ids.
   * Fetches `<folder>/manifest.json` mapping context → [file paths], e.g.
   *   { "combat": ["combat/track1.mp3", "combat/track2.mp3"], "boss": [...] }
   * Relative entries resolve against the folder; each context then plays a
   * random track from its list, looping to a fresh pick. No folder / no
   * manifest / unreachable files → the procedural score is used. Re-applied
   * live restarts the current context so a new folder takes effect at once.
   */
  // Each call takes a ticket; a manifest that resolves after a newer call (the
  // boot-time shipped folder landing after the player typed their own) is
  // dropped rather than overwriting the newer choice.
  let musicConfigTicket = 0;
  async function configureMusic({ folder, indexed = false } = {}) {
    const ticket = ++musicConfigTicket;
    state.folder = folder || '';
    state.tracks = {};
    let tracks = {};
    if (folder) {
      try {
        const base = String(folder).replace(/\/+$/, '');
        // THROUGH THE INDEX (docs/EXTERNAL-ASSETS-PLAN.md §3.9, step 3c), FOR
        // THE SHIPPED SCORE ONLY. `indexed` is set by main.js when the Custom
        // music folder is blank and the page plays the score it ships: its
        // paths are asset ids (`music/manifest.json`,
        // `music/<context>/<track>.mp3`; content/music.js
        // SHIPPED_MUSIC_FOLDER is the prefix), which the web edition resolves
        // to the common pack's objects, and a single file or the source tree
        // passes through as the same path. A folder the PLAYER typed is
        // always fetched by its literal path, even when it is spelled `music/`
        // (music/README.md's own example): it names their files, not ours.
        const at = indexed ? assetUrl : (path) => path;
        const res = await fetch(at(`${base}/manifest.json`));
        if (res.ok) {
          const m = await res.json();
          for (const key of MUSIC_CONTEXTS) {
            const list = m[key];
            if (Array.isArray(list) && list.length) {
              tracks[key] = list.map((f) => (/^(https?:)?\/\//.test(f) || f.startsWith('/') ? f : at(`${base}/${f}`)));
            }
          }
        }
      } catch (e) {
        tracks = {}; // fall back entirely to procedural
      }
    }
    if (ticket !== musicConfigTicket) return; // superseded by a newer folder
    state.tracks = tracks;
    // Re-trigger the current context so the new source is used immediately.
    if (state.context && state.musicEnabled && !state.muted) {
      const c = state.context;
      state.context = null;
      music(c);
    }
  }

  // ---- authored samples ---------------------------------------------------
  function warmSample(url) {
    if (state.sampleCache.has(url)) return;
    // A cache entry exists before fetch begins, so repeated cues share the warm
    // without waiting for it. Their synth remains synchronous; this work never
    // replays the event that started it.
    const entry = { status: 'loading', buffer: null };
    state.sampleCache.set(url, entry);
    (async () => {
      let res;
      try {
        res = await fetch(url);
      } catch (error) {
        entry.status = 'unavailable';
        return;
      }
      if (!res.ok) {
        entry.status = 'unavailable';
        return;
      }
      try {
        entry.buffer = await ctx.decodeAudioData(await res.arrayBuffer());
        entry.status = 'ready';
      } catch (error) {
        console.warn(`[audio] SFX sample '${url}' failed to decode — using synth fallback.`, error);
        entry.status = 'unavailable';
      }
    })();
  }
  function playCachedSample(url, bus) {
    const entry = state.sampleCache.get(url);
    if (!entry || entry.status !== 'ready') return false;
    const src = ctx.createBufferSource();
    src.buffer = entry.buffer;
    src.connect(bus);
    holdVoice(src); // a sample is a voice too, under the same cap as the synth
    src.start();
    return true;
  }

  // ---- settings applied live ----------------------------------------------
  function setVolumes({ musicEnabled, musicVolume, sfxVolume, muteAudio } = {}) {
    const wasMusicEnabled = state.musicEnabled;
    const wasMuted = state.muted;
    if (musicEnabled != null) state.musicEnabled = typeof musicEnabled === 'boolean'
      ? musicEnabled
      : AUDIO_DEFAULTS.musicEnabled !== false;
    if (musicVolume != null) state.musicVol = clampVol(musicVolume, state.musicVol);
    if (sfxVolume != null) state.sfxVol = clampVol(sfxVolume, state.sfxVol);
    if (muteAudio != null) state.muted = !!muteAudio;
    applyGains();
    resume();
    if (state.muted || !state.musicEnabled) stopMusic(mix.muteFade);
    else if (state.context && (!wasMusicEnabled || wasMuted !== state.muted)) {
      const c = state.context;
      state.context = null;
      music(c);
    }
  }

  return { sfx, music, stopMusic, setVolumes, configureMusic, resume, isReal: true };
}

function clampVol(v, dflt) {
  const n = Number(v);
  if (!isFinite(n)) return dflt;
  return Math.max(0, Math.min(100, n));
}

// No-WebAudio fallback: a no-op engine so callers never branch.
function silentEngine() {
  return { sfx() {}, music() {}, stopMusic() {}, setVolumes() {}, configureMusic() {}, resume() {}, isReal: false };
}
