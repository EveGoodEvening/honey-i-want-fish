// Rigged arms in neoprene gloves (scripts/blender/arms.py). One left arm is loaded; the right one is its mirror image.
// Hand space: wrist at the origin, fingers to -z, palm to +x, thumb up (+y). Finger angles are not typed in by hand:
// graspPose() closes each joint until the glove touches the thing being held, given as a signed distance function.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'], JOINTS = 20; // 3 bends per finger, then 5 sideways spreads
const RAD = [0.0112, 0.0096, 0.0096, 0.0092, 0.0086], TIPLEN = [0.027, 0.03, 0.031, 0.03, 0.026];
const a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(), Y = new THREE.Vector3(), W = new THREE.Vector3(), M = new THREE.Matrix4();

/** Hand orientation from where the fingers point and where the palm looks (side 1 = left hand, -1 = right). */
export function aimHand(fx, fy, fz, px, py, pz, side, out = new THREE.Quaternion()) { W.set(-fx, -fy, -fz).normalize(); X.set(px * side, py * side, pz * side); X.addScaledVector(W, -X.dot(W)).normalize(); Y.crossVectors(W, X); return out.setFromRotationMatrix(M.makeBasis(X, Y, W)); }

/** Rest skeleton shared by both arms: joint positions, bend and spread axes in hand space. */
export class Rig {
  constructor(scene) {
    this.scene = scene; scene.updateMatrixWorld(true); this.chain = FINGERS.map((f) => 'abc'.split('').map((c) => scene.getObjectByName(f + c))); const at = (o) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    this.fingers = this.chain.map((c, i) => {
      const p = c.map(at); p.push(p[2].clone().addScaledVector(a.copy(p[2]).sub(p[1]).normalize(), TIPLEN[i])); return { p };
    });
    const m = at(this.chain[2][1]).multiplyScalar(0.55).addScaledVector(at(this.chain[3][1]), 0.45).sub(at(this.chain[0][2])).normalize(); // the thumb closes towards the middle fingers
    this.fingers.forEach((F, i) => { const n = i ? new THREE.Vector3(1, [0, -0.12, -0.08, 0.17, 0.40][i], 0).normalize() : m; /* a fist converges: the outer fingers curl inwards */ F.rad = RAD[i]; F.dir = [0, 1, 2].map((k) => F.p[k + 1].clone().sub(F.p[k]).normalize()); F.axis = F.dir.map((d) => new THREE.Vector3().crossVectors(d, n).normalize()); F.spread = i ? new THREE.Vector3(1, 0, 0) : m.clone(); });
  }
  /** Joint points of finger i for angles t0..t2 and spread s, in hand space. */
  points(i, t0, t1, t2, s, out) {
    const F = this.fingers[i]; q.setFromAxisAngle(F.spread, s).multiply(q2.setFromAxisAngle(F.axis[0], t0)); out[0].copy(F.p[0]); const T = [t0, t1, t2];
    for (let k = 0; k < 3; k++) { if (k) q.multiply(q2.setFromAxisAngle(F.axis[k], T[k])); out[k + 1].copy(F.p[k + 1]).sub(F.p[k]).applyQuaternion(q).add(out[k]); } return out;
  }
  /**
   * Curls the fingers round a solid. sdf(v) is a distance in the space where the hand sits at pos/quat.
   * o: per finger { max:[…], min, spread, slack } overrides by name; `loose` keeps a gap.
   */
  grasp(sdf, pos, quat, side, o = {}) {
    const out = new Float32Array(JOINTS), P = [0, 1, 2, 3].map(() => new THREE.Vector3()), T = [0, 0, 0], loose = o.loose ?? 0;
    for (let i = 0; i < 5; i++) {
      const c = o[FINGERS[i]] ?? {}, max = c.max ?? (i ? [1.45, 1.75, 1.15] : [0.9, 0.9, 1.0]), min = c.min ?? (i ? [-0.25, 0, 0] : [-0.5, -0.2, -0.2]), sp = c.spread ?? 0; T[0] = min[0]; T[1] = min[1]; T[2] = min[2];
      if (c.fix) { for (let k = 0; k < 3; k++) out[i * 3 + k] = c.fix[k]; out[15 + i] = sp; continue; }
      const hit = (k) => { this.points(i, T[0], T[1], T[2], sp, P); for (let s = k; s < 3; s++) for (let u = s === k ? 0.35 : 0.15; u <= 1.001; u += 0.2) { a.lerpVectors(P[s], P[s + 1], u); a.x *= side; a.applyQuaternion(quat).add(pos); if (sdf(a) < F.rad * (s === 2 && u > 0.8 ? 0.85 : 1) - 0.0012 + loose) return true; } return false; }; const F = this.fingers[i];
      for (let k = 0; k < 3; k++) { while (T[k] < max[k] && !hit(k)) T[k] += 0.03; T[k] -= 0.02; }
      for (let k = 0; k < 3; k++) out[i * 3 + k] = T[k]; out[15 + i] = sp;
    } return out;
  }
  /** How deep the palm sits in a solid (metres). */
  sunk(sdf, pos, quat, side) { let d = 0; for (let i = 1; i < 5; i++) for (let u = 0.35; u < 1.01; u += 0.15) { a.copy(this.fingers[i].p[0]).multiplyScalar(u); a.x *= side; d = Math.max(d, 0.012 - sdf(a.applyQuaternion(quat).add(pos))); } return d; }
  /** Bends of finger i that lay its last joint across a target: the pad on `pad`, the tip near `tip`. Writes into out. */
  reach(i, pad, tip, pos, quat, side, out, spreads = [0], lo = -0.4, tw = 0.45) {
    const P = [0, 1, 2, 3].map(() => new THREE.Vector3()), w = (v) => { v.x *= side; return v.applyQuaternion(quat).add(pos); }; let best = 1e9;
    for (const s of spreads) for (let t0 = lo; t0 < 1.3; t0 += 0.06) for (let t1 = i ? 0 : -0.3; t1 < 1.7; t1 += 0.06) for (let r = 0.2; r < 1; r += 0.3) { const t2 = t1 * r; this.points(i, t0, t1, t2, s, P); a.lerpVectors(P[2], P[3], 0.55); const d = w(a).distanceTo(pad) + tw * w(P[3]).distanceTo(tip); if (d < best) { best = d; out[i * 3] = t0; out[i * 3 + 1] = t1; out[i * 3 + 2] = t2; out[15 + i] = s; } } return best;
  }
}

export class Arm {
  constructor(rig, side, material) {
    this.rig = rig; this.side = side; this.group = new THREE.Group(); const root = clone(rig.scene); if (side < 0) root.scale.x *= -1; this.group.add(root); root.traverse((o) => { if (o.isMesh) { o.material = material; o.frustumCulled = false; o.receiveShadow = true; o.castShadow = false; } });
    this.computer = root.getObjectByName('computer'); this.fore = root.getObjectByName('fore'); root.updateMatrixWorld(true); if (side < 0) { this.computer.removeFromParent(); this.computer = null; } else this.fore.attach(this.computer);
    this.bones = FINGERS.map((f) => 'abc'.split('').map((c) => root.getObjectByName(f + c)));
    // bend axes in each bone's own frame, so a pose is rest * R(axis, angle)
    const wq = new THREE.Quaternion(), rootInv = new THREE.Quaternion(); const src = rig.chain; this.rest = src.map((c) => c.map((o) => o.quaternion.clone())); this.ax = src.map((c, i) => c.map((o, k) => rig.fingers[i].axis[k].clone().applyQuaternion(o.getWorldQuaternion(wq).invert()))); this.sp = src.map((c, i) => rig.fingers[i].spread.clone().applyQuaternion(c[0].getWorldQuaternion(wq).invert())); void rootInv; this.foreRest = this.fore.quaternion.clone(); this.foreInv = this.fore.parent.getWorldQuaternion(new THREE.Quaternion()).invert(); if (side < 0) this.foreInv.identity();
    this.pose = new Float32Array(JOINTS); this.elbow = new THREE.Vector3(side * -0.3, -0.45, 0.05);
  }
  /** pos/quat in camera space; the forearm points from the wrist to the elbow. */
  set(pos, quat, pose) {
    const G = this.group; G.position.copy(pos); G.quaternion.copy(quat); this.pose.set(pose);
    for (let i = 0; i < 5; i++) { const B = this.bones[i], R = this.rest[i], A = this.ax[i]; B[0].quaternion.copy(R[0]).multiply(q.setFromAxisAngle(this.sp[i], pose[15 + i])).multiply(q2.setFromAxisAngle(A[0], pose[i * 3])); for (let k = 1; k < 3; k++) B[k].quaternion.copy(R[k]).multiply(q.setFromAxisAngle(A[k], pose[i * 3 + k])); }
    b.copy(this.elbow).sub(pos).applyQuaternion(q.copy(quat).invert()); b.x *= this.side; b.normalize(); const lim = 0.42; if (b.z < lim) { const k = Math.sqrt((1 - lim * lim) / Math.max(1e-6, b.x * b.x + b.y * b.y)); b.x *= k; b.y *= k; b.z = lim; } // a wrist bends 65° at most
    q.setFromUnitVectors(Z, b); this.fore.quaternion.copy(q).multiply(this.foreRest);
  }
}
