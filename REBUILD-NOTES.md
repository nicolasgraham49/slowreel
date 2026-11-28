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
