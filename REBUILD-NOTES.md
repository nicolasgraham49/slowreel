# Slowreel — from-scratch rebuild (staging, NOT published)

Built 2026-11-28 in `~/workspace/slowreel-rebuild/` from the research report
(`~/workspace/research_notes/ambient-production-research-20261128-2201/report.md`, Parts 4–5).
The live site and both other Slowreel copies were never touched.

## No third-party samples — owner's decision (and a deletion record)

Mid-build, the owner directed: **no third-party samples of any kind, ever** — his distributor
already flagged his single once over non-exclusive content, and he will not carry sample risk
in his catalog. An earlier draft of this build had downloaded University of Iowa MIS recordings
(public, "without restrictions") and processed a piano/violin/viola/cello set into `samples/`.
**All of it was deleted from the staging directory** (and the raw downloads deleted from /tmp)
before anything shipped. Sonatina/VSCO2 were never successfully downloaded (the SSO host is
unreachable from this sandbox; a VSCO2 git route was abandoned). There is no CREDITS file for
external libraries because there are none: **the only audio files in this build are the owner's
own 8 songs** in `audio/`, carried over from the current Slowreel. Everything else is synthesis
or generated noise (crackle/hiss/textures/IRs are procedural — no recordings).

## What was built

- **Instruments — 100% synthesis at the report's parameters** (`js/instruments.js`):
  Warm Pad (3 saws ±12c + sine sub, LP 1.4 kHz, filter LFO 0.07 Hz, A 2.5 s / R 4 s),
  Dark Pad (LP 800 Hz, A 4 s / R 6 s), **Soft Keys** — the blueprint's felt-piano *approximation*
  (triangle+sine, velocity→LP 1.2–3 kHz, 400 Hz mechanical thunk; named honestly, never claimed
  to be a real felt piano), Dream Pluck (sine + −18 dB octave, LP sweep 4 k→800 Hz, dotted-⅛
  feedback delay), Sub Drone, **String Bed** (4 detuned saws/note, delayed per-voice vibrato,
  LP 1.6 kHz, slow swell — layered ×2 + pad underneath as the "strings" ensemble), and
  **Violin Lead** (saw + formant peak, vibrato **5.5 Hz, ±20 cents, 300 ms delayed onset ramped
  in**, AM at the vibrato rate per the JASA finding).
- **The fixed effects rack** (`js/engine.js`), in blueprint order: wow (0.55 Hz) + flutter
  (5.3 Hz) + random drift on a shared detune bus → tanh saturation → "Age" low-pass (9 kHz) →
  chorus → dotted-eighth feedback delay (fb 0.38, LP 2 kHz in the loop) → convolver reverb with
  **procedurally generated IRs** (Room 1.8 s / Hall 4.5 s / Cathedral 7 s, pre-delay 40 ms,
  return HP 250 Hz / LP 7 kHz) → generated vinyl crackle (−28/−30 dB, toggle) → compressor
  (−18 dB, 2:1) → master. **Melt macro**: one slider drives wow depth →±20c, Age →~5 kHz,
  reverb up, saturation up.
- **The melting engine on his OWN material** (`js/melt.js`, `js/player.js`): granular clouds
  (80 ms grains, ~40/s, ±10c jitter) over any of his songs or imported recordings;
  **PaulStretch-lite** 4× stretch (90 ms Hann grains, position jitter); **reverse-reverb**
  ("Reverse swell": reverse → cathedral convolver → reverse, as a downloadable render);
  **Slowed + Reverb export** (varispeed 0.92 / 0.84 / 0.5 + cathedral reverb); **Freeze** —
  renders the current chord and turns it into a granular cloud. A prominent **"Your sounds"**
  import lets him melt phone recordings of piano/guitar/voice/room — his recordings are the
  only samples this studio will ever use.
- **Worlds (7)** rebuilt on the research: First Light, Snowfall Drift, Night Rain, Warm Dust,
  Underwater, Bright Shimmer, Ocean — Dorian/minor gravity, 60–76 BPM, the blueprint's
  progression library (snowfall loop, i–♭VI–♭VII, Imaj7–IVmaj7, Lydian I–II…), genre voicing
  (pedal root, 7th/9th on top). **Endless River** = endless generative passes with fresh seeds;
  **Play my tape** = one pass plus his piano-roll notes.
- **Piano roll**: scale-locked (only in-key rows exist), click to add/remove, Shift-click = long
  note, three drawing instruments, live playhead.
- **Exports**: WAV and MP3 (vendored lamejs) of the tape, normalized to **−15 LUFS**
  (BS.1770 K-weighted measurement in `melt.js`; genre target −14 to −16), Slowed+Reverb WAV,
  and a **music-video export** (canvas Golden-Hour scene + fox heart, recorded live via
  MediaRecorder to .webm while the tape plays once).
- **Simpler surface**: the landing page is Worlds → Melt → Your Sounds → Songs → Export.
  Depth (tape settings, layers, instruments, roll) lives one tap away in "Studio".
- **Golden Hour identity** kept: cream/gold/rose, "by nicofoxheart", fox mark.
- **Phone gate copied from the live build**: same detection (coarse pointer + min screen
  dimension < 600, `?device=phone|pc` override), same behavior — `html.pc-only` hides the
  studio, shows the calm "Slowreel is made for your computer." screen with resting reels, and
  **no AudioContext is ever created** on a phone.

## Verification (headless Chromium, local static server — measurements, not ears)

- **Boot: console-clean** on desktop and studio views (no page errors; a favicon 404 found
  during testing was fixed with an inline icon).
- **Every instrument renders audio** (offline render through the full rack, single note C4):
  Warm Pad peak 0.79 / RMS 0.20 · Dark Pad 0.64 / 0.14 · Soft Keys 1.18 / 0.28 · Dream Pluck
  0.66 / 0.15 · Sub Drone 0.69 / 0.34 · String Bed 0.67 / 0.15 · Violin Lead 1.02 / 0.25.
  (Two gain-staging bugs were found and fixed during testing: FX buses were double-fed from
  the master, and generated IRs were ~30× too hot. Peaks above are after the fix.)
- **Realtime River**: played 7 s live; output meter RMS up to 0.47, peak 0.96 — no clipping.
- **Exports**: tape render (First Light, 1-bar chords) 23.5 s; normalized copy measures
  **−15.0 LUFS**, peak 0.405; WAV 4.5 MB and MP3 470 KB produced. Slowed (0.84×) render 36 s,
  −14.98 LUFS. Stretch of "Ballet of Life" (135.3 s) at 4× → 541.4 s. Reverse-reverb render
  completes at full length. Freeze-chord buffer renders and is peak-tamed to ≤0.7.
- **Piano roll**: canvas renders (3328×360), click-to-add works.
- **Phone gate**: verified under real device emulation (Android UA, touch, 390×844):
  `pc-only` class set, studio hidden, gate title shown, no engine start.
- Screenshots in `shots/`: 01 simple landing, 02 studio workbench (settings + instrument list
  + roll), 03 studio with Warm Dust, 04 Night Rain world selected, 05 phone gate.

## Update — live Record button (added after the owner's first live session)

The owner's first hands-on gap: QWERTY playing was live-only — nothing captured it. There is
now a **● Record** button in the header transport (visible in both views) and a second one in
the piano-roll card; both show the same state (idle "● Record" → pulsing red
"● Recording — play your keys").

- Pressing Record with nothing playing starts "Play my tape" so there is always a clock;
  if a driver is already running (tape or River) it captures against that clock instead.
- While recording, every QWERTY note is written into `rollModel.notes` as it is played:
  `step` from the driver's live position — a new `Driver.nowBeat()` interpolates fractional
  beats from the audio clock (`(ctx.currentTime − startTime) / spb`) — quantized to the 16th
  grid and wrapped within the pass (`mod loopBeats × 4`); `len` is the held duration in steps
  (keyup − keydown, minimum 1); `inst` is the selected instrument at note start; `midi` is the
  exact scale-locked note played. The note appears in the roll at keydown and grows live
  (a 100 ms tick updates held lengths and redraws). Re-recording the same step+midi+inst
  replaces the old note instead of duplicating it.
- Capture ends cleanly — closing any held note — when Record is toggled off, when playback
  is stopped (`stopAll` finishes capture first), or when the tape ends on its own (the tick
  notices the driver is no longer playing). Nothing else changed: no new audio files, phone
  gate, instruments, Melt and Worlds untouched.
- Downstream is automatic, as designed: captured notes are ordinary roll notes, so
  "Play my tape" replays them and the WAV/MP3/Slowed exports include them.

Verification (headless Chromium, local static server — 21/21 checks passed):

- Boot console-clean; Record auto-starts the tape; both buttons show the recording state.
- Real dispatched keydown/keyup at known holds (First Light, 62 BPM): 'a' held ~0.7 s →
  `{step 1, midi 60, len 2, inst 'violin-lead'}`; 's' held ~0.35 s → `{step 3, midi 64, len 2}`;
  steps increase with time, lengths quantize from hold time, every midi in the world scale.
- `passEvents` output contains each recorded note at `beat = step/4`, `dur = len/4`.
- Exports: full tape render with the recorded notes completes (69.9 s); a layers-off render
  containing *only* the recorded notes peaks at 0.765 — the notes themselves are in the render,
  not just carried along.
- Toggle-off via either button, re-arm, ■ Stop, and the tape ending by itself (fast config:
  100 BPM, 2-bar chords) each end the capture with state clean.
- Phone gate re-verified under Android emulation (390×844, touch): `pc-only` set, gate shown,
  studio hidden and never booted, no page errors.
- Screenshot `shots/06-record-button.png`: recording state in both buttons, three captured
  Violin Lead notes in the roll, the third still growing under the playhead.

## Update — pass 2: Control + Quiet + Breathe (after the owner's second live session)

His three notes, in his words: *"weird not being able to have control of it"*, *"everything
feels so loud"*, and he wanted to try sidechain. All three are now in the staging build.

- **Mixer — "your hands back"** (Studio view, new card under Tape settings): nine live
  sliders — Master, Pad, Strings, Soft keys (piano), Pluck, Sub drone, Melody (the lead
  voice), Your notes (piano-roll + recorded notes), and Breathe. Architecture: every voice
  now routes through a per-layer **tap** on the engine (`engine.tap`: a level gain in series
  with a duck gain, feeding the instrument's strip), so sliders are audible mid-playback
  with no restart, the layer on/off checkboxes keep working independently, and the same
  state is applied to the offline engines — **mixer settings ride into WAV/MP3/Slowed/Freeze
  exports**. Routing rules: sequencer lead events are marked `lead` → Melody slider (even
  when the lead is Dream Pluck); roll/recorded notes are marked `roll` → Your notes slider,
  whatever instrument they use; the strings composite (string beds + pad underlay) answers
  to Strings. Clouds and song playback keep their own strips (Master still governs them).
  **Persistence is session-only**: a page reload returns to the staged defaults.
- **Quiet — the whole mix re-staged.** Measured the old staging first (full layers-on tape
  render, all layers at their old gains): **peak 1.722, RMS 0.519** — over unity, hotter
  than the live River figures (0.96 / 0.47) quoted from the first session. New per-layer
  base gains live in `engine.js` `MIX_BASE` (master 0.75 → 0.29 overall; pad 0.74, strings
  0.75, piano 0.70, pluck 0.68, drone 0.80, melody/notes 0.88 at slider 100%). Same render
  after: **peak 0.579, RMS 0.184** — real headroom, and the export normalizer now needs
  only −1.5 dB of trim to reach −15 LUFS instead of fighting a hot mix. (RMS landed at
  ~35% of the old figure rather than ~50%: the peak ceiling was the binding constraint,
  and his standing direction is "more quiet".) Instrument auditions (0.7/0.6 → 0.5/0.44)
  and QWERTY playing (0.72 → 0.55) were softened to match, and the header meter was
  re-scaled so the quieter mix still reads. Live River check after: RMS 0.129, peak 0.326.
- **Breathe — one-knob sidechain** (Mixer card, 0–100%, default 35%). When a foreground
  voice speaks — soft keys, the lead (violin or pluck lead), or his own roll/recorded
  notes — `player.playNote` calls `engine.duck(t, vel)`, which schedules the bed taps'
  duck gains on the context clock: dip toward `max(0.15, 1 − 0.85 × vel × breathe)`
  (τ 30 ms, ≈90 ms to depth), a short hold, then recovery (τ 0.35 s, ≈1 s). Level and
  duck sit on separate series gains so slider moves and ducking never fight. Because the
  duck is scheduled from the same note events in the realtime Driver and the offline
  scheduler, **playback and exports breathe identically**. At 0% no automation is written
  at all; at 100% the bed dips deep but never below the 15% floor.

Verification (headless Chromium, local static server — 15/15 checks passed):

- Boot console-clean; mixer card present with the staged defaults in app state.
- Quiet: full-mix render peak 1.722 → **0.579**, RMS 0.519 → **0.184** (same cfg both times).
- Mixer proofs (offline renders through the export path): Pad slider at 0 → tape RMS
  0.184 → 0.167 (the pad's energy is measurably gone; drone/strings carry the rest);
  Master at 25% → output RMS ratio **0.254** (the master is post-compressor, so it scales
  exactly). Live smoke: dragging Master to 30 mid-River updates the engine state.
- Breathe proof (pad chord + two short violin notes, windowed RMS, pad power estimated by
  subtracting a lead-only render with identically-seeded reverb IRs): at **100%** the bed's
  RMS in the 0.25–0.75 s after an onset falls to **0.74×** its pre-onset baseline and
  recovers to 0.86× by ~1.75 s; at **0%** the same estimate reads 0.91× — that residue is
  the shared mastering compressor reacting to the violin, not ducking (no automation is
  scheduled at 0%).
- Export path unchanged in loudness: renders with the live mix, normalizes to **−15.0 LUFS**
  (peak 0.416 after normalization).
- Record regression: arming ● Record still auto-starts the tape and captures QWERTY notes
  into the roll (`{step 1, midi 60, len 3}`, `{step 5, midi 64, len 3}`, instrument-tagged).
- Phone gate re-verified under Android emulation (390×844, touch): `pc-only` set, gate
  shown, studio never booted, no page errors.
- Screenshots: `shots/07-mixer.png` (the Mixer card at staged defaults) and
  `shots/08-breathe.png` (same card during River playback with Breathe at 100%).

## Update — SLOWREEL STUDIO: the BandLab-style DAW (after the owner's third live session)

His verdict on the generative build, in his words: *"its not like a studio at all,
everything is automated — thats why i like bandlabs design."* He approved the replacement
shape — **empty tracks + a timeline where HE places/records/arranges everything**, the
research sound demoted to instruments/effects — and asked for an "awesome 3D design".
That is what the Studio view now is. The Simple view (Worlds, River, Your Sounds, tape
exports) is untouched; the Worlds/River front door is simply gone from the Studio view,
and pressing **Play** in the studio plays his arrangement — silence if the tracks are empty
(verified: an empty project renders at < 0.005 RMS per bar, peak < 0.02).

**Model** (`js/studio.js`, new): a project is pure data — key/mode/BPM, bar count (4–32,
default 8), idea-progression, space/Melt, a loop brace, and tracks. Instrument tracks hold
notes `{step, midi, len}` on the shared 16th grid with scale-locked rows (48–84, the Roll's
rule: no wrong notes exist). Audio tracks hold one clip `{src, name, startBar, rate}` —
one of his songs (`audio/`) or an imported recording, at 1 / 0.92 / 0.84 / 0.5 varispeed.
A `StudioDriver` pumps in **16th steps** (the tape Driver pumps in whole beats and would
drop off-beat notes), loops the brace, and schedules only the arrangement.

**What's in:**
- **Tracks**: add/delete instrument or audio tracks; per-track instrument picker, volume
  slider, mute + solo (gain decisions, so a muted foreground never ducks a bed), arm-for-record
  (one at a time), **Bed toggle**, delete. Track headers carry a colour chip that selects the
  track for QWERTY playing.
- **Editing** (`js/lane.js`, new — one canvas lane per track, ruler strip with bar numbers):
  click places a note (Shift = long), click a note removes it, **drag sideways moves it**
  (with a live preview; dropping onto a twin is refused). Audio lanes: click a bar to place
  the chosen clip, drag it by bars. Loop region is shaded outside the brace.
- **Record**: arm a track → ● Record starts playback if needed and captures QWERTY playing
  into THAT track at the playhead (the old roll capture, generalized: same quantize/replace/
  grow-live mechanics, project tempo, wraps within the song). The tape roll capture still
  works as before in its own card.
- **Mixing**: per-track faders are real engine taps (`Engine.trackTap` — a level + duck pair
  per track id, alongside the pass-2 layer taps); global Master + **Breathe** stay, and in
  studio mode Breathe ducks the **Bed-flagged tracks** when non-bed tracks speak (same shape
  and 15% floor as the layer duck). Quiet staging untouched.
- **Idea starter** (demoted generative): a per-track button that sketches editable notes
  from the existing progression material, filtered to the track's instrument family
  (pads ← pad voicings, string bed ← the strings composite, lead ← the lead line…). Every
  note is an ordinary note afterwards — move, thin or erase.
- **Export**: the whole arrangement rendered once through (loop ignored) via
  `renderArrangement` — WAV + MP3, plus Slowed+Reverb (0.84×) — normalized to **−15 LUFS**
  like the tape path.
- **Autosave**: the project persists to `localStorage` (`slowreel-studio-v1`, debounced)
  and restores on reload; small imported recordings (≤ ~3.5 MB as WAV) persist alongside
  (`slowreel-imports-v1`) and re-link to their clips. **New project** (with confirm) and
  project **JSON export/import** included.
- **3D design** (CSS only, no WebGL): the studio sits in a perspective stage; the brand bar
  and the new glossy **Studio deck** (gradient glass sheen, deep layered shadows) tilt
  gently toward the mouse (±3.2°, JS-driven); track panels are raised slabs with lit top
  edges and recessed lane wells. **Transforms are applied only to decks holding buttons/
  inputs — never to a panel holding a canvas** — so lane/roll pointer math stays exact.
  Tilt is disabled for `prefers-reduced-motion` and coarse pointers; the phone gate is
  byte-for-byte the same behavior (studio still never boots on a phone).

Verification (headless Chromium, local static server — **34/34 checks passed**, plus a
loop-clamp fix re-verified separately):

- Boot console-clean on desktop + studio; tape regression green (`testTape` peak 0.506,
  instruments render, pass-2 hooks intact).
- Real mouse work on a lane: click placed `{step 4, midi 72, len 4}`; second click removed
  it; Shift-click placed a long note (len 8); a 36 px drag moved a note from step 4 → 7.
- **Timing proof**: a project whose only notes sit at bar 3 renders per-bar RMS
  **[0.0001, 0.0001, 0.138, 0.021]** — energy in bar 3, silence before it. An audio clip
  placed at bar 3 renders **[0.0001, 0.0001, 0.063, 0.088]** — the song enters at its bar.
- Record: at 120 BPM with a violin track armed, real `a`/`s` key holds captured
  `[{step 2, midi 60, len 4}, {step 6, midi 64, len 5}]` — the played pitches, steps
  increasing, lengths from hold time.
- Loop: a 1-bar brace at 120 BPM sampled for 3.2 s — playhead wrapped (samples fall back
  and climb again), stayed inside the brace, still playing at the end.
- Export path: normalized render measures **−15.00 LUFS** (peak 0.364).
- Idea starter filled a warm-pad track with in-scale notes; one was then deleted by a
  real click on its cell (count dropped by exactly one).
- Autosave → reload → project restored identically (tracks JSON equal, loop intact).
- Phone gate re-verified under Android emulation (390×844, touch): `pc-only` set, gate
  shown, studio never booted, no page errors.
- Screenshots: `shots/09-studio-3d.png` (the 3D studio, default empty project),
  `shots/10-studio-song.png` (4-track arrangement playing: keys chords, violin line,
  string bed flagged Bed, playhead mid-loop, loop shading on), `shots/11-studio-tilt.png`
  (deck under mouse tilt — the applied transform read back as
  `rotateY(1.12deg) rotateX(-0.92deg)` at the captured hover point).

Studio shortfalls, honestly:

- **Edits during playback are not live** — the driver snapshots events when Play is
  pressed; notes added mid-play sound from the next Play (or next loop wrap for clips
  already passed). BandLab applies edits live; this doesn't yet.
- **One clip per audio track**, placed by whole bars; no clip trimming, splitting or
  fades, and clip length is drawn from the decoded duration only after the buffer has
  been decoded once (before that the block shows a 4-bar placeholder width).
- **Vertical drag isn't implemented** — notes move horizontally only (pitch changes by
  deleting and re-placing). Horizontal drag was the spec's "if clean" item; it is in.
- Mixer layer sliders (Pad/Strings/…) still govern the tape side; in studio mode the
  per-track faders + Master + Breathe are the live controls (the layer sliders simply
  have nothing to act on — no layer taps are created by arrangement playback).
- Large imported recordings (> ~3.5 MB as WAV) don't persist across reloads; a clip
  pointing at one shows "re-import to hear it" after a reload. Song clips always persist.
- The tilt is deliberately subtle (±3.2°) and desktop-mouse only — depth on touch
  devices comes from the shadows/gloss, not motion.

## Update — RESKIN: Claude-era SR-8 hardware deck over the Studio DAW (after the owner's fourth live session)

The owner asked to go back to the Claude-era design and put the new research there —
he chose "Claude-era look, new Studio inside". So the Golden Hour cream/gold skin is
gone and the app now wears the SR-8 hardware-deck language, studied from the last
Claude-era state (`slowreel-publish-gate-restore/`, read-only): a physical unit —
orange fox mark (#EC4E20), "Slowreel / SR-8 ambient tape studio / for Nicofoxheart",
dark graphite panels (#1C2026–#5A626C metal family), machined radial-gradient knobs,
chunky transport keys with LED dots, an amber LCD "glass" module, caps labels in
IBM Plex Mono / Archivo small caps, Dela Gothic One punch (Studio title), Fraunces
italic for the soft sub-line. The deck is modules: brand | transport (caps row under
the keys) | LCD (Master meter, segmented, in smoked glass) | view segk.

This is a reskin only. Every id, class hook and behavior from the rebuild + Record +
pass 2 + Studio passes is unchanged: research sound, tracks/lanes/record/loop,
autosave, audio clips, Idea starter, Bed + Breathe, mixer, Simple view, exports,
phone gate. Files: `index.html` (deck markup, fonts, branding, gate plate),
`css/golden.css` (full rewrite in the SR-8 token system; filename kept). The only JS
touched is color literals where JS itself paints UI surfaces — `js/lane.js` and
`js/roll.js` canvas palettes (dark lane/well, signal playhead, amber ruler), the
phone-gate reel drawing and the audio-track chip gradient in `js/app.js`. No logic
changed anywhere. The 3D tilt survives (brand bar + studio deck only, never a canvas
panel; off for reduced motion / coarse pointers).

Verification (headless Chromium, local static server): boot console-clean (no page
errors, no failed app requests); click placed a note in a lane (8 → 9 notes);
Record captured a QWERTY note into the armed track (4 → 5, state showed
playing + recording); arrangement export normalized to exactly −15.0 LUFS;
autosave → reload restored the project identically (tracks, note counts, clip);
phone gate triggered under Android emulation (pc-only set, gate visible, app hidden,
studio never booted). Screenshots read by eye: shots/12-claude-studio.png (three
tracks, notes, armed outline, amber clip block), shots/13-claude-simple.png (the full
deck + worlds + songs), shots/14-claude-gate.png (hardware plate, graphite reels,
amber hubs). Note: this sandbox's headless Chromium cannot tunnel to Google Fonts,
so the screenshots were taken with the font files pre-fetched and served locally to
the test page only — Archivo / IBM Plex Mono / Dela Gothic One / Fraunces all
confirmed loaded via document.fonts. The app itself references Google Fonts exactly
as the Claude-era build did.

One deliberate exception: the music-video export still renders its golden-gradient
artwork with the terracotta fox heart — that is generated video content, not app
skin, and re-art-directing it was outside this reskin's scope. Flagged for the owner
rather than changed silently.

## Honest limits

- **Audio quality is verified by measurement, not by ear.** Nobody has listened to this build.
  Whether the synth instruments *feel* like the reference artists is a judgment only the owner
  can make — and the research itself is clear that synthesis approximates, never equals,
  recorded felt piano and real strings. That gap is exactly why the melting engine and
  "Your sounds" exist: his own recordings, melted, are the real thing.
- Shimmer reverb uses the blueprint's "ship first" option (octave-layered plucks/pads), not a
  true granular pitch-shift feedback delay.
- LUFS uses the 48 kHz BS.1770 coefficients and a simplified relative gate — accurate to
  ~±0.3 LU for this material, not a certified meter.
- The music-video export is a live one-pass capture (MediaRecorder .webm), so its length is
  one progression pass and its quality is the browser's realtime encoding.
- Textures (rain/room/leaves/wind) and crackle are generated noise, not field recordings —
  license-clean by construction, less literal than real rain.
- The piano-roll grid spans 4 chords × chord length; longer forms come from the River, not the roll.
