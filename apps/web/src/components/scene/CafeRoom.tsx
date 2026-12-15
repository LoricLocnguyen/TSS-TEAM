import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BOOK_COLORS, PALETTE } from '../../config/officeTheme';
import {
  CAFE,
  CAFE_ARMCHAIR,
  CAFE_BOOKSHELF,
  CAFE_COFFEE_TABLE,
  CAFE_COUNTER,
  CAFE_DIVIDER_X,
  CAFE_JUKEBOX,
  CAFE_PHOTO_BOOTH,
  CAFE_RUG,
  CAFE_SEATS,
  CAFE_SOFA,
  CAFE_TABLES,
} from '../../config/officeLayout';

/** Biển tên "PHÒNG CAFE" treo trong ô cửa nối văn phòng với cafe. */
function createCafeSignTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 128;
  const cx = cv.getContext('2d')!;
  cx.fillStyle = PALETTE.navyPanel;
  cx.fillRect(0, 0, 512, 128);
  cx.fillStyle = PALETTE.coral;
  cx.fillRect(0, 0, 22, 128);
  cx.fillStyle = PALETTE.ivoryText;
  cx.font = 'bold 44px Arial, sans-serif';
  cx.textAlign = 'center';
  cx.textBaseline = 'middle';
  cx.fillText('PHÒNG CAFE', 267, 66);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Bảng menu trên tường: kem + các dòng chữ gỗ, viền teal mảnh. */
function createMenuBoardTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const cx = cv.getContext('2d')!;
  cx.fillStyle = PALETTE.ivoryText;
  cx.fillRect(0, 0, 512, 256);
  cx.strokeStyle = PALETTE.tealBase;
  cx.lineWidth = 8;
  cx.strokeRect(8, 8, 496, 240);
  cx.fillStyle = PALETTE.slate;
  cx.font = 'bold 34px Arial, sans-serif';
  cx.textAlign = 'left';
  cx.textBaseline = 'middle';
  cx.fillText('MENU', 32, 52);
  const lines = [
    PALETTE.deskWoodDark,
    PALETTE.deskWood,
    PALETTE.plantGreen,
    PALETTE.coral,
    PALETTE.warmYellow,
  ];
  lines.forEach((color, i) => {
    const y = 104 + i * 30;
    cx.fillStyle = color;
    cx.fillRect(32, y - 6, 210 - (i % 3) * 26, 12);
    cx.fillRect(330, y - 6, 54, 12);
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Tranh tường nhỏ treo trên vách ngăn. */
function createPaintingTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 192;
  const cx = cv.getContext('2d')!;
  cx.fillStyle = PALETTE.ivoryShade;
  cx.fillRect(0, 0, 256, 192);
  cx.fillStyle = PALETTE.rugE;
  cx.fillRect(0, 110, 256, 82);
  cx.fillStyle = PALETTE.plantGreen;
  cx.beginPath();
  cx.arc(66, 110, 40, Math.PI, 0);
  cx.fill();
  cx.fillStyle = PALETTE.coral;
  cx.beginPath();
  cx.arc(150, 116, 34, Math.PI, 0);
  cx.fill();
  cx.fillStyle = PALETTE.warmYellow;
  cx.beginPath();
  cx.arc(214, 60, 22, 0, Math.PI * 2);
  cx.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Hơi nước nhẹ: 3 vòng tròn mờ bay lên rồi mờ dần. Rẻ, tắt khi reduced-motion. */
function SteamWisp({ x, y, z, delay = 0 }: { x: number; y: number; z: number; delay?: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    if (prefersReducedMotion()) {
      g.visible = false;
      return;
    }
    g.visible = true;
    const t = ((clock.getElapsedTime() * 0.35 + delay) % 1);
    g.position.set(x + Math.sin(t * 6) * 0.05, y + t * 0.55, z);
    const s = 0.6 + t * 0.9;
    g.scale.setScalar(s);
    g.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mat = (obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
        mat.opacity = 0.16 * (1 - t);
      }
    });
  });
  return (
    <group ref={ref} position={[x, y, z]}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[(i - 1) * 0.09, i * 0.06, (i % 2) * 0.05]}>
          <sphereGeometry args={[0.09, 6, 6]} />
          <meshBasicMaterial color="#FFFFFF" transparent opacity={0.12} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

function createPhotoBoothSignTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 640;
  cv.height = 160;
  const cx = cv.getContext('2d')!;
  cx.fillStyle = PALETTE.navyPanel;
  cx.fillRect(0, 0, 640, 160);
  cx.strokeStyle = PALETTE.aqua;
  cx.lineWidth = 6;
  cx.strokeRect(8, 8, 624, 144);
  cx.fillStyle = PALETTE.ivoryText;
  cx.font = 'bold 40px Arial, sans-serif';
  cx.textAlign = 'center';
  cx.textBaseline = 'middle';
  cx.fillText('CLB AI Agent Office', 320, 66);
  cx.fillStyle = PALETTE.aqua;
  cx.font = 'bold 24px Arial, sans-serif';
  cx.fillText('PHOTO BOOTH', 320, 116);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function CafeJukebox() {
  const glowRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!glowRef.current) return;
    const mat = glowRef.current.material as THREE.MeshLambertMaterial;
    mat.emissiveIntensity = prefersReducedMotion() ? 0.35 : 0.35 + Math.sin(clock.getElapsedTime() * 1.6) * 0.1;
  });
  return (
    <group position={[CAFE_JUKEBOX.x, 0, CAFE_JUKEBOX.z]}>
      <mesh position={[0, 0.85, 0]}>
        <boxGeometry args={[1.25, 1.7, 0.85]} />
        <meshLambertMaterial color={PALETTE.coral} />
      </mesh>
      <mesh ref={glowRef} position={[0, 1.25, 0.46]}>
        <boxGeometry args={[0.95, 0.62, 0.06]} />
        <meshLambertMaterial color={PALETTE.warmYellow} emissive={PALETTE.warmYellow} emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, 0.55, 0.46]}>
        <cylinderGeometry args={[0.3, 0.3, 0.06, 16]} />
        <meshLambertMaterial color={PALETTE.navyPanelDeep} />
      </mesh>
      {[-0.45, 0.45].map((x) => (
        <mesh key={x} position={[x, 0.32, 0.46]}>
          <cylinderGeometry args={[0.2, 0.2, 0.06, 12]} />
          <meshLambertMaterial color={PALETTE.slateDeep} />
        </mesh>
      ))}
    </group>
  );
}

function CafePhotoBooth() {
  const signTexture = useMemo(() => createPhotoBoothSignTexture(), []);
  useEffect(() => () => signTexture.dispose(), [signTexture]);
  return (
    <group position={[CAFE_PHOTO_BOOTH.x, 0, CAFE_PHOTO_BOOTH.z]}>
      <mesh position={[0, 0.03, 0]}>
        <boxGeometry args={[CAFE_PHOTO_BOOTH.width, 0.06, CAFE_PHOTO_BOOTH.depth]} />
        <meshLambertMaterial color={PALETTE.rugB} />
      </mesh>
      {[-1.4, 1.4].map((x) => (
        <mesh key={x} position={[x, 1.25, -1.25]}>
          <boxGeometry args={[0.16, 2.5, 0.16]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
      ))}
      <mesh position={[0, 2.62, -1.25]}>
        <boxGeometry args={[3.2, 0.14, 0.14]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>
      <mesh position={[0, 2.18, -1.22]}>
        <planeGeometry args={[2.9, 0.72]} />
        <meshBasicMaterial map={signTexture} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 1.35, -1.28]}>
        <boxGeometry args={[3.0, 1.9, 0.08]} />
        <meshLambertMaterial color={PALETTE.ivoryShade} />
      </mesh>
    </group>
  );
}

function PendantLamp({ x, z, dayMode }: { x: number; z: number; dayMode: boolean }) {
  const swayRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!swayRef.current) return;
    swayRef.current.rotation.z = prefersReducedMotion()
      ? 0
      : Math.sin(clock.getElapsedTime() * 0.7 + x) * 0.02;
  });
  return (
    <group ref={swayRef} position={[x, 0, z]}>
      {/* dây treo */}
      <mesh position={[0, 3.85, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 1.1, 6]} />
        <meshLambertMaterial color={PALETTE.slateDeep} />
      </mesh>
      {/* chụp đèn */}
      <mesh position={[0, 3.2, 0]}>
        <cylinderGeometry args={[0.16, 0.42, 0.38, 12, 1, true]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} side={THREE.DoubleSide} />
      </mesh>
      {/* bóng đèn: emissive tĩnh, không phải đèn động */}
      <mesh position={[0, 3.02, 0]}>
        <sphereGeometry args={[0.16, 10, 10]} />
        <meshLambertMaterial
          color={PALETTE.ivoryText}
          emissive={PALETTE.warmYellow}
          emissiveIntensity={dayMode ? 0.35 : 0.6}
        />
      </mesh>
    </group>
  );
}

function CafePlant({ x, z }: { x: number; z: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.rotation.z = prefersReducedMotion() ? 0 : Math.sin(clock.getElapsedTime() * 0.9 + x) * 0.018;
  });
  return (
    <group ref={ref} position={[x, 0, z]}>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[0.34, 0.46, 0.6, 8]} />
        <meshLambertMaterial color={PALETTE.clayPot} />
      </mesh>
      <mesh position={[0, 1.1, 0]}>
        <boxGeometry args={[0.24, 0.9, 0.24]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>
      <mesh position={[0, 1.95, 0]}>
        <sphereGeometry args={[0.78, 8, 8]} />
        <meshLambertMaterial color={PALETTE.plantGreen} />
      </mesh>
    </group>
  );
}

function CafeTable({ x, z, dayMode }: { x: number; z: number; dayMode: boolean }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.98, 0]}>
        <cylinderGeometry args={[0.78, 0.78, 0.12, 16]} />
        <meshLambertMaterial color={PALETTE.deskWood} />
      </mesh>
      <mesh position={[0, 0.48, 0]}>
        <cylinderGeometry args={[0.1, 0.12, 0.9, 10]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>
      <mesh position={[0, 0.06, 0]}>
        <cylinderGeometry args={[0.36, 0.4, 0.1, 12]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[0.28, 1.06, 0.18]}>
        <cylinderGeometry args={[0.11, 0.09, 0.16, 10]} />
        <meshLambertMaterial color={PALETTE.ivoryText} />
      </mesh>
      <mesh position={[-0.24, 1.05, -0.2]}>
        <cylinderGeometry args={[0.12, 0.1, 0.05, 10]} />
        <meshLambertMaterial color={PALETTE.coral} />
      </mesh>
      <mesh position={[-0.55, 1.05, 0.35]} rotation={[0, 0.4, 0]}>
        <boxGeometry args={[0.34, 0.04, 0.26]} />
        <meshLambertMaterial color={PALETTE.seaBlue} />
      </mesh>
      <mesh position={[0, 1.16, 0]}>
        <cylinderGeometry args={[0.1, 0.12, 0.05, 10]} />
        <meshLambertMaterial color={PALETTE.metalSoft} />
      </mesh>
      <mesh position={[0, 1.34, 0]}>
        <sphereGeometry args={[0.13, 10, 10]} />
        <meshLambertMaterial
          color={PALETTE.ivoryText}
          emissive={PALETTE.warmYellow}
          emissiveIntensity={dayMode ? 0.18 : 0.32}
        />
      </mesh>
    </group>
  );
}

function CafeChair({
  x,
  z,
  rotationY,
}: {
  x: number;
  z: number;
  rotationY: number;
}) {
  return (
    <group position={[x, 0, z]} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 0.5, 0]}>
        <boxGeometry args={[0.62, 0.1, 0.62]} />
        <meshLambertMaterial color={PALETTE.chairFabric} />
      </mesh>
      <mesh position={[0, 0.28, 0]}>
        <boxGeometry args={[0.2, 0.44, 0.2]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[0, 0.8, -0.3]}>
        <boxGeometry args={[0.62, 0.62, 0.09]} />
        <meshLambertMaterial color={PALETTE.chairFabricDark} />
      </mesh>
    </group>
  );
}

export function CafeRoom({ dayMode }: { dayMode: boolean }) {
  const signTexture = useMemo(() => createCafeSignTexture(), []);
  const menuTexture = useMemo(() => createMenuBoardTexture(), []);
  const paintingTexture = useMemo(() => createPaintingTexture(), []);

  useEffect(
    () => () => {
      signTexture.dispose();
      menuTexture.dispose();
      paintingTexture.dispose();
    },
    [signTexture, menuTexture, paintingTexture],
  );

  const wallHeight = 5.2;
  const dividerHeight = 3.6;
  const railHeight = 0.95;

  return (
    <group>
      {/* Tường phía bắc nối tiếp tường văn phòng cũ */}
      <mesh position={[26.85, wallHeight / 2 + 0.1, -13.4]}>
        <boxGeometry args={[15.7, wallHeight, 0.4]} />
        <meshLambertMaterial color={PALETTE.wallCream} />
      </mesh>

      {/* Vách ngăn văn phòng / cafe, chừa ô cửa rộng 6m (z -2.5 .. 3.5) */}
      <mesh position={[CAFE_DIVIDER_X, dividerHeight / 2, -7.95]}>
        <boxGeometry args={[0.3, dividerHeight, 10.9]} />
        <meshLambertMaterial color={PALETTE.wallCreamShade} />
      </mesh>
      <mesh position={[CAFE_DIVIDER_X, dividerHeight / 2, 8.45]}>
        <boxGeometry args={[0.3, dividerHeight, 9.9]} />
        <meshLambertMaterial color={PALETTE.wallCreamShade} />
      </mesh>
      {/* Dầm trên ô cửa */}
      <mesh position={[CAFE_DIVIDER_X, 3.9, 0.5]}>
        <boxGeometry args={[0.3, 0.6, 6]} />
        <meshLambertMaterial color={PALETTE.wallCreamShade} />
      </mesh>
      {/* Khung ô cửa */}
      <mesh position={[CAFE_DIVIDER_X, 1.65, -2.5]}>
        <boxGeometry args={[0.34, 3.3, 0.16]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>
      <mesh position={[CAFE_DIVIDER_X, 1.65, 3.5]}>
        <boxGeometry args={[0.34, 3.3, 0.16]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>

      {/* Biển tên PHÒNG CAFE: một tấm quay về phía văn phòng, một tấm quay ra lối đi chung */}
      <mesh position={[CAFE_DIVIDER_X - 0.18, 3.0, 0.5]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[2.6, 0.65]} />
        <meshBasicMaterial map={signTexture} side={THREE.DoubleSide} />
      </mesh>
      <group position={[CAFE_DIVIDER_X - 0.6, 2.55, 0.5]}>
        {[-1.0, 1.0].map((x) => (
          <mesh key={x} position={[x, 0.45, 0]}>
            <cylinderGeometry args={[0.02, 0.02, 0.9, 6]} />
            <meshLambertMaterial color={PALETTE.slate} />
          </mesh>
        ))}
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[2.7, 0.72, 0.08]} />
          <meshLambertMaterial color={PALETTE.navyPanelDeep} />
        </mesh>
        <mesh position={[0, 0, 0.05]}>
          <planeGeometry args={[2.6, 0.65]} />
          <meshBasicMaterial map={signTexture} />
        </mesh>
        <mesh position={[0, 0, -0.05]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[2.6, 0.65]} />
          <meshBasicMaterial map={signTexture} />
        </mesh>
      </group>

      {/* Lan can thấp phía đông + nam: giữ tầm nhìn isometric, không dựng mái */}
      <mesh position={[34.35, railHeight / 2, 0]}>
        <boxGeometry args={[0.25, railHeight, CAFE.maxZ - CAFE.minZ]} />
        <meshLambertMaterial color={PALETTE.wallCreamShade} />
      </mesh>
      <mesh position={[34.35, railHeight + 0.06, 0]}>
        <boxGeometry args={[0.4, 0.12, CAFE.maxZ - CAFE.minZ]} />
        <meshLambertMaterial color={PALETTE.deskWood} />
      </mesh>
      <mesh position={[27.55, railHeight / 2, 13.35]}>
        <boxGeometry args={[CAFE.maxX - CAFE.minX, railHeight, 0.25]} />
        <meshLambertMaterial color={PALETTE.wallCreamShade} />
      </mesh>
      <mesh position={[27.55, railHeight + 0.06, 13.35]}>
        <boxGeometry args={[CAFE.maxX - CAFE.minX, 0.12, 0.4]} />
        <meshLambertMaterial color={PALETTE.deskWood} />
      </mesh>

      {/* Thảm khu cafe */}
      <mesh position={[24.5, 0.045, -0.5]}>
        <boxGeometry args={[7.4, 0.07, 8.0]} />
        <meshLambertMaterial color={PALETTE.rugE} />
      </mesh>
      <mesh position={[CAFE_RUG.x, 0.045, CAFE_RUG.z]}>
        <boxGeometry args={[CAFE_RUG.width, 0.07, CAFE_RUG.depth]} />
        <meshLambertMaterial color={PALETTE.rugB} />
      </mesh>

      {/* Quầy cafe */}
      <group position={[CAFE_COUNTER.x, 0, CAFE_COUNTER.z]}>
        <mesh position={[0, 0.52, 0]}>
          <boxGeometry args={[CAFE_COUNTER.width, 1.04, CAFE_COUNTER.depth]} />
          <meshLambertMaterial color={PALETTE.deskWood} />
        </mesh>
        <mesh position={[0, 1.09, 0]}>
          <boxGeometry args={[CAFE_COUNTER.width + 0.4, 0.1, CAFE_COUNTER.depth + 0.35]} />
          <meshLambertMaterial color={PALETTE.tealBase} />
        </mesh>
        <mesh position={[0, 0.32, CAFE_COUNTER.depth / 2 + 0.01]}>
          <boxGeometry args={[CAFE_COUNTER.width - 0.3, 0.42, 0.05]} />
          <meshLambertMaterial color={PALETTE.tealBaseDark} />
        </mesh>

        {/* Máy pha cà phê */}
        <group position={[-2.6, 1.14, 0]}>
          <mesh position={[0, 0.34, 0]}>
            <boxGeometry args={[1.0, 0.68, 0.6]} />
            <meshLambertMaterial color={PALETTE.slate} />
          </mesh>
          <mesh position={[0, 0.7, 0.02]}>
            <boxGeometry args={[1.06, 0.1, 0.66]} />
            <meshLambertMaterial color={PALETTE.metalSoft} />
          </mesh>
          {[-0.24, 0.24].map((x) => (
            <mesh key={x} position={[x, 0.16, 0.34]}>
              <cylinderGeometry args={[0.08, 0.08, 0.14, 8]} />
              <meshLambertMaterial color={PALETTE.deskWoodDark} />
            </mesh>
          ))}
          <mesh position={[0, 0.58, 0.32]}>
            <boxGeometry args={[0.5, 0.05, 0.03]} />
            <meshLambertMaterial
              color={PALETTE.aqua}
              emissive={PALETTE.aqua}
              emissiveIntensity={0.25}
            />
          </mesh>
        </group>

        {/* Máy xay + bình giữ nhiệt */}
        <mesh position={[-3.4, 1.35, -0.15]}>
          <cylinderGeometry args={[0.16, 0.2, 0.42, 10]} />
          <meshLambertMaterial color={PALETTE.ivoryShade} />
        </mesh>
        <mesh position={[2.55, 1.32, -0.1]}>
          <cylinderGeometry args={[0.22, 0.22, 0.36, 12]} />
          <meshLambertMaterial color={PALETTE.metalSoft} />
        </mesh>

        {/* Ly xếp trên quầy */}
        {[0.9, 1.15, 1.4].map((x) => (
          <mesh key={x} position={[x, 1.22, 0.15]}>
            <cylinderGeometry args={[0.1, 0.08, 0.16, 10]} />
            <meshLambertMaterial color={PALETTE.ivoryText} />
          </mesh>
        ))}

        {/* Máy tính tiền */}
        <group position={[1.9, 1.14, 0.1]}>
          <mesh position={[0, 0.16, 0]}>
            <boxGeometry args={[0.6, 0.3, 0.42]} />
            <meshLambertMaterial color={PALETTE.slateDeep} />
          </mesh>
          <mesh position={[0, 0.48, -0.16]} rotation={[-0.28, 0, 0]}>
            <boxGeometry args={[0.5, 0.34, 0.05]} />
            <meshLambertMaterial
              color={PALETTE.screenDeep}
              emissive={PALETTE.screenGlow}
              emissiveIntensity={0.14}
            />
          </mesh>
        </group>
      </group>

      {/* Jukebox + photo booth (Phần 6.2) */}
      <CafeJukebox />
      <CafePhotoBooth />

      {/* Máy pha cà phê + hơi nước nhẹ */}
        <SteamWisp x={CAFE_COUNTER.x - 2.6} y={1.95} z={CAFE_COUNTER.z} delay={0} />
        <SteamWisp x={CAFE_COUNTER.x + 1.15} y={1.35} z={CAFE_COUNTER.z + 0.15} delay={0.45} />

      {/* Kệ ly/tách trên tường sau quầy */}
      <group position={[CAFE_COUNTER.x, 0, -13.1]}>{/* kệ ly/tách */}
        {[1.85, 2.6].map((y) => (
          <group key={y}>
            <mesh position={[0, y, 0.05]}>
              <boxGeometry args={[6.2, 0.08, 0.42]} />
              <meshLambertMaterial color={PALETTE.deskWood} />
            </mesh>
            {[-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4].map((x) => (
              <mesh key={x} position={[x, y + 0.16, 0.05]}>
                <cylinderGeometry args={[0.12, 0.09, 0.24, 10]} />
                <meshLambertMaterial
                  color={
                    y > 2 ? PALETTE.ivoryText : x % 2 === 0 ? PALETTE.ivoryShade : PALETTE.clayPot
                  }
                />
              </mesh>
            ))}
          </group>
        ))}
      </group>

      {/* Bảng menu + biển tên PHÒNG CAFE trên tường bắc, nhìn thẳng từ góc Toàn cảnh */}
      <mesh position={[23.9, 3.45, -13.16]}>
        <boxGeometry args={[4.5, 1.75, 0.1]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>
      <mesh position={[23.9, 3.45, -13.09]}>
        <planeGeometry args={[4.2, 1.5]} />
        <meshBasicMaterial map={menuTexture} />
      </mesh>
      <mesh position={[29.3, 3.45, -13.16]}>
        <boxGeometry args={[3.5, 1.0, 0.1]} />
        <meshLambertMaterial color={PALETTE.navyPanelDeep} />
      </mesh>
      <mesh position={[29.3, 3.45, -13.09]}>
        <planeGeometry args={[3.35, 0.82]} />
        <meshBasicMaterial map={signTexture} />
      </mesh>

      {/* Cửa sổ trên tường bắc (kính mờ, không dùng transmission) */}
      <mesh position={[32.85, 3.2, -13.16]}>
        <boxGeometry args={[2.3, 2.0, 0.1]} />
        <meshLambertMaterial
          color={dayMode ? PALETTE.windowDay : PALETTE.windowNight}
          emissive={dayMode ? PALETTE.windowGlowDay : PALETTE.windowGlowNight}
          emissiveIntensity={dayMode ? 0.14 : 0.12}
        />
      </mesh>
      <mesh position={[32.85, 4.28, -13.13]}>
        <boxGeometry args={[2.6, 0.16, 0.14]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[32.85, 2.12, -13.13]}>
        <boxGeometry args={[2.6, 0.16, 0.14]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[32.85, 3.2, -13.12]}>
        <boxGeometry args={[0.14, 2.0, 0.14]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>

      {/* Kệ sách / board game */}
      <group position={[CAFE_BOOKSHELF.x, 0, CAFE_BOOKSHELF.z]}>
        {/* Khung hở: 2 vách bên + lưng + nóc, để thấy sách/bộ board game bên trong */}
        <mesh position={[0, 1.1, -CAFE_BOOKSHELF.depth / 2 + 0.06]}>
          <boxGeometry args={[CAFE_BOOKSHELF.width, 2.2, 0.12]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[-CAFE_BOOKSHELF.width / 2 + 0.06, 1.1, 0]}>
          <boxGeometry args={[0.12, 2.2, CAFE_BOOKSHELF.depth]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[CAFE_BOOKSHELF.width / 2 - 0.06, 1.1, 0]}>
          <boxGeometry args={[0.12, 2.2, CAFE_BOOKSHELF.depth]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[0, 2.17, 0]}>
          <boxGeometry args={[CAFE_BOOKSHELF.width, 0.12, CAFE_BOOKSHELF.depth]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        {[0.45, 1.15, 1.85].map((y, row) => (
          <group key={y}>
            <mesh position={[0, y, 0.06]}>
              <boxGeometry args={[CAFE_BOOKSHELF.width - 0.2, 0.07, CAFE_BOOKSHELF.depth - 0.36]} />
              <meshLambertMaterial color={PALETTE.deskWood} />
            </mesh>
            {[0, 1, 2, 3, 4].map((i) => (
              <mesh key={i} position={[-1.15 + i * 0.3, y + 0.28, 0.02]}>
                <boxGeometry args={[0.22, 0.5, 0.42]} />
                <meshLambertMaterial color={BOOK_COLORS[(row + i) % BOOK_COLORS.length]} />
              </mesh>
            ))}
            <mesh position={[0.95, y + 0.16, 0.02]}>
              <boxGeometry args={[0.56, 0.28, 0.44]} />
              <meshLambertMaterial color={row % 2 === 0 ? PALETTE.coral : PALETTE.seaBlue} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Bàn tròn + ghế */}
      {CAFE_TABLES.map((table) => (
        <group key={table.id}>
          <CafeTable x={table.x} z={table.z} dayMode={dayMode} />
          {CAFE_SEATS.filter((seat) => seat.tableId === table.id).map((seat) => (
            <CafeChair key={seat.id} x={seat.x} z={seat.z} rotationY={seat.rotationY} />
          ))}
          <PendantLamp x={table.x} z={table.z} dayMode={dayMode} />
        </group>
      ))}

      {/* Cụm sofa */}
      <group position={[CAFE_SOFA.x, 0, CAFE_SOFA.z]}>
        <mesh position={[0, 0.18, 0]}>
          <boxGeometry args={[3.0, 0.16, 1.2]} />
          <meshLambertMaterial color={PALETTE.seaBlueDark} />
        </mesh>
        <mesh position={[0, 0.47, 0]}>
          <boxGeometry args={[2.9, 0.44, 1.1]} />
          <meshLambertMaterial color={PALETTE.seaBlue} />
        </mesh>
        <mesh position={[0, 0.92, 0.46]}>
          <boxGeometry args={[2.9, 0.8, 0.24]} />
          <meshLambertMaterial color={PALETTE.seaBlue} />
        </mesh>
        <mesh position={[-1.5, 0.55, 0]}>
          <boxGeometry args={[0.2, 0.5, 1.15]} />
          <meshLambertMaterial color={PALETTE.seaBlueDark} />
        </mesh>
        <mesh position={[1.5, 0.55, 0]}>
          <boxGeometry args={[0.2, 0.5, 1.15]} />
          <meshLambertMaterial color={PALETTE.seaBlueDark} />
        </mesh>
        <mesh position={[-1.0, 0.78, 0.2]} rotation={[0, 0.3, 0]}>
          <boxGeometry args={[0.5, 0.34, 0.18]} />
          <meshLambertMaterial color={PALETTE.coral} />
        </mesh>
        <mesh position={[1.0, 0.78, 0.2]} rotation={[0, -0.25, 0]}>
          <boxGeometry args={[0.5, 0.34, 0.18]} />
          <meshLambertMaterial color={PALETTE.warmYellow} />
        </mesh>
      </group>

      {/* Ghế bành */}
      <group position={[CAFE_ARMCHAIR.x, 0, CAFE_ARMCHAIR.z]} rotation={[0, Math.PI * 0.75, 0]}>
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[0.95, 0.45, 0.95]} />
          <meshLambertMaterial color={PALETTE.chairFabric} />
        </mesh>
        <mesh position={[0, 0.9, 0.42]}>
          <boxGeometry args={[0.95, 0.75, 0.2]} />
          <meshLambertMaterial color={PALETTE.chairFabricDark} />
        </mesh>
        <mesh position={[0, 0.16, 0]}>
          <boxGeometry args={[1.0, 0.16, 1.0]} />
          <meshLambertMaterial color={PALETTE.slate} />
        </mesh>
      </group>

      {/* Bàn cà phê nhỏ trong cụm sofa */}
      <group position={[CAFE_COFFEE_TABLE.x, 0, CAFE_COFFEE_TABLE.z]}>
        <mesh position={[0, 0.44, 0]}>
          <boxGeometry args={[1.7, 0.1, 0.85]} />
          <meshLambertMaterial color={PALETTE.deskWood} />
        </mesh>
        <mesh position={[0, 0.22, 0]}>
          <boxGeometry args={[1.3, 0.36, 0.55]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[-0.4, 0.57, 0]}>
          <cylinderGeometry args={[0.1, 0.08, 0.16, 10]} />
          <meshLambertMaterial color={PALETTE.ivoryText} />
        </mesh>
        <mesh position={[0.35, 0.55, 0.1]}>
          <boxGeometry args={[0.4, 0.08, 0.3]} />
          <meshLambertMaterial color={PALETTE.plantGreen} />
        </mesh>
      </group>

      {/* Tranh tường trên vách ngăn, quay về phía cafe */}
      <group position={[CAFE_DIVIDER_X + 0.18, 2.35, 6.6]} rotation={[0, Math.PI / 2, 0]}>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[2.4, 1.8, 0.08]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[0, 0, 0.05]}>
          <planeGeometry args={[2.1, 1.5]} />
          <meshBasicMaterial map={paintingTexture} />
        </mesh>
      </group>

      {/* Cây xanh trong cafe */}
      {([34.0, 1.4] as const).map((pz, i) => (
        <CafePlant key={`p-${pz}`} x={34.0 - i * 0.2} z={pz === 34.0 ? -8.6 : 1.4} />
      ))}
      <CafePlant x={21.6} z={8.8} />
      <CafePlant x={26.6} z={12.6} />

      {/* Đèn treo trên quầy */}
      <PendantLamp x={CAFE_COUNTER.x - 2.4} z={-9.3} dayMode={dayMode} />
      <PendantLamp x={CAFE_COUNTER.x + 2.4} z={-9.3} dayMode={dayMode} />
    </group>
  );
}
