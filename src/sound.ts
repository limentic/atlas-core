/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// The sound of the atlas: a generative cosmic ambience and "pling / plong" effects, all in Web Audio.
// No audio file: filtered pads, glass bells, star wind and reverberation are synthesized.
// Browsers only open sound after a gesture: the engine is born on the first click or key press.
// Music and effects share the same scale (D major pentatonic), so a pling is always in tune.

import { ui } from './i18n'
import { closest, load, save } from './utils'

// ─────────────────────────────────────────────────────────── harmony
const mtof = (m: number) => 440 * 2 ** ((m - 69) / 12)
const between = (a: number, b: number) => a + Math.random() * (b - a)
const PENTATONIC = new Set([2, 4, 6, 9, 11]) // D E F♯ A B: consonant over every chord of the progression
function scale(low: number, high: number): number[] {
  const notes = []
  for (let m = low; m <= high; m += 1) if (PENTATONIC.has(m % 12)) notes.push(m)
  return notes
}
/* eslint-disable no-bitwise -- a hash works on bits */
function hash(key: string): number {
  let h = 2166136261
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return h >>> 0
}
/* eslint-enable no-bitwise */
// A key (module, file, label) always gives the same note: each planet has its own voice.
function noteOf(key: string | undefined, low: number, high: number): number {
  const notes = scale(low, high)
  return notes[key ? hash(key) % notes.length : Math.floor(Math.random() * notes.length)] ?? low
}

interface Chord {
  notes: number[]
  bass: number
}
const PROGRESSION = ((): Chord[] => {
  const d = { notes: [50, 57, 61, 64, 66], bass: 38 } // D maj9
  const g = { notes: [43, 50, 54, 59, 61], bass: 43 } // G maj7♯11, the Lydian color
  const b = { notes: [47, 54, 57, 61, 64], bass: 35 } // B m11
  const a = { notes: [45, 52, 59, 61, 66], bass: 33 } // A 6/9
  const e = { notes: [52, 55, 59, 62, 66], bass: 40 } // E m9
  return [d, g, b, a, d, e, g, a]
})()
const CHORD_LENGTH = 14 // seconds held, plus a 7 s release that overlaps the next chord

// Partials [ratio, gain, duration]: glass bell for the stars, shorter pling for the clicks.
type Tone = readonly [ratio: number, gain: number, duration: number]
const BELL: Tone[] = [
  [1, 1, 3.4],
  [2, 0.22, 1.6],
  [2.76, 0.1, 1.1],
  [5.4, 0.035, 0.5],
]
const PLING: Tone[] = [
  [1, 1, 0.95],
  [2, 0.32, 0.5],
  [3, 0.1, 0.22],
]
const HOVER: Tone[] = [
  [1, 1, 0.35],
  [2, 0.2, 0.18],
]

// ─────────────────────────────────────────────────────────── engine (audio graph)
function room(ctx: BaseAudioContext, duration: number): AudioBuffer {
  // Generated impulse response: noise that decays and darkens, a large and very soft room.
  const rate = ctx.sampleRate
  const n = Math.floor(rate * duration)
  const buffer = ctx.createBuffer(2, n, rate)
  for (let c = 0; c < 2; c += 1) {
    const data = buffer.getChannelData(c)
    let lowpass = 0
    for (let i = 0; i < n; i += 1) {
      const t = i / n
      lowpass += (Math.random() * 2 - 1 - lowpass) * (0.65 - 0.6 * t)
      data[i] = lowpass * (1 - t) ** 2.4 * Math.min(1, i / (rate * 0.015))
    }
  }
  return buffer
}

function createEngine<C extends BaseAudioContext>(ctx: C, { volume = 0.55, effects = true } = {}) {
  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -20
  compressor.knee.value = 14
  compressor.ratio.value = 3
  compressor.attack.value = 0.008
  compressor.release.value = 0.35
  const master = ctx.createGain()
  master.gain.value = volume
  compressor.connect(master).connect(ctx.destination)
  const reverb = ctx.createConvolver()
  reverb.buffer = room(ctx, 6.5)
  reverb.connect(compressor)
  const bus = (dry: number, wet: number) => {
    const input = ctx.createGain()
    const d = ctx.createGain()
    d.gain.value = dry
    input.connect(d).connect(compressor)
    const w = ctx.createGain()
    w.gain.value = wet
    input.connect(w).connect(reverb)
    return input
  }
  const echo = (dest: AudioNode, time: number, feedback: number) => {
    const input = ctx.createGain()
    const delay = ctx.createDelay(2)
    delay.delayTime.value = time
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 2400
    const back = ctx.createGain()
    back.gain.value = feedback
    input.connect(delay).connect(filter).connect(back).connect(delay)
    filter.connect(dest)
    return input
  }
  const music = bus(0.5, 0.9)
  const fx = bus(0.85, 0.32)
  fx.gain.value = effects ? 1 : 0
  const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  return { ctx, master, music, fx, fxEcho: echo(fx, 0.33, 0.3), echo, noise }
}
type Engine = Omit<ReturnType<typeof createEngine>, 'ctx'> & { ctx: BaseAudioContext }

function panner(m: Engine, dest: AudioNode, pan: number): StereoPannerNode {
  const p = m.ctx.createStereoPanner()
  p.pan.value = Math.max(-1, Math.min(1, pan))
  p.connect(dest)
  return p
}

interface Ring {
  f: number
  at: number
  force: number
  partials: Tone[]
  pan?: number
  send?: AudioNode | null
  sendGain?: number
  sources?: Set<AudioScheduledSourceNode>
}
function ring(
  m: Engine,
  dest: AudioNode,
  { f, at, force, partials, pan = 0, send, sendGain = 0.3, sources }: Ring,
): void {
  const { ctx } = m
  const p = panner(m, dest, pan)
  if (send) {
    const e = ctx.createGain()
    e.gain.value = sendGain
    p.connect(e).connect(send)
  }
  for (const [ratio, gain, duration] of partials) {
    const o = ctx.createOscillator()
    o.frequency.value = f * ratio
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, at)
    g.gain.exponentialRampToValueAtTime(force * gain, at + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, at + duration)
    o.connect(g).connect(p)
    o.start(at)
    o.stop(at + duration + 0.05)
    sources?.add(o)
  }
}

function plunge(
  m: Engine,
  dest: AudioNode,
  { f, at, force, pan = 0 }: { f: number; at: number; force: number; pan?: number },
): void {
  // "Plong": a round body that falls a sixth onto its note, a sub-octave, a small bright attack.
  const { ctx } = m
  const p = panner(m, dest, pan)
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1800
  filter.connect(p)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(force, at + 0.005)
  g.gain.exponentialRampToValueAtTime(force * 0.4, at + 0.14)
  g.gain.exponentialRampToValueAtTime(0.0001, at + 1.15)
  g.connect(filter)
  for (const [ratio, level] of [
    [1, 1],
    [0.5, 0.55],
  ] as const) {
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(f * ratio * 1.6, at)
    o.frequency.exponentialRampToValueAtTime(f * ratio, at + 0.11)
    const n = ctx.createGain()
    n.gain.value = level
    o.connect(n).connect(g)
    o.start(at)
    o.stop(at + 1.2)
  }
  ring(m, p, { f: f * 3, at, force: force * 0.12, partials: [[1, 1, 0.07]] })
}

interface Whoosh {
  at: number
  duration: number
  force?: number
  from?: number
  to?: number
  sparkle?: boolean
}
function whoosh(
  m: Engine,
  dest: AudioNode,
  { at, duration, force = 0.38, from = -0.7, to = 0.7, sparkle = true }: Whoosh,
): void {
  // A comet going by: filtered noise that rises and crosses the stereo field, with a trail of glass above.
  const { ctx } = m
  const src = ctx.createBufferSource()
  src.buffer = m.noise
  src.loop = true
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 2.5
  bp.frequency.setValueAtTime(260, at)
  bp.frequency.exponentialRampToValueAtTime(2600, at + duration * 0.8)
  bp.frequency.exponentialRampToValueAtTime(900, at + duration + 0.6)
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.exponentialRampToValueAtTime(force, at + duration * 0.65)
  g.gain.exponentialRampToValueAtTime(0.0001, at + duration + 0.7)
  const p = ctx.createStereoPanner()
  p.pan.setValueAtTime(from, at)
  p.pan.linearRampToValueAtTime(to, at + duration)
  src.connect(bp).connect(g).connect(p).connect(dest)
  src.start(at, Math.random() * 2)
  src.stop(at + duration + 0.8)
  if (!sparkle) return
  const o = ctx.createOscillator()
  o.frequency.setValueAtTime(mtof(74), at)
  o.frequency.exponentialRampToValueAtTime(mtof(86), at + duration)
  const go = ctx.createGain()
  go.gain.setValueAtTime(0.0001, at)
  go.gain.exponentialRampToValueAtTime(force * 0.12, at + duration * 0.7)
  go.gain.exponentialRampToValueAtTime(0.0001, at + duration + 0.4)
  o.connect(go).connect(p)
  o.start(at)
  o.stop(at + duration + 0.5)
}

// ─────────────────────────────────────────────────────────── music
interface Session {
  input: GainNode
  echo: GainNode
  sources: Set<AudioScheduledSourceNode>
  timers: Set<number>
  chord: number
}
function newSession(m: Engine, at: number, fade: number): Session {
  const input = m.ctx.createGain()
  input.gain.setValueAtTime(0.0001, at)
  input.gain.exponentialRampToValueAtTime(1, at + fade)
  input.connect(m.music)
  return { input, echo: m.echo(input, 0.62, 0.42), sources: new Set(), timers: new Set(), chord: 0 }
}

function track(s: Session, o: AudioScheduledSourceNode): void {
  s.sources.add(o)
  o.onended = () => s.sources.delete(o)
}

function pad(m: Engine, s: Session, at: number, duration: number): void {
  const { ctx } = m
  const chord = PROGRESSION[s.chord % PROGRESSION.length]
  s.chord += 1
  if (!chord) return
  const attack = 5
  const end = at + duration + 7
  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.Q.value = 0.7
  filter.frequency.setValueAtTime(320, at)
  filter.frequency.linearRampToValueAtTime(between(800, 1250), at + attack + duration * 0.3)
  filter.frequency.linearRampToValueAtTime(380, end)
  const env = ctx.createGain()
  env.gain.setValueAtTime(0, at)
  env.gain.linearRampToValueAtTime(1, at + attack)
  env.gain.setValueAtTime(1, at + duration)
  env.gain.linearRampToValueAtTime(0, end)
  filter.connect(env).connect(s.input)
  // A slow chorus: every voice wavers by a few cents.
  const lfo = ctx.createOscillator()
  lfo.frequency.value = between(0.12, 0.22)
  const depth = ctx.createGain()
  depth.gain.value = 5
  lfo.connect(depth)
  const oscillators = [lfo]
  chord.notes.forEach((note, i) => {
    const pan = ctx.createStereoPanner()
    pan.pan.value = -0.6 + (1.2 * i) / (chord.notes.length - 1)
    const g = ctx.createGain()
    g.gain.value = 0.05
    g.connect(pan).connect(filter)
    for (const [type, detune] of [
      ['sawtooth', -7],
      ['triangle', 7],
    ] as const) {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = mtof(note)
      o.detune.value = detune + between(-3, 3)
      depth.connect(o.detune)
      o.connect(g)
      oscillators.push(o)
    }
  })
  const bass = ctx.createOscillator()
  bass.frequency.value = mtof(chord.bass)
  const bassGain = ctx.createGain()
  bassGain.gain.value = 0.09
  bass.connect(bassGain).connect(env)
  oscillators.push(bass)
  for (const o of oscillators) {
    o.start(at)
    o.stop(end + 0.05)
    track(s, o)
  }
}

function star(m: Engine, s: Session, at: number): void {
  // A bell, sometimes a short phrase of two to four notes walking along the scale.
  const notes = scale(66, 90)
  let i = Math.floor(Math.random() * notes.length)
  const n = Math.random() < 0.35 ? 2 + Math.floor(Math.random() * 3) : 1
  let t = at
  for (let k = 0; k < n; k += 1) {
    ring(m, s.input, {
      f: mtof(notes[i] ?? 66),
      at: t,
      force: between(0.035, 0.08),
      partials: BELL,
      pan: between(-0.7, 0.7),
      send: s.echo,
      sendGain: 0.5,
      sources: s.sources,
    })
    i = Math.max(
      0,
      Math.min(notes.length - 1, i + (Math.random() < 0.5 ? -1 : 1) * (1 + Math.floor(Math.random() * 2))),
    )
    t += between(0.22, 0.5)
  }
}

function wind(m: Engine, s: Session, at: number): void {
  // The breath underneath: narrow-band noise that slowly wanders in frequency and in space.
  const { ctx } = m
  const src = ctx.createBufferSource()
  src.buffer = m.noise
  src.loop = true
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.Q.value = 0.9
  bp.frequency.value = 450
  const lfo = ctx.createOscillator()
  lfo.frequency.value = 0.03
  const lfoGain = ctx.createGain()
  lfoGain.gain.value = 250
  lfo.connect(lfoGain).connect(bp.frequency)
  const g = ctx.createGain()
  g.gain.value = 0.035
  const p = ctx.createStereoPanner()
  const lfo2 = ctx.createOscillator()
  lfo2.frequency.value = 0.017
  const lfo2Gain = ctx.createGain()
  lfo2Gain.gain.value = 0.5
  lfo2.connect(lfo2Gain).connect(p.pan)
  src.connect(bp).connect(g).connect(p).connect(s.input)
  for (const o of [src, lfo, lfo2]) {
    o.start(at)
    track(s, o)
  }
}

// The whole rendering in advance, for an OfflineAudioContext (to check the levels without an interactive browser).
function schedule(m: Engine, duration: number): Session {
  const s = newSession(m, 0, 4)
  wind(m, s, 0)
  for (let t = 0; t < duration; t += CHORD_LENGTH) pad(m, s, t, CHORD_LENGTH)
  for (let t = 3; t < duration; t += between(2, 6)) star(m, s, t)
  return s
}

// ─────────────────────────────────────────────────────────── recipes of the effects
const panOf = (x?: number) => (x !== undefined && window.innerWidth ? (x / window.innerWidth) * 1.3 - 0.65 : 0)

interface PlingOptions {
  force?: number
  high?: boolean
  echo?: boolean
  x?: number
}
interface PlongOptions {
  force?: number
  low?: boolean
  x?: number
}
interface ArpeggioOptions {
  up?: boolean
  n?: number
  gap?: number
  force?: number
}
function plingEffect(
  m: Engine,
  t: number,
  key?: string,
  { force = 1, high = false, echo = false, x }: PlingOptions = {},
): void {
  const f = mtof(noteOf(key, high ? 81 : 74, high ? 95 : 90))
  ring(m, m.fx, {
    f,
    at: t,
    force: 0.2 * force,
    partials: PLING,
    pan: panOf(x),
    send: echo ? m.fxEcho : null,
    sendGain: 0.5,
  })
}
function plongEffect(m: Engine, t: number, key?: string, { force = 1, low = false, x }: PlongOptions = {}): void {
  plunge(m, m.fx, { f: mtof(noteOf(key, low ? 38 : 45, low ? 52 : 64)), at: t, force: 0.3 * force, pan: panOf(x) })
}
function arpeggioEffect(
  m: Engine,
  t: number,
  { up = true, n = 4, gap = 0.085, force = 0.8 }: ArpeggioOptions = {},
): void {
  const notes = scale(74, 100).slice(0, n)
  if (!up) notes.reverse()
  notes.forEach((note, k) =>
    ring(m, m.fx, {
      f: mtof(note),
      at: t + k * gap,
      force: 0.13 * force,
      partials: PLING,
      pan: -0.4 + (0.8 * k) / Math.max(1, n - 1),
      send: m.fxEcho,
      sendGain: 0.35,
    }),
  )
}

// ─────────────────────────────────────────────────────────── life in the page
interface Controls {
  music: HTMLElement
  effects: HTMLElement
  volume: HTMLInputElement
}
export type Voice = 'planet' | 'moon' | 'shape' | 'other'
export type Sound = ReturnType<typeof createSound>

/** `key`: prefix under which the settings (music, effects, volume) are kept in the browser. */
export function createSound({ key: prefix = 'atlas' } = {}) {
  const KEY = `${prefix}.sound.v1`
  const settings = {
    music: true,
    effects: true,
    volume: 0.55,
    ...load<{ music: boolean; effects: boolean; volume: number }>(KEY),
  }
  const store = () => save(KEY, settings)

  let engine: ReturnType<typeof createEngine<AudioContext>> | null = null
  let session: Session | null = null
  let controls: Controls | null = null
  let lastSound = -1e9

  function after(s: Session, ms: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      s.timers.delete(id)
      fn()
    }, ms)
    s.timers.add(id)
  }
  function loopChords(s: Session, at: number): void {
    if (session !== s || !engine) return
    const { ctx } = engine
    if (ctx.state !== 'running') {
      after(s, 1000, () => loopChords(s, at))
      return
    }
    const start = Math.max(at, ctx.currentTime + 0.05)
    pad(engine, s, start, CHORD_LENGTH)
    const next = start + CHORD_LENGTH
    after(s, Math.max(0, (next - ctx.currentTime - 2) * 1000), () => loopChords(s, next))
  }
  function loopStars(s: Session): void {
    if (session !== s || !engine) return
    if (engine.ctx.state === 'running') star(engine, s, engine.ctx.currentTime + 0.05)
    after(s, between(2000, 6000), () => loopStars(s))
  }

  function startMusic(): void {
    if (!engine || session) return
    const t = engine.ctx.currentTime + 0.05
    const s = newSession(engine, t, 6)
    session = s
    wind(engine, s, t)
    loopChords(s, t)
    after(s, 3500, () => loopStars(s))
    refreshControls()
  }
  function stopMusic(): void {
    const s = session
    if (!s || !engine) return
    session = null
    for (const id of s.timers) clearTimeout(id)
    const t = engine.ctx.currentTime
    s.input.gain.cancelScheduledValues(t)
    s.input.gain.setValueAtTime(Math.max(0.0001, s.input.gain.value), t)
    s.input.gain.exponentialRampToValueAtTime(0.0001, t + 2.5)
    for (const o of s.sources) {
      try {
        o.stop(t + 2.6)
      } catch {
        /* already stopped */
      }
    }
    setTimeout(() => s.input.disconnect(), 3500)
    refreshControls()
  }

  function unlock(e: Event): void {
    if (!engine) {
      engine = createEngine(new AudioContext({ latencyHint: 'interactive' }), settings)
      engine.ctx.onstatechange = refreshControls
    }
    // Not only 'suspended': after a call or a locked screen, iOS leaves the context 'interrupted'.
    if (engine.ctx.state !== 'running' && !document.hidden) void engine.ctx.resume()
    // The ♫ button and the M key decide for themselves: do not start the music only for them to stop it at once.
    const toggles =
      (e.target instanceof Node && controls?.music.contains(e.target)) ||
      (e instanceof KeyboardEvent && e.key.toLowerCase() === 'm')
    if (settings.music && !session && !toggles) startMusic()
  }
  // Under a finger, pointerdown is not a gesture that opens sound: Safari on iOS waits for touchend or click.
  for (const type of ['pointerdown', 'touchend', 'click', 'keydown'])
    window.addEventListener(type, unlock, { capture: true })

  // Hidden tab: fade out, then suspend the context (the audio clock stops, nothing piles up); fade back in on return.
  document.addEventListener('visibilitychange', () => {
    if (!engine) return
    const {
      ctx,
      master: { gain },
    } = engine
    const t = ctx.currentTime
    gain.cancelScheduledValues(t)
    if (document.hidden) {
      gain.setValueAtTime(gain.value, t)
      gain.linearRampToValueAtTime(0, t + 0.4)
      setTimeout(() => {
        if (document.hidden) void ctx.suspend()
      }, 450)
    } else {
      void ctx.resume().then(() => {
        const t2 = ctx.currentTime
        gain.cancelScheduledValues(t2)
        gain.setValueAtTime(0, t2)
        gain.linearRampToValueAtTime(settings.volume, t2 + 1.5)
      })
    }
  })

  function refreshControls(): void {
    if (!controls) return
    const { music, effects, volume } = controls
    const playing = !!session && engine?.ctx.state === 'running'
    music.classList.toggle('active', settings.music)
    music.classList.toggle('playing', playing)
    const state = playing ? ui.musicPlaying : ui.musicWaiting
    music.title = settings.music ? state : ui.musicMuted
    effects.classList.toggle('active', settings.effects)
    effects.textContent = settings.effects ? '✦' : '✧'
    effects.title = settings.effects ? ui.effectsOn : ui.effectsOff
    volume.value = String(settings.volume)
  }

  // ─────────────────────────────────────────────────────────── effects
  function play(fn: (m: Engine, t: number) => void): void {
    lastSound = performance.now()
    if (settings.effects && engine) fn(engine, engine.ctx.currentTime + 0.01)
  }

  const sound = {
    pling: (key?: string, o?: PlingOptions) => play((m, t) => plingEffect(m, t, key, o)),
    plong: (key?: string, o?: PlongOptions) => play((m, t) => plongEffect(m, t, key, o)),
    /** A barely audible glass "tick", for small gestures (chevron, hover). */
    tick: (key?: string) =>
      play((m, t) => ring(m, m.fx, { f: mtof(noteOf(key, 86, 98)), at: t, force: 0.035, partials: HOVER })),
    hover(key: string, x?: number) {
      if (!settings.effects || !engine) return // a hover does not count as the sound of a click
      ring(engine, engine.fx, {
        f: mtof(noteOf(key, 79, 93)),
        at: engine.ctx.currentTime + 0.01,
        force: 0.028,
        partials: HOVER,
        pan: panOf(x),
      })
    },
    /** Planet: a plong followed by its harmonic; moon: a pling; shape: a low plong; anything else: a soft pling. */
    object: (voice: Voice, id: string, x?: number) =>
      play((m, t) => {
        if (voice === 'planet') {
          plongEffect(m, t, id, { x })
          plingEffect(m, t + 0.07, id, { force: 0.45, x, echo: true })
        } else if (voice === 'shape') plongEffect(m, t, id, { low: true, force: 1.1, x })
        else if (voice === 'moon') plingEffect(m, t, id, { x, echo: true })
        else plingEffect(m, t, id, { force: 0.7, x })
      }),
    /** The comet of a tour: a whoosh during the flight, then `arrival` at the end (called by the map). */
    comet: (duration = 1.25) => play((m, t) => whoosh(m, m.fx, { at: t, duration })),
    arrival: (id: string) =>
      play((m, t) => {
        plingEffect(m, t, id, { force: 1.1, echo: true })
        plongEffect(m, t, id, { force: 0.5 })
      }),
    /** A camera flight: a short and discreet whoosh. */
    flight: () =>
      play((m, t) => whoosh(m, m.fx, { at: t, duration: 0.9, force: 0.1, from: 0.4, to: -0.2, sparkle: false })),
    arpeggio: (up = true, n = 4) => play((m, t) => arpeggioEffect(m, t, { up, n })),
    fanfare: () =>
      play((m, t) => {
        plongEffect(m, t, 'chord', { force: 0.9 })
        plunge(m, m.fx, { f: mtof(50), at: t, force: 0.25 })
        arpeggioEffect(m, t + 0.05, { n: 7, gap: 0.11, force: 0.9 })
      }),

    toggleMusic(): boolean {
      if (settings.music && !session && engine)
        startMusic() // on but not started yet: start it
      else {
        settings.music = !settings.music
        if (settings.music) startMusic()
        else stopMusic()
      }
      store()
      refreshControls()
      return settings.music
    },
    toggleEffects(): boolean {
      settings.effects = !settings.effects
      engine?.fx.gain.setTargetAtTime(settings.effects ? 1 : 0, engine.ctx.currentTime, 0.03)
      store()
      refreshControls()
      return settings.effects
    },

    /** Connects the controls of the bar, and the generic pling of buttons and links, except in the `except` zones, which play their own sounds. */
    connect({ except, ...bar }: Controls & { except?: string }): void {
      controls = bar
      bar.music.addEventListener('click', () => sound.toggleMusic())
      bar.effects.addEventListener('click', () => sound.toggleEffects())
      bar.volume.addEventListener('input', () => {
        settings.volume = Number(bar.volume.value)
        if (engine && !document.hidden)
          engine.master.gain.setTargetAtTime(settings.volume, engine.ctx.currentTime, 0.05)
      })
      bar.volume.addEventListener('change', store)
      refreshControls()
      // Any button or link without an effect of its own gets a soft pling, one fixed note per label.
      // We wait for the click to end: if a handler played its own effect in between, we stay silent.
      const CLICKABLE =
        'button, a, summary, .result, .chip, [data-ref], .clickable, .filter, label, input[type=checkbox]'
      document.addEventListener('click', (e) => {
        const el = closest(e, CLICKABLE)
        if (!el || (except && el.closest(except))) return
        const t = performance.now()
        setTimeout(() => {
          if (lastSound >= t - 150) return
          const r = el.getBoundingClientRect()
          sound.pling(el.textContent.trim().slice(0, 40) || el.id, { force: 0.6, x: r.left + r.width / 2 })
        }, 0)
      })
    },
  }

  return sound
}

/** For an offline rendering (OfflineAudioContext), to measure the levels for instance. */
export const internals = { createEngine, schedule, plingEffect, plongEffect, arpeggioEffect, whoosh, plunge }
