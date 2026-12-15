import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

// Polyfill FileReader for Node.js if GLTFExporter uses Blob->ArrayBuffer conversion
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class NodeFileReader {
    onloadend = null;
    onload = null;
    onerror = null;
    result = null;
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (this.onloadend) this.onloadend({ target: this });
        if (this.onload) this.onload({ target: this });
      }).catch((err) => {
        if (this.onerror) this.onerror(err);
      });
    }
    readAsDataURL(blob) {
      blob.arrayBuffer().then((buf) => {
        const b64 = Buffer.from(buf).toString('base64');
        this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
        if (this.onloadend) this.onloadend({ target: this });
        if (this.onload) this.onload({ target: this });
      }).catch((err) => {
        if (this.onerror) this.onerror(err);
      });
    }
  };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, '../public/models/agent-voxel.glb');

function addBox(w, h, d, material, x, y, z, parent, name) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  parent.add(mesh);
  return mesh;
}

function buildVoxelRig() {
  const root = new THREE.Group();
  root.name = 'AgentRoot';

  const bodyMat = new THREE.MeshStandardMaterial({ name: 'BodyMat', color: 0x3b82f6, roughness: 0.75 });
  const sleeveMat = new THREE.MeshStandardMaterial({ name: 'SleeveMat', color: 0x2563eb, roughness: 0.75 });
  const pantsMat = new THREE.MeshStandardMaterial({ name: 'PantsMat', color: 0x2b3445, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ name: 'SkinMat', color: 0xf2c49b, roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ name: 'HairMat', color: 0x20242c, roughness: 0.85 });
  const shoeMat = new THREE.MeshStandardMaterial({ name: 'ShoeMat', color: 0x1c1f26, roughness: 0.9 });
  const eyeWhiteMat = new THREE.MeshStandardMaterial({ name: 'EyeWhiteMat', color: 0xffffff, roughness: 0.4 });
  const eyePupilMat = new THREE.MeshStandardMaterial({ name: 'EyePupilMat', color: 0x181c24, roughness: 0.4 });
  const mouthMat = new THREE.MeshStandardMaterial({ name: 'MouthMat', color: 0xb4654a, roughness: 0.6 });

  const bodyGroup = new THREE.Group();
  bodyGroup.name = 'BodyPivot';
  root.add(bodyGroup);

  // Legs + Shins
  const legL = new THREE.Group();
  legL.name = 'LegL';
  legL.position.set(-0.2, 0.91, 0);
  bodyGroup.add(legL);
  addBox(0.35, 0.46, 0.39, pantsMat, 0, -0.23, 0, legL, 'ThighL');
  const shinL = new THREE.Group();
  shinL.name = 'ShinL';
  shinL.position.set(0, -0.46, 0);
  legL.add(shinL);
  addBox(0.33, 0.45, 0.36, pantsMat, 0, -0.22, 0, shinL, 'CalfL');
  addBox(0.37, 0.16, 0.56, shoeMat, 0, -0.47, 0.07, shinL, 'ShoeL');

  const legR = new THREE.Group();
  legR.name = 'LegR';
  legR.position.set(0.2, 0.91, 0);
  bodyGroup.add(legR);
  addBox(0.35, 0.46, 0.39, pantsMat, 0, -0.23, 0, legR, 'ThighR');
  const shinR = new THREE.Group();
  shinR.name = 'ShinR';
  shinR.position.set(0, -0.46, 0);
  legR.add(shinR);
  addBox(0.33, 0.45, 0.36, pantsMat, 0, -0.22, 0, shinR, 'CalfR');
  addBox(0.37, 0.16, 0.56, shoeMat, 0, -0.47, 0.07, shinR, 'ShoeR');

  // Torso
  addBox(0.98, 1.02, 0.52, bodyMat, 0, 1.4, 0, bodyGroup, 'Torso');

  // Arms
  const armL = new THREE.Group();
  armL.name = 'ArmL';
  armL.position.set(-0.63, 1.84, 0);
  bodyGroup.add(armL);
  addBox(0.27, 0.82, 0.3, sleeveMat, 0, -0.36, 0, armL, 'SleeveL');
  addBox(0.26, 0.3, 0.28, skinMat, 0, -0.9, 0, armL, 'HandL');

  const armR = new THREE.Group();
  armR.name = 'ArmR';
  armR.position.set(0.63, 1.84, 0);
  bodyGroup.add(armR);
  addBox(0.27, 0.82, 0.3, sleeveMat, 0, -0.36, 0, armR, 'SleeveR');
  addBox(0.26, 0.3, 0.28, skinMat, 0, -0.9, 0, armR, 'HandR');

  // Head
  const head = new THREE.Group();
  head.name = 'Head';
  head.position.set(0, 2.38, 0);
  bodyGroup.add(head);
  addBox(0.94, 0.88, 0.88, skinMat, 0, 0, 0, head, 'HeadMesh');
  addBox(0.17, 0.21, 0.03, eyeWhiteMat, -0.21, 0.04, 0.44, head, 'EyeWhiteL');
  addBox(0.17, 0.21, 0.03, eyeWhiteMat, 0.21, 0.04, 0.44, head, 'EyeWhiteR');
  addBox(0.09, 0.13, 0.04, eyePupilMat, -0.21, 0.03, 0.45, head, 'EyePupilL');
  addBox(0.09, 0.13, 0.04, eyePupilMat, 0.21, 0.03, 0.45, head, 'EyePupilR');
  addBox(0.22, 0.05, 0.03, hairMat, -0.21, 0.26, 0.45, head, 'BrowL');
  addBox(0.22, 0.05, 0.03, hairMat, 0.21, 0.26, 0.45, head, 'BrowR');
  addBox(0.24, 0.05, 0.03, mouthMat, 0, -0.24, 0.45, head, 'Mouth');
  addBox(0.99, 0.3, 0.93, hairMat, 0, 0.52, -0.02, head, 'HairTop');
  addBox(0.99, 0.55, 0.2, hairMat, 0, 0.22, -0.4, head, 'HairBack');
  addBox(0.99, 0.22, 0.2, hairMat, 0, 0.32, 0.38, head, 'HairBang');

  return root;
}

function quatTrack(nodeName, times, eulerAngles) {
  const values = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  for (const [rx, ry, rz] of eulerAngles) {
    e.set(rx, ry, rz, 'XYZ');
    q.setFromEuler(e);
    values.push(q.x, q.y, q.z, q.w);
  }
  return new THREE.QuaternionKeyframeTrack(`${nodeName}.quaternion`, times, values);
}

function posTrack(nodeName, times, positions) {
  const values = [];
  for (const [x, y, z] of positions) {
    values.push(x, y, z);
  }
  return new THREE.VectorKeyframeTrack(`${nodeName}.position`, times, values);
}

function buildAnimations() {
  const SIT_Y = -0.34;
  const LEG_SIT = -1.18;

  const typingClip = new THREE.AnimationClip('Typing', 0.8, [
    posTrack('BodyPivot', [0, 0.8], [[0, SIT_Y, 0], [0, SIT_Y, 0]]),
    quatTrack('LegL', [0, 0.8], [[LEG_SIT, 0, 0], [LEG_SIT, 0, 0]]),
    quatTrack('LegR', [0, 0.8], [[LEG_SIT, 0, 0], [LEG_SIT, 0, 0]]),
    quatTrack('ShinL', [0, 0.8], [[-LEG_SIT, 0, 0], [-LEG_SIT, 0, 0]]),
    quatTrack('ShinR', [0, 0.8], [[-LEG_SIT, 0, 0], [-LEG_SIT, 0, 0]]),
    quatTrack('ArmL', [0, 0.2, 0.4, 0.6, 0.8], [[-0.95, 0, 0], [-1.1, 0, 0], [-0.9, 0, 0], [-1.08, 0, 0], [-0.95, 0, 0]]),
    quatTrack('ArmR', [0, 0.2, 0.4, 0.6, 0.8], [[-1.08, 0, 0], [-0.9, 0, 0], [-1.1, 0, 0], [-0.92, 0, 0], [-1.08, 0, 0]]),
    quatTrack('Head', [0, 0.4, 0.8], [[0.12, -0.05, 0], [0.15, 0.05, 0], [0.12, -0.05, 0]]),
  ]);

  const sittingClip = new THREE.AnimationClip('Sitting', 2.0, [
    posTrack('BodyPivot', [0, 2.0], [[0, SIT_Y, 0], [0, SIT_Y, 0]]),
    quatTrack('LegL', [0, 2.0], [[LEG_SIT, 0, 0], [LEG_SIT, 0, 0]]),
    quatTrack('LegR', [0, 2.0], [[LEG_SIT, 0, 0], [LEG_SIT, 0, 0]]),
    quatTrack('ShinL', [0, 2.0], [[-LEG_SIT, 0, 0], [-LEG_SIT, 0, 0]]),
    quatTrack('ShinR', [0, 2.0], [[-LEG_SIT, 0, 0], [-LEG_SIT, 0, 0]]),
    quatTrack('ArmL', [0, 1.0, 2.0], [[-0.55, 0, 0], [-0.58, 0, 0], [-0.55, 0, 0]]),
    quatTrack('ArmR', [0, 1.0, 2.0], [[-0.55, 0, 0], [-0.58, 0, 0], [-0.55, 0, 0]]),
    quatTrack('Head', [0, 1.0, 2.0], [[0.04, -0.08, 0], [0.06, 0.08, 0], [0.04, -0.08, 0]]),
  ]);

  const walkingClip = new THREE.AnimationClip('Walking', 0.8, [
    posTrack('BodyPivot', [0, 0.2, 0.4, 0.6, 0.8], [[0, 0, 0], [0, 0.07, 0], [0, 0, 0], [0, 0.07, 0], [0, 0, 0]]),
    quatTrack('LegL', [0, 0.2, 0.4, 0.6, 0.8], [[0, 0, 0], [0.55, 0, 0], [0, 0, 0], [-0.55, 0, 0], [0, 0, 0]]),
    quatTrack('LegR', [0, 0.2, 0.4, 0.6, 0.8], [[0, 0, 0], [-0.55, 0, 0], [0, 0, 0], [0.55, 0, 0], [0, 0, 0]]),
    quatTrack('ShinL', [0, 0.2, 0.4, 0.6, 0.8], [[0, 0, 0], [0.05, 0, 0], [0.15, 0, 0], [0.45, 0, 0], [0, 0, 0]]),
    quatTrack('ShinR', [0, 0.2, 0.4, 0.6, 0.8], [[0, 0, 0], [0.45, 0, 0], [0.15, 0, 0], [0.05, 0, 0], [0, 0, 0]]),
    quatTrack('ArmL', [0, 0.2, 0.4, 0.6, 0.8], [[0, 0, 0], [-0.42, 0, 0], [0, 0, 0], [0.42, 0, 0], [0, 0, 0]]),
    quatTrack('ArmR', [0, 0.2, 0.4, 0.6, 0.8], [[0, 0, 0], [0.42, 0, 0], [0, 0, 0], [-0.42, 0, 0], [0, 0, 0]]),
    quatTrack('Head', [0, 0.4, 0.8], [[0, 0, 0], [0.03, 0, 0], [0, 0, 0]]),
  ]);

  const talkingClip = new THREE.AnimationClip('Talking', 1.2, [
    posTrack('BodyPivot', [0, 1.2], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('LegL', [0, 1.2], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('LegR', [0, 1.2], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('ShinL', [0, 1.2], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('ShinR', [0, 1.2], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('ArmL', [0, 0.6, 1.2], [[-0.25, 0, 0.08], [-0.45, 0, 0.14], [-0.25, 0, 0.08]]),
    quatTrack('ArmR', [0, 0.3, 0.6, 0.9, 1.2], [[-0.6, 0, -0.1], [-1.15, 0, -0.22], [-0.75, 0, -0.12], [-1.1, 0, -0.2], [-0.6, 0, -0.1]]),
    quatTrack('Head', [0, 0.3, 0.6, 0.9, 1.2], [[0, 0, 0], [-0.08, 0.14, 0], [0.05, 0, 0], [-0.06, -0.14, 0], [0, 0, 0]]),
  ]);

  const idleClip = new THREE.AnimationClip('Idle', 2.4, [
    posTrack('BodyPivot', [0, 1.2, 2.4], [[0, 0, 0], [0, 0.02, 0], [0, 0, 0]]),
    quatTrack('LegL', [0, 2.4], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('LegR', [0, 2.4], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('ShinL', [0, 2.4], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('ShinR', [0, 2.4], [[0, 0, 0], [0, 0, 0]]),
    quatTrack('ArmL', [0, 1.2, 2.4], [[-0.1, 0, 0.05], [-0.16, 0, 0.08], [-0.1, 0, 0.05]]),
    quatTrack('ArmR', [0, 1.2, 2.4], [[-0.1, 0, -0.05], [-0.18, 0, -0.08], [-0.1, 0, -0.05]]),
    quatTrack('Head', [0, 0.8, 1.6, 2.4], [[0, -0.18, 0], [0, 0.18, 0], [0, 0, 0], [0, -0.18, 0]]),
  ]);

  return [typingClip, sittingClip, walkingClip, talkingClip, idleClip];
}

async function main() {
  const scene = new THREE.Scene();
  const rig = buildVoxelRig();
  scene.add(rig);
  const animations = buildAnimations();

  const exporter = new GLTFExporter();
  const glbBuffer = await exporter.parseAsync(scene, {
    binary: true,
    animations,
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(glbBuffer));
  console.log(`Generated ${outPath} (${Buffer.byteLength(glbBuffer)} bytes, ${animations.length} clips)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
