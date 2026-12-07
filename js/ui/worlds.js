// worlds.js - [Slowreel upgrade] Worlds: one-click COMPLETE sound worlds, and the data the Endless River composes from.
// A style starter (starters.js) sets a tape up empty and lets Nico play every note. A World goes further: it is a whole
// sound - instruments and presets chosen together, per-track effect chains, both buses voiced for the place, the mix
// already done (every track is mixManual, so Auto mix leaves a World's mix exactly as it was made), a held bed where a
// texture needs one, and a guide. Loading a World leaves Nico one click from making music: press play on the keys, or
// open the River and let it compose in the world with him.
//
//   WORLDS / worldById(id)             the fifteen worlds
//   worldProject(world, base)          a ready-to-open project (base = { instruments, buses, colors, uid })
//   openWorlds({ onPick })             the chooser dialog; onPick(world)
//   worldGuideFor(project, scaleName)  a recipe-shaped guide for recipes-panel openTips
//   riverRoles(project)                [{trackId, role}] for the River, from the project's world
import { h, icon } from './controls.js?v=11';
import { scaleById, keyIndex } from './theory.js?v=11';   // [Access fix] starter clips use the River's own scale math
import { grooveTrack } from './grooves.js?v=11';   // [Neon Drive] a world track can carry a groove (its drum clips)

const fx = (id, params) => ({ id, params, bypass: false });
const room = (type, o = {}) => ({ type, mix: 1, size: 1.4, tone: 0.45, preDelay: 0.03, shimmer: 0, ...o });
const echoBus = (o = {}) => ({ beats: 0.75, feedback: 0.6, tone: 0.4, wow: 0.4, drive: 0.2, spread: 0.7, mix: 1, ...o });
// melt(m): tonight's melt engine expressed as this app's cassette fx - age/wow/flutter scale with m (0..1).
const melt = m => fx('tape', { drive: 0.22, age: m, wow: 0.2 + m * 0.5, flutter: m * 0.4, hiss: 0.04 });

// ---------------------------------------------------------------- the worlds (12 ported Dec 4 + 2 Claude-era originals)
// Track spec: { name, inst, preset, params?, vol, pan?, space, echo?, fx?, bed? (one held midi note), river? (role) }
// River roles: 'bed' | 'bass' | 'pad' | 'melody' | 'sparkle' (see river.js). riverCfg: chords = scale-degree roots,
// chordBeats = how long a chord breathes, reg = octave of each role's home note, density = how busy the melody is.
export const WORLDS = [
{
    id: 'first-light', title: 'First Light', sub: 'neoclassical dawn', accent: '#E8C87E',
    line: 'Soft keys and string beds over a warm pad - the first light of the day, before anything is asked of you.',
    bpm: 62, key: 'C', scale: 'major', scaleName: 'Major', bars: 32, atmosphere: 0.45, spaceDb: 0,
    spaceFx: fx('reverb', room('hall', { size: 1.5, tone: 0.5, preDelay: 0.03 })),
    echoFx: fx('echo', echoBus({ beats: 0.75, feedback: 0.5, tone: 0.45, wow: 0.3, drive: 0.15 })),
    tracks: [
      { name: 'Warm pad', inst: 'tapepad', preset: 'warm-pad', vol: -11, space: 0.5, echo: 0.08, river: 'pad', fx: [melt(0.3)] },
      { name: 'Soft keys', inst: 'felt', preset: 'felt-upright', vol: -8, pan: -0.08, space: 0.45, echo: 0.22, river: 'melody' },
      { name: 'String bed', inst: 'strings', preset: 'slow-section', vol: -12, pan: 0.1, space: 0.55, echo: 0.08, river: 'pad' },
      { name: 'Room tone', inst: 'texture', preset: 'room-tone', params: { tone: 0.4, motion: 0.25, density: 0.4 }, vol: -22, space: 0.1, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 3, 5, 3], chordBeats: 8, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.5 },
    tips: [
      'This is the neoclassical dawn: Imaj7 to IVmaj7, the two chords morning is made of. Hold them low on the Soft keys and let the strings arrive underneath.',
      'The Soft keys are a felt piano - play near the bottom of the keys, one note at a time, and leave the pedal of silence between them.',
      'C major, all white notes on the home row. End a phrase on C and it feels like the sun clearing the roof.',
      'River: First Light + Calm is the gentlest start in Slowreel. Let it open the day, then play the keys over it.',
    ],
  },
  {
    id: 'snowfall-drift', title: 'Snowfall Drift', sub: 'the Øneheart shape', accent: '#BFD4E8',
    line: 'A lone bowed line over a warm maj7 loop, piano underneath, crackle like a window frosting over.',
    bpm: 76, key: 'F', scale: 'major', scaleName: 'Major', bars: 32, atmosphere: 0.55, spaceDb: 1,
    spaceFx: fx('reverb', room('cathedral', { size: 1.5, tone: 0.5, preDelay: 0.04 })),
    echoFx: fx('echo', echoBus({ beats: 0.75, feedback: 0.58, tone: 0.45, wow: 0.45, drive: 0.18, spread: 0.7 })),
    tracks: [
      { name: 'Warm pad', inst: 'tapepad', preset: 'warm-pad', vol: -11, space: 0.55, echo: 0.1, river: 'pad', fx: [melt(0.45)] },
      { name: 'Violin line', inst: 'strings', preset: 'solo-cello', vol: -9, pan: 0.05, space: 0.6, echo: 0.3, river: 'melody' },
      { name: 'Piano', inst: 'felt', preset: 'felt-upright', vol: -11, pan: -0.12, space: 0.45, echo: 0.15, river: 'pad' },
      { name: 'Harp sparkle', inst: 'pluck', preset: 'cassette-harp', vol: -12, pan: 0.18, space: 0.5, echo: 0.3, river: 'sparkle' },
      { name: 'Crackle', inst: 'texture', preset: 'vinyl-crackle', vol: -17, space: 0.05, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 1, 5, 3], chordBeats: 8, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.5 },
    tips: [
      'The Øneheart shape: a maj7 loop that never resolves, and one bowed line singing over it. The line is the whole song - give it room.',
      'The Violin line (a solo cello voice) wants long notes and late entrances. Play a note, let the cathedral answer, then play the next.',
      'F major home notes: F, A and C. The loop is Fmaj7 - Bbmaj7 weather; stay near them and everything sounds like snowfall.',
      'River: Snowfall Drift + Dreamy writes the line for you. Capture the phrases that ache a little and keep them.',
    ],
  },
  {
    id: 'night-rain', title: 'Night Rain', sub: 'dark Dorian drift', accent: '#4E6E9E',
    line: 'Rain outside the window, a dark pad drifting in Dorian, a bowed line somewhere in the wet dark.',
    bpm: 68, key: 'D', scale: 'dorian', scaleName: 'Dorian', bars: 32, atmosphere: 0.6, spaceDb: 1,
    spaceFx: fx('reverb', room('cathedral', { size: 1.7, tone: 0.35, preDelay: 0.04 })),
    echoFx: fx('echo', echoBus({ beats: 1, feedback: 0.62, tone: 0.35, wow: 0.5, drive: 0.2, spread: 0.65 })),
    tracks: [
      { name: 'Dark pad', inst: 'abysspad', preset: 'dark-current', vol: -10, space: 0.55, echo: 0.12, river: 'pad', fx: [melt(0.6)] },
      { name: 'Violin line', inst: 'strings', preset: 'solo-cello', vol: -10, pan: -0.1, space: 0.6, echo: 0.35, river: 'melody' },
      { name: 'String bed', inst: 'strings', preset: 'slow-section', vol: -12, pan: 0.12, space: 0.5, echo: 0.1, river: 'pad' },
      { name: 'Sub root', inst: 'drone', preset: 'warm-sub', vol: -11, space: 0.2, river: 'bass' },
      { name: 'Rain', inst: 'texture', preset: 'night-rain', vol: -13, space: 0.15, bed: 60, river: 'bed' },
      { name: 'Crackle', inst: 'texture', preset: 'vinyl-crackle', vol: -19, space: 0.05, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 5, 6, 0], chordBeats: 12, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.5 },
    tips: [
      'Dorian is minor with the gloom lifted one note - dark, but it breathes. The Rain bed is already falling; press play and listen before you touch anything.',
      'The Dark pad is melted hard (the tape fx on it) - chords smear into each other like streetlights in wet glass. Hold them long.',
      'Play the Violin line like someone walking home in it: few notes, all of them meant.',
      'River: Night Rain + Dark is the deepest drift in Slowreel. Start it and play one note a minute over it.',
    ],
  },
  {
    id: 'warm-dust', title: 'Warm Dust', sub: 'worn tape, breathing strings', accent: '#D08A4E',
    line: 'A warm pad melted into the tape, a dream pluck, string beds breathing under a worn piano. All warm, a little worn.',
    bpm: 70, key: 'A', scale: 'dorian', scaleName: 'Dorian', bars: 32, atmosphere: 0.62, spaceDb: -1,
    spaceFx: fx('reverb', room('room', { size: 1, tone: 0.45, preDelay: 0.02 })),
    echoFx: fx('echo', echoBus({ beats: 0.375, feedback: 0.45, tone: 0.38, wow: 0.55, drive: 0.3, spread: 0.45 })),
    tracks: [
      { name: 'Warm pad', inst: 'tapepad', preset: 'warm-pad', vol: -11, space: 0.45, echo: 0.08, river: 'pad', fx: [melt(0.55)] },
      { name: 'Dream pluck', inst: 'synthpluck', preset: 'soft-harp-synth', vol: -9, pan: -0.1, space: 0.45, echo: 0.28, river: 'melody' },
      { name: 'String bed', inst: 'strings', preset: 'slow-section', vol: -12, pan: 0.1, space: 0.5, echo: 0.08, river: 'pad' },
      { name: 'Worn piano', inst: 'felt', preset: 'worn-upright', vol: -10, pan: 0.14, space: 0.35, echo: 0.18, river: 'pad' },
      { name: 'Sub root', inst: 'drone', preset: 'warm-sub', vol: -12, space: 0.15, river: 'bass' },
      { name: 'Crackle', inst: 'texture', preset: 'vinyl-crackle', vol: -16, space: 0.05, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 3, 0, 6], chordBeats: 8, reg: { bass: 2, pad: 3, melody: 3, sparkle: 4 }, density: 0.55 },
    tips: [
      'Your Øneheart / Antent warmth, worn in: the pad is melted into cassette and the piano leans on purpose. Play chords low and slow.',
      'The Dream pluck is the melody voice here - harp-like, soft attack. Two or three notes per chord is a whole sentence.',
      'A Dorian home notes: A, C and E, with B natural lifting the dark. End phrases on A and it feels like sitting down.',
      'River: Warm Dust + Calm writes the chords you can hum over. Capture a few bars, then answer them on the pluck.',
    ],
  },
  {
    id: 'underwater', title: 'Underwater', sub: 'slowed and submerged', accent: '#2FA8A0',
    line: 'Everything slowed and sunk: a kelp pad breathing through a filter, muted keys, the deep root below, wind moving far above the surface.',
    bpm: 60, key: 'F', scale: 'dorian', scaleName: 'Dorian', bars: 32, atmosphere: 0.58, spaceDb: 1,
    spaceFx: fx('reverb', room('cathedral', { size: 1.9, tone: 0.28, preDelay: 0.05 })),
    echoFx: fx('echo', echoBus({ beats: 0.75, feedback: 0.66, tone: 0.3, wow: 0.6, drive: 0.2, spread: 0.6 })),
    tracks: [
      { name: 'Kelp drift', inst: 'abysspad', preset: 'kelp-drift', vol: -10, space: 0.5, echo: 0.1, river: 'pad',
        fx: [fx('autofilter', { mode: 'lowpass', rate: '16', cutoff: 900, depth: 0.5, resonance: 1.2, shape: 'sine' }), melt(0.72)] },
      { name: 'Muted keys', inst: 'felt', preset: 'muted-keys', vol: -9, pan: 0.12, space: 0.45, echo: 0.3, river: 'melody',
        fx: [fx('chorus', { rate: 0.3, depth: 0.5, mix: 0.4 })] },
      { name: 'String bed', inst: 'strings', preset: 'slow-section', vol: -12, space: 0.5, echo: 0.08, river: 'pad' },
      { name: 'Deep root', inst: 'drone', preset: 'warm-sub', vol: -11, space: 0.2, river: 'bass' },
      { name: 'Wind above', inst: 'texture', preset: 'wind', params: { tone: 0.3, motion: 0.5, density: 0.45 }, vol: -16, space: 0.1, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 5, 6, 0], chordBeats: 12, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.45 },
    tips: [
      'The Kelp drift breathes through an Auto Filter over 4 bars, so the pad opens and closes like light through water. Hold long chords and ride it.',
      'The Muted keys are the Drops of this world, softened: short notes, long silences, everything sinking a little as it sounds.',
      'This is the most melted world in Slowreel (0.72) - pitches lean and smear. That lean is the sound of being under.',
      'River: Underwater + Dreamy is the slowest river there is. Start it, close your eyes, play one key at a time over it.',
    ],
  },
  {
    id: 'bright-shimmer', title: 'Bright Shimmer', sub: 'Lydian light on water', accent: '#E8B34B',
    line: 'A warm pad, glass plucks and a music box over piano, leaves moving somewhere above the water. Light, ringing, kind.',
    bpm: 74, key: 'D', scale: 'lydian', scaleName: 'Lydian', bars: 32, atmosphere: 0.5, spaceDb: 0,
    spaceFx: fx('shimmer', room('hall', { size: 1.6, tone: 0.6, shimmer: 0.5 })),
    echoFx: fx('echo', echoBus({ beats: 0.5, feedback: 0.5, tone: 0.55, wow: 0.25, drive: 0.15 })),
    tracks: [
      { name: 'Warm pad', inst: 'tapepad', preset: 'warm-pad', vol: -11, pan: -0.05, space: 0.5, echo: 0.08, river: 'pad', fx: [melt(0.25)] },
      { name: 'Glass pluck', inst: 'synthpluck', preset: 'glass-string', vol: -9, pan: -0.12, space: 0.5, echo: 0.28, river: 'melody' },
      { name: 'Piano', inst: 'felt', preset: 'felt-upright', vol: -10, pan: 0.1, space: 0.45, echo: 0.18, river: 'pad' },
      { name: 'Music box', inst: 'musicbox', preset: 'music-box', vol: -12, pan: 0.18, space: 0.55, echo: 0.3, river: 'sparkle' },
      { name: 'Leaves', inst: 'canopy', preset: 'morning-leaves', vol: -16, space: 0.2, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 1, 0, 4], chordBeats: 8, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.55 },
    tips: [
      'Lydian is major with the fourth note raised - the sound of light lifting. In D, the scale lock keeps you there; wander freely.',
      'The Glass pluck rings a long time. Play one note, wait for the shimmer to bloom above it, then play the next.',
      'Music box is the sparkle on top: a few high notes per phrase is plenty. If everything rings at once, it turns to fog.',
      'River: Bright Shimmer + Bright is the happiest water in Slowreel. Capture what it plays and keep the phrases you love.',
    ],
  },
  {
    id: 'ocean', title: 'Ocean', sub: 'a choir over slow chords', accent: '#4E9BD8',
    line: 'A dusty choir and string beds over slow warm chords, a bowed line like light on the swell, wind for waves.',
    bpm: 66, key: 'E', scale: 'major', scaleName: 'Major', bars: 32, atmosphere: 0.55, spaceDb: 1,
    spaceFx: fx('shimmer', room('hall', { size: 1.7, tone: 0.5, preDelay: 0.035, shimmer: 0.3 })),
    echoFx: fx('echo', echoBus({ beats: 0.75, feedback: 0.58, tone: 0.45, wow: 0.4, drive: 0.2, spread: 0.75 })),
    tracks: [
      { name: 'Choir pad', inst: 'tapepad', preset: 'dusty-choir', vol: -10, space: 0.55, echo: 0.1, river: 'pad', fx: [melt(0.4)] },
      { name: 'Violin line', inst: 'strings', preset: 'solo-cello', vol: -9, pan: -0.08, space: 0.55, echo: 0.28, river: 'melody' },
      { name: 'String bed', inst: 'strings', preset: 'slow-section', vol: -12, pan: 0.12, space: 0.5, echo: 0.08, river: 'pad' },
      { name: 'Piano', inst: 'felt', preset: 'felt-upright', vol: -11, pan: 0.15, space: 0.4, echo: 0.18, river: 'pad' },
      { name: 'Deep root', inst: 'drone', preset: 'warm-sub', vol: -12, space: 0.15, river: 'bass' },
      { name: 'Sea wind', inst: 'texture', preset: 'wind', params: { tone: 0.45, motion: 0.65, density: 0.5 }, vol: -15, space: 0.15, bed: 60, river: 'bed' },
      { name: 'Crackle', inst: 'texture', preset: 'vinyl-crackle', vol: -20, space: 0.05, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 3, 5, 3], chordBeats: 12, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.55 },
    tips: [
      'The Choir wants long holds: two or three keys together for a whole swell, then move one finger. That is the tide turning.',
      'The Sea wind never stops (Motion knob = how big the swell is). Everything you play floats on it, so play less than you think.',
      'E major home notes: E, G# and B. Come back to E when a phrase should rest.',
      'River: Ocean + Dreamy at dusk is the whole reason the River exists. Start it and just be on the shore a while.',
    ],
  },
  {
    id: 'dark-ambient', title: 'Dark Ambient', sub: 'cold drones, deep space', accent: '#5A5AB0',
    line: 'A void drone from the dark, a cold pad melted hard, strings breathing somewhere below, and one lone bowed line, very far away.',
    bpm: 56, key: 'D', scale: 'minor', scaleName: 'Minor', bars: 32, atmosphere: 0.62, spaceDb: 2,
    spaceFx: fx('reverb', room('cathedral', { size: 1.8, tone: 0.28, preDelay: 0.05 })),
    echoFx: fx('echo', echoBus({ beats: 1.5, feedback: 0.7, tone: 0.3, wow: 0.5, drive: 0.2, spread: 0.8 })),
    tracks: [
      { name: 'The void', inst: 'voiddrone', preset: 'event-horizon', vol: -10, space: 0.3, echo: 0.1, bed: 36, river: 'bed' },
      { name: 'Dark pad', inst: 'abysspad', preset: 'dark-current', vol: -10, pan: 0.1, space: 0.55, echo: 0.15, river: 'pad', fx: [melt(0.65)] },
      { name: 'String bed', inst: 'strings', preset: 'slow-section', vol: -12, space: 0.55, echo: 0.1, river: 'pad' },
      { name: 'Far violin', inst: 'strings', preset: 'solo-cello', vol: -13, pan: -0.2, space: 0.7, echo: 0.35, river: 'melody' },
      { name: 'Sub root', inst: 'drone', preset: 'warm-sub', vol: -11, space: 0.2, river: 'bass' },
      { name: 'Abyss rumble', inst: 'texture', preset: 'room-tone', params: { tone: 0.15, motion: 0.25, density: 0.35 }, vol: -20, space: 0.1, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 5, 0, 6], chordBeats: 16, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.4 },
    tips: [
      'This is the real dark ambient: cold, slow, and in no hurry to comfort you. One note out here is an event - hold the void and listen for a full minute first.',
      'The Far violin is a signal across the dark. Play two or three notes, then let the cathedral and the echo answer them. The gaps are the music.',
      'The Dark pad is melted at 0.65 - chords do not change so much as freeze and thaw. Hold two keys a third apart and let it drift.',
      'River: Dark Ambient + Dark holds this world open at its coldest. Play over it only when you cannot stand not to.',
    ],
  },
  {
    id: 'drone', title: 'Drone', sub: 'one endless tone', accent: '#7A7A8C',
    line: 'One chord, held. A deep field, a dark pad and strings breathing around a single tone that never resolves and never leaves.',
    bpm: 52, key: 'C', scale: 'minor', scaleName: 'Minor', bars: 32, atmosphere: 0.55, spaceDb: 2,
    spaceFx: fx('reverb', room('cathedral', { size: 2, tone: 0.3, preDelay: 0.05 })),
    echoFx: fx('echo', echoBus({ beats: 1.5, feedback: 0.65, tone: 0.32, wow: 0.45, drive: 0.2, spread: 0.7 })),
    tracks: [
      { name: 'Deep field', inst: 'voiddrone', preset: 'deep-field', vol: -10, space: 0.3, echo: 0.1, bed: 36, river: 'bed' },
      { name: 'Dark pad', inst: 'abysspad', preset: 'dark-current', vol: -10, space: 0.55, echo: 0.12, river: 'pad', fx: [melt(0.5)] },
      { name: 'String breath', inst: 'strings', preset: 'slow-section', vol: -12, space: 0.55, echo: 0.1, river: 'pad' },
      { name: 'The tone', inst: 'drone', preset: 'low-hum', vol: -10, space: 0.2, bed: 36, river: 'bass' },
      { name: 'Abyss rumble', inst: 'texture', preset: 'room-tone', params: { tone: 0.18, motion: 0.2, density: 0.3 }, vol: -20, space: 0.1, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0], chordBeats: 16, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.3 },
    tips: [
      'The purest ambient there is: one madd9 chord, held for the whole tape. There is no melody track - the tone itself is the song.',
      'Press play and do nothing for two minutes. The movement is all inside the sound: the hum breathes, the pad thaws, the strings swell and fall back.',
      'If you play, play the home keys (C, D#, G) and hold them until they become part of the chord. Short notes do not belong here.',
      'River: Drone + Dark is a room with one candle. It will hold the chord open for as long as you can stand the stillness.',
    ],
  },
  {
    id: 'space-ambient', title: 'Space Ambient', sub: 'weightless, no gravity', accent: '#8E9BE8',
    line: 'Lydian pads floating free, glass plucks like starlight, celesta dust - nothing pulls down here.',
    bpm: 64, key: 'E', scale: 'lydian', scaleName: 'Lydian', bars: 32, atmosphere: 0.45, spaceDb: 1,
    spaceFx: fx('shimmer', room('cathedral', { size: 1.6, tone: 0.55, preDelay: 0.04, shimmer: 0.35 })),
    echoFx: fx('echo', echoBus({ beats: 1, feedback: 0.55, tone: 0.5, wow: 0.3, drive: 0.15, spread: 0.85 })),
    tracks: [
      { name: 'Warm pad', inst: 'tapepad', preset: 'warm-pad', vol: -11, space: 0.55, echo: 0.1, river: 'pad', fx: [melt(0.35)] },
      { name: 'Glass pluck', inst: 'synthpluck', preset: 'glass-string', vol: -9, pan: -0.15, space: 0.55, echo: 0.32, river: 'melody' },
      { name: 'Star dust', inst: 'musicbox', preset: 'celesta-dust', vol: -12, pan: 0.2, space: 0.6, echo: 0.3, river: 'sparkle' },
      { name: 'String drift', inst: 'strings', preset: 'slow-section', vol: -12, pan: 0.08, space: 0.55, echo: 0.08, river: 'pad' },
      { name: 'Weightless root', inst: 'drone', preset: 'warm-sub', vol: -12, space: 0.2, river: 'bass' },
      { name: 'Solar wind', inst: 'texture', preset: 'wind', params: { tone: 0.5, motion: 0.4, density: 0.35 }, vol: -17, space: 0.15, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 4, 1, 3], chordBeats: 12, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.5 },
    tips: [
      'Lydian is the floating mode - the raised fourth means chords never quite land. In E, everything you play drifts a little upward.',
      'The Glass pluck is starlight: single notes, far apart, each one allowed to die completely before the next.',
      'Star dust (the celesta) is for rare, high, single notes. One per phrase. It is the brightest thing in this world and it knows it.',
      'River: Space Ambient + Bright is orbit at sunrise. Let it carry you; play only when a star passes.',
    ],
  },
  {
    id: 'dungeon', title: 'Dungeon', sub: 'stone halls, distant bells', accent: '#8C7A5A',
    line: 'A dark pad in a stone cathedral of a room, real temple bells far down the corridor, rain on the castle roof.',
    bpm: 58, key: 'D', scale: 'dorian', scaleName: 'Dorian', bars: 32, atmosphere: 0.58, spaceDb: 1,
    spaceFx: fx('reverb', room('cathedral', { size: 1.9, tone: 0.35, preDelay: 0.045 })),
    echoFx: fx('echo', echoBus({ beats: 0.75, feedback: 0.6, tone: 0.35, wow: 0.4, drive: 0.2, spread: 0.6 })),
    tracks: [
      { name: 'Stone pad', inst: 'abysspad', preset: 'dark-current', vol: -10, space: 0.6, echo: 0.12, river: 'pad', fx: [melt(0.5)] },
      { name: 'Distant bells', inst: 'templebells', preset: 'temple-bell', vol: -11, pan: -0.15, space: 0.65, echo: 0.3, river: 'melody' },
      { name: 'String bed', inst: 'strings', preset: 'slow-section', vol: -12, pan: 0.1, space: 0.55, echo: 0.08, river: 'pad' },
      { name: 'Plucked echo', inst: 'synthpluck', preset: 'soft-harp-synth', vol: -12, pan: 0.18, space: 0.5, echo: 0.35, river: 'sparkle' },
      { name: 'Deep root', inst: 'drone', preset: 'warm-sub', vol: -11, space: 0.2, river: 'bass' },
      { name: 'Castle rain', inst: 'texture', preset: 'night-rain', vol: -14, space: 0.15, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 5, 6, 0], chordBeats: 12, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.35 },
    tips: [
      'The bells are real temple bells this time, ringing down a stone corridor of cathedral reverb. Strike one and count the seconds it takes to die.',
      'Dorian in D is the medieval mode - the progression walks im7 to the flat side and home, like a procession that never arrives.',
      'The Stone pad is melted halfway: chords arrive like torchlight, unsteady. Hold them low, near the Deep root.',
      'River: Dungeon + Dark, density low - the River will ring the bells rarely, which is exactly how often bells should ring.',
    ],
  },
  {
    id: 'field-forest', title: 'Field & Forest', sub: 'wind in the leaves', accent: '#79B264',
    line: 'Warm chords in a major key, soft keys and a harp, and the canopy alive overhead - synthesized wind, leaves and birds.',
    bpm: 66, key: 'G', scale: 'major', scaleName: 'Major', bars: 32, atmosphere: 0.5, spaceDb: 0,
    spaceFx: fx('reverb', room('hall', { size: 1.45, tone: 0.5, preDelay: 0.03, shimmer: 0.06 })),
    echoFx: fx('echo', echoBus({ beats: 0.75, feedback: 0.5, tone: 0.45, wow: 0.3, drive: 0.15, spread: 0.6 })),
    tracks: [
      { name: 'Warm pad', inst: 'tapepad', preset: 'warm-pad', vol: -11, space: 0.45, echo: 0.08, river: 'pad', fx: [melt(0.3)] },
      { name: 'Soft keys', inst: 'felt', preset: 'felt-upright', vol: -8, pan: -0.1, space: 0.4, echo: 0.2, river: 'melody' },
      { name: 'String bed', inst: 'strings', preset: 'slow-section', vol: -12, pan: 0.12, space: 0.5, echo: 0.08, river: 'pad' },
      { name: 'Harp', inst: 'pluck', preset: 'cassette-harp', vol: -11, pan: 0.18, space: 0.45, echo: 0.25, river: 'sparkle' },
      { name: 'Canopy', inst: 'canopy', preset: 'morning-leaves', vol: -13, space: 0.2, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 3, 5, 1], chordBeats: 12, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.5 },
    tips: [
      'The Meadow progression (Imaj9 - IVmaj7 - vim7 - iim9) is a walk through open country: it wanders and always comes home.',
      'The Canopy is alive on its own - wind in leaves, and birds that sing while the note is held (Birds knob, Sound tab). All of it synthesized, none of it sampled.',
      'The Soft keys are the path: play them simply, one hand, and let the Harp drop a note where a clearing opens.',
      'River: Field & Forest + Calm is the walk itself. Start it in the morning and play along when the light changes.',
    ],
  },
  {
    id: 'deep-space', title: 'Deep Space', sub: 'dark drone · the void', accent: '#6E6EE8',
    line: 'A sub drone from the dark, a pad like a slow current, and signals from very far away. Nothing hurries out here.',
    bpm: 48, key: 'C', scale: 'minor', scaleName: 'Minor', bars: 32, atmosphere: 0.62, spaceDb: 2,
    spaceFx: fx('reverb', room('infinite', { size: 2, tone: 0.3, preDelay: 0.06, shimmer: 0.12 })),
    echoFx: fx('echo', echoBus({ beats: 1.5, feedback: 0.72, tone: 0.3, wow: 0.5, drive: 0.2, spread: 0.8 })),
    tracks: [
      { name: 'Void', inst: 'voiddrone', preset: 'event-horizon', vol: -9, space: 0.3, echo: 0.1, bed: 36, river: 'bed' },
      { name: 'Dark current', inst: 'abysspad', preset: 'dark-current', vol: -10, pan: 0.1, space: 0.55, echo: 0.15, river: 'pad' },
      { name: 'Far signals', inst: 'musicbox', preset: 'celesta-dust', vol: -13, pan: -0.2, space: 0.7, echo: 0.35, river: 'melody' },
      { name: 'Ship tone', inst: 'texture', preset: 'room-tone', params: { tone: 0.25, motion: 0.2, density: 0.3 }, vol: -20, space: 0.1, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 5, 3, 4], chordBeats: 16, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.45 },
    tips: [
      'Out here, one note is an event. Hold the Void (any low key) and just listen to the room for a whole minute before you add anything.',
      'Far signals is a music box heard across the dark: play two or three notes, then let the echo answer them. The gaps are the music.',
      'The Dark current pad moves on its own (the Current knob). Hold two keys a third apart and let it drift under you.',
      'C minor is all around the home keys: stay near C, D# and G (keys A, E and T on the bottom row) and it stays deep.',
      'River: press River on the deck, pick Deep Space and Dark, and it will hold this world open for you while you listen or play over it.',
    ],
  },
  {
    id: 'forest', title: 'Forest', sub: 'green light', accent: '#79B264',
    line: 'Leaves overhead and birds somewhere inside them, a koto like light through branches, chimes when the wind moves.',
    bpm: 58, key: 'G', scale: 'major-penta', scaleName: 'Major pentatonic', bars: 32, atmosphere: 0.5, spaceDb: 0,
    spaceFx: fx('reverb', room('hall', { size: 1.45, tone: 0.5, preDelay: 0.03, shimmer: 0.06 })),
    tracks: [
      { name: 'Canopy', inst: 'canopy', preset: 'morning-leaves', vol: -11, space: 0.2, bed: 60, river: 'bed' },
      { name: 'Koto', inst: 'koto', preset: 'oshide-koto', vol: -7, pan: -0.12, space: 0.4, echo: 0.18, river: 'melody' },
      { name: 'Breath', inst: 'shakuhachi', preset: 'honkyoku', vol: -10, pan: 0.15, space: 0.5, echo: 0.08, river: 'pad' },
      { name: 'Chimes', inst: 'windchimes', preset: 'glass-furin', vol: -13, space: 0.55, echo: 0.1, river: 'sparkle' },
    ],
    riverCfg: { chords: [0, 3, 4, 1], chordBeats: 12, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.5 },
    tips: [
      'The Canopy is already alive: leaves, wind, and birds that sing on their own while the note is held (Birds knob, Sound tab).',
      'Major pentatonic in G cannot clash - five notes, all friends. On the Koto, run a finger across them and hold the last one.',
      'The shakuhachi Breath is the slow voice: one long note, then silence while the forest answers. Ma - the silence is part of it.',
      'Tap the Chimes track and press a key now and then: a gust moves through, then it settles. Rare is right.',
      'River: Forest + Calm is a walk, not a song. Let it wander, and play the Koto when a clearing opens.',
    ],
  },
  // [Neon Drive] the synthwave world: dreamwave at 92 BPM, A minor, the night-drive loop Am - F - C - G.
  // The drums arrive as groove clips (four on the floor, gated snare), the bass starter clip pulses in 8ths
  // (pulseBass), and the gated reverb rides on the drum track until it can live on a bus of its own.
  {
    id: 'neon-drive', title: 'Neon Drive', sub: 'dreamwave · the night freeway', accent: '#E84E9B',
    line: 'A pulse bass that never stops, four-on-the-floor drums with a gated snare, a chorused Juno pad and DX bells - the freeway at night, 1984.',
    bpm: 92, key: 'A', scale: 'minor', scaleName: 'Minor (natural)', bars: 32, atmosphere: 0.5, spaceDb: 1, pulseBass: true,
    spaceFx: fx('reverb', room('plate', { size: 1.2, tone: 0.55, preDelay: 0.02 })),
    echoFx: fx('echo', echoBus({ beats: 0.75, feedback: 0.5, tone: 0.45, wow: 0.25, drive: 0.2, spread: 0.8 })),
    tracks: [
      { name: 'Neon drums', inst: 'drums', preset: 'neon-84', vol: -7, space: 0.25, groove: 'neondrive',
        fx: [fx('reverb', { type: 'gated', mix: 0.55, size: 1, tone: 0.6, preDelay: 0, shimmer: 0 })] },
      { name: 'Pulse bass', inst: 'synthbass', preset: 'neon-bass', vol: -9, space: 0.08, river: 'bass',
        fx: [fx('pump', { source: 'beat', rate: '1', depth: 0.55, shape: 0.5 })] },
      { name: 'Juno pad', inst: 'supersaw', preset: 'neon-juno', vol: -11, space: 0.5, echo: 0.1, river: 'pad',
        fx: [fx('chorus', { rate: 0.5, depth: 0.55, mix: 0.5 }), fx('pump', { source: 'beat', rate: '1', depth: 0.45, shape: 0.55 })] },
      { name: 'DX bells', inst: 'fmkeys', preset: 'bell-tines', vol: -12, pan: 0.12, space: 0.45, echo: 0.3, river: 'sparkle',
        arp: { on: true, rate: '1/16', pattern: 'up', octaves: 2, gate: 0.55, swing: 0 } },
      { name: 'Night lead', inst: 'lead', preset: 'neon-lead', vol: -10, pan: -0.06, space: 0.5, echo: 0.32, river: 'melody',
        fx: [fx('chorus', { rate: 0.5, depth: 0.5, mix: 0.4 })] },
      { name: 'Tape haze', inst: 'texture', preset: 'cassette-hiss', vol: -24, space: 0.05, bed: 60, river: 'bed' },
    ],
    riverCfg: { chords: [0, 5, 2, 6], chordBeats: 8, reg: { bass: 2, pad: 3, melody: 4, sparkle: 5 }, density: 0.45 },
    tips: [
      'This is dreamwave - synthwave slowed to a cruise. The loop is Am - F - C - G, the night-drive progression, at 92 BPM. Press play and ride it a while before you touch anything.',
      'The Pulse bass never stops: 8th-note roots under every chord, ducking under the kick (the Pump on it). Its starter clip is ordinary notes - open it in Notes and bend the rhythm to your own drive.',
      'The Neon drums carry a gated snare - a huge reverb chopped off dead, the 1984 fingerprint (the Gated reverb on the drum track). The tom fills land at the end of every 8 bars.',
      'The night-drive arc: the groove holds a short intro, then the drums roll from bar 5. Mute the drums for a breakdown, bring the Night lead in when the road opens, strip back near the end.',
      'River: Neon Drive + Calm composes in this world too - it plays the pad, bass, bells and lead live, over the drum clips that are already on the tape.',
    ],
  },
];
export const worldById = id => WORLDS.find(w => w.id === id) || null;

// ---------------------------------------------------------------- project
const base0 = () => ({ schema: 'nfx-studio/1', beatsPerBar: 4, createdAt: Date.now(), updatedAt: Date.now() });
const newId = () => 'p-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const ALL_MANUAL = () => ({ volumeDb: true, pan: true, space: true, echo: true, lowcut: true, room: true });

// [Access fix] A World's pitched tracks used to arrive empty: their parts exist only as River roles, so with the
// River off the tape was silent until Nico drew notes himself. Each pitched River-role track now also gets one
// small starter clip - the world's first two chords, voiced exactly the way the River voices them (same scale
// math as river.js scaleDeg, same registers and chord tones from the world's own riverCfg). It is an ordinary
// clip: he can play it, move it, edit it or delete it. The River never reads or writes clips (it plays live
// through engine.noteOn), so its behaviour is unchanged; if the River is started while the transport also plays,
// the starter simply sounds under the River's opening chords, in the same key, and ends after two chords.
const STARTER_ROLES = new Set(['pad', 'melody', 'bass', 'sparkle']);
const degMidi = (w, deg, octave) => {
  const steps = scaleById(w.scale).steps, len = steps.length, pc = keyIndex(w.key);
  const d = ((deg % len) + len) % len, oct = Math.floor(deg / len);
  return Math.min(108, Math.max(24, 12 * (octave + 1) + pc + 12 * oct + steps[d]));
};
function starterClip(w, o, uid) {
  const cfg = w.riverCfg; if (!cfg?.chords?.length) return null;
  const cb = cfg.chordBeats || 8, reg = cfg.reg || {};
  const nChords = Math.min(2, cfg.chords.length);
  const span = Math.max(4, Math.ceil((nChords * cb) / 4) * 4);   // whole bars covering the first chords
  const scaleLen = scaleById(w.scale).steps.length;
  const notes = [];
  for (let ci = 0; ci < nChords; ci++) {
    const root = cfg.chords[ci], s0 = ci * cb;
    if (o.river === 'pad') for (const d of [root, root + 2, root + 4]) notes.push({ p: degMidi(w, d, reg.pad ?? 3), s: s0, d: cb - 0.4, v: 0.5 });
    else if (o.river === 'bass' && w.pulseBass) {
      // [Neon Drive] a pulse-bass world: the starter clip writes 8th-note root pulses for the whole chord
      // (accented on the beats) instead of one held root - the drive lives in the clip, editable like any other.
      for (let s = 0; s < cb; s += 0.5) notes.push({ p: degMidi(w, root, reg.bass ?? 2), s: s0 + s, d: 0.42, v: s % 4 === 0 ? 0.68 : Number.isInteger(s) ? 0.58 : 0.46 });
    }
    else if (o.river === 'bass') notes.push({ p: degMidi(w, root, reg.bass ?? 2), s: s0, d: cb * 0.9, v: 0.55 });
    else if (o.river === 'melody') notes.push({ p: degMidi(w, root + 4, reg.melody ?? 4), s: s0 + cb * 0.25, d: cb * 0.5, v: 0.55 });
    else if (o.river === 'sparkle') notes.push({ p: degMidi(w, scaleLen + root, reg.sparkle ?? 5), s: s0 + cb * 0.5, d: 1.5, v: 0.45 });
  }
  return notes.length ? { id: uid('c'), name: `Starter · ${o.name}`, startBeat: 0, lengthBeats: span, notes } : null;
}

export function worldProject(w, { instruments, buses, colors, uid }) {
  const B = 4, len = w.bars * B;
  const tracks = w.tracks.map((o, i) => {
    const def = instruments.find(d => d.id === o.inst) || instruments[0];
    const preset = def.presets.some(p => p.id === o.preset) ? o.preset : def.presets[0]?.id || '';
    const t = { id: uid('t'), name: o.name, color: colors[i % colors.length], kind: 'instrument', instrument: { id: def.id, preset, params: { ...(o.params || {}) } },
      volumeDb: o.vol ?? -8, pan: o.pan ?? 0, mute: false, solo: false, sends: { space: o.space ?? 0.4, echo: o.echo ?? 0 }, fx: JSON.parse(JSON.stringify(o.fx || [])),
      mixManual: ALL_MANUAL(), clips: [] };
    if (o.river) t.river = o.river;   // the Endless River's role for this track (view/composition data, ignored by the engine)
    // a texture / cloud only sounds while a note is held: one long held note under the whole tape (a bed, not music)
    if (o.bed) t.clips.push({ id: uid('c'), name: o.name, startBeat: 0, lengthBeats: len, notes: [{ p: o.bed, s: 0, d: len - 0.5, v: 0.5 }] });
    // [Access fix] pitched River-role tracks (not beds) get a starter clip so they sound on Play without the River
    else if (o.river && STARTER_ROLES.has(o.river)) { const sc = starterClip(w, o, uid); if (sc) t.clips.push(sc); }
    if (o.arp) t.arp = JSON.parse(JSON.stringify(o.arp));   // [Neon Drive] per-track arpeggiator settings ride along with the world
    // [Neon Drive] a world track can carry a groove: the groove generator writes its drum clips across the tape
    // (the track keeps the world's own name, colour and mix; only the clips and the groove id come from the groove)
    if (o.groove) { const gt = grooveTrack(o.groove, { bpm: w.bpm, lengthBars: w.bars, beatsPerBar: B }, { uid, color: t.color }); if (gt) { t.clips.push(...gt.clips); t.groove = o.groove; } }
    return t;
  });
  const b = JSON.parse(JSON.stringify(buses));
  b.space = { ...(b.space || {}), returnDb: w.spaceDb ?? 0, manual: true, fx: [JSON.parse(JSON.stringify(w.spaceFx))] };
  if (w.echoFx) b.echo = { ...(b.echo || {}), returnDb: w.echoDb ?? 0, fx: [JSON.parse(JSON.stringify(w.echoFx))] };
  return { ...base0(), id: newId(), name: `${w.title} tape`, world: w.id, autoMix: { on: false }, bpm: w.bpm, key: w.key, scale: w.scale, lengthBars: w.bars,
    loop: { on: false, startBeat: 0, endBeat: 4 * B }, tracks, buses: b, master: { volumeDb: -2, atmosphere: w.atmosphere ?? 0.5, fx: [] } };
}

/** The guide for a world tape, shaped like a recipe for recipes-panel openTips. */
export function worldGuideFor(p, scaleName = s => s) {
  const w = worldById(p?.world); if (!w) return null;
  return { id: 'guide-world-' + w.id, title: `${w.title} · world guide`, region: 'worlds', bpm: p.bpm, key: p.key, scale: p.scale,
    scaleName: p.key === w.key && p.scale === w.scale ? w.scaleName : scaleName(p.scale),
    project: { lengthBars: p.lengthBars, beatsPerBar: p.beatsPerBar || 4 },
    steps: [...w.tips, 'Every track in a world is mixed by hand and marked manual, so Auto mix leaves it alone. Turn any knob and it stays yours.'] };
}

/** [{trackId, role}] the River can compose on, from a world project's tracks. */
export function riverRoles(p) {
  const w = worldById(p?.world); if (!w) return [];
  return (p.tracks || []).filter(t => t.river && t.kind === 'instrument').map(t => ({ trackId: t.id, role: t.river, name: t.name }));
}
export const riverCfgFor = p => worldById(p?.world)?.riverCfg || null;

// ---------------------------------------------------------------- the chooser
let open = null;
export const isWorldsOpen = () => !!open;
export function closeWorlds() { open?.close(); }

export function openWorlds({ onPick }) {
  closeWorlds();
  const last = document.activeElement;
  let busy = false;
  const pick = async (w, btn) => {
    if (busy) return; busy = true; btn.setAttribute('aria-busy', 'true');
    try { await onPick(w); close(false); } catch (e) { console.warn('[slowreel] world', e); busy = false; btn.removeAttribute('aria-busy'); }
  };
  const cards = WORLDS.map(w => h('button', { class: 'key st-card wd-card', id: `wd-${w.id}`, style: { '--rc': w.accent }, onclick: e => pick(w, e.currentTarget) },
    h('span', { class: 'st-strip' }),
    h('span', { class: 'st-name' }, h('strong', { text: w.title }), h('span', { class: 'st-sub', text: w.sub })),
    h('span', { class: 'st-line', text: w.line }),
    h('span', { class: 'glass st-meta mono', text: `${w.bpm} BPM · ${w.key} ${w.scaleName}` }),
    h('span', { class: 'st-tracks', text: w.tracks.map(t => t.name).join(' · ') })));
  const closeBtn = h('button', { class: 'key sm sq', id: 'wd-close', 'aria-label': 'Close' }, icon('close'));
  const dialog = h('div', { class: 'dialog st-dialog wd-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wd-title' },
    h('header', {}, h('h2', { id: 'wd-title', text: 'Worlds' }), closeBtn),
    h('div', { class: 'dbody' },
      h('div', { class: 'st-head' }, h('span', { class: 'label', text: 'A whole sound, one click' }),
        h('p', { text: 'Each world is set up and mixed for you: instruments, effects, the room, the key. It opens as a new tape (the one you are on is saved first). Play it on your keys - or open the River and let it compose in the world with you.' })),
      h('div', { class: 'st-grid' }, cards)),
    h('footer', {}, h('button', { class: 'key', id: 'wd-cancel', text: 'Cancel', onclick: () => close() })));
  const scrim = h('div', { class: 'scrim wd-scrim' }, dialog);
  closeBtn.onclick = () => close();
  scrim.addEventListener('pointerdown', e => { if (e.target === scrim && !busy) close(); });
  scrim.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape' && !busy) { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') {
      const f = [...dialog.querySelectorAll('button:not([disabled])')]; const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
  });
  scrim.addEventListener('keyup', e => e.stopPropagation());
  function close(restore = true) { if (!scrim.isConnected) return; scrim.remove(); open = null; if (restore) last?.focus?.(); }
  document.body.append(scrim);
  open = { close };
  cards[0]?.focus();
  return { close, element: scrim };
}
