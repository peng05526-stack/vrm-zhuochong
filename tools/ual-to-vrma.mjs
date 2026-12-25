// Convert Quaternius Universal Animation Library (CC0) glTF/GLB clips to VRMA.
// Usage: node ual-to-vrma.mjs <input.gltf|input.glb> <output.vrma> <clipName[,clipName...]> [ual1|ual2]
import fs from 'node:fs';
import path from 'node:path';

const [,, inputPath, outputPath, clipArg, rigArg] = process.argv;
if (!inputPath || !outputPath || !clipArg) {
  console.error('usage: node ual-to-vrma.mjs <input.gltf|input.glb> <output.vrma> <clip[,clip...]> [ual1|ual2]');
  process.exit(1);
}
const rig = rigArg || (inputPath.includes('UAL2') || inputPath.includes('ual2') ? 'ual2' : 'ual1');

function loadContainer(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.gltf') {
    const json = JSON.parse(fs.readFileSync(file, 'utf8'));
    let bin = null;
    if (json.buffers?.[0] && !json.buffers[0].uri) throw new Error('gltf missing buffer uri');
    if (json.buffers?.[0]?.uri) {
      const binPath = path.resolve(path.dirname(file), decodeURIComponent(json.buffers[0].uri));
      bin = fs.readFileSync(binPath);
    }
    return { json, bin };
  }
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB');
  const total = b.readUInt32LE(8);
  let off = 12, json = null, bin = null;
  while (off < total) {
    const len = b.readUInt32LE(off);
    const type = b.readUInt32LE(off + 4);
    const chunk = b.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'));
    else if (type === 0x004e4942) bin = chunk;
    off += 8 + len;
  }
  if (!json) throw new Error('GLB missing JSON');
  return { json, bin };
}

const { json: src, bin: srcBin } = loadContainer(inputPath);
const compCount = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
function readFloats(accessorIndex) {
  const acc = src.accessors[accessorIndex];
  const view = src.bufferViews[acc.bufferView];
  const comps = compCount[acc.type];
  if (acc.componentType !== 5126) throw new Error(`unsupported componentType ${acc.componentType} for accessor ${accessorIndex}`);
  if (acc.sparse) throw new Error('sparse accessor not supported');
  const elemSize = comps * 4;
  const stride = view.byteStride || elemSize;
  const base = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const out = [];
  for (let i = 0; i < acc.count; i++) {
    const p = base + i * stride;
    const v = [];
    for (let c = 0; c < comps; c++) v.push(srcBin.readFloatLE(p + c * 4));
    out.push(comps === 1 ? v[0] : v);
  }
  return { type: acc.type, values: out, count: acc.count };
}

// Bone maps: source node name -> VRM humanoid bone name.
const UAL1_MAP = {
  'DEF-hips': 'hips', 'DEF-spine.001': 'spine', 'DEF-spine.002': 'chest', 'DEF-spine.003': 'upperChest',
  'DEF-neck': 'neck', 'DEF-head': 'head',
  'DEF-shoulder.L': 'leftShoulder', 'DEF-upper_arm.L': 'leftUpperArm', 'DEF-forearm.L': 'leftLowerArm', 'DEF-hand.L': 'leftHand',
  'DEF-shoulder.R': 'rightShoulder', 'DEF-upper_arm.R': 'rightUpperArm', 'DEF-forearm.R': 'rightLowerArm', 'DEF-hand.R': 'rightHand',
  'DEF-thigh.L': 'leftUpperLeg', 'DEF-shin.L': 'leftLowerLeg', 'DEF-foot.L': 'leftFoot', 'DEF-toe.L': 'leftToes',
  'DEF-thigh.R': 'rightUpperLeg', 'DEF-shin.R': 'rightLowerLeg', 'DEF-foot.R': 'rightFoot', 'DEF-toe.R': 'rightToes',
};
const UAL2_MAP = {
  'pelvis': 'hips', 'spine_01': 'spine', 'spine_02': 'chest', 'spine_03': 'upperChest',
  'neck_01': 'neck', 'Head': 'head',
  'clavicle_l': 'leftShoulder', 'upperarm_l': 'leftUpperArm', 'lowerarm_l': 'leftLowerArm', 'hand_l': 'leftHand',
  'clavicle_r': 'rightShoulder', 'upperarm_r': 'rightUpperArm', 'lowerarm_r': 'rightLowerArm', 'hand_r': 'rightHand',
  'thigh_l': 'leftUpperLeg', 'calf_l': 'leftLowerLeg', 'foot_l': 'leftFoot', 'ball_l': 'leftToes',
  'thigh_r': 'rightUpperLeg', 'calf_r': 'rightLowerLeg', 'foot_r': 'rightFoot', 'ball_r': 'rightToes',
};
for (const side of ['L', 'R']) {
  const v = side === 'L' ? 'left' : 'right';
  const src = side;
  UAL1_MAP[`DEF-thumb.01.${src}`] = `${v}ThumbMetacarpal`;
  UAL1_MAP[`DEF-thumb.02.${src}`] = `${v}ThumbProximal`;
  UAL1_MAP[`DEF-thumb.03.${src}`] = `${v}ThumbDistal`;
  UAL1_MAP[`DEF-f_index.01.${src}`] = `${v}IndexProximal`;
  UAL1_MAP[`DEF-f_index.02.${src}`] = `${v}IndexIntermediate`;
  UAL1_MAP[`DEF-f_index.03.${src}`] = `${v}IndexDistal`;
  UAL1_MAP[`DEF-f_middle.01.${src}`] = `${v}MiddleProximal`;
  UAL1_MAP[`DEF-f_middle.02.${src}`] = `${v}MiddleIntermediate`;
  UAL1_MAP[`DEF-f_middle.03.${src}`] = `${v}MiddleDistal`;
  UAL1_MAP[`DEF-f_ring.01.${src}`] = `${v}RingProximal`;
  UAL1_MAP[`DEF-f_ring.02.${src}`] = `${v}RingIntermediate`;
  UAL1_MAP[`DEF-f_ring.03.${src}`] = `${v}RingDistal`;
  UAL1_MAP[`DEF-f_pinky.01.${src}`] = `${v}LittleProximal`;
  UAL1_MAP[`DEF-f_pinky.02.${src}`] = `${v}LittleIntermediate`;
  UAL1_MAP[`DEF-f_pinky.03.${src}`] = `${v}LittleDistal`;
  const l = side.toLowerCase();
  UAL2_MAP[`thumb_01_${l}`] = `${v}ThumbMetacarpal`;
  UAL2_MAP[`thumb_02_${l}`] = `${v}ThumbProximal`;
  UAL2_MAP[`thumb_03_${l}`] = `${v}ThumbDistal`;
  UAL2_MAP[`index_01_${l}`] = `${v}IndexProximal`;
  UAL2_MAP[`index_02_${l}`] = `${v}IndexIntermediate`;
  UAL2_MAP[`index_03_${l}`] = `${v}IndexDistal`;
  UAL2_MAP[`middle_01_${l}`] = `${v}MiddleProximal`;
  UAL2_MAP[`middle_02_${l}`] = `${v}MiddleIntermediate`;
  UAL2_MAP[`middle_03_${l}`] = `${v}MiddleDistal`;
  UAL2_MAP[`ring_01_${l}`] = `${v}RingProximal`;
  UAL2_MAP[`ring_02_${l}`] = `${v}RingIntermediate`;
  UAL2_MAP[`ring_03_${l}`] = `${v}RingDistal`;
  UAL2_MAP[`pinky_01_${l}`] = `${v}LittleProximal`;
  UAL2_MAP[`pinky_02_${l}`] = `${v}LittleIntermediate`;
  UAL2_MAP[`pinky_03_${l}`] = `${v}LittleDistal`;
}
const boneMap = rig === 'ual2' ? UAL2_MAP : UAL1_MAP;

const srcRootIdx = src.nodes.findIndex((n) => n.name === 'root');
if (srcRootIdx < 0) throw new Error('source root node not found');
const srcBoneIdx = new Map();
for (const [nm, vrm] of Object.entries(boneMap)) {
  const idx = src.nodes.findIndex((n) => n.name === nm);
  if (idx >= 0) srcBoneIdx.set(idx, vrm);
}
const missing = Object.values(boneMap).filter((v) => ![...srcBoneIdx.values()].includes(v));
console.log('mapped bones', srcBoneIdx.size, 'missing', missing.length ? missing.join(',') : 'none');

// New node list: root first, then bones in humanoid order (stable).
const vrmOrder = [
  'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
  'leftShoulder', 'leftUpperArm', 'leftLowerArm', 'leftHand',
  'rightShoulder', 'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'leftToes',
  'rightUpperLeg', 'rightLowerLeg', 'rightFoot', 'rightToes',
  'leftThumbMetacarpal', 'leftThumbProximal', 'leftThumbDistal',
  'leftIndexProximal', 'leftIndexIntermediate', 'leftIndexDistal',
  'leftMiddleProximal', 'leftMiddleIntermediate', 'leftMiddleDistal',
  'leftRingProximal', 'leftRingIntermediate', 'leftRingDistal',
  'leftLittleProximal', 'leftLittleIntermediate', 'leftLittleDistal',
  'rightThumbMetacarpal', 'rightThumbProximal', 'rightThumbDistal',
  'rightIndexProximal', 'rightIndexIntermediate', 'rightIndexDistal',
  'rightMiddleProximal', 'rightMiddleIntermediate', 'rightMiddleDistal',
  'rightRingProximal', 'rightRingIntermediate', 'rightRingDistal',
  'rightLittleProximal', 'rightLittleIntermediate', 'rightLittleDistal',
];
const srcToNew = new Map();
const newNodes = [];
const humanBones = {};
newNodes.push({ name: 'root', ...(src.nodes[srcRootIdx].translation ? { translation: src.nodes[srcRootIdx].translation } : {}), ...(src.nodes[srcRootIdx].rotation ? { rotation: src.nodes[srcRootIdx].rotation } : {}) });
srcToNew.set(srcRootIdx, 0);
for (const bone of vrmOrder) {
  const srcIdx = [...srcBoneIdx.entries()].find(([, v]) => v === bone)?.[0];
  if (srcIdx === undefined) continue;
  const n = src.nodes[srcIdx];
  const idx = newNodes.length;
  srcToNew.set(srcIdx, idx);
  const nn = { name: bone };
  if (n.translation) nn.translation = n.translation;
  if (n.rotation) nn.rotation = n.rotation;
  newNodes.push(nn);
  humanBones[bone] = { node: idx };
}
// children
for (const [srcIdx, newIdx] of srcToNew) {
  const kids = (src.nodes[srcIdx].children || []).filter((c) => srcToNew.has(c)).map((c) => srcToNew.get(c));
  if (kids.length) newNodes[newIdx].children = kids;
}
if (!humanBones.hips) throw new Error('hips not mapped');
console.log('new nodes', newNodes.length, 'humanBones', Object.keys(humanBones).length);

// Output binary buffer builder.
const outBufferChunks = [];
let outOffset = 0;
const outAccessors = [];
const outBufferViews = [];
function addAccessor(type, values) {
  const comps = compCount[type];
  const flat = Array.isArray(values[0]) ? values.flat() : values;
  const byteLength = flat.length * 4;
  const buf = Buffer.alloc(byteLength);
  for (let i = 0; i < flat.length; i++) buf.writeFloatLE(flat[i], i * 4);
  const byteOffset = outOffset;
  outBufferChunks.push(buf);
  outOffset += byteLength;
  const viewIdx = outBufferViews.length;
  outBufferViews.push({ buffer: 0, byteOffset, byteLength });
  const accIdx = outAccessors.length;
  outAccessors.push({ bufferView: viewIdx, componentType: 5126, count: values.length, type });
  return accIdx;
}

const wanted = new Set(clipArg.split(',').map((s) => s.trim()).filter(Boolean));
const outAnimations = [];
for (const anim of src.animations || []) {
  if (!wanted.has(anim.name)) continue;
  const samplers = [];
  const channels = [];
  // Reuse identical source samplers per (input,output,interp) for rotation/translation.
  for (const ch of anim.channels) {
    const targetIdx = ch.target.node;
    const bone = srcBoneIdx.get(targetIdx);
    if (!bone) continue; // root or non-humanoid -> drop (root motion)
    const pathName = ch.target.path;
    if (pathName === 'scale') continue;
    if (pathName === 'translation' && bone !== 'hips') continue;
    if (pathName !== 'rotation' && pathName !== 'translation') continue;
    const s = anim.samplers[ch.sampler];
    const input = readFloats(s.input);
    const output = readFloats(s.output);
    const inAcc = addAccessor(input.type, input.values);
    const outAcc = addAccessor(output.type, output.values);
    const samplerIdx = samplers.length;
    samplers.push({ input: inAcc, output: outAcc, interpolation: s.interpolation || 'LINEAR' });
    channels.push({ sampler: samplerIdx, target: { node: srcToNew.get(targetIdx), path: pathName } });
  }
  if (channels.length) outAnimations.push({ name: anim.name, channels, samplers });
  console.log('clip', anim.name, 'channels', channels.length);
}
if (outAnimations.length === 0) throw new Error('no requested clips found: ' + clipArg);

const outJson = {
  asset: { version: '2.0', generator: 'VRM桌宠 ual-to-vrma (Quaternius UAL, CC0)' },
  extensionsUsed: ['VRMC_vrm_animation'],
  extensions: { VRMC_vrm_animation: { specVersion: '1.0', humanoid: { humanBones } } },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: newNodes,
  animations: outAnimations,
  accessors: outAccessors,
  bufferViews: outBufferViews,
  buffers: [{ byteLength: outOffset }],
};
const binPad = (4 - (outOffset % 4)) % 4;
const bin = Buffer.concat([...outBufferChunks, Buffer.alloc(binPad)]);
outJson.buffers[0].byteLength = bin.length;
let jsonStr = JSON.stringify(outJson);
while (Buffer.byteLength(jsonStr) % 4 !== 0) jsonStr += ' ';
const jsonBuf = Buffer.from(jsonStr, 'utf8');
const totalLen = 12 + 8 + jsonBuf.length + 8 + bin.length;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(totalLen, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, Buffer.concat([header, jh, jsonBuf, bh, bin]));
console.log('wrote', outputPath, totalLen, 'bytes');
