import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AGRIMART_IMAGES } from '../constants/assets';
import { SafeImage } from './SafeImage';

// Reusable scratch math objects (zero GC inside animation loop)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function groundHeightAt(x: number, z: number): number {
  const gentleSlope = -z * 0.055;
  const rollingHills =
    Math.sin(x * 0.16) * 0.42 +
    Math.cos(z * 0.14 + 0.5) * 0.34 +
    Math.sin((x + z) * 0.09) * 0.25;
  const farHillBoost = z < -10 ? Math.pow((-z - 10) * 0.12, 1.55) : 0;
  return gentleSlope + rollingHills + farHillBoost - 0.85;
}

function createSunriseSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#4E8267'); // Upper clear morning forest sky
  grad.addColorStop(0.32, '#9EC4A6'); // Soft sage morning
  grad.addColorStop(0.62, '#E9E2C4'); // Warm cream horizon mist
  grad.addColorStop(0.84, '#F6D393'); // Golden sunrise glow
  grad.addColorStop(1.0, '#E9B96D'); // Warm amber horizon
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft sunrise glow radial near horizon
  const sunGlow = ctx.createRadialGradient(340, 390, 10, 340, 390, 210);
  sunGlow.addColorStop(0, 'rgba(255, 248, 214, 0.95)');
  sunGlow.addColorStop(0.35, 'rgba(247, 200, 114, 0.45)');
  sunGlow.addColorStop(1, 'rgba(247, 200, 114, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoilGrassTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#538641';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle organic furrow stripes and grass blade variation
  for (let i = 0; i < 16; i++) {
    const y = i * 32;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(23, 77, 50, 0.16)' : 'rgba(120, 168, 90, 0.18)';
    ctx.fillRect(0, y, 512, 16);
  }

  for (let i = 0; i < 900; i++) {
    const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
    const y = (Math.sin(i * 78.233) * 43758.5453) % 1;
    const px = Math.abs(x) * 512;
    const py = Math.abs(y) * 512;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(220, 238, 216, 0.16)' : 'rgba(38, 53, 43, 0.12)';
    ctx.fillRect(px, py, 3 + (i % 4), 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

function buildFarmerCharacter(materials: {
  skin: THREE.MeshStandardMaterial;
  kurta: THREE.MeshStandardMaterial;
  vest: THREE.MeshStandardMaterial;
  trousers: THREE.MeshStandardMaterial;
  boots: THREE.MeshStandardMaterial;
  hat: THREE.MeshStandardMaterial;
  hatBand: THREE.MeshStandardMaterial;
  basket: THREE.MeshStandardMaterial;
  tomato: THREE.MeshStandardMaterial;
  mango: THREE.MeshStandardMaterial;
  leaf: THREE.MeshStandardMaterial;
}): { group: THREE.Group; headGroup: THREE.Group; basketGroup: THREE.Group } {
  const group = new THREE.Group();

  // Boots (grounded at y = 0)
  const bootGeo = new THREE.BoxGeometry(0.22, 0.16, 0.34);
  const leftBoot = new THREE.Mesh(bootGeo, materials.boots);
  leftBoot.position.set(-0.16, 0.08, 0.03);
  leftBoot.castShadow = true;
  const rightBoot = new THREE.Mesh(bootGeo, materials.boots);
  rightBoot.position.set(0.16, 0.08, 0.03);
  rightBoot.castShadow = true;
  group.add(leftBoot, rightBoot);

  // Legs / trousers
  const legGeo = new THREE.CylinderGeometry(0.12, 0.105, 0.85, 10);
  const leftLeg = new THREE.Mesh(legGeo, materials.trousers);
  leftLeg.position.set(-0.16, 0.54, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, materials.trousers);
  rightLeg.position.set(0.16, 0.54, 0);
  rightLeg.castShadow = true;
  group.add(leftLeg, rightLeg);

  // Torso (Earth Beige cotton kurta)
  const torsoGeo = new THREE.CylinderGeometry(0.3, 0.27, 0.92, 12);
  const torso = new THREE.Mesh(torsoGeo, materials.kurta);
  torso.position.set(0, 1.32, 0);
  torso.castShadow = true;
  group.add(torso);

  // Forest green vest / sash accent
  const vestGeo = new THREE.CylinderGeometry(0.315, 0.285, 0.58, 12);
  const vest = new THREE.Mesh(vestGeo, materials.vest);
  vest.position.set(0, 1.4, 0);
  vest.castShadow = true;
  group.add(vest);

  // Belt / waistcloth
  const beltGeo = new THREE.TorusGeometry(0.28, 0.045, 8, 18);
  const belt = new THREE.Mesh(beltGeo, materials.hatBand);
  belt.rotation.x = Math.PI / 2;
  belt.position.set(0, 1.05, 0);
  group.add(belt);

  // Arms holding harvest basket forward
  const armGeo = new THREE.CylinderGeometry(0.085, 0.075, 0.62, 10);
  const leftArm = new THREE.Mesh(armGeo, materials.kurta);
  leftArm.position.set(-0.34, 1.4, 0.18);
  leftArm.rotation.set(-0.92, 0, -0.25);
  leftArm.castShadow = true;

  const rightArm = new THREE.Mesh(armGeo, materials.kurta);
  rightArm.position.set(0.34, 1.4, 0.18);
  rightArm.rotation.set(-0.92, 0, 0.25);
  rightArm.castShadow = true;
  group.add(leftArm, rightArm);

  // Head + Straw Hat sub-group (gentle nod animation)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.88, 0);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 14), materials.skin);
  head.position.y = 0.16;
  head.castShadow = true;
  headGroup.add(head);

  // Sculpted wide-brimmed straw sun hat using LatheGeometry
  const hatPts = [
    new THREE.Vector2(0.0, 0.24),
    new THREE.Vector2(0.18, 0.23),
    new THREE.Vector2(0.27, 0.05),
    new THREE.Vector2(0.66, -0.02),
    new THREE.Vector2(0.64, -0.06),
    new THREE.Vector2(0.24, 0.0),
  ];
  const hatGeo = new THREE.LatheGeometry(hatPts, 24);
  const hat = new THREE.Mesh(hatGeo, materials.hat);
  hat.position.y = 0.31;
  hat.rotation.x = -0.08;
  hat.castShadow = true;
  headGroup.add(hat);

  const bandGeo = new THREE.TorusGeometry(0.275, 0.026, 8, 22);
  const hatBand = new THREE.Mesh(bandGeo, materials.hatBand);
  hatBand.position.set(0, 0.34, 0.01);
  hatBand.rotation.x = Math.PI / 2 - 0.08;
  headGroup.add(hatBand);

  group.add(headGroup);

  // Woven harvest basket filled with organic produce
  const basketGroup = new THREE.Group();
  basketGroup.position.set(0, 1.24, 0.44);

  const basketPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.2, 0.01),
    new THREE.Vector2(0.32, 0.22),
    new THREE.Vector2(0.34, 0.25),
    new THREE.Vector2(0.3, 0.25),
    new THREE.Vector2(0.19, 0.05),
    new THREE.Vector2(0.0, 0.04),
  ];
  const basketMesh = new THREE.Mesh(new THREE.LatheGeometry(basketPts, 18), materials.basket);
  basketMesh.castShadow = true;
  basketGroup.add(basketMesh);

  // Fresh produce inside the basket
  const t1 = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), materials.tomato);
  t1.scale.set(1, 0.85, 1);
  t1.position.set(-0.1, 0.24, 0.04);
  const t2 = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), materials.tomato);
  t2.scale.set(1, 0.84, 1);
  t2.position.set(0.08, 0.25, -0.05);
  const m1 = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), materials.mango);
  m1.scale.set(1.25, 0.9, 0.85);
  m1.position.set(0.1, 0.26, 0.09);
  const g1 = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 7), materials.leaf);
  g1.position.set(-0.04, 0.3, -0.08);
  g1.rotation.z = 0.4;
  basketGroup.add(t1, t2, m1, g1);

  group.add(basketGroup);

  return { group, headGroup, basketGroup };
}

function buildTreeGroup(trunkMat: THREE.Material, canopyMatA: THREE.Material, canopyMatB: THREE.Material): THREE.Group {
  const tree = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, 1.85, 8), trunkMat);
  trunk.position.y = 0.92;
  trunk.castShadow = true;
  tree.add(trunk);

  const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 1), canopyMatA);
  c1.position.set(0, 2.25, 0);
  c1.scale.set(1.15, 0.92, 1.1);
  c1.castShadow = true;
  const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.76, 1), canopyMatB);
  c2.position.set(0.62, 2.0, 0.35);
  const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 1), canopyMatB);
  c3.position.set(-0.58, 2.05, -0.22);
  tree.add(c1, c2, c3);
  return tree;
}

function buildFloatingTomato(bodyMat: THREE.Material, stemMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 16), bodyMat);
  body.scale.set(1.06, 0.86, 1.06);
  body.castShadow = true;
  g.add(body);
  for (let i = 0; i < 5; i++) {
    const sepal = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 5), stemMat);
    const ang = (i / 5) * Math.PI * 2;
    sepal.position.set(Math.cos(ang) * 0.1, 0.36, Math.sin(ang) * 0.1);
    sepal.rotation.z = -Math.cos(ang) * 1.1;
    sepal.rotation.x = Math.sin(ang) * 1.1;
    g.add(sepal);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.038, 0.18, 6), stemMat);
  stem.position.y = 0.44;
  g.add(stem);
  return g;
}

function buildFloatingMango(bodyMat: THREE.Material, stemMat: THREE.Material, leafMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0.0, -0.45),
    new THREE.Vector2(0.24, -0.3),
    new THREE.Vector2(0.36, -0.02),
    new THREE.Vector2(0.32, 0.26),
    new THREE.Vector2(0.14, 0.44),
    new THREE.Vector2(0.0, 0.48),
  ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 18), bodyMat);
  body.scale.set(1, 1, 0.82);
  body.rotation.z = 0.32;
  body.castShadow = true;
  g.add(body);

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.18, 6), stemMat);
  stem.position.set(-0.1, 0.5, 0);
  stem.rotation.z = 0.4;
  g.add(stem);

  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.quadraticCurveTo(0.18, 0.12, 0.38, 0.02);
  leafShape.quadraticCurveTo(0.18, -0.1, 0, 0);
  const leaf = new THREE.Mesh(
    new THREE.ExtrudeGeometry(leafShape, { depth: 0.02, bevelEnabled: false }),
    leafMat
  );
  leaf.position.set(-0.08, 0.48, -0.01);
  leaf.rotation.set(0.2, 0.4, 0.35);
  g.add(leaf);
  return g;
}

function buildFloatingCarrot(rootMat: THREE.Material, leafMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const pts = [
    new THREE.Vector2(0.0, -0.58),
    new THREE.Vector2(0.06, -0.38),
    new THREE.Vector2(0.15, -0.05),
    new THREE.Vector2(0.2, 0.26),
    new THREE.Vector2(0.14, 0.34),
    new THREE.Vector2(0.0, 0.35),
  ];
  const root = new THREE.Mesh(new THREE.LatheGeometry(pts, 16), rootMat);
  root.rotation.z = -0.45;
  root.castShadow = true;
  g.add(root);

  for (let i = 0; i < 4; i++) {
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.42, 6), leafMat);
    const a = (i / 4) * Math.PI * 2;
    frond.position.set(0.18 + Math.cos(a) * 0.06, 0.46, Math.sin(a) * 0.06);
    frond.rotation.z = -0.4 + Math.cos(a) * 0.35;
    frond.rotation.x = Math.sin(a) * 0.35;
    g.add(frond);
  }
  return g;
}

function buildFloatingLeaf(leafMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.32);
  shape.bezierCurveTo(0.32, -0.1, 0.32, 0.22, 0, 0.44);
  shape.bezierCurveTo(-0.32, 0.22, -0.32, -0.1, 0, -0.32);
  const mesh = new THREE.Mesh(
    new THREE.ExtrudeGeometry(shape, { depth: 0.025, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 1 }),
    leafMat
  );
  mesh.castShadow = true;
  g.add(mesh);
  return g;
}

export default function FarmHero3D() {
  const mountRef = useRef<HTMLDivElement>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setFallback(true);
      return;
    }

    // Detect software WebGL strictly for rendering cost tuning (never change scene content)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setFallback(true);
      return;
    }

    const width = container.clientWidth || 1280;
    const height = container.clientHeight || 520;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setFallback(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);

    const scene = new THREE.Scene();
    const skyTex = createSunriseSkyTexture();
    scene.background = skyTex;
    scene.fog = new THREE.FogExp2('#E9DFC5', 0.026);

    // Mandatory RoomEnvironment reflections for natural PBR realism
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    // Camera framed so right side showcases the farmer + glowing sunrise + crops cleanly
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 120);
    const baseCamX = -0.3;
    const baseCamY = 2.65;
    const baseCamZ = 9.8;
    camera.position.set(baseCamX, baseCamY, baseCamZ);
    camera.lookAt(1.8, 1.05, -2.5);

    // Balanced Sunrise 3-Point Lighting Rig
    const hemi = new THREE.HemisphereLight('#DCEED8', '#4F3C26', 0.92);
    scene.add(hemi);

    const sunLight = new THREE.DirectionalLight('#FFE0A8', 2.25);
    sunLight.position.set(11, 9, -12);
    sunLight.castShadow = !isSoftwareGl;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.left = -14;
    sunLight.shadow.camera.right = 14;
    sunLight.shadow.camera.top = 12;
    sunLight.shadow.camera.bottom = -12;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 42;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;
    scene.add(sunLight);

    const fillLight = new THREE.DirectionalLight('#DCEED8', 0.65);
    fillLight.position.set(-10, 5, 10);
    scene.add(fillLight);

    // Procedural Textures & PBR Materials
    const grassTex = createSoilGrassTexture(renderer.capabilities.getMaxAnisotropy());
    const terrainMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.9,
      metalness: 0.02,
    });
    const soilBedMat = new THREE.MeshStandardMaterial({
      color: '#5B442E',
      roughness: 0.96,
      metalness: 0.0,
    });
    const matLib = {
      skin: new THREE.MeshStandardMaterial({ color: '#B67A4B', roughness: 0.68 }),
      kurta: new THREE.MeshStandardMaterial({ color: '#F4E9D2', roughness: 0.85 }),
      vest: new THREE.MeshStandardMaterial({ color: '#174D32', roughness: 0.8 }),
      trousers: new THREE.MeshStandardMaterial({ color: '#394D3E', roughness: 0.88 }),
      boots: new THREE.MeshStandardMaterial({ color: '#4A3321', roughness: 0.62 }),
      hat: new THREE.MeshStandardMaterial({ color: '#DFBD78', roughness: 0.88 }),
      hatBand: new THREE.MeshStandardMaterial({ color: '#D99A35', roughness: 0.52 }),
      basket: new THREE.MeshStandardMaterial({ color: '#9D713F', roughness: 0.86 }),
      tomato: new THREE.MeshStandardMaterial({ color: '#D1452B', roughness: 0.34, metalness: 0.02 }),
      mango: new THREE.MeshStandardMaterial({ color: '#E0A134', roughness: 0.38, metalness: 0.02 }),
      carrot: new THREE.MeshStandardMaterial({ color: '#DC6F24', roughness: 0.62 }),
      leaf: new THREE.MeshStandardMaterial({ color: '#78A85A', roughness: 0.56, side: THREE.DoubleSide }),
      leafDark: new THREE.MeshStandardMaterial({ color: '#2E6A42', roughness: 0.6 }),
      trunk: new THREE.MeshStandardMaterial({ color: '#5D4029', roughness: 0.92 }),
      canopyA: new THREE.MeshStandardMaterial({ color: '#2F6F42', roughness: 0.82 }),
      canopyB: new THREE.MeshStandardMaterial({ color: '#5A9447', roughness: 0.78 }),
      sunOrb: new THREE.MeshBasicMaterial({ color: '#FFF0C2', fog: false }),
    };

    // Glowing Sunrise Orb on distant horizon
    const sunOrbGeo = new THREE.SphereGeometry(2.6, 24, 20);
    const sunOrb = new THREE.Mesh(sunOrbGeo, matLib.sunOrb);
    sunOrb.position.set(8.5, 6.2, -32);
    scene.add(sunOrb);

    // Sculpted Rolling Farm Terrain (extends well beyond frustum into fog)
    const terrainGeo = new THREE.PlaneGeometry(78, 56, 52, 42);
    terrainGeo.rotateX(-Math.PI / 2);
    const pos = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      pos.setY(i, groundHeightAt(x, z));
    }
    terrainGeo.computeVertexNormals();
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.receiveShadow = true;
    scene.add(terrain);

    // Raised natural farming soil beds along the right foreground
    const bedGeo = new THREE.CylinderGeometry(0.42, 0.55, 11.5, 10);
    bedGeo.rotateX(Math.PI / 2);
    for (let r = 0; r < 5; r++) {
      const bx = 0.6 + r * 1.45;
      const bed = new THREE.Mesh(bedGeo, soilBedMat);
      const by = groundHeightAt(bx, 1.5);
      bed.position.set(bx, by - 0.1, 1.5);
      bed.scale.set(1, 0.45, 1);
      bed.receiveShadow = true;
      scene.add(bed);
    }

    // Instanced swaying crop stalks across the field
    const stalkGeo = new THREE.ConeGeometry(0.055, 0.82, 5);
    stalkGeo.translate(0, 0.41, 0);
    const stalkMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.72,
    });
    const cropRows = 11;
    const cropsPerRow = 22;
    const cropCount = cropRows * cropsPerRow;
    const cropMesh = new THREE.InstancedMesh(stalkGeo, stalkMat, cropCount);
    cropMesh.frustumCulled = false;

    const cropData: Array<{ x: number; y: number; z: number; scale: number; phase: number }> = [];
    let ci = 0;
    for (let row = 0; row < cropRows; row++) {
      for (let col = 0; col < cropsPerRow; col++) {
        const x = -7.5 + col * 0.92 + Math.sin(row * 1.9 + col) * 0.18;
        const z = -9.5 + row * 1.45 + Math.cos(col * 1.3) * 0.14;
        const y = groundHeightAt(x, z);
        const scale = 0.78 + ((row * 7 + col * 13) % 10) * 0.045;
        const phase = row * 0.65 + col * 0.42;
        cropData.push({ x, y, z, scale, phase });

        _dummy.position.set(x, y - 0.04, z);
        _dummy.scale.set(scale, scale, scale);
        _dummy.rotation.set(0, phase, 0);
        _dummy.updateMatrix();
        cropMesh.setMatrixAt(ci, _dummy.matrix);

        // Natural shade variation from deep forest to sunny leaf green
        const tint = ((row * 5 + col * 11) % 3);
        if (tint === 0) _color.set('#3A7844');
        else if (tint === 1) _color.set('#78A85A');
        else _color.set('#96BC6A');
        cropMesh.setColorAt(ci, _color);
        ci++;
      }
    }
    cropMesh.instanceMatrix.needsUpdate = true;
    if (cropMesh.instanceColor) cropMesh.instanceColor.needsUpdate = true;
    cropMesh.computeBoundingSphere();
    scene.add(cropMesh);

    // Background Natural Trees framing the horizon perimeter
    const treePlacements = [
      { x: 11.2, z: -8.2, s: 1.25 },
      { x: 14.5, z: -13.0, s: 1.55 },
      { x: -10.8, z: -11.5, s: 1.35 },
      { x: -4.2, z: -15.5, s: 1.4 },
      { x: 4.5, z: -17.5, s: 1.2 },
    ];
    for (const tp of treePlacements) {
      const t = buildTreeGroup(matLib.trunk, matLib.canopyA, matLib.canopyB);
      t.position.set(tp.x, groundHeightAt(tp.x, tp.z) - 0.1, tp.z);
      t.scale.setScalar(tp.s);
      t.rotation.y = tp.x * 0.7;
      scene.add(t);
    }

    // Farmer Character standing in the green agricultural field (right-of-center focal anchor)
    const farmer = buildFarmerCharacter(matLib);
    const fx = 3.15;
    const fz = 1.6;
    farmer.group.position.set(fx, groundHeightAt(fx, fz), fz);
    farmer.group.rotation.y = -0.52;
    farmer.group.scale.setScalar(1.12);
    scene.add(farmer.group);

    // Soft contact shadow disc directly beneath the farmer
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.95, 24),
      new THREE.MeshBasicMaterial({ color: '#173623', transparent: true, opacity: 0.28, depthWrite: false })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(fx, groundHeightAt(fx, fz) + 0.03, fz);
    scene.add(shadowDisc);

    // Floating Organic Vegetables, Fruits & Leaves
    const floaters: Array<{ obj: THREE.Group; baseY: number; phase: number; speed: number; rotSpeed: number }> = [];
    const floaterConfigs = [
      { obj: buildFloatingTomato(matLib.tomato, matLib.leafDark), x: 5.5, y: 2.35, z: 2.5, s: 0.76, phase: 0.2, speed: 1.15, rotSpeed: 0.45 },
      { obj: buildFloatingMango(matLib.mango, matLib.trunk, matLib.leaf), x: 1.0, y: 2.8, z: 1.2, s: 0.78, phase: 1.4, speed: 1.05, rotSpeed: -0.38 },
      { obj: buildFloatingCarrot(matLib.carrot, matLib.leaf), x: 6.2, y: 1.45, z: -0.6, s: 0.85, phase: 2.6, speed: 1.25, rotSpeed: 0.5 },
      { obj: buildFloatingLeaf(matLib.leaf), x: -0.2, y: 3.1, z: 3.0, s: 0.52, phase: 0.9, speed: 0.95, rotSpeed: 0.55 },
      { obj: buildFloatingLeaf(matLib.leafDark), x: 4.5, y: 3.25, z: 0.4, s: 0.44, phase: 3.1, speed: 1.1, rotSpeed: -0.52 },
    ];
    for (const fc of floaterConfigs) {
      fc.obj.position.set(fc.x, fc.y, fc.z);
      fc.obj.scale.setScalar(fc.s);
      scene.add(fc.obj);
      floaters.push({ obj: fc.obj, baseY: fc.y, phase: fc.phase, speed: fc.speed, rotSpeed: fc.rotSpeed });
    }

    // Golden sunrise drifting pollen / dust motes
    const particleCount = 64;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      pPositions[i * 3] = (Math.random() - 0.35) * 20;
      pPositions[i * 3 + 1] = Math.random() * 5.2 + 0.2;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 14;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: '#F7E09E',
      size: 0.11,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer parallax state (damped smoothly)
    let pointerX = 0;
    let pointerY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    const onPointerLeave = () => {
      pointerX = 0;
      pointerY = 0;
    };
    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 1280;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let frameId = 0;
    let disposed = false;
    const timer = new THREE.Timer();
    timer.connect(document);

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      timer.update();
      const delta = Math.min(timer.getDelta(), 0.05);
      const t = timer.getElapsed();

      // Smooth damped camera parallax
      camera.position.x = THREE.MathUtils.damp(camera.position.x, baseCamX + pointerX * 0.65, 3.2, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, baseCamY - pointerY * 0.25, 3.2, delta);
      camera.lookAt(1.8, 1.08, -2.5);

      // Gentle breeze across instanced crop stalks
      for (let i = 0; i < cropCount; i++) {
        const d = cropData[i];
        const swayZ = Math.sin(t * 1.45 + d.phase) * 0.12;
        const swayX = Math.cos(t * 1.15 + d.phase * 0.7) * 0.05;
        _dummy.position.set(d.x, d.y - 0.04, d.z);
        _dummy.scale.set(d.scale, d.scale, d.scale);
        _dummy.rotation.set(swayX, d.phase * 0.4, swayZ);
        _dummy.updateMatrix();
        cropMesh.setMatrixAt(i, _dummy.matrix);
      }
      cropMesh.instanceMatrix.needsUpdate = true;

      // Farmer subtle breathing & gentle head nod
      farmer.headGroup.rotation.x = Math.sin(t * 1.3) * 0.055;
      farmer.headGroup.rotation.y = Math.sin(t * 0.7) * 0.11;
      farmer.basketGroup.position.y = 1.24 + Math.sin(t * 1.9) * 0.018;

      // Floating organic vegetables & leaves
      for (let i = 0; i < floaters.length; i++) {
        const f = floaters[i];
        f.obj.position.y = f.baseY + Math.sin(t * f.speed + f.phase) * 0.22;
        f.obj.rotation.y += f.rotSpeed * delta;
        f.obj.rotation.z = Math.sin(t * 0.8 + f.phase) * 0.14;
      }

      // Drifting sunrise pollen motes
      particles.position.x = Math.sin(t * 0.25) * 0.9;
      particles.position.y = Math.sin(t * 0.45) * 0.22;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      timer.dispose();

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh || obj instanceof THREE.Points) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
      skyTex.dispose();
      grassTex.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallback) {
    return (
      <SafeImage
        src={AGRIMART_IMAGES.heroHarvest}
        alt="Fresh Indian agricultural harvest overlooking lush green farmland at sunrise"
        className="w-full h-full object-cover object-center"
      />
    );
  }

  return <div ref={mountRef} className="w-full h-full" aria-hidden="true" />;
}
