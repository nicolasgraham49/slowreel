# Slowreel - design

## The idea
**Slowreel is nicofoxheart's dreamy ambient tape studio, sitting in golden-hour light ("Golden Hour").** One instrument,
built like a beloved tape machine on a desk at dusk: a warm cream chassis, ivory keycaps, brushed-gold knobs, an amber
VU meter glowing like the sun is still in it, and a reel-to-reel transport behind deep dusk-brown glass. Everything you
*touch* is warm ivory and matte; everything that *shows the sound* (amber LCD counter, deck, VU, song cloud, song
waveform) sits behind dusk glass. Light is the accent: what is on or selected glows golden (lit keys, the playhead, LEDs),
nothing else shouts. Soft, rounded, calm, light. (This era replaced the dark charcoal "Midnight tape" gear look in the
Golden Hour renovation — see RENOVATION-NOTES.md.)

Name: **Slowreel** (model line "Golden Hour · dreamy ambient studio, by nicofoxheart"), because ambient music is tape
running slowly and nothing is rushed.

## Tokens (css/studio.css `:root`)
- Surfaces (light, `color-scheme: light`): `--room #F1E3C8` (the sunlit room: dawn radial gradients — gold top-left,
  soft rose bottom-right — over cream), `--chassis #FBF5E8`, `--panel #FAF2E1`, `--panel-hi #FFF9EE`, `--well #EFDFC0`,
  lanes `--lane`/`--lane-alt`. Seams are warm hairlines (`--seam`, `--seam-strong`, rgba(146,104,52,…)), shadows are
  warm brown, never black.
- Ink (warm deep browns on cream): `--ink #41301D`, `--ink-2 #685136`, `--ink-3 #7A5F43`, `--ink-4 #8A6B4C`.
- Glass: `--glass #33241A` (deep amber-brown dusk glass), `--glass-2 #3E2C1E`, `--glass-ink #F7E8CE`, `--glass-dim`;
  `--lcd #FFC06A` amber LCD digits with a soft glow.
- Keycaps: `--key-top/--key-bot` warm ivory; the selected / on state is "lit": `--key-lit-top #FFE3AE`/`-bot #FFD38A`,
  `--key-lit-ink #7A4A12`, `--key-lit-shadow` (golden edge + glow). "Dark" keys are dusk brown, not black. Clip and
  recipe strips are the track colour deepened into warm brown with cream text; clip bodies are the track colour
  washed into cream.
- Signal colours (keycaps, LEDs, knob arcs): `--signal #DE5833` (coral: play/record/export/peak), `--amber #E79A2E`
  (default knob arc, progress, lit state), `--cobalt #5F83AD` (dusk blue: Space reverb, focus ring), `--saffron #EFAF33`
  (loop, Echo, song-cloud glow), `--leaf #4E9A5F` (on/saved).
- The 3D header (js/ui3d/scene3d.js) uses the same palette: a warm cream clay slab, a dusk-brown niche, walnut desk,
  brushed-brass reels, warm sunlight key light with a soft rose fill, and the amber desk lamp + VU as light sources.
- Track colours: 8 inks in `sample-project.js` `TRACK_COLORS`; each track's colour runs through its head chip, clips, notes,
  meter, mixer strip and keyboard.
- Type: Archivo (wide-ish grotesk, 600-800 for names, uppercase tracked 10px labels) + IBM Plex Mono for every number.
  Fallbacks: Helvetica Neue / Arial and ui-monospace (Google Fonts are blocked in this container, so screenshots use fallbacks).
- Space 4/8/12/16/24; radii key 10, panel 14, chassis 20 (rounder than the gear era). Key shadow is one top highlight +
  one warm bottom lip; pressed keys sink 1px.
- Motion: `--ease cubic-bezier(.2,.7,.2,1)`, 80 ms key travel, slow reels, needle ballistics (VU 300 ms, peak hold).
  `prefers-reduced-motion` turns transitions off.

## Layout (desktop 1280-1920)
1. **Deck** (top): brand, transport keys (Return, Play, Stop, Loop, Rec), LCD counter (bar.beat.tick, time, BPM, key, scale),
   tape window (reels + dual-needle meter: VU ink needle, peak vermilion needle), master knobs (Atmos, Space, Volume),
   project button + save LED + undo/redo + Export.
2. **Arrange** (middle): sticky track heads (chip, name, instrument · preset, M/S, mini meter), lanes with bar/beat grid,
   clips, ruler with a loop strip on top, end-of-song hatch, playhead. **Nico's tapes** on the right (song browser).
3. **Dock** (bottom), tabs 1-5: Notes (piano roll, or the song-clip editor), Sound, Effects, Mixer, Keys.
Phone (<760px): "Slowreel pocket" - deck window, big transport, Listen (track on/off) and Play pads (4x4, always in key).

## Components
- **Knob** (`controls.js knob`): skirt with 28 grip lines, light cap with indicator line, 270-degree value arc in the knob's
  signal colour (bipolar knobs grow from centre), tick ring, name + mono value. Drag up/right, Shift = fine, wheel,
  arrows/PageUp/Home/End, Delete or double-click = default. role=slider with aria-valuetext.
- **Fader**: brushed-gold fader cap with a white line on a warm recessed groove, dB ticks; drag, wheel, arrows. **Meter**: 26-segment LED
  ladder green/saffron/vermilion with peak hold.
- **Keycaps**: light (default), dark (selected tab, play), signal (rec, export), with an LED dot for on/off states.
- **Clip**: tinted body + solid colour top strip with the name; note clips draw a mini roll, song clips draw the real
  section of the song's waveform (from the peaks) with fades and gain. **Song Cloud** clips glow (warm radial body, soft halo).
- **Song Cloud window** (graft from Lamplit/Daylong): dusk glass with the song's waveform; the area around the grain position
  lights up warm, sparks drift up while it sounds, "FROZEN" when Freeze is on. Click/drag or arrows to move the position.
- **Cartridges**: the instrument picker is a grid of keycaps with a colour swatch; presets are a column of keys.
- **Effects** are units in a rack, left to right in signal order, each with an On LED key, move-earlier and remove;
  the Shimmer reverb unit has a warm tint. Target switch: Track / Space / Echo / Master.
- **Mixer strips**: name, Pan / Space / Echo knobs, fader + meter, dB, M S; Space and Echo bus returns; Master with Atmos,
  fader, meter and a "Limit -1 dB" LED.
- **Export dialog**: four spec tiles, five steps with LEDs (render, WAV, MP3, zip, save), progress bar, plain result line.

## Interactions
- Space play/pause, Home return, L loop, R record, 1-5 tabs, Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y), Ctrl+D duplicate, Delete,
  Ctrl+S save now. QWERTY piano A..' (white) and W E T Y U O P (black); Z/X octave, C/V velocity.
- Arrange: click selects; drag moves (across compatible tracks), edges resize (left edge keeps notes/audio in place),
  Alt-drag copies, double-click an empty lane makes a 4-bar clip, double-click a clip opens it. Focused clip: arrows move,
  Shift+arrows resize, Up/Down change track, Enter edit. Ruler: click/drag seeks; drag the top strip sets the loop.
  Ctrl+wheel zooms. Follow keeps the playhead in view.
- Piano roll: Draw tool (click + drag for length; chord stamp; scale lock), Select tool or Shift-drag for a marquee,
  drag notes (pitch snaps to the scale), drag right edge to resize, Alt-drag copies, double-click deletes, velocity lane,
  click keys to audition. Drawing past the end grows the clip.
- Every edit is one undo step (drags and knob turns included). Autosave 1.5 s after the last edit; the LED shows Saving/Saved.
- The visual loop runs only while something sounds, sleeps 1.5 s after silence and when the tab is hidden.
