import * as THREE from 'three'

const TAU = Math.PI * 2
const clamp = THREE.MathUtils.clamp
const mix = THREE.MathUtils.lerp
const smooth = (a: number, b: number, x: number) => THREE.MathUtils.smoothstep(x, a, b)

// Longitudinal stations, intervals across the lamina, and baked deformation poses.
const ROWS = 52
const COLS = 20
const POSES = 8

export function seeded(seed: number) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
}

interface Tepal {
  inner: boolean
  length: number
  width: number
  arc: number
  twist: number
  skew: number
  phase: number
  curl: number
}

// Each station integrates a tangent along the spine. A cylindrical fold around
// the closed bud gradually develops into a cupped ribbon in the moving frame.
function surface(spec: Tepal, progress: number) {
  const positions: number[] = [], uvs: number[] = [], sides: number[] = []
  const indices: number[] = []
  const rowSize = COLS + 1, faceSize = (ROWS + 1) * rowSize
  const { inner, length, width, phase } = spec
  let radius = inner ? .030 : .050
  let foldedRadius = radius
  let height = inner ? .034 : .002
  const stations = []
  function inclination(t: number) {
    const deployment = smooth(0, 1, (progress - t * .20) / (1 - t * .20))
    const closed = (inner ? .54 : .69) * Math.cos(t * Math.PI) - .021
    const opened = (inner ? .33 : .48) + spec.arc * smooth(0, .66, t)
      + spec.curl * smooth(.68, 1, t) + .06 * Math.sin(t * 7 + phase)
    return mix(closed, opened, deployment)
  }
  for (let i = 0; i <= ROWS; i++) {
    const t = i / ROWS
    if (i) {
      const tangent = inclination((i - .5) / ROWS)
      radius += length * Math.sin(tangent) / ROWS
      height += length * Math.cos(tangent) / ROWS
      const closedAngle = (inner ? .54 : .69) * Math.cos((i - .5) * Math.PI / ROWS) - .021
      foldedRadius += length * Math.sin(closedAngle) / ROWS
    }
    stations.push({radius, foldedRadius, height, angle: inclination(t)})
  }
  for (const front of [true, false]) {
    for (let i = 0; i <= ROWS; i++) {
      const t = i / ROWS
      const station = stations[i]
      const unfold = smooth(0, 1, (progress - .16 * t) / (1 - .16 * t))
      const spread = Math.max(0, Math.sin(Math.PI * t)) ** .83
      const halfWidth = length * width * spread * (.70 + .37 * smooth(0, .52, t))
        + .015 * (1 - t) + .0018
      const twist = spec.twist * (t ** 1.4) * unfold
      const sinA = Math.sin(station.angle), cosA = Math.cos(station.angle)
      for (let j = 0; j <= COLS; j++) {
        const s = 2 * j / COLS - 1, e = Math.abs(s)
        const ripple = Math.sin(t * 34 + 2.2 * s + phase) + .43 * Math.sin(t * 56 - 3.7 * s + phase)
        const margin = ripple * e ** 3.6 * spread * .022 * length * (.24 + .76 * unfold)
        const camber = halfWidth * (.32 * s * s + .10 * Math.cos(s * 9.3 + .9 * Math.sin(t * 6 + phase)) * e)
        const rib = .022 * length * Math.exp(-s * s * 78) * spread
        const normalOffset = (camber - rib + s * halfWidth * twist) * unfold + margin
        const thick = (.0032 + .0085 * spread * (1 - e) + .010 * Math.exp(-s * s * 65) * spread)
        const layer = normalOffset + (front ? 0 : -thick)
        const roll = s * (inner ? .77 : .71)
        const across = mix(station.foldedRadius * Math.sin(roll), s * halfWidth * (1 + .031 * s * Math.sin(t * 14 + phase)), unfold)
        const x = station.radius + station.foldedRadius * (Math.cos(roll) - 1) * (1 - unfold) - cosA * layer
        const y = across + spec.skew * t ** 1.8 * unfold + .034 * Math.sin(t * 6 + phase) * spread * unfold
        const z = station.height + sinA * layer
        positions.push(x, y, z)
        uvs.push(j / COLS, t)
        sides.push(front ? 1 : -1)
      }
    }
  }
  for (let i = 0; i < ROWS; i++) for (let j = 0; j < COLS; j++) {
    const a = i * rowSize + j, b = a + rowSize
    indices.push(a, b, a+1, a+1, b, b+1)
    indices.push(faceSize+a, faceSize+a+1, faceSize+b, faceSize+a+1, faceSize+b+1, faceSize+b)
  }
  // Duplicate the perimeter for the narrow cuticle wall to retain smooth
  // surface normals on the two broad faces, even in an extreme grazing view.
  const rim: number[] = []
  for (let i = 0; i <= ROWS; i++) rim.push(i * rowSize)
  for (let j = 1; j <= COLS; j++) rim.push(ROWS * rowSize + j)
  for (let i = ROWS - 1; i >= 0; i--) rim.push(i * rowSize + COLS)
  for (let j = COLS - 1; j > 0; j--) rim.push(j)
  const edgeStart = positions.length / 3
  for (const p of rim) for (const q of [p, p + faceSize]) {
    positions.push(positions[q*3], positions[q*3+1], positions[q*3+2])
    uvs.push(uvs[q*2], uvs[q*2+1])
    sides.push(0)
  }
  for (let i = 0; i < rim.length; i++) {
    const a = edgeStart + 2 * i, b = edgeStart + 2 * ((i + 1) % rim.length)
    indices.push(a, a+1, b, b, a+1, b+1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setIndex(indices)
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.setAttribute('surfaceSide', new THREE.Float32BufferAttribute(sides, 1))
  geo.computeVertexNormals()
  return geo
}

export function makeCorolla(material: THREE.Material, seed: number, rotation: number) {
  const group = new THREE.Group(), random = seeded(seed)
  const petals: {mesh: THREE.Mesh, delay: number, lean: number, phase: number}[] = []
  for (let i = 0; i < 6; i++) {
    const inner = i >= 3
    const spec: Tepal = {
      inner, length: (inner ? 1.47 : 1.57) * (.96 + random() * .095),
      width: (inner ? .242 : .168) * (.92 + random() * .16),
      arc: (inner ? 1.10 : 1.20) + random() * .16,
      twist: (random() - .5) * .90, skew: (random() - .5) * .23,
      phase: random() * TAU, curl: (inner ? .48 : .77) + random() * .30
    }
    const geometry = surface(spec, 0)
    geometry.setAttribute('petalVariant', new THREE.Float32BufferAttribute(
      new Float32Array(geometry.attributes.position.count).fill((i + seed) % 3), 1))
    geometry.morphAttributes.position = []
    geometry.morphAttributes.normal = []
    for (let k = 1; k <= POSES; k++) {
      const pose = surface(spec, k / POSES)
      geometry.morphAttributes.position.push(pose.attributes.position)
      geometry.morphAttributes.normal.push(pose.attributes.normal)
      pose.dispose()
    }
    // A second mature shape lets the thin distal tissue curl and twist in air.
    // Both faces and their connecting rim use the same flexed cross sections.
    const flex = surface({...spec, curl:spec.curl+.47, twist:spec.twist+.24}, 1)
    geometry.morphAttributes.position.push(flex.attributes.position)
    geometry.morphAttributes.normal.push(flex.attributes.normal)
    flex.dispose()
    geometry.computeBoundingSphere()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = (inner ? 'Inner' : 'Outer') + ' tepal ' + (i % 3 + 1)
    mesh.rotation.z = rotation + (i % 3) * TAU / 3 + (inner ? Math.PI / 3 : 0) + (random() - .5) * .12
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
    petals.push({mesh, delay: (inner ? .145 : .008) + random() * .065, lean: .022 + random() * .027, phase: random() * TAU})
  }
  function update(open: number, time: number, air: number, reduced: boolean) {
    for (const { mesh, delay, lean, phase } of petals) {
      const p = clamp((open - delay) / (.79 - delay), 0, 1)
      const key = p * POSES
      const index = Math.floor(key), fraction = key - index
      const weights = mesh.morphTargetInfluences!
      weights.fill(0)
      if (index) weights[index - 1] = 1 - fraction
      if (index < POSES) weights[index] = fraction
      const response = reduced ? 0 : .64 * air * Math.cos(mesh.rotation.z - .4)
        + .30 * Math.sin(time * 1.12 + phase) + .12 * Math.sin(time * 2.05 + phase)
      const flexWeight = weights[POSES-1] * response
      weights[POSES-1] -= flexWeight
      weights[POSES] = flexWeight
      const settle = clamp((open - .69 - delay * .36) / .24, 0, 1)
      // A small elastic release, zero at both ends, about the petal's local tangent.
      mesh.rotation.order = 'ZYX'
      mesh.rotation.y = lean * Math.sin(settle * Math.PI * 2) * Math.sin(settle * Math.PI) * (1 + .12 * Math.sin(phase))
      mesh.rotation.y += .045 * response * p * p
    }
  }
  return {group, update}
}
