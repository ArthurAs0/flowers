import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { makeMaterials } from './materials';

type Materials = ReturnType<typeof makeMaterials>;
type V = THREE.Vector3;
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tau = Math.PI * 2;
const forward = vec(0, 0, 1);

function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// The same longitudinal UV convention is used by the petal, leaf and bud maps.
function surface(across: number, along: number, point: (u: number, t: number) => V, seam = false) {
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const stride = across + 1;
  for (let j = 0; j <= along; j++) {
    for (let i = 0; i <= across; i++) {
      const u = i / across, t = j / along;
      const p = point(u, t);
      positions.push(p.x, p.y, p.z);
      uv.push(u, t);
      if (i < across && j < along) {
        const a = j * stride + i;
        indices.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  if (seam) {
    const normals = geo.getAttribute('normal');
    for (let j = 0; j <= along; j++) {
      const a = j * stride, b = a + across;
      const n = vec().fromBufferAttribute(normals, a).add(vec().fromBufferAttribute(normals, b)).normalize();
      normals.setXYZ(a, n.x, n.y, n.z);
      normals.setXYZ(b, n.x, n.y, n.z);
    }
  }
  return geo;
}

function join(parts: THREE.BufferGeometry[]) {
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return merged;
}

function mesh(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = m.receiveShadow = true;
  return m;
}

function tube(curve: THREE.Curve<V>, radius: (v: number) => number, along: number, across: number) {
  const frame = curve.computeFrenetFrames(along, false);
  return surface(across, along, (u, t) => {
    const row = Math.round(t * along), r = radius(t);
    return curve.getPointAt(t)
      .addScaledVector(frame.normals[row], r * Math.cos(tau * u))
      .addScaledVector(frame.binormals[row], r * Math.sin(tau * u));
  }, true);
}

// Lanceolate blades open from a sheathing base, then twist and relax at the tip.
function leafBlade(heading: number, run: number, rise: number, width: number, roll: number, seed: number, flex = 0) {
  const dir = vec(Math.cos(heading), 0, Math.sin(heading));
  const side = vec(-dir.z, 0, dir.x);
  const random = seeded(seed);
  const curl = 0.20 + random() * 0.29;
  const bow = (random() - 0.5) * 0.33;
  const twist = (random() - 0.5) * 1.45;
  const phase = random() * tau;
  function center(t: number) {
    return dir.clone().multiplyScalar(run * (0.44 * t + 0.56 * t * t))
      .addScaledVector(side, bow * Math.sin(Math.PI * t) * t + flex * .09 * run * t*t)
      .add(vec(0, rise * t + curl * Math.sin(Math.PI * t) - 0.08 * t ** 5 + flex * .12 * run * t*t));
  }
  return surface(18, 38, (u, t) => {
    const s = 2 * u - 1;
    const widthProfile = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.85))), 0.88);
    const tangent = center(t + 0.0005).sub(center(t - 0.0005)).normalize();
    const lateral = side.clone().addScaledVector(tangent, -side.dot(tangent)).normalize();
    lateral.applyAxisAngle(tangent, roll + twist * (t - 0.4) + flex * .31 * t*t);
    const n = lateral.clone().cross(tangent);
    const margin = 1 + 0.043 * s * Math.sin(10 * t + phase);
    const ridge = 0.016 * Math.exp(-12 * Math.abs(s)) - 0.016 * Math.abs(s)
      + 0.018 * s * s * Math.sin(8 * t + phase);
    return center(t).addScaledVector(lateral, s * width * (widthProfile + 0.006) * margin)
      .addScaledVector(n, ridge * widthProfile);
  });
}

// t on the stem, heading about Y, horizontal reach, lift, half width, blade roll.
const foliage = [
  [[0.53, 3.35, 1.12, 0.60, 0.115, 0.90], [0.30, 1.03, 0.78, 0.83, 0.102, -0.61], [0.14, 3.30, 1.46, 0.47, 0.139, 0.94]],
  [[0.45, -0.15, 1.30, 0.73, 0.142, -0.82], [0.69, -1.32, 0.75, 0.60, 0.103, 0.15], [0.18, 0.14, 1.16, 0.48, 0.108, -0.71]],
  [[0.30, 2.89, 1.24, 0.52, 0.134, 1.05], [0.50, 1.28, 0.84, 0.57, 0.084, 0.12]],
  [[0.72, 2.11, 0.61, 0.66, 0.077, -0.55], [0.34, -2.24, 0.96, 0.69, 0.105, -0.40]],
  [[0.61, 0.44, 0.72, 0.47, 0.083, -0.54], [0.29, -0.77, 1.05, 0.43, 0.115, 0.20]],
];

function closedBud(index: number, mats: Materials) {
  const group = new THREE.Group();
  const length = index === 3 ? 0.64 : 0.47;
  const midRadius = length * 0.185;
  function budPoint(theta: number, t: number, relief: number) {
    const belly = Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 0.91))), 0.78);
    const r = 0.001 + belly * midRadius * (1.12 - 0.28 * t) * relief;
    return vec(0.074 * t * t + r * Math.cos(theta), 0.023 * Math.sin(t * Math.PI) + r * Math.sin(theta), length * t - 0.014);
  }
  const core = surface(36, 27, (u, t) => budPoint(u * tau + t * 0.35, t, 0.955), true);
  const count = core.getAttribute('position').count;
  core.setAttribute('surfaceSide', new THREE.Float32BufferAttribute(new Float32Array(count).fill(-1), 1));
  core.setAttribute('petalVariant', new THREE.Float32BufferAttribute(new Float32Array(count).fill(index % 3), 1));
  group.add(mesh(core, mats.petal));
  const folds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    folds.push(surface(17, 28, (u, t) => {
      const s = u * 2 - 1;
      const reveal = (index === 3 ? 0.15 : 0.075) * Math.sin(Math.PI * t ** 1.75);
      const halfAngle = (Math.PI / 3) * (1.09 - reveal);
      const theta = i * tau / 3 + s * halfAngle + t * 0.42 + 0.036 * Math.sin(6 * t + i);
      const keel = 0.082 * (1 - Math.abs(s)) ** 3;
      const tuck = 0.027 * s;
      return budPoint(theta, t * (1 - i * 0.004), 1 + keel + tuck);
    }));
  }
  group.add(mesh(join(folds), mats.leaf));
  const collar = surface(19, 12, (u, t) => {
    const r = 0.022 + 0.023 * Math.sin(t * Math.PI * 0.82);
    return vec(r * Math.cos(u * tau), r * Math.sin(u * tau), -0.068 + t * 0.118);
  }, true);
  group.add(mesh(collar, mats.calyx));
  return group;
}

export function makeBranch(endpoint: V, direction: V, root: V, index: number, bud: boolean, mats: Materials) {
  const group = new THREE.Group();
  group.position.copy(root);
  const end = endpoint.clone().sub(root), axis = direction.clone().normalize();
  const upperReach = bud ? 0.39 : 0.60;
  const p1 = vec(end.x * 0.05 + 0.06 * Math.sin(index * 3), end.y * 0.45, end.z * 0.12);
  const curve = new THREE.CubicBezierCurve3(vec(), p1, end.clone().addScaledVector(axis, -upperReach), end);
  const rootRadius = bud ? 0.024 : 0.033 - 0.0015 * index;
  const nodes = foliage[index % foliage.length];
  const stalk = tube(curve, t => {
    const collars = nodes.reduce((sum, [node]) => sum + 0.15 * Math.exp(-2900 * (t - node) ** 2), 0);
    return rootRadius * (1 - 0.39 * t + 0.14 * t ** 16 + collars);
  }, 48, 12);
  // Close the cut end with the same ring as the stalk so it reads from below.
  const basePositions = [0, 0, 0], baseIndices: number[] = [];
  const stalkPositions = stalk.getAttribute('position');
  for (let i = 0; i < 12; i++) {
    basePositions.push(stalkPositions.getX(i), stalkPositions.getY(i), stalkPositions.getZ(i));
    baseIndices.push(0, 1 + ((i + 1) % 12), 1 + i);
  }
  const cut = new THREE.BufferGeometry();
  cut.setAttribute('position', new THREE.Float32BufferAttribute(basePositions, 3));
  cut.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(26), 2));
  cut.setIndex(baseIndices);
  cut.computeVertexNormals();
  const stemGeometry = join([stalk, cut]);
  // Bend the stem quadratically. Nodes and flower follow the same displacement.
  const drift = vec(.16 + end.y * .018, -.022, .10 * Math.cos(index * .88));
  const pos = stemGeometry.getAttribute('position'), uv = stemGeometry.getAttribute('uv');
  const bent = pos.clone();
  for (let i = 0; i < pos.count; i++) {
    const weight = uv.getY(i) ** 2;
    bent.setXYZ(i, pos.getX(i) + drift.x * weight, pos.getY(i), pos.getZ(i) + drift.z * weight);
  }
  stemGeometry.morphAttributes.position = [bent];
  const stem = mesh(stemGeometry, mats.stem);
  group.add(stem);

  const leaves = nodes.map(([t, heading, run, rise, width, roll], i) => {
    const seed = 915 + 13 * index + i;
    const neutral = leafBlade(heading, run, rise, width, roll, seed);
    const bentLeaf = leafBlade(heading, run, rise, width, roll, seed, 1);
    const item = morphMesh([neutral], [bentLeaf], mats.leaf);
    const base = curve.getPointAt(t);
    item.position.copy(base);
    group.add(item);
    return { item, base, t, phase: i + 0.89 * index };
  });
  const socket = new THREE.Group();
  socket.position.copy(end);
  const rest = new THREE.Quaternion().setFromUnitVectors(forward, axis);
  socket.quaternion.copy(rest);
  if (bud) socket.add(closedBud(index, mats));
  group.add(socket);
  const tangent = vec(), correction = new THREE.Quaternion();
  const length = Math.max(0.01, curve.getLength());
  function update(time: number, opening: number, reduced: boolean) {
    const phase = index * .34 + end.x * .17;
    const impulse = Math.sin(Math.PI * THREE.MathUtils.clamp(opening, 0, 1));
    const breeze = .62 * Math.sin(time * .63 - phase) + .27 * Math.sin(time * 1.04 - phase * 1.8)
      + .11 * Math.sin(time * 1.72 + index);
    const sway = reduced ? 0 : breeze + impulse * .18;
    stem.morphTargetInfluences![0] = sway;
    socket.position.copy(end).addScaledVector(drift, sway);
    tangent.copy(axis).addScaledVector(drift, (2 * sway) / length).normalize();
    socket.quaternion.copy(correction.setFromUnitVectors(axis, tangent)).multiply(rest);
    for (const leaf of leaves) {
      leaf.item.position.copy(leaf.base).addScaledVector(drift, leaf.t * leaf.t * sway);
      const flutter = .52 * Math.sin(time * .63 - phase - .48) + .29 * Math.sin(time * 1.27 + leaf.phase)
        + .19 * Math.sin(time * 2.35 - leaf.phase);
      leaf.item.morphTargetInfluences![0] = reduced ? 0 : flutter;
      leaf.item.rotation.z = reduced ? 0 : .038 * sway * leaf.t + .012 * impulse * leaf.t;
      leaf.item.rotation.x = reduced ? 0 : .027 * flutter;
    }
  }
  return { group, socket, update };
}

// Double pollen sacs with a longitudinal furrow and individually raised grains.
function antherShape(seed: number) {
  const random = seeded(seed), pieces: THREE.BufferGeometry[] = [];
  const length = 0.174 + 0.048 * random(), phase = random() * tau;
  function sacPoint(lobe: number, u: number, t: number) {
    const a = u * tau, profile = Math.pow(Math.max(0, Math.sin(Math.PI * t)), 0.53);
    const r = 0.0007 + (0.0178 + 0.003 * Math.sin(2.4 * t + phase)) * profile;
    const bump = 1 + 0.048 * Math.sin(5 * a + 7.1 * t + phase) * Math.sin(10 * t);
    return vec((t - 0.49) * length, 0.018 * Math.sin(Math.PI * t) + Math.sin(a) * r * bump,
      lobe * (0.006 + 0.0081 * profile) + Math.cos(a) * r * bump * 0.80);
  }
  for (const sign of [-1, 1]) {
    // Ring winds towards +X; reversed azimuth keeps the outer normal outward.
    pieces.push(surface(16, 22, (u, t) => sacPoint(sign, 1 - u, t), true));
  }
  // A few grains survive silhouette lighting even when the normal map is edge-on.
  const points: number[] = [], triangles: number[] = [], grainUV: number[] = [];
  const corners = [vec(1,0,0), vec(-1,0,0), vec(0,1,0), vec(0,-1,0), vec(0,0,1), vec(0,0,-1)];
  const octahedron = [0,2,4,2,1,4,1,3,4,3,0,4,2,0,5,1,2,5,3,1,5,0,3,5];
  for (let i = 0; i < 68; i++) {
    const sign = i % 2 === 0 ? -1 : 1, u = random(), t = 0.05 + 0.90 * random();
    const center = sacPoint(sign, u, t), r = 0.0014 + 0.0017 * random();
    const offset = points.length / 3;
    for (const v of corners) {
      points.push(center.x + r * v.x, center.y + r * v.y, center.z + r * v.z);
      grainUV.push(u, t);
    }
    for (const id of octahedron) triangles.push(offset + id);
  }
  const grains = new THREE.BufferGeometry();
  grains.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  grains.setAttribute('uv', new THREE.Float32BufferAttribute(grainUV, 2));
  grains.setIndex(triangles);
  grains.computeVertexNormals();
  return join([...pieces, grains]);
}

function morphMesh(closed: THREE.BufferGeometry[], open: THREE.BufferGeometry[], mat: THREE.Material) {
  const base = join(closed), target = join(open);
  base.morphAttributes.position = [target.getAttribute('position') as THREE.BufferAttribute];
  base.morphAttributes.normal = [target.getAttribute('normal') as THREE.BufferAttribute];
  target.dispose();
  return mesh(base, mat);
}

export function makeHeart(mats: Materials, seed: number) {
  const group = new THREE.Group(), random = seeded(seed);
  const closedThreads: THREE.BufferGeometry[] = [], openThreads: THREE.BufferGeometry[] = [];
  const closedSacs: THREE.BufferGeometry[] = [], openSacs: THREE.BufferGeometry[] = [];
  const phase = random() * tau;
  for (let i = 0; i < 6; i++) {
    const angle = i * tau / 6 + phase + (random() - 0.5) * 0.23;
    const radial = vec(Math.cos(angle), Math.sin(angle), 0), lateral = vec(-radial.y, radial.x, 0);
    const height = 0.75 + random() * 0.14, reach = 0.34 + random() * 0.14;
    const skew = (random() - 0.5) * 0.095, tilt = 0.25 + random() * 0.7;
    const anther = antherShape(seed + i * 117);
    for (const opened of [false, true]) {
      const r = opened ? reach : 0.076 + i % 2 * 0.026;
      const h = opened ? height : 0.46 + (i % 3) * 0.06;
      const base = radial.clone().multiplyScalar(0.024).addScaledVector(forward, 0.055);
      const tip = radial.clone().multiplyScalar(r).addScaledVector(lateral, skew).addScaledVector(forward, h);
      // Leave the nectary along the floral axis before arching over the rim of
      // the trumpet. An immediate radial splay would pass through the tepals.
      const arch = new THREE.CubicBezierCurve3(base,
        radial.clone().multiplyScalar(0.029).addScaledVector(lateral, -skew * 0.32).addScaledVector(forward, h * 0.56),
        radial.clone().multiplyScalar(r * 0.55).addScaledVector(lateral, skew * 0.35 + 0.018).addScaledVector(forward, h * 0.93), tip);
      const thread = tube(arch, t => 0.0115 - 0.0060 * t, 20, 10);
      (opened ? openThreads : closedThreads).push(thread);
      const rot = new THREE.Euler(0.13 * (i - 2), opened ? -tilt : -1.11, angle + 1.27 + skew * 4, 'ZYX');
      const sac = anther.clone().applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(rot)).translate(tip.x, tip.y, tip.z);
      (opened ? openSacs : closedSacs).push(sac);
    }
    anther.dispose();
  }
  const cup = surface(42, 28, (u, t) => {
    const a = tau * u, neck = THREE.MathUtils.smoothstep(t, 0.01, 0.74);
    const shoulder = 1 - THREE.MathUtils.smoothstep(t, 0.73, 1);
    const ribs = (1 + Math.cos(3 * a + 0.18 * t)) * 0.5;
    const keel = 0.012 * ribs ** 3 * Math.sin(Math.PI * t);
    const r = 0.002 + (0.019 + 0.061 * neck + keel) * shoulder * THREE.MathUtils.smoothstep(t, 0, 0.11);
    return vec(Math.cos(a) * r, Math.sin(a) * r, -0.16 + t * 0.260);
  }, true);
  group.add(mesh(cup, mats.calyx));
  const crowns: THREE.BufferGeometry[][] = [[], []];
  const bend = vec(0.115 * Math.cos(phase + 0.8), 0.115 * Math.sin(phase + 0.8), 0);
  for (let j = 0; j < 2; j++) {
    const tip = bend.clone().multiplyScalar(j === 1 ? 1 : 0.33).add(vec(0, 0, j === 1 ? 0.97 : 0.625));
    const style = new THREE.CubicBezierCurve3(vec(0,0,0.058), vec(0,0,tip.z * 0.48),
      vec(tip.x * 0.46, tip.y * 0.46, tip.z * 0.82), tip);
    const stalk = tube(style, t => 0.019 - 0.007 * t + 0.007 * t ** 12, 22, 12);
    (j === 1 ? openThreads : closedThreads).push(stalk);
    for (let k = 0; k < 3; k++) {
      const a = k * tau / 3 + phase;
      const lobe = new THREE.SphereGeometry(1, 16, 10);
      lobe.scale(0.031, 0.023, 0.020).rotateZ(a).translate(tip.x + Math.cos(a) * 0.020, tip.y + Math.sin(a) * 0.020, tip.z);
      crowns[j].push(lobe);
    }
  }
  const threads = morphMesh(closedThreads, openThreads, mats.filament);
  const sacs = morphMesh(closedSacs, openSacs, mats.pollen);
  const stigma = morphMesh(crowns[0], crowns[1], mats.stigma);
  group.add(threads, sacs, stigma);
  const movingParts = [threads, sacs, stigma];
  const bendX = .072 * Math.cos(phase), bendY = .072 * Math.sin(phase);
  const n = vec();
  // Bend each filament and its pollen sacs in the same displacement field.
  // The Jacobian of the shear supplies matching normals throughout the flex.
  for (const part of movingParts) {
    const positions = part.geometry.morphAttributes.position!;
    const normals = part.geometry.morphAttributes.normal!;
    const openPos = positions[0], openNormal = normals[0];
    const flexPos = openPos.clone(), flexNormal = openNormal.clone();
    for (let i = 0; i < openPos.count; i++) {
      const z = openPos.getZ(i), arm = Math.max(0, z-.09);
      flexPos.setXYZ(i,openPos.getX(i)+bendX*arm*arm,openPos.getY(i)+bendY*arm*arm,z);
      n.fromBufferAttribute(openNormal,i);
      n.z -= 2*arm*(bendX*n.x+bendY*n.y);
      n.normalize();
      flexNormal.setXYZ(i,n.x,n.y,n.z);
    }
    positions.push(flexPos);
    normals.push(flexNormal);
    part.updateMorphTargets();
  }
  function update(open: number, air: number) {
    const spread = THREE.MathUtils.smoothstep(open, 0.17, 0.95);
    for (const part of movingParts) {
      part.morphTargetInfluences![0] = spread * (1-air);
      part.morphTargetInfluences![1] = spread * air;
    }
  }
  return { group, update };
}
