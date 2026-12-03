/*! This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// The 3D map: nodes (planets or shapes) and their moons, links with particles flowing along them, a camera that frames
// what you pick. It only knows its options; what the nodes mean belongs to the atlas.

import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import type { Sound, Voice } from './sound'
import { haloTexture, planetTexture, SHAPES, type PlanetLook, type Shape } from './textures'
import { esc, isTight, known } from './utils'

export type Vec3 = readonly [x: number, y: number, z: number]
export interface Zone {
  name: string
  color: string
}
export interface Moon {
  name: string
  ref: string
  radius?: number
}
export interface MapNode {
  name: string
  role?: string
  zone: string
  /** Without a position, the node is not on the map. */
  position?: Vec3
  radius?: number
  rank?: string
  /** Absent for a planet. */
  shape?: Shape
  color?: string
  /** What a click opens; by default, the node's id. */
  ref?: string
  moons?: readonly Moon[]
}
interface LinkLook {
  opacity?: number
  /** Opacity when the layer of this type is off. */
  ghost?: number
  particles?: number
  size?: number
}
export interface LinkType extends LinkLook {
  name: string
  color?: string
  line?: 'solid' | 'dashed' | 'dotted'
  /** Is the layer on at the start? Yes by default. */
  on?: boolean
}
export interface MapLink extends LinkLook {
  from: string
  to: string
  type: string
  label?: string
}
export interface LinkUpdate extends MapLink {
  color?: string
}
/** Outlying items, far around the scene, hidden until asked for. */
export interface MapRing {
  id: string
  radius: number
  height?: number
  items: readonly { id: string; name: string; role?: string; color: string; ref: string; nodes?: readonly string[] }[]
}
/**
 * How much a node matters: opacity at rest, priority and opacity of its name, distance (as a share of the starting
 * view's) beyond which the name fades, and down to what. Nothing disappears, everything goes from bright to pale.
 */
export interface Rank {
  weight: number
  priority: number
  name: number
  threshold: number
  floor: number
}
export interface Scenery {
  view: { position: Vec3; target: Vec3 }
  distance: readonly [min: number, max: number]
  rotation: number
  fog: number
  scale: number
  stars: { count: number; radius: number }
  nebulas: readonly (readonly [x: number, y: number, z: number, color: number, size: number])[]
  light: number
  glow: number
  planet: PlanetLook
  /** Colored mist behind each node, which makes the zones stand out; 0 = none. */
  haze: number
  /** The name of each zone above its highest node. */
  zoneNames: boolean
  /** The role under each name, even at rest. */
  roles: boolean
  moonsPerOrbit: number
}
/** What the pointer is on. */
export type Target =
  | { type: 'node'; id: string }
  | { type: 'moon'; id: string; index: number; ref: string }
  | { type: 'ring'; id: string; ring: string; ref: string }

export interface MapOptions {
  /** Positioned element that receives the canvas. */
  container: HTMLElement
  zones: Readonly<Record<string, Zone>>
  nodes: Readonly<Record<string, MapNode>>
  links?: readonly MapLink[]
  linkTypes?: Readonly<Record<string, LinkType>>
  ranks?: Readonly<Record<string, Rank>>
  rings?: readonly MapRing[]
  scenery?: Partial<Scenery>
  sound?: Sound
  /** HTML of the tooltip. */
  tooltip?: (target: Target) => string
  /** Called on a click on a node, a moon or an item of a ring. */
  open?: (ref: string) => void
  /** Is the map on screen? Otherwise the rendering sleeps. */
  visible?: () => boolean
  /** Does a guided tour hold the camera? */
  busy?: () => boolean
}
export type AtlasMap = ReturnType<typeof createMap>

const RANKS: Record<string, Rank> = {
  core: { weight: 1, priority: 80, name: 1, threshold: Infinity, floor: 1 },
  normal: { weight: 1, priority: 50, name: 1, threshold: Infinity, floor: 1 },
  common: { weight: 0.8, priority: 50, name: 0.9, threshold: 0.934, floor: 0.55 },
  context: { weight: 0.45, priority: 30, name: 0.6, threshold: 0.584, floor: 0.32 },
}
const LINK_TYPE = { line: 'solid', opacity: 0.16, ghost: 0.035, particles: 2, size: 0.95 } as const
const SCENERY: Scenery = {
  view: { position: [-40, 40, 250], target: [0, -4, 0] },
  distance: [10, 480],
  rotation: 0.25,
  fog: 0.0026,
  scale: 1,
  stars: { count: 3000, radius: 380 },
  nebulas: [
    [-200, 70, -360, 0x5b3cff, 460],
    [240, -90, -320, 0x00a0ff, 420],
    [40, 190, -440, 0xff3c8a, 330],
  ],
  light: 0.8,
  glow: 0.95,
  planet: {},
  haze: 1,
  zoneNames: true,
  roles: false,
  moonsPerOrbit: 14,
}
const WHITE = new THREE.Color('#ffffff')
const UP = new THREE.Vector3(0, 1, 0)

type StandardMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
type BasicMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
interface Label {
  obj: CSS2DObject
  el: HTMLElement
  priority: number
  base: number
  target: number
  final: number
  always: boolean
  zone?: string
}
interface NodeState {
  id: string
  def: MapNode
  zone: Zone
  rank: Rank
  home: THREE.Vector3
  group: THREE.Group
  body: StandardMesh
  shell: BasicMesh
  halo: THREE.Sprite
  haze: THREE.Sprite
  label: Label
  moons: { mesh: StandardMesh; label: Label; ref: string }[]
  orbit: THREE.Group
  tilt: THREE.Quaternion
  orbitRadius: number
  spin: number
  scale: number
  radius: number
  speed: number
  color: THREE.Color
  opacity: number
  target: number
  hazeOpacity: number
  hazeTarget: number
}
interface LinkState {
  from: string
  to: string
  type: string
  rest: number
  ghost: number
  size: number
  color: THREE.Color
  curve: THREE.QuadraticBezierCurve3
  material: THREE.LineBasicMaterial
  particles: { sprite: THREE.Sprite; t: number; speed: number }[]
  label: Label | null
  opacity: number
  target: number
  flowing: boolean
}

export function createMap({
  container,
  zones,
  nodes: defs,
  links: linkList = [],
  linkTypes = {},
  ranks = {},
  rings = [],
  scenery = {},
  sound,
  tooltip = () => '',
  open = () => {},
  visible = () => true,
  busy = () => false,
}: MapOptions) {
  const S = { ...SCENERY, ...scenery }
  const types = new Map(Object.entries(linkTypes).map(([id, t]) => [id, { ...LINK_TYPE, ...t }]))
  const rankOf = (def: MapNode) => known(ranks[def.rank ?? 'normal'] ?? RANKS[def.rank ?? 'normal'], `rank ${def.rank}`)

  const canvas = document.createElement('canvas')
  canvas.className = 'canvas'
  const tip = document.createElement('div')
  tip.className = 'tooltip'
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  const labelRenderer = new CSS2DRenderer()
  labelRenderer.domElement.className = `label-layer${S.roles ? ' with-roles' : ''}`
  container.prepend(canvas, labelRenderer.domElement)
  container.append(tip)

  const scene = new THREE.Scene()
  const fog = new THREE.FogExp2(0x05070f, S.fog)
  scene.fog = fog
  const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 3000)
  const START = { position: new THREE.Vector3(...S.view.position), target: new THREE.Vector3(...S.view.target) }
  const START_DISTANCE = START.position.distanceTo(START.target)
  camera.position.copy(START.position)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.copy(START.target)
  controls.enableDamping = true
  controls.dampingFactor = 0.06
  controls.autoRotate = true
  controls.autoRotateSpeed = S.rotation
  const [minDistance, maxDistance] = S.distance
  controls.minDistance = minDistance

  // ── Sky
  scene.add(new THREE.AmbientLight(0xc4ceff, S.light))
  const sun = new THREE.DirectionalLight(0xffffff, 1.5)
  sun.position.set(40, 60, 50)
  scene.add(sun)
  const backlight = new THREE.PointLight(0x6d5cff, 500, 260)
  backlight.position.set(-50, -40, -50)
  scene.add(backlight)
  const starPositions = new Float32Array(S.stars.count * 3)
  for (let i = 0; i < S.stars.count; i += 1) {
    const r = S.stars.radius + Math.random() * 520
    const th = Math.random() * Math.PI * 2
    const ph = Math.acos(2 * Math.random() - 1)
    starPositions.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3)
  }
  const starGeometry = new THREE.BufferGeometry()
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
  const stars = new THREE.Points(
    starGeometry,
    new THREE.PointsMaterial({ color: 0xaab6ff, size: 1.6, transparent: true, opacity: 0.85, fog: false }),
  )
  scene.add(stars)
  const HALO = haloTexture()
  const glow = (color: THREE.ColorRepresentation, opacity: number, inFog = true) =>
    new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: HALO,
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: inFog,
      }),
    )
  for (const [x, y, z, color, size] of S.nebulas) {
    const nebula = glow(color, 0.15, false)
    nebula.position.set(x, y, z)
    nebula.scale.setScalar(size)
    scene.add(nebula)
  }

  const PLANET = planetTexture(S.planet)
  const nodes = new Map<string, NodeState>()
  const pickable = new Map<THREE.Object3D, { mesh: StandardMesh; target: Target }>()
  const addPickable = (mesh: StandardMesh, target: Target) => pickable.set(mesh, { mesh, target })
  // Upright screen at opening time: the scene, designed in width, gets narrower and taller.
  const STRETCH =
    container.clientWidth / Math.max(1, container.clientHeight) < 0.8
      ? new THREE.Vector3(0.62, 1.4, 0.7)
      : new THREE.Vector3(1, 1, 1)

  // ── Labels: each has its priority, the anti-overlap pass fades the one with the lowest.
  const labels: Label[] = []
  function register(obj: CSS2DObject, el: HTMLElement, priority: number, zone?: string): Label {
    const label = { obj, el, priority, base: 1, target: 1, final: -1, always: false, zone }
    labels.push(label)
    return label
  }
  interface LabelOptions {
    name: string
    role?: string
    className: string
    color: string
    ref: string
    priority: number
    voice: Voice
    node?: string
  }
  // `node`: the label is a node's, clicking it picks the node and hovering it lights up its neighbors.
  function addLabel({ name, role, className, color, ref, priority, voice, node }: LabelOptions): Label {
    const div = document.createElement('div')
    div.className = `map-label ${className}`
    div.style.setProperty('--c', color)
    div.innerHTML = `<b>${esc(name)}</b>${role ? `<span>${esc(role)}</span>` : ''}`
    div.addEventListener('pointerdown', (e) => e.stopPropagation())
    div.addEventListener('click', (e) => {
      e.stopPropagation()
      sound?.object(voice, node ?? ref, e.clientX)
      open(ref)
      if (node) focusOn(node, true)
    })
    if (node) {
      div.addEventListener('mouseenter', () => hover(node))
      div.addEventListener('mouseleave', () => hover(null))
    }
    return register(new CSS2DObject(div), div, priority)
  }

  // ── Nodes: planets (with their moons) or shapes.
  for (const [id, def] of Object.entries(defs)) {
    if (!def.position) continue
    const zone = known(zones[def.zone], `zone ${def.zone}`)
    const rank = rankOf(def)
    const color = new THREE.Color(def.color ?? zone.color)
    const radius = def.radius ?? 2
    const home = new THREE.Vector3(...def.position).multiplyScalar(S.scale).multiply(STRETCH)
    const group = new THREE.Group()
    group.position.copy(home)
    let body: StandardMesh
    let shell: BasicMesh
    if (!def.shape) {
      body = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 56, 36),
        new THREE.MeshStandardMaterial({
          map: PLANET,
          color,
          emissive: color,
          emissiveMap: PLANET,
          emissiveIntensity: S.glow,
          roughness: 0.45,
          metalness: 0.2,
          transparent: true,
        }),
      )
      body.rotation.z = 0.25
      shell = new THREE.Mesh(
        new THREE.IcosahedronGeometry(radius * 1.22, 1),
        new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.1 }),
      )
    } else {
      body = new THREE.Mesh(
        SHAPES[def.shape](radius),
        new THREE.MeshStandardMaterial({
          color: color.clone().lerp(WHITE, 0.35),
          emissive: color,
          emissiveIntensity: 0.35,
          roughness: 0.3,
          metalness: 0.6,
          transparent: true,
        }),
      )
      shell = new THREE.Mesh(
        SHAPES[def.shape](radius),
        new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.25 }),
      )
      shell.scale.setScalar(1.25)
    }
    addPickable(body, { type: 'node', id })
    group.add(body, shell)
    const halo = glow(color, 0.4)
    halo.scale.setScalar(radius * 5)
    group.add(halo)
    const haze = glow(color, 0.05 * S.haze, false)
    haze.scale.setScalar(26 + radius * 3)
    group.add(haze)
    const label = addLabel({
      name: def.name,
      role: def.role,
      className: `${def.shape ? 'shape' : 'planet'} rank-${def.rank ?? 'normal'}`,
      color: zone.color,
      ref: def.ref ?? id,
      priority: rank.priority,
      voice: def.shape ? 'shape' : 'planet',
      node: id,
    })
    label.obj.position.set(0, radius + 1.8, 0)
    group.add(label.obj)

    // The moons; their orbit turns towards the camera when the node is picked.
    const orbit = new THREE.Group()
    orbit.rotation.x = 0.35 + (id.length % 5) * 0.12
    orbit.rotation.z = ((id.charCodeAt(0) % 7) - 3) * 0.12
    group.add(orbit)
    const satellites = def.shape ? [] : (def.moons ?? [])
    const orbits = satellites.length > S.moonsPerOrbit ? 2 : 1
    const orbitRadius = (i: number) => radius + (i === 0 ? 2.6 : 4.4)
    for (let i = 0; satellites.length && i < orbits; i += 1) {
      const circle = new THREE.Mesh(
        new THREE.RingGeometry(orbitRadius(i) - 0.03, orbitRadius(i) + 0.03, 96),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide }),
      )
      circle.rotation.x = Math.PI / 2
      orbit.add(circle)
    }
    const moons = satellites.map((s, i) => {
      const o = i % orbits
      // Shifted start: no moon exactly at the top, under the planet's name.
      const a = ((Math.floor(i / orbits) + 0.5) / Math.ceil(satellites.length / orbits)) * Math.PI * 2 + o * 0.4
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(s.radius ?? 0.42, 20, 14),
        new THREE.MeshStandardMaterial({
          color: color.clone().lerp(WHITE, 0.45),
          emissive: color,
          emissiveIntensity: 0.5,
          roughness: 0.5,
          transparent: true,
        }),
      )
      mesh.position.set(Math.cos(a) * orbitRadius(o), 0, Math.sin(a) * orbitRadius(o))
      addPickable(mesh, { type: 'moon', id, index: i, ref: s.ref })
      orbit.add(mesh)
      const moonLabel = addLabel({
        name: s.name.length > 34 ? `${s.name.slice(0, 32)}…` : s.name,
        className: 'moon',
        color: zone.color,
        ref: s.ref,
        priority: 62,
        voice: 'moon',
      })
      moonLabel.obj.visible = false
      mesh.add(moonLabel.obj)
      return { mesh, label: moonLabel, ref: s.ref }
    })
    scene.add(group)
    nodes.set(id, {
      id,
      def,
      zone,
      rank,
      home,
      group,
      body,
      shell,
      halo,
      haze,
      label,
      moons,
      orbit,
      tilt: orbit.quaternion.clone(),
      orbitRadius: orbitRadius(orbits - 1),
      spin: 0,
      scale: 1,
      radius,
      speed: 0.05 + Math.random() * 0.06,
      color,
      opacity: rank.weight,
      target: rank.weight,
      hazeOpacity: 0.05 * S.haze,
      hazeTarget: 0.05 * S.haze,
    })
  }

  // ── Names of the zones: above the highest node of each cluster, pale at rest.
  const zoneLabels: Label[] = []
  for (const [id, zone] of S.zoneNames ? Object.entries(zones) : []) {
    const members = [...nodes.values()].filter((n) => n.def.zone === id)
    if (!members.length) continue
    const top = members.reduce((a, b) => (a.home.y >= b.home.y ? a : b))
    const div = document.createElement('div')
    div.className = 'map-label zone'
    div.style.setProperty('--c', zone.color)
    div.innerHTML = `<b>${esc(zone.name)}</b>`
    div.style.pointerEvents = 'none'
    const o = new CSS2DObject(div)
    o.position.copy(top.home).add(new THREE.Vector3(0, 13, 0))
    scene.add(o)
    zoneLabels.push(register(o, div, 40, id))
  }

  // ── Links: particles in the direction of the link, and a label in the middle, shown for the picked node.
  const links: LinkState[] = []
  const drawn = new Set<string>()
  function curveBetween(a: NodeState, b: NodeState): THREE.QuadraticBezierCurve3 {
    const middle = a.home.clone().add(b.home).multiplyScalar(0.5)
    const d = a.home.distanceTo(b.home)
    const side = drawn.has(`${b.id}>${a.id}`) ? -1 : 1
    drawn.add(`${a.id}>${b.id}`)
    middle.y += d * 0.14 * side
    middle.z += d * 0.08 * side
    return new THREE.QuadraticBezierCurve3(a.home.clone(), middle, b.home.clone())
  }
  function populate(l: LinkState, count: number): void {
    for (const p of l.particles.splice(count)) scene.remove(p.sprite)
    while (l.particles.length < count) {
      const sprite = glow(l.color, 0.9)
      sprite.scale.setScalar(l.size)
      scene.add(sprite)
      l.particles.push({ sprite, t: l.particles.length / count, speed: 0.08 + Math.random() * 0.05 })
    }
  }
  function addLink(l: MapLink): LinkState | null {
    const from = nodes.get(l.from)
    const to = nodes.get(l.to)
    if (!from || !to || from === to) return null
    const type = known(types.get(l.type), `link type ${l.type}`)
    const look = { ...type, ...l }
    const curve = curveBetween(from, to)
    const color = new THREE.Color(type.color ?? from.zone.color)
    const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(64))
    const material =
      type.line === 'solid'
        ? new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.15 })
        : new THREE.LineDashedMaterial({
            color,
            transparent: true,
            opacity: 0.15,
            dashSize: type.line === 'dotted' ? 0.3 : 1.2,
            gapSize: type.line === 'dotted' ? 0.9 : 0.8,
          })
    const line = new THREE.Line(geometry, material)
    if (type.line !== 'solid') line.computeLineDistances()
    scene.add(line)
    let label: Label | null = null
    if (l.label) {
      const div = document.createElement('div')
      div.className = 'link-label'
      div.style.setProperty('--c', `#${color.getHexString()}`)
      div.textContent = l.label
      const obj = new CSS2DObject(div)
      obj.position.copy(curve.getPoint(0.5))
      obj.visible = false
      scene.add(obj)
      label = register(obj, div, 58)
    }
    const link: LinkState = {
      from: l.from,
      to: l.to,
      type: l.type,
      rest: look.opacity,
      ghost: look.ghost,
      size: look.size,
      color,
      curve,
      material,
      particles: [],
      label,
      opacity: 0.15,
      target: 0.15,
      flowing: true,
    }
    populate(link, look.particles)
    links.push(link)
    return link
  }
  linkList.forEach(addLink)

  // ── Rings
  const circles = new Map<string, { group: THREE.Group; center: THREE.Vector3; radius: number }>()
  for (const r of rings) {
    const group = new THREE.Group()
    group.visible = false
    scene.add(group)
    const y = r.height ?? 0
    r.items.forEach((item, i) => {
      const angle = (i / r.items.length) * Math.PI * 2
      const p = new THREE.Vector3(Math.cos(angle) * r.radius, y + Math.sin(angle * 3) * 6, Math.sin(angle) * r.radius)
      const color = new THREE.Color(item.color)
      const mesh = new THREE.Mesh(
        new THREE.TetrahedronGeometry(1.4),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, transparent: true }),
      )
      mesh.position.copy(p)
      addPickable(mesh, { type: 'ring', id: item.id, ref: item.ref, ring: r.id })
      group.add(mesh)
      const label = addLabel({
        name: item.name,
        role: item.role,
        className: 'outer',
        color: item.color,
        ref: item.ref,
        priority: 35,
        voice: 'other',
      })
      label.obj.position.set(0, 2.4, 0)
      mesh.add(label.obj)
      for (const id of item.nodes ?? []) {
        const n = nodes.get(id)
        if (n)
          group.add(
            new THREE.Line(
              new THREE.BufferGeometry().setFromPoints([n.home, p]),
              new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.16 }),
            ),
          )
      }
    })
    const trace = new THREE.Mesh(
      new THREE.RingGeometry(r.radius - 0.2, r.radius + 0.2, 180),
      new THREE.MeshBasicMaterial({ color: 0x5866a8, transparent: true, opacity: 0.25, side: THREE.DoubleSide }),
    )
    trace.rotation.x = Math.PI / 2
    trace.position.y = y
    group.add(trace)
    circles.set(r.id, { group, center: new THREE.Vector3(0, y, 0), radius: r.radius })
  }

  // ── Comet of the tours, and pulses
  const head = glow(0xffffff, 1)
  head.scale.setScalar(5)
  head.visible = false
  scene.add(head)
  const tail: THREE.Sprite[] = []
  for (let i = 0; i < 28; i += 1) {
    const s = glow(0x9fd0ff, 0.6 * (1 - i / 28))
    s.scale.setScalar(3.6 * (1 - i / 32))
    s.visible = false
    scene.add(s)
    tail.push(s)
  }
  let comet: { curve: THREE.QuadraticBezierCurve3; t: number; to: NodeState } | null = null
  const trail: THREE.Vector3[] = []
  const pulses: { mesh: BasicMesh; t: number; radius: number }[] = []
  function pulse(n: NodeState): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.0, 64),
      new THREE.MeshBasicMaterial({
        color: n.zone.color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    )
    mesh.position.copy(n.group.position)
    scene.add(mesh)
    pulses.push({ mesh, t: 0, radius: n.radius })
  }
  function launchComet(from: NodeState, to: NodeState): void {
    sound?.comet(1.25)
    const middle = from.home.clone().add(to.home).multiplyScalar(0.5)
    middle.y += from.home.distanceTo(to.home) * 0.2
    comet = { curve: new THREE.QuadraticBezierCurve3(from.home.clone(), middle, to.home.clone()), t: 0, to }
    head.material.color.set(to.zone.color)
    head.visible = true
    trail.length = 0
  }

  // ── Camera: gentle flights, framing of a set of nodes
  let flight: { t: number; p0: THREE.Vector3; p1: THREE.Vector3; t0: THREE.Vector3; t1: THREE.Vector3 } | null = null
  let atRest = true // nobody has moved the view yet: it follows the size of the screen
  let distance = START_DISTANCE
  let room = { bottom: 0, left: 0 } // pixels of the map that a panel takes
  let panel: HTMLElement | undefined // given: the scene makes room for it only if it hides a node of the step
  let covered = room // the room the scene makes
  const offset = { ...room } // glides towards `covered`
  let onRotate: (rotating: boolean) => void = () => {}
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
  function rotate(value: boolean): void {
    if (controls.autoRotate === value) return
    controls.autoRotate = value
    onRotate(value)
  }
  function flyTo(position: THREE.Vector3, target: THREE.Vector3): void {
    flight = {
      t: 0,
      p0: camera.position.clone(),
      p1: position.clone(),
      t0: controls.target.clone(),
      t1: target.clone(),
    }
    atRest = false
    rotate(false)
  }
  function flyToStart(): void {
    flyTo(START.position.clone().sub(START.target).setLength(distance).add(START.target), START.target)
    atRest = true
  }
  // Steps back along the current axis, without ever ending up right above the target.
  function stepBack(target: THREE.Vector3, d: number): void {
    const dir = camera.position.clone().sub(controls.target).normalize()
    if (Math.abs(dir.y) > 0.6) {
      dir.y = Math.sign(dir.y) * 0.35
      dir.normalize()
    }
    flyTo(target.clone().add(dir.multiplyScalar(d)), target)
  }
  function frame(
    ids: Iterable<string>,
    { towards, margin = 1.12, min = 46 }: { towards?: string; margin?: number; min?: number } = {},
  ): void {
    const { clientWidth, clientHeight } = container
    if (!clientWidth || !clientHeight) return // hidden map: it is framed again when it comes back
    const points = [...ids].flatMap((id) => nodes.get(id)?.group.position.clone() ?? [])
    if (!points.length) return
    const sphere = new THREE.Sphere().setFromPoints(points)
    const r = Math.max(sphere.radius, 10) + 9
    // Half-angles of what stays visible next to the panel.
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)
    const vfov = Math.atan(half * (1 - covered.bottom / clientHeight))
    const hfov = Math.atan(half * camera.aspect * (1 - covered.left / clientWidth))
    const favorite = towards === undefined ? undefined : nodes.get(towards)
    if (favorite) sphere.center.lerp(favorite.group.position, 0.3)
    stepBack(sphere.center, Math.max(min, (r / Math.sin(Math.min(vfov, hfov))) * margin))
  }

  // ── Display state
  let focus: string | null = null // picked node (click, search, tour)
  let hovered: string | null = null // hovered node: a preview, without moving the camera
  let subset: Set<string> | null = null // nodes put forward by a view or a zone; null = all
  let soloZone: string | null = null
  let full = false // everything at full strength, whatever the ranks
  let keep: ((id: string) => boolean) | null = null // filter: the nodes it refuses go dark
  let colorOf: ((id: string) => string) | null = null // other colors for the nodes; null = their zone's
  let allNames = false
  let viewBeforeFocus: { position: THREE.Vector3; target: THREE.Vector3 } | null = null
  const defaultLayers: Record<string, boolean> = Object.fromEntries(
    Object.entries(linkTypes).map(([id, t]) => [id, t.on !== false]),
  )
  let layers = { ...defaultLayers }
  let staleLabels = true
  const present = (id: string) => !keep || keep(id)
  const neighborsOf = (id: string) => {
    const set = new Set([id])
    for (const l of links) {
      if (l.from === id) set.add(l.to)
      if (l.to === id) set.add(l.from)
    }
    return set
  }
  const currentView = () => ({ position: camera.position.clone(), target: controls.target.clone() })

  function refresh(): void {
    const around = focus ? neighborsOf(focus) : null
    const preview = !focus && hovered ? neighborsOf(hovered) : null
    const nearbyZones = new Set([...(around ?? [])].map((id) => nodes.get(id)?.def.zone))
    for (const [id, n] of nodes) {
      let o = full ? 1 : n.rank.weight
      let name = full ? 1 : n.rank.name
      let always = false
      let role = false
      if (!present(id)) {
        o = 0.06
        name = 0.1
      } else if (around) {
        if (id === focus) {
          o = 1
          name = 1
          role = true
          always = true
        } else if (around.has(id)) {
          o = 0.9
          name = 0.95
          always = true
        } else {
          o = 0.08
          name = 0
        }
      } else if (preview) {
        if (id === hovered) {
          o = 1
          name = 1
          role = true
          always = true
        } else if (preview.has(id)) {
          o = Math.max(o, 0.9)
          name = 1
          always = true
        } else {
          o *= 0.3
          name *= 0.25
        }
      } else if (subset) {
        if (subset.has(id)) {
          o = Math.max(o, 0.92)
          name = 1
          always = true
        } else {
          o = 0.12
          name = 0.12
        }
      }
      n.target = o
      n.label.base = name
      n.label.always = always
      n.label.el.classList.toggle('focus', role)
      n.label.el.classList.toggle('selected', id === focus)
      n.label.priority = id === focus ? 100 : n.rank.priority + (always ? 15 : 0)
      n.label.obj.position.y = id === focus && n.moons.length ? n.orbitRadius + 2.6 : n.radius + 1.8
      const color = colorOf ? new THREE.Color(colorOf(id)) : n.color
      n.body.material.color.copy(n.def.shape ? color.clone().lerp(WHITE, 0.35) : color)
      n.body.material.emissive.copy(color)
      n.halo.material.color.copy(color)
      for (const moon of n.moons) {
        moon.label.base = id === focus ? 1 : 0
        moon.label.always = id === focus
      }
      let haze = 0.05
      if (soloZone) haze = n.def.zone === soloZone ? 0.14 : 0.012
      else if (around) haze = around.has(id) ? 0.06 : 0.01
      else if (subset) haze = subset.has(id) ? 0.07 : 0.012
      n.hazeTarget = (present(id) ? haze : 0.008) * S.haze
    }
    for (const l of links) {
      const on = !!layers[l.type]
      const rest = full ? Math.max(l.rest, 0.24) : l.rest
      let o = on ? rest : l.ghost
      let flowing = on
      let name = 0
      if (!present(l.from) || !present(l.to)) {
        o = 0.01
        flowing = false
      } else if (focus) {
        if (l.from === focus || l.to === focus) {
          o = 0.9
          flowing = true
          name = 0.92
        } else {
          o = 0.02
          flowing = false
        }
      } else if (hovered) {
        if (l.from === hovered || l.to === hovered) {
          o = 0.75
          flowing = true
        } else o *= 0.4
      } else if (subset) {
        if (!(subset.has(l.from) && subset.has(l.to))) {
          o = 0.015
          flowing = false
        } else if (on) o = Math.max(o, 0.4)
      }
      l.target = o
      l.flowing = flowing
      if (l.label) {
        l.label.base = name
        l.label.always = name > 0
      }
    }
    for (const z of zoneLabels) {
      if (soloZone) z.base = z.zone === soloZone ? 1 : 0.12
      else if (focus) z.base = nearbyZones.has(z.zone) ? 0.45 : 0.08
      else z.base = subset ? 0.25 : 0.5
    }
    staleLabels = true
  }

  // Final opacity of the labels: priority, distance to the camera, then overlap on the screen.
  function refreshLabels(): void {
    staleLabels = false
    for (const n of nodes.values()) {
      const d = camera.position.distanceTo(n.group.position)
      const threshold = n.rank.threshold * distance
      const near =
        n.label.always || allNames || d < threshold
          ? 1
          : Math.max(n.rank.floor, 1 - (d - threshold) / (distance * 0.272))
      n.label.target = n.label.base * near
      for (const { label } of n.moons) {
        label.target = label.base
        label.obj.visible = label.base > 0
      }
    }
    for (const { label } of links)
      if (label) {
        label.target = label.base
        label.obj.visible = label.base > 0
      }
    for (const z of zoneLabels) z.target = z.base
    const boxes: [Label, DOMRect][] = []
    for (const l of labels) {
      if (l.target <= 0.05 || !l.obj.visible) continue
      // Roles always shown: only the names compete for room, otherwise a subtitle would erase its neighbor.
      const r = ((S.roles && l.el.firstElementChild) || l.el).getBoundingClientRect()
      if (r.width && r.height) boxes.push([l, r])
    }
    boxes.sort(([a], [b]) => b.priority - a.priority)
    const placed: DOMRect[] = []
    const overlaps = (r: DOMRect) =>
      placed.some((p) => r.left < p.right - 2 && r.right > p.left + 2 && r.top < p.bottom - 1 && r.bottom > p.top + 1)
    const final = new Map<Label, number>()
    const hiddenOpacity = isTight(container) ? 0 : 0.1 // on a small map, even pale, they blur everything
    for (const [l, r] of boxes) {
      if (overlaps(r)) final.set(l, Math.min(l.target, hiddenOpacity))
      else placed.push(r)
    }
    for (const l of labels) {
      const f = final.get(l) ?? l.target
      if (Math.abs(f - l.final) > 0.02) {
        l.final = f
        l.el.style.opacity = f.toFixed(2)
        l.el.style.pointerEvents = f > 0.3 && !l.zone ? 'auto' : 'none'
      }
    }
  }

  // Moons of the picked node: the name of each moon on the side away from the planet.
  const v1 = new THREE.Vector3()
  const v2 = new THREE.Vector3()
  function placeMoons(): void {
    const n = focus ? nodes.get(focus) : undefined
    if (!n?.moons.length) return
    const center = n.group.getWorldPosition(v2).project(camera)
    for (const { mesh, label } of n.moons) {
      const right = mesh.getWorldPosition(v1).project(camera).x >= center.x
      label.obj.center.set(right ? 0 : 1, 0.5)
      label.el.classList.toggle('right', right)
      label.el.classList.toggle('left', !right)
    }
  }

  function hover(id: string | null): void {
    if (hovered === id) return
    hovered = id
    if (!focus) refresh()
  }
  function focusOn(id: string | null, move = false, { back = false } = {}): void {
    const before = focus
    focus = id !== null && nodes.has(id) ? id : null
    if (focus && !before && !busy()) viewBeforeFocus = currentView()
    hovered = null
    refresh()
    if (focus && move) {
      sound?.flight()
      frame(neighborsOf(focus), { towards: focus })
    } else if (!focus && back && viewBeforeFocus) {
      sound?.flight()
      flyTo(viewBeforeFocus.position, viewBeforeFocus.target)
      viewBeforeFocus = null
    }
  }

  // ── Hover and click on the canvas
  interface Pickable {
    mesh: StandardMesh
    target: Target
  }
  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()
  let pointed: Pickable | null = null
  let pressed: { x: number; y: number } | null = null
  function pick(e: PointerEvent): Pickable | null {
    const r = canvas.getBoundingClientRect()
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)
    const shown = ({ mesh, target }: Pickable) =>
      mesh.material.opacity > 0.15 && (target.type !== 'ring' || !!circles.get(target.ring)?.group.visible)
    const hit = raycaster
      .intersectObjects([...pickable.keys()], false)
      .flatMap((t) => pickable.get(t.object) ?? [])
      .find(shown)
    if (hit || e.pointerType !== 'touch') return hit ?? null
    // With a finger, the closest object within 28 px; a moon only if its planet is picked.
    let nearest: Pickable | null = null
    let gap = 28
    for (const p of pickable.values()) {
      if (!shown(p) || (p.target.type === 'moon' && p.target.id !== focus)) continue
      const at = p.mesh.getWorldPosition(v1).project(camera)
      const d = Math.hypot(((at.x - pointer.x) / 2) * r.width, ((at.y - pointer.y) / 2) * r.height)
      if (at.z < 1 && d < gap) {
        nearest = p
        gap = d
      }
    }
    return nearest
  }
  // With a finger, the names let gestures through to the map; a short press on one of them counts as a click.
  const nameUnder = (e: PointerEvent) =>
    labels.find(({ el, final, zone }) => {
      if (final < 0.3 || zone || el.classList.contains('link-label')) return false
      const r = el.getBoundingClientRect()
      return e.clientX > r.left - 4 && e.clientX < r.right + 4 && e.clientY > r.top - 4 && e.clientY < r.bottom + 4
    })
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return
    const p = pick(e)
    if (p !== pointed) {
      pointed?.mesh.scale.setScalar(1)
      pointed = p
      if (p) {
        p.mesh.scale.setScalar(p.target.type === 'node' ? 1.08 : 1.4)
        sound?.hover(p.target.id, e.clientX)
      }
      hover(p?.target.type === 'node' ? p.target.id : null)
    }
    canvas.style.cursor = p ? 'pointer' : 'grab'
    if (!p) {
      tip.classList.remove('shown')
      return
    }
    tip.innerHTML = tooltip(p.target)
    tip.classList.add('shown')
    const r = container.getBoundingClientRect()
    tip.style.left = `${Math.min(e.clientX - r.left + 16, r.width - tip.offsetWidth - 8)}px`
    tip.style.top = `${e.clientY - r.top + 14}px`
  })
  canvas.addEventListener('pointerleave', () => {
    tip.classList.remove('shown')
    hover(null)
  })
  canvas.addEventListener('pointerdown', (e) => {
    pressed = { x: e.clientX, y: e.clientY }
  })
  canvas.addEventListener('pointerup', (e) => {
    const finger = e.pointerType === 'touch'
    if (!pressed || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > (finger ? 10 : 5)) return
    const name = finger ? nameUnder(e) : undefined
    if (name) {
      name.el.click()
      return
    }
    const target = pick(e)?.target
    if (!target) {
      if (!busy() && focus) focusOn(null, false, { back: true })
      return
    }
    if (target.type === 'node') {
      const def = nodes.get(target.id)?.def
      sound?.object(def?.shape ? 'shape' : 'planet', target.id, e.clientX)
      focusOn(target.id, true)
      open(def?.ref ?? target.id)
    } else {
      sound?.object(target.type === 'moon' ? 'moon' : 'other', target.ref, e.clientX)
      open(target.ref)
    }
  })
  controls.addEventListener('start', () => {
    flight = null
    atRest = false
    rotate(false)
  })

  // ── Animation loop: opacities glide towards their target instead of jumping.
  const clock = new THREE.Timer()
  const q = new THREE.Quaternion()
  const qSpin = new THREE.Quaternion()
  let frames = 0
  let nextFrame = 0
  function loop(): void {
    nextFrame = requestAnimationFrame(loop)
    clock.update()
    if (!visible() || document.hidden) return
    const dt = Math.min(0.05, clock.getDelta())
    const t = clock.getElapsed()
    const k = Math.min(1, dt * 6)
    for (const [id, n] of nodes) {
      n.body.rotation.y += dt * n.speed
      n.shell.rotation.y -= dt * 0.03
      n.group.position.y = n.home.y + Math.sin(t * 0.5 + n.radius) * 0.3
      if (n.moons.length) {
        if (id === focus) {
          q.setFromUnitVectors(UP, v1.copy(camera.position).sub(n.group.position).normalize())
        } else {
          n.spin += dt * 0.07
          q.copy(n.tilt).multiply(qSpin.setFromAxisAngle(UP, n.spin))
        }
        n.orbit.quaternion.slerp(q, Math.min(1, dt * 4))
        // Picked: the orbit grows to a radius of about 80 px on screen, so that the moons' names have room.
        let wanted = 1
        if (id === focus) {
          const d = camera.position.distanceTo(n.group.position)
          const worldPerPixel =
            (2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / Math.max(1, canvas.clientHeight)
          wanted = Math.min(4, Math.max(1, (80 * worldPerPixel) / n.orbitRadius))
        }
        n.scale += (wanted - n.scale) * k
        n.orbit.scale.setScalar(n.scale)
        if (id === focus) n.label.obj.position.y = n.orbitRadius * n.scale + 2.6
      }
      n.opacity += (n.target - n.opacity) * k
      n.hazeOpacity += (n.hazeTarget - n.hazeOpacity) * k
      n.body.material.opacity = n.opacity
      const halo = n.def.shape ? 0.3 : 0.45
      n.halo.material.opacity = (id === focus ? 0.8 : halo) * n.opacity
      n.shell.material.opacity = (n.def.shape ? 0.25 : 0.1) * n.opacity
      n.haze.material.opacity = n.hazeOpacity
      for (const moon of n.moons) moon.mesh.material.opacity = Math.min(1, n.opacity * 1.1)
    }
    for (const l of links) {
      l.opacity += (l.target - l.opacity) * k
      l.material.opacity = l.opacity
      for (const p of l.particles) {
        p.sprite.visible = l.flowing
        if (!l.flowing) continue
        p.t = (p.t + dt * p.speed) % 1
        p.sprite.position.copy(l.curve.getPoint(p.t))
        p.sprite.material.opacity = Math.min(0.9, 0.25 + l.opacity * 1.5)
      }
    }
    if (comet) {
      comet.t = Math.min(1, comet.t + dt / 1.25)
      const at = comet.curve.getPoint(ease(comet.t))
      head.position.copy(at)
      trail.unshift(at)
      if (trail.length > tail.length) trail.pop()
      tail.forEach((s, i) => {
        const past = trail[i]
        s.visible = !!past
        if (past) s.position.copy(past)
      })
      if (comet.t >= 1) {
        pulse(comet.to)
        sound?.arrival(comet.to.id)
        comet = null
        setTimeout(() => {
          if (!comet) {
            head.visible = false
            tail.forEach((s) => {
              s.visible = false
            })
          }
        }, 400)
      }
    }
    for (const p of [...pulses]) {
      p.t += dt
      p.mesh.lookAt(camera.position)
      p.mesh.scale.setScalar(p.radius * (1.2 + p.t * 5))
      p.mesh.material.opacity = Math.max(0, 0.9 - p.t * 0.9)
      if (p.t > 1) {
        scene.remove(p.mesh)
        pulses.splice(pulses.indexOf(p), 1)
      }
    }
    if (flight) {
      flight.t = Math.min(1, flight.t + dt / 1.4)
      const e = ease(flight.t)
      camera.position.lerpVectors(flight.p0, flight.p1, e)
      controls.target.lerpVectors(flight.t0, flight.t1, e)
      if (flight.t >= 1) flight = null
    }
    for (const side of ['bottom', 'left'] as const) {
      const gap = covered[side] - offset[side]
      if (gap) {
        offset[side] = Math.abs(gap) < 0.5 ? covered[side] : offset[side] + gap * k
        offsetView({ width: container.clientWidth, height: container.clientHeight })
      }
    }
    stars.rotation.y += dt * 0.004
    for (const c of circles.values()) c.group.rotation.y += dt * 0.01
    controls.update()
    // Stepping back beyond the starting view thins the mist: what you frame from afar stays readable.
    fog.density = S.fog * Math.min(1, START_DISTANCE / camera.position.distanceTo(controls.target))
    placeMoons()
    renderer.render(scene, camera)
    labelRenderer.render(scene, camera)
    frames += 1
    if (frames % 6 === 0 || staleLabels) refreshLabels()
  }

  function offsetView({ width, height }: { width: number; height: number }): void {
    if (offset.bottom || offset.left)
      camera.setViewOffset(width, height, -offset.left / 2, offset.bottom / 2, width, height)
    else camera.clearViewOffset()
    camera.updateProjectionMatrix()
  }
  function resize(): void {
    const r = container.getBoundingClientRect()
    if (!r.width || !r.height) return
    renderer.setSize(r.width, r.height, false)
    labelRenderer.setSize(r.width, r.height)
    camera.aspect = r.width / r.height
    offsetView(r)
    // A screen taller than wide sees less on the sides: we step back accordingly, twice as far at most.
    distance = START_DISTANCE * Math.min(2, Math.max(1, (1.25 * STRETCH.x) / camera.aspect, 0.9 * STRETCH.y))
    controls.maxDistance = maxDistance * (distance / START_DISTANCE)
    if (atRest && !flight) camera.position.sub(controls.target).setLength(distance).add(controls.target)
    renderer.render(scene, camera) // a resized canvas is blank until it is drawn again
  }
  let stepNodes: readonly string[] = []
  // Would the panel hide a node of the step, once the camera has arrived? The picked node comes with its moons.
  function hidesStep({ offsetLeft, offsetTop, offsetWidth }: HTMLElement): boolean {
    if (!flight) return false
    const arrived = camera.clone()
    arrived.clearViewOffset()
    arrived.position.copy(flight.p1)
    arrived.lookAt(flight.t1)
    arrived.updateMatrixWorld()
    return stepNodes.some((id) => {
      const at = nodes.get(id)?.home.clone().project(arrived)
      if (!at) return false
      const x = ((at.x + 1) / 2) * container.clientWidth
      const y = ((1 - at.y) / 2) * container.clientHeight
      const around = id === focus ? 90 : 30
      return x + around > offsetLeft && x - around < offsetLeft + offsetWidth && y + around > offsetTop
    })
  }
  function frameStep(): void {
    if (!focus) return
    const options = { towards: focus, min: 52 }
    covered = panel ? { bottom: 0, left: 0 } : room
    frame(stepNodes, options)
    if (!panel || !hidesStep(panel)) return
    covered = room
    frame(stepNodes, options)
  }
  let frameTimer = 0
  const observer = new ResizeObserver(() => {
    resize()
    // A panel opens, the canvas shrinks: we reframe the step of the tour, or the surroundings of the picked node.
    clearTimeout(frameTimer)
    frameTimer = window.setTimeout(() => {
      if (busy()) frameStep()
      else if (focus) frame(neighborsOf(focus), { towards: focus })
    }, 120)
  })
  observer.observe(container)
  resize()
  refresh()
  loop()

  return {
    scene,
    camera,
    resize,
    focusOn,
    get focus() {
      return focus
    },
    /** Do some names fade with distance? */
    get namesFade() {
      return [...nodes.values()].some((n) => n.rank.threshold < Infinity)
    },
    /** The layers of links, on or off. */
    get layers(): Readonly<Record<string, boolean>> {
      return layers
    },
    /** How many links touch this node. */
    degree: (id: string) => links.filter((l) => l.from === id || l.to === id).length,
    /** Puts nodes and layers of links forward; without arguments, goes back to the overview. */
    show(
      {
        nodes: ids,
        zone,
        layers: wanted,
        full: everything = false,
      }: { nodes?: readonly string[]; zone?: string; layers?: Readonly<Record<string, boolean>>; full?: boolean } = {},
      { reframe = true, margin = 1 } = {},
    ): void {
      subset = ids ? new Set(ids) : null
      soloZone = zone ?? null
      full = everything
      if (wanted) layers = { ...defaultLayers, ...wanted }
      focus = null
      hovered = null
      viewBeforeFocus = null
      refresh()
      if (!reframe) return
      if (subset) frame(subset, { margin })
      else flyToStart()
    },
    recenter(): void {
      focusOn(null)
      viewBeforeFocus = null
      if (subset) frame(subset)
      else flyToStart()
    },
    /** Turns a layer of links on, or leaves it as a faint thread. */
    toggleLayer(type: string): boolean {
      const on = !layers[type]
      layers[type] = on
      refresh()
      return on
    },
    /**
     * Updates the links live: same fields as the `links` option, plus `color`. A missing link is created; a link that
     * is not mentioned keeps its state.
     */
    animate(updates: readonly LinkUpdate[]): void {
      for (const u of updates) {
        const l = links.find((x) => x.from === u.from && x.to === u.to && x.type === u.type) ?? addLink(u)
        if (!l) continue
        if (u.opacity !== undefined) l.rest = u.opacity
        if (u.color) {
          l.color.set(u.color)
          l.material.color.copy(l.color)
          for (const p of l.particles) p.sprite.material.color.copy(l.color)
        }
        if (u.particles !== undefined) populate(l, u.particles)
        if (l.label && u.label) l.label.el.textContent = u.label
      }
      refresh()
    },
    /** Stops the map and gives back the room and the WebGL context. */
    destroy(): void {
      cancelAnimationFrame(nextFrame)
      clearTimeout(frameTimer)
      observer.disconnect()
      controls.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
      labelRenderer.domElement.remove()
      tip.remove()
    },
    /** Darkens the nodes that `fn(id)` refuses; null to light everything up again. */
    filter(fn: ((id: string) => boolean) | null): void {
      keep = fn
      refresh()
    },
    /** Colors the nodes with `fn(id)`; null to go back to the colors of the zones. */
    colorBy(fn: ((id: string) => string) | null): void {
      colorOf = fn
      refresh()
    },
    /** Keeps every name readable, whatever the distance. */
    showAllNames(value: boolean): void {
      allNames = value
      staleLabels = true
    },
    /** Fades the names of the nodes that `fn(id)` refuses, while the legend is hovered; null to end. */
    highlight(fn: ((id: string) => boolean) | null, { haze = false } = {}): void {
      for (const [id, n] of nodes) {
        const kept = !fn || fn(id)
        n.label.el.classList.toggle('faded', !kept)
        if (fn && haze && kept) n.hazeTarget = 0.16 * S.haze
      }
      if (!fn) refresh()
    },
    rotate,
    get rotating() {
      return controls.autoRotate
    },
    set onRotate(fn: (rotating: boolean) => void) {
      onRotate = fn
    },
    showRing(id: string, value: boolean): void {
      const c = known(circles.get(id), `ring ${id}`)
      c.group.visible = value
      if (value) {
        sound?.flight()
        stepBack(c.center, c.radius * 2.2 * (distance / START_DISTANCE))
      }
    },
    /** A pulse on the node (and on its moon `ref`), without moving the camera. */
    ping(id: string, ref?: string): void {
      const n = nodes.get(id)
      if (!n || busy()) return
      const moon = n.moons.find((x) => x.ref === ref)
      if (moon) {
        moon.mesh.scale.setScalar(1.8)
        setTimeout(() => moon.mesh.scale.setScalar(1), 900)
      }
      pulse(n)
    },
    /**
     * A panel takes the bottom or the left of the map: the scene recenters in what stays visible. With `onlyIfHidden`,
     * the panel, it does so only for the steps of a tour where the panel would hide a node.
     */
    clearOf({ bottom = 0, left = 0 } = {}, onlyIfHidden?: HTMLElement): void {
      room = { bottom, left }
      panel = onlyIfHidden
      if (!panel) covered = room
    },
    saveView: currentView,
    restoreView(view: ReturnType<typeof currentView>): void {
      flyTo(view.position, view.target)
    },
    /** A step of a tour: the comet goes from `from` to `to`, the camera frames them. */
    step(from: string | null, to: string): void {
      focus = to
      hovered = null
      refresh()
      const arrival = nodes.get(to)
      if (!arrival) return
      const departure = from !== null && from !== to ? nodes.get(from) : undefined
      stepNodes = departure ? [departure.id, to] : [to]
      frameStep()
      if (departure) launchComet(departure, arrival)
      else {
        pulse(arrival)
        sound?.arrival(to)
      }
    },
  }
}
