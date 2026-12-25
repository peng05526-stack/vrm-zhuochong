// Build lying left/right log-roll VRMA clips from the CC0 UAL2 "LayToIdle" lying pose.
// The lying pose/animation channels come from Quaternius UAL2 (CC0). We add a rigid
// roll about the body's long axis plus a small lift so the body clears the floor.
// Usage: node make-lie-roll-vrma.mjs <ual2_getup.vrma> <outDir>
import fs from 'node:fs';
import path from 'node:path';

const [,, srcPath, outDir] = process.argv;
if (!srcPath || !outDir) {
  console.error('usage: node make-lie-roll-vrma.mjs <ual2_getup.vrma> <outDir>');
  process.exit(1);
}
function readGlb(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not GLB');
  const total = b.readUInt32LE(8);
  let off = 12, json = null, bin = null;
  while (off < total) {
    const len = b.readUInt32LE(off), type = b.readUInt32LE(off + 4);
    const chunk = b.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'));
    else if (type === 0x004e4942) bin = chunk;
    off += 8 + len;
  }
  return { json, bin };
}
const { json: src, bin: srcBin } = readGlb(srcPath);
const compCount = { SCALAR: 1, VEC3: 3, VEC4: 4 };
function readAccessor(index) {
  const acc = src.accessors[index];
  const view = src.bufferViews[acc.bufferView];
  const comps = compCount[acc.type];
  if (acc.componentType !== 5126) throw new Error('float expected');
  const stride = view.byteStride || comps * 4;
  const base = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const out = [];
  for (let i = 0; i < acc.count; i++) {
    const v = [];
    for (let c = 0; c < comps; c++) v.push(srcBin.readFloatLE(base + i * stride + c * 4));
    out.push(comps === 1 ? v[0] : v);
  }
  return { type: acc.type, values: out };
}
const anim = src.animations[0];
const channels = anim.channels;
const restTracks = {};
let durationSrc = 0;
for (const ch of channels) {
  const node = src.nodes[ch.target.node];
  const s = anim.samplers[ch.sampler];
  const input = readAccessor(s.input);
  const output = readAccessor(s.output);
  durationSrc = Math.max(durationSrc, input.values[input.values.length - 1]);
  restTracks[`${node.name}.${ch.target.path}`] = output.values[0];
}
console.log('source pose channels', Object.keys(restTracks).length, 'duration', durationSrc);

// Quaternion helpers [x,y,z,w].
function qMul(a, b) {
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}
function qRotY(angle) {
  return [0, Math.sin(angle / 2), 0, Math.cos(angle / 2)];
}
function smootherstep(x) {
  x = Math.min(1, Math.max(0, x));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

function encodeAnimations(specs) {
  const chunks = [];
  let offset = 0;
  const bufferViews = [], accessors = [];
  function addAccessor(type, values) {
    const comps = compCount[type];
    const flat = Array.isArray(values[0]) ? values.flat() : values;
    const buf = Buffer.alloc(flat.length * 4);
    for (let i = 0; i < flat.length; i++) buf.writeFloatLE(flat[i], i * 4);
    const viewIdx = bufferViews.length;
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: buf.length });
    chunks.push(buf); offset += buf.length;
    const accIdx = accessors.length;
    accessors.push({ bufferView: viewIdx, componentType: 5126, count: values.length, type });
    return accIdx;
  }
  const outAnims = [];
  for (const spec of specs) {
    const times = spec.times;
    const inAcc = addAccessor('SCALAR', times);
    const channelsOut = [], samplers = [];
    let samplerIdx = 0;
    function addTrack(nodeName, pathName, valuesPerFrame) {
      const outAcc = addAccessor(pathName === 'rotation' ? 'VEC4' : 'VEC3', valuesPerFrame);
      samplers.push({ input: inAcc, output: outAcc, interpolation: 'LINEAR' });
      const nodeIdx = src.nodes.findIndex((n) => n.name === nodeName);
      if (nodeIdx < 0) throw new Error('node not found ' + nodeName);
      channelsOut.push({ sampler: samplerIdx++, target: { node: nodeIdx, path: pathName } });
    }
    for (const specBone of spec.rotationBones) {
      addTrack(specBone, 'rotation', spec.tracks[specBone].rotation);
    }
    addTrack('hips', 'rotation', spec.tracks.hips.rotation);
    addTrack('hips', 'translation', spec.tracks.hips.translation);
    outAnims.push({ name: spec.name, channels: channelsOut, samplers });
  }
  return { outAnims, accessors, bufferViews, bin: Buffer.concat(chunks) };
}

const rootRot = src.nodes.find((n) => n.name === 'root').rotation || [0, 0, 0, 1];
// Roll axis is world Z, which in root-local space is -Y (root has a -90deg X rotation).
// To get a +theta world-Z roll: local pre-rotation about Y by -theta.
const hips0 = restTracks['hips.rotation'];
const trans0 = restTracks['hips.translation'];
const rotBones = Object.keys(restTracks).filter((k) => k.endsWith('.rotation') && k !== 'hips.rotation').map((k) => k.replace('.rotation', ''));
if (rotBones.length !== 51) console.warn('expected 51 non-hips rotation bones, got', rotBones.length);

function buildRoll(name, worldSign) {
  const duration = 2.4;
  const fps = 30;
  const frames = Math.round(duration * fps) + 1;
  const times = [], hipRot = [], hipTrans = [];
  const staticTracks = {};
  for (const b of rotBones) {
    const q = restTracks[b + '.rotation'];
    staticTracks[b] = { rotation: new Array(frames).fill(q) };
  }
  for (let i = 0; i < frames; i++) {
    const t = (i / (frames - 1)) * duration;
    const u = t / duration;
    times.push(t);
    const theta = worldSign * Math.PI * 2 * smootherstep(u);
    // local pre-rotation about Y by -theta gives world +theta about Z
    const qY = qRotY(-theta);
    hipRot.push(qMul(qY, hips0));
    const lift = 0.14 * Math.sin(Math.PI * u);
    const lateral = 0.05 * worldSign * Math.sin(Math.PI * u);
    hipTrans.push([trans0[0] + lateral, trans0[1], trans0[2] + lift]);
  }
  staticTracks.hips = { rotation: hipRot, translation: hipTrans };
  return { name, times, rotationBones: rotBones, tracks: staticTracks };
}

const leftSpec = buildRoll('LieRollLeft', 1); // +world Z: face/front rotates toward screen -X while lying on back; inspect and rename if needed
const rightSpec = buildRoll('LieRollRight', -1);
const built = encodeAnimations([leftSpec, rightSpec]);

const outJson = {
  ...src,
  asset: { version: '2.0', generator: 'VRM桌宠 make-lie-roll-vrma (UAL2 CC0 lying pose + log roll)' },
  animations: built.outAnims,
  accessors: built.accessors,
  bufferViews: built.bufferViews,
  buffers: [{ byteLength: built.bin.length }],
};
const binPad = (4 - (built.bin.length % 4)) % 4;
const bin = Buffer.concat([built.bin, Buffer.alloc(binPad)]);
outJson.buffers[0].byteLength = bin.length;
let jsonStr = JSON.stringify(outJson);
while (Buffer.byteLength(jsonStr) % 4 !== 0) jsonStr += ' ';
const jsonBuf = Buffer.from(jsonStr, 'utf8');
const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(total, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
const out = Buffer.concat([header, jh, jsonBuf, bh, bin]);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'lie_rolls.vrma'), out);
console.log('wrote', path.join(outDir, 'lie_rolls.vrma'), out.length, 'bytes (contains both clip names)');
// Also write separate single-animation files for the app: each has one animation, same JSON.
for (const [name, spec] of [['q_lie_roll_left', leftSpec], ['q_lie_roll_right', rightSpec]]) {
  const one = encodeAnimations([spec]);
  const j = { ...outJson, animations: one.outAnims, accessors: one.accessors, bufferViews: one.bufferViews, buffers: [{ byteLength: one.bin.length }] };
  let s = JSON.stringify(j); while (Buffer.byteLength(s) % 4 !== 0) s += ' ';
  const jb = Buffer.from(s, 'utf8');
  const totalLen = 12 + 8 + jb.length + 8 + one.bin.length;
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546c67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(totalLen, 8);
  const a = Buffer.alloc(8); a.writeUInt32LE(jb.length, 0); a.writeUInt32LE(0x4e4f534a, 4);
  const b2 = Buffer.alloc(8); b2.writeUInt32LE(one.bin.length, 0); b2.writeUInt32LE(0x004e4942, 4);
  const file = path.join(outDir, name + '.vrma');
  fs.writeFileSync(file, Buffer.concat([h, a, jb, b2, one.bin]));
  console.log('wrote', file, totalLen, 'bytes', spec.name);
}
