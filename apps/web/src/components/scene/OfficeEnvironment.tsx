import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useOfficeStore } from '../../stores/officeStore';
import { ACCENT_SWATCHES, BOOK_COLORS, PALETTE } from '../../config/officeTheme';
import { BASE, BASE_HEIGHT, BASE_Y, FLOOR } from '../../config/officeLayout';
import { CafeRoom } from './CafeRoom';

function createWoodFloorTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const g = cv.getContext('2d')!;
  g.fillStyle = PALETTE.floorWood;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = PALETTE.floorSeam;
  g.lineWidth = 3;
  for (let i = 0; i <= 256; i += 64) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 256);
    g.stroke();
    g.beginPath();
    g.moveTo(0, i);
    g.lineTo(256, i);
    g.stroke();
  }
  g.fillStyle = PALETTE.floorSheen;
  g.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8.5, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSkylineTexture(dayMode: boolean): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 256;
  const g = cv.getContext('2d')!;
  g.fillStyle = dayMode ? PALETTE.cityDay : PALETTE.cityNight;
  g.fillRect(0, 0, 128, 256);
  for (let y = 10; y < 240; y += 16) {
    for (let x = 8; x < 116; x += 14) {
      if ((x * 7 + y * 13) % 10 < 3) {
        g.fillStyle = (x + y) % 3 === 0 ? PALETTE.glass : PALETTE.warmYellow;
        g.fillRect(x, y, 8, 10);
      }
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSignTexture(text: string, accentColor: string): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 128;
  const cx = cv.getContext('2d')!;
  cx.fillStyle = PALETTE.navyPanel;
  cx.fillRect(0, 0, 512, 128);
  cx.fillStyle = accentColor;
  cx.fillRect(0, 0, 26, 128);
  cx.fillStyle = PALETTE.ivoryText;
  cx.font = 'bold 46px Arial, sans-serif';
  cx.textAlign = 'center';
  cx.textBaseline = 'middle';
  cx.fillText(text, 269, 68);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPipelineScreenTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 288;
  const cx = cv.getContext('2d')!;
  cx.fillStyle = PALETTE.screenDeep;
  cx.fillRect(0, 0, 512, 288);

  // Draw pipeline steps
  const steps = [
    { label: 'CONTENT', color: PALETTE.seaBlue, status: 'active' },
    { label: 'VIDEO', color: PALETTE.aqua, status: 'waiting' },
    { label: 'EDIT', color: PALETTE.plantGreen, status: 'waiting' },
    { label: 'DESIGN', color: PALETTE.coral, status: 'waiting' },
    { label: 'POST', color: PALETTE.warmYellow, status: 'waiting' },
  ];

  const stepWidth = 512 / steps.length;
  steps.forEach((step, i) => {
    const x = i * stepWidth;
    const isActive = step.status === 'active';
    cx.fillStyle = isActive ? step.color : PALETTE.pipelineWaiting;
    cx.fillRect(x + 8, 80, stepWidth - 16, 80);
    cx.fillStyle = PALETTE.ivoryText;
    cx.font = 'bold 18px Arial, sans-serif';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.fillText(step.label, x + stepWidth / 2, 120);

    // Progress bar
    if (isActive) {
      cx.fillStyle = step.color;
      cx.fillRect(x + 16, 180, stepWidth - 32, 8);
    }
  });

  // Header
  cx.fillStyle = PALETTE.aqua;
  cx.font = 'bold 24px Arial, sans-serif';
  cx.textAlign = 'center';
  cx.fillText('DÂY CHUYỀN SẢN XUẤT NỘI DUNG', 256, 40);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface ZoneSignProps {
  position: [number, number, number];
  text: string;
  color: string;
}

function ZoneSign({ position, text, color }: ZoneSignProps) {
  const texture = useMemo(() => createSignTexture(text, color), [text, color]);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <group position={position}>
      <mesh position={[-0.85, 0.75, 0]}>
        <boxGeometry args={[0.09, 1.5, 0.09]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[0.85, 0.75, 0]}>
        <boxGeometry args={[0.09, 1.5, 0.09]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[0, 1.85, 0]}>
        <planeGeometry args={[2.7, 0.68]} />
        <meshBasicMaterial map={texture} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}


// Meeting Room with live pipeline screen
function MeetingRoom({ dayMode }: { dayMode: boolean }) {
  // Performance flag: use fallback materials if FPS is low
  // Enable fallback for better FPS (transmission materials are expensive)
  const useFallbackGlass = true;

  const glassMaterial = useFallbackGlass
    ? {
        color: PALETTE.glass,
        transparent: true,
        opacity: 0.15,
        side: THREE.DoubleSide,
      }
    : {
        color: PALETTE.glass,
        transparent: true,
        opacity: 0.12,
        transmission: 0.95,
        roughness: 0.05,
        clearcoat: 1.0,
        ior: 1.5,
        side: THREE.DoubleSide,
      };

  return (
    <group position={[0, 0, 10.4]}>
      {/* Meeting table - larger */}
      <mesh position={[0, 1.0, 0]}>
        <boxGeometry args={[4.8, 0.16, 2.2]} />
        <meshLambertMaterial color={PALETTE.deskWood} />
      </mesh>
      <mesh position={[-2.2, 0.5, 0]}>
        <boxGeometry args={[0.16, 1.0, 2.0]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>
      <mesh position={[2.2, 0.5, 0]}>
        <boxGeometry args={[0.16, 1.0, 2.0]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>

      {/* 6 chairs around table - register as seating destinations */}
      {[-2.0, 0, 2.0].map((mx) => (
        <group key={`front-${mx}`} position={[mx, 0, -1.6]}>
          <mesh position={[0, 0.55, 0]}>
            <boxGeometry args={[0.85, 0.12, 0.85]} />
            <meshLambertMaterial color={PALETTE.chairFabric} />
          </mesh>
          <mesh position={[0, 0.95, -0.35]}>
            <boxGeometry args={[0.85, 0.8, 0.12]} />
            <meshLambertMaterial color={PALETTE.chairFabricDark} />
          </mesh>
          {/* Seat marker for navigation */}
          <mesh
            position={[0, 0.6, 0]}
            userData={{ isSeat: true, seatId: `meeting-front-${mx}`, seatType: 'meeting' }}
          >
            <sphereGeometry args={[0.1, 4, 4]} />
            <meshBasicMaterial color={PALETTE.aqua} transparent opacity={0.0} />
          </mesh>
        </group>
      ))}
      {[-2.0, 0, 2.0].map((mx) => (
        <group key={`back-${mx}`} position={[mx, 0, 1.6]} rotation={[0, Math.PI, 0]}>
          <mesh position={[0, 0.55, 0]}>
            <boxGeometry args={[0.85, 0.12, 0.85]} />
            <meshLambertMaterial color={PALETTE.chairFabric} />
          </mesh>
          <mesh position={[0, 0.95, -0.35]}>
            <boxGeometry args={[0.85, 0.8, 0.12]} />
            <meshLambertMaterial color={PALETTE.chairFabricDark} />
          </mesh>
          {/* Seat marker for navigation */}
          <mesh
            position={[0, 0.6, 0]}
            userData={{ isSeat: true, seatId: `meeting-back-${mx}`, seatType: 'meeting' }}
          >
            <sphereGeometry args={[0.1, 4, 4]} />
            <meshBasicMaterial color={PALETTE.aqua} transparent opacity={0.0} />
          </mesh>
        </group>
      ))}

      {/* Live pipeline screen on wall */}
      <MeetingRoomScreen />

      {/* Whiteboard */}
      <mesh position={[0, 2.7, -1.5]}>
        <boxGeometry args={[3.5, 2.0, 0.08]} />
        <meshLambertMaterial color={PALETTE.ivoryText} />
      </mesh>
      <mesh position={[0, 3.2, -1.45]}>
        <boxGeometry args={[3.0, 0.08, 0.04]} />
        <meshLambertMaterial color={PALETTE.seaBlue} />
      </mesh>
      <mesh position={[-0.3, 2.8, -1.45]}>
        <boxGeometry args={[2.4, 0.08, 0.04]} />
        <meshLambertMaterial color={PALETTE.plantGreen} />
      </mesh>
      <mesh position={[-0.1, 2.4, -1.45]}>
        <boxGeometry args={[2.8, 0.08, 0.04]} />
        <meshLambertMaterial color={PALETTE.warmYellow} />
      </mesh>

      {/* Glass walls for meeting room - fallback to cheaper material if needed */}
      <mesh position={[-2.6, 1.7, 0]}>
        <boxGeometry args={[0.12, 3.4, 4.8]} />
        <meshLambertMaterial {...glassMaterial} />
      </mesh>
      <mesh position={[2.6, 1.7, 0]}>
        <boxGeometry args={[0.12, 3.4, 4.8]} />
        <meshLambertMaterial {...glassMaterial} />
      </mesh>
      <mesh position={[0, 1.7, -2.6]}>
        <boxGeometry args={[5.0, 3.4, 0.12]} />
        <meshLambertMaterial {...glassMaterial} />
      </mesh>
      <mesh position={[0, 3.48, 0]}>
        <boxGeometry args={[5.2, 0.16, 5.2]} />
        <meshLambertMaterial color={PALETTE.wallCreamShade} transparent opacity={0.32} />
      </mesh>

      {/* Ceiling lights */}
      {[-1.2, 1.2].map((x) => (
        <group key={x} position={[x, 3.4, 0]}>
          <mesh position={[0, -0.15, 0]}>
            <cylinderGeometry args={[0.3, 0.3, 0.15, 16]} />
            <meshLambertMaterial color={PALETTE.slate} />
          </mesh>
          <mesh position={[0, -0.3, 0]}>
            <sphereGeometry args={[0.25, 16, 16]} />
            <meshLambertMaterial
              color={PALETTE.warmYellow}
              emissive={PALETTE.warmYellow}
              emissiveIntensity={dayMode ? 0.2 : 0.45}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

// Lounge Area - Break zone
function LoungeArea({ dayMode }: { dayMode: boolean }) {
  // Performance flag: use fallback materials if FPS is low
  const useFallbackGlass = true;

  const glassMaterial = useFallbackGlass
    ? {
        color: PALETTE.glass,
        transparent: true,
        opacity: 0.1,
        side: THREE.DoubleSide,
      }
    : {
        color: PALETTE.glass,
        transparent: true,
        opacity: 0.1,
        transmission: 0.95,
        roughness: 0.05,
        clearcoat: 1.0,
        ior: 1.5,
        side: THREE.DoubleSide,
      };

  return (
    <group position={[11.4, 0, 8.6]}>
      {/* Rug */}
      <mesh position={[0, 0.04, 0]}>
        <boxGeometry args={[4.5, 0.07, 3.5]} />
        <meshLambertMaterial color={PALETTE.rugD} />
      </mesh>

      {/* Sofa */}
      <mesh position={[-0.8, 0.45, 0]}>
        <boxGeometry args={[2.0, 0.5, 1.0]} />
        <meshLambertMaterial color={PALETTE.seaBlue} />
      </mesh>
      <mesh position={[-0.8, 1.05, 0.4]}>
        <boxGeometry args={[2.0, 0.9, 0.3]} />
        <meshLambertMaterial color={PALETTE.seaBlue} />
      </mesh>
      <mesh position={[-0.8, 0.16, 0]}>
        <boxGeometry args={[2.1, 0.14, 1.1]} />
        <meshLambertMaterial color={PALETTE.seaBlueDark} />
      </mesh>

      {/* Second sofa */}
      <mesh position={[0.8, 0.45, 0]}>
        <boxGeometry args={[2.0, 0.5, 1.0]} />
        <meshLambertMaterial color={PALETTE.seaBlue} />
      </mesh>
      <mesh position={[0.8, 1.05, 0.4]}>
        <boxGeometry args={[2.0, 0.9, 0.3]} />
        <meshLambertMaterial color={PALETTE.seaBlue} />
      </mesh>
      <mesh position={[0.8, 0.16, 0]}>
        <boxGeometry args={[2.1, 0.14, 1.1]} />
        <meshLambertMaterial color={PALETTE.seaBlueDark} />
      </mesh>

      {/* Seat markers for lounge sofas - register as seating destinations */}
      <mesh position={[-0.8, 0.6, 0]} userData={{ isSeat: true, seatId: 'lounge-sofa-left', seatType: 'lounge' }}>
        <sphereGeometry args={[0.1, 4, 4]} />
        <meshBasicMaterial color={PALETTE.warmYellow} transparent opacity={0.0} />
      </mesh>
      <mesh position={[0.8, 0.6, 0]} userData={{ isSeat: true, seatId: 'lounge-sofa-right', seatType: 'lounge' }}>
        <sphereGeometry args={[0.1, 4, 4]} />
        <meshBasicMaterial color={PALETTE.warmYellow} transparent opacity={0.0} />
      </mesh>

      {/* Coffee table */}
      <mesh position={[0, 0.42, -1.3]}>
        <boxGeometry args={[1.6, 0.12, 0.75]} />
        <meshLambertMaterial color={PALETTE.deskWood} />
      </mesh>
      <mesh position={[0, 0.2, -1.3]}>
        <boxGeometry args={[1.2, 0.36, 0.5]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>

      {/* Coffee cups on table */}
      <mesh position={[-0.3, 0.56, -1.3]}>
        <cylinderGeometry args={[0.1, 0.08, 0.18, 10]} />
        <meshLambertMaterial color={PALETTE.ivoryText} />
      </mesh>
      <mesh position={[0.3, 0.56, -1.3]}>
        <cylinderGeometry args={[0.1, 0.08, 0.18, 10]} />
        <meshLambertMaterial color={PALETTE.ivoryText} />
      </mesh>
      <mesh position={[0, 0.56, -1.0]}>
        <cylinderGeometry args={[0.1, 0.08, 0.18, 10]} />
        <meshLambertMaterial color={PALETTE.ivoryText} />
      </mesh>

      {/* Plants around lounge */}
      <mesh position={[-2.2, 0.8, 1.5]}>
        <cylinderGeometry args={[0.4, 0.6, 0.4, 8]} />
        <meshLambertMaterial color={PALETTE.clayPot} />
      </mesh>
      <mesh position={[-2.2, 1.8, 1.5]}>
        <sphereGeometry args={[0.9, 8, 8]} />
        <meshLambertMaterial color={PALETTE.plantGreen} />
      </mesh>
      <mesh position={[2.2, 0.8, 1.5]}>
        <cylinderGeometry args={[0.4, 0.6, 0.4, 8]} />
        <meshLambertMaterial color={PALETTE.clayPot} />
      </mesh>
      <mesh position={[2.2, 1.8, 1.5]}>
        <sphereGeometry args={[0.9, 8, 8]} />
        <meshLambertMaterial color={PALETTE.plantGreen} />
      </mesh>
      <mesh position={[-2.2, 0.8, -1.5]}>
        <cylinderGeometry args={[0.4, 0.6, 0.4, 8]} />
        <meshLambertMaterial color={PALETTE.clayPot} />
      </mesh>
      <mesh position={[-2.2, 1.8, -1.5]}>
        <sphereGeometry args={[0.9, 8, 8]} />
        <meshLambertMaterial color={PALETTE.plantGreen} />
      </mesh>
      <mesh position={[2.2, 0.8, -1.5]}>
        <cylinderGeometry args={[0.4, 0.6, 0.4, 8]} />
        <meshLambertMaterial color={PALETTE.clayPot} />
      </mesh>
      <mesh position={[2.2, 1.8, -1.5]}>
        <sphereGeometry args={[0.9, 8, 8]} />
        <meshLambertMaterial color={PALETTE.plantGreen} />
      </mesh>

      {/* Floor lamp */}
      <group position={[2.0, 0, 1.8]}>
        <mesh position={[0, 1.5, 0]}>
          <cylinderGeometry args={[0.08, 0.12, 3.0, 8]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[0, 1.7, 0]} rotation={[0, 0, -0.3]}>
          <cylinderGeometry args={[0.03, 0.03, 0.8, 8]} />
          <meshLambertMaterial color={PALETTE.metalSoft} />
        </mesh>
        <mesh position={[0.4, 2.0, 0]}>
          <boxGeometry args={[0.5, 0.25, 0.5]} />
          <meshLambertMaterial
            color={PALETTE.ivoryText}
            emissive={PALETTE.warmYellow}
            emissiveIntensity={dayMode ? 0.15 : 0.35}
            transparent
            opacity={0.3}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Side table with magazine */}
      <mesh position={[-1.8, 0.45, -1.3]}>
        <boxGeometry args={[0.6, 0.9, 0.6]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </mesh>
      <mesh position={[-1.8, 1.0, -1.3]}>
        <boxGeometry args={[0.5, 0.05, 0.4]} />
        <meshLambertMaterial color={PALETTE.coral} />
      </mesh>

      {/* Glass partition walls */}
      <mesh position={[2.8, 1.7, 0]}>
        <boxGeometry args={[0.12, 3.4, 4.0]} />
        <meshLambertMaterial {...glassMaterial} />
      </mesh>
      <mesh position={[0, 1.7, -2.3]}>
        <boxGeometry args={[5.5, 3.4, 0.12]} />
        <meshLambertMaterial {...glassMaterial} />
      </mesh>

      {/* Ambient lights in lounge */}
      {[-1.5, 1.5].map((x) => (
        <mesh key={x} position={[x, 3.0, 0]}>
          <sphereGeometry args={[0.2, 12, 12]} />
          <meshLambertMaterial
            color={PALETTE.warmYellow}
            emissive={PALETTE.warmYellow}
            emissiveIntensity={dayMode ? 0.15 : 0.4}
          />
        </mesh>
      ))}
    </group>
  );
}

// Meeting Room Screen displaying pipeline data - reactive to pipeline changes
function MeetingRoomScreen() {
  const pipelines = useOfficeStore((s) => s.pipelines);
  const [texture, setTexture] = useState<THREE.CanvasTexture | null>(null);

  // Update texture when pipelines change
  useEffect(() => {
    const runningPipeline = pipelines.find((p: any) => p.status === 'RUNNING');
    if (runningPipeline) {
      const newTexture = createPipelineScreenTextureFromPipeline(runningPipeline);
      if (texture) texture.dispose();
      setTexture(newTexture);
    } else {
      const newTexture = createPipelineScreenTexture();
      if (texture) texture.dispose();
      setTexture(newTexture);
    }
  }, [pipelines]);

  useEffect(() => () => {
    if (texture) texture.dispose();
  }, [texture]);

  if (!texture) return <group position={[0, 1.5, 11.5]} />;

  return (
    <group position={[0, 1.5, 11.5]}>
      {/* Screen frame */}
      <mesh position={[0, 0, -0.05]}>
        <boxGeometry args={[4.8, 2.8, 0.1]} />
        <meshLambertMaterial color={PALETTE.navyPanelDeep} />
      </mesh>
      {/* Screen content */}
      <mesh position={[0, 0, 0.02]}>
        <planeGeometry args={[4.4, 2.4]} />
        <meshBasicMaterial map={texture} />
      </mesh>
      {/* Emissive glow */}
      <mesh position={[0, 0, 0.03]}>
        <planeGeometry args={[4.4, 2.4]} />
        <meshBasicMaterial color={PALETTE.aqua} transparent opacity={0.07} />
      </mesh>
    </group>
  );
}

function createPipelineScreenTextureFromPipeline(pipeline: any): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512;
  cv.height = 288;
  const cx = cv.getContext('2d')!;
  cx.fillStyle = PALETTE.screenDeep;
  cx.fillRect(0, 0, 512, 288);

  // Draw pipeline steps
  const steps = pipeline.steps || [
    { label: 'CONTENT', color: PALETTE.seaBlue, status: 'waiting' },
    { label: 'VIDEO', color: PALETTE.aqua, status: 'waiting' },
    { label: 'EDIT', color: PALETTE.plantGreen, status: 'waiting' },
    { label: 'DESIGN', color: PALETTE.coral, status: 'waiting' },
    { label: 'POST', color: PALETTE.warmYellow, status: 'waiting' },
  ];

  const stepWidth = 512 / steps.length;
  steps.forEach((step: any, i: number) => {
    const x = i * stepWidth;
    const isActive = step.status === 'RUNNING' || step.status === 'AWAITING_HUMAN';
    const isCompleted = step.status === 'COMPLETED';
    const isRejected = step.status === 'REJECTED';

    if (isCompleted) {
      cx.fillStyle = PALETTE.plantGreen;
    } else if (isRejected) {
      cx.fillStyle = PALETTE.coral;
    } else if (isActive) {
      cx.fillStyle = step.color || PALETTE.aqua;
    } else {
      cx.fillStyle = PALETTE.pipelineWaiting;
    }
    cx.fillRect(x + 8, 80, stepWidth - 16, 80);
    cx.fillStyle = PALETTE.ivoryText;
    cx.font = 'bold 18px Arial, sans-serif';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    cx.fillText(step.label, x + stepWidth / 2, 120);

    // Progress bar
    if (isActive) {
      cx.fillStyle = step.color || PALETTE.aqua;
      cx.fillRect(x + 16, 180, stepWidth - 32, 8);
    } else if (isCompleted) {
      cx.fillStyle = PALETTE.plantGreen;
      cx.fillRect(x + 16, 180, stepWidth - 32, 8);
    } else if (isRejected) {
      cx.fillStyle = PALETTE.coral;
      cx.fillRect(x + 16, 180, stepWidth - 32, 8);
    }
  });

  // Header with pipeline title
  cx.fillStyle = PALETTE.aqua;
  cx.font = 'bold 24px Arial, sans-serif';
  cx.textAlign = 'center';
  cx.fillText(`DÂY CHUYỀN: ${pipeline.title || 'SẢN XUẤT NỘI DUNG'}`, 256, 40);

  // Status indicator
  cx.fillStyle = pipeline.status === 'RUNNING' ? PALETTE.aqua : pipeline.status === 'COMPLETED' ? PALETTE.plantGreen : PALETTE.coral;
  cx.font = 'bold 16px Arial, sans-serif';
  cx.fillText(`Trạng thái: ${pipeline.status}`, 256, 65);

  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Role-specific desk items for each of the 11 roles
function StringLightsInstanced() {
  const bulbsRef = useRef<THREE.InstancedMesh>(null);

  const { lines, wireMat, bulbPositions } = useMemo(() => {
    const segments: Array<{ p1: [number, number, number]; p2: [number, number, number]; sag: number; n: number }> = [
      { p1: [-18, 6, 12.8], p2: [18, 6, 12.8], sag: 1.7, n: 26 },
      { p1: [-18.5, 5.4, -13.2], p2: [18.5, 5.4, -13.2], sag: 1.1, n: 26 },
      { p1: [-18.8, 5.4, -13], p2: [-18.8, 5.4, 12.8], sag: 1.1, n: 18 },
    ];

    const computedLines: THREE.Line[] = [];
    const wireMat = new THREE.LineBasicMaterial({ color: PALETTE.wire });
    const bulbs: THREE.Vector3[] = [];

    for (const seg of segments) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= seg.n; i++) {
        const t = i / seg.n;
        const x = seg.p1[0] + (seg.p2[0] - seg.p1[0]) * t;
        const z = seg.p1[2] + (seg.p2[2] - seg.p1[2]) * t;
        const y = seg.p1[1] + (seg.p2[1] - seg.p1[1]) * t - Math.sin(t * Math.PI) * seg.sag;
        pts.push(new THREE.Vector3(x, y, z));
        if (i > 0 && i < seg.n) {
          bulbs.push(new THREE.Vector3(x, y - 0.12, z));
        }
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      computedLines.push(new THREE.Line(geo, wireMat));
    }

    return { lines: computedLines, wireMat, bulbPositions: bulbs };
  }, []);

  useEffect(() => {
    const mesh = bulbsRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    bulbPositions.forEach((pos, idx) => {
      dummy.position.copy(pos);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [bulbPositions]);

  useEffect(() => () => {
    lines.forEach((l) => l.geometry.dispose());
    wireMat.dispose();
  }, [lines, wireMat]);

  return (
    <group>
      {/* Poles at front corners */}
      <mesh position={[-18, 3, 12.8]}>
        <boxGeometry args={[0.22, 6, 0.22]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[18, 3, 12.8]}>
        <boxGeometry args={[0.22, 6, 0.22]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      {lines.map((lineObj, idx) => (
        <primitive key={idx} object={lineObj} />
      ))}
      <instancedMesh ref={bulbsRef} args={[undefined, undefined, bulbPositions.length]}>
        <sphereGeometry args={[0.11, 8, 8]} />
        <meshBasicMaterial color={PALETTE.warmYellow} />
      </instancedMesh>
    </group>
  );
}

function PlantsInstanced() {
  const potsRef = useRef<THREE.InstancedMesh>(null);
  const trunksRef = useRef<THREE.InstancedMesh>(null);
  const leavesRef = useRef<THREE.InstancedMesh>(null);

  const spots = useMemo(
    () => [
      [-17, -12],
      [17, -12.6],
      [-17.8, 11.5],
      [1.8, -12.4],
      [-13, -12.4],
      [12.6, 12.6],
    ],
    [],
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    spots.forEach(([x, z], i) => {
      if (potsRef.current) {
        dummy.position.set(x, 0.3, z);
        dummy.updateMatrix();
        potsRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (trunksRef.current) {
        dummy.position.set(x, 1.1, z);
        dummy.updateMatrix();
        trunksRef.current.setMatrixAt(i, dummy.matrix);
      }
      if (leavesRef.current) {
        dummy.position.set(x, 2.1, z);
        dummy.updateMatrix();
        leavesRef.current.setMatrixAt(i, dummy.matrix);
      }
    });
    if (potsRef.current) potsRef.current.instanceMatrix.needsUpdate = true;
    if (trunksRef.current) trunksRef.current.instanceMatrix.needsUpdate = true;
    if (leavesRef.current) leavesRef.current.instanceMatrix.needsUpdate = true;
  }, [spots]);

  return (
    <group>
      <instancedMesh ref={potsRef} args={[undefined, undefined, spots.length]}>
        <boxGeometry args={[0.7, 0.6, 0.7]} />
        <meshLambertMaterial color={PALETTE.clayPot} />
      </instancedMesh>
      <instancedMesh ref={trunksRef} args={[undefined, undefined, spots.length]}>
        <boxGeometry args={[0.25, 1.1, 0.25]} />
        <meshLambertMaterial color={PALETTE.deskWoodDark} />
      </instancedMesh>
      <instancedMesh ref={leavesRef} args={[undefined, undefined, spots.length]}>
        <boxGeometry args={[1.5, 1.2, 1.5]} />
        <meshLambertMaterial color={PALETTE.plantGreen} />
      </instancedMesh>
    </group>
  );
}

export function OfficeEnvironment({ dayMode }: { dayMode: boolean }) {

  const floorTex = useMemo(() => createWoodFloorTexture(), []);
  const floorWidth = FLOOR.maxX - FLOOR.minX;
  const floorDepth = FLOOR.maxZ - FLOOR.minZ;
  const floorCenterX = (FLOOR.minX + FLOOR.maxX) / 2;
  const baseWidth = BASE.maxX - BASE.minX;
  const baseDepth = BASE.maxZ - BASE.minZ;
  const baseCenterX = (BASE.minX + BASE.maxX) / 2;
  const skyTex = useMemo(() => createSkylineTexture(dayMode), [dayMode]);
  const holoRef = useRef<THREE.Mesh>(null);

  useEffect(() => () => {
    floorTex.dispose();
  }, [floorTex]);

  useEffect(() => () => {
    skyTex.dispose();
  }, [skyTex]);

  useFrame(({ clock }) => {
    if (holoRef.current) {
      holoRef.current.rotation.y = clock.getElapsedTime() * 0.65;
      holoRef.current.position.y = 2.0 + Math.sin(clock.getElapsedTime() * 1.8) * 0.12;
    }
  });

  const cityBuildings: Array<[number, number, number]> = [
    [-36, -44, 8],
    [-22, -47, 11],
    [-5, -45, 7],
    [12, -48, 12],
    [29, -44, 9],
    [45, -34, 10],
    [-47, -20, 9],
    [47, -10, 8],
    [-49, 4, 10],
    [45, 12, 8],
  ];

  return (
    <group>
      {/* Đế diorama: teal xám dịu, viền aqua chỉ là dải mảnh ở mép ngoài.
          Kích thước lấy từ config/officeLayout để mặt bằng chỉ có một nguồn số. */}
      <mesh position={[baseCenterX, BASE_Y, 0]}>
        <boxGeometry args={[baseWidth, BASE_HEIGHT, baseDepth]} />
        <meshLambertMaterial
          color={PALETTE.tealBase}
          emissive={PALETTE.tealBase}
          emissiveIntensity={0.05}
        />
      </mesh>
      {/* Viền mép: 4 dải mảnh, emissive thấp để không chói */}
      {([
        [baseCenterX, -0.31, BASE.maxZ - 0.1, baseWidth, 0.07, 0.14],
        [baseCenterX, -0.31, BASE.minZ + 0.1, baseWidth, 0.07, 0.14],
        [BASE.maxX - 0.1, -0.31, 0, 0.14, 0.07, baseDepth],
        [BASE.minX + 0.1, -0.31, 0, 0.14, 0.07, baseDepth],
      ] as const).map(([x, y, z, w, h, d], i) => (
        <mesh key={`rim-${i}`} position={[x, y, z]}>
          <boxGeometry args={[w, h, d]} />
          <meshLambertMaterial
            color={PALETTE.aqua}
            emissive={PALETTE.aqua}
            emissiveIntensity={0.02}
          />
        </mesh>
      ))}
      {/* Dải teal đậm dưới mép đế: tách khối với nền, không phát sáng */}
      <mesh position={[baseCenterX, -2.48, 0]}>
        <boxGeometry args={[baseWidth + 0.2, 0.14, baseDepth + 0.2]} />
        <meshLambertMaterial color={PALETTE.tealBaseDark} />
      </mesh>

      {/* Sàn gỗ: mở rộng sang +X cho phòng cafe (cũ 38 x 27, mới 53.5 x 27) */}
      <mesh position={[floorCenterX, -0.15, 0]}>
        <boxGeometry args={[floorWidth, 0.3, floorDepth]} />
        <meshLambertMaterial map={floorTex} />
      </mesh>

      {/* Tường tối giản (sau + trái) */}
      <mesh position={[0, 2.6, -13.4]}>
        <boxGeometry args={[38, 5.2, 0.4]} />
        <meshLambertMaterial color={PALETTE.wallCream} />
      </mesh>
      <mesh position={[-18.8, 2.6, 0]}>
        <boxGeometry args={[0.4, 5.2, 27]} />
        <meshLambertMaterial color={PALETTE.wallCreamShade} />
      </mesh>

      {/* 4 cửa sổ sáng */}
      {[0, 1, 2, 3].map((i) => {
        const wx = -13.5 + i * 9;
        return (
          <group key={i}>
            <mesh position={[wx, 3.1, -13.15]}>
              <boxGeometry args={[6.4, 3.4, 0.1]} />
              <meshLambertMaterial
                color={dayMode ? PALETTE.windowDay : PALETTE.windowNight}
                emissive={dayMode ? PALETTE.windowGlowDay : PALETTE.windowGlowNight}
                emissiveIntensity={dayMode ? 0.14 : 0.12}
              />
            </mesh>
            <mesh position={[wx, 4.9, -13.12]}>
              <boxGeometry args={[6.8, 0.22, 0.14]} />
              <meshLambertMaterial color={PALETTE.slate} />
            </mesh>
            <mesh position={[wx, 1.3, -13.12]}>
              <boxGeometry args={[6.8, 0.22, 0.14]} />
              <meshLambertMaterial color={PALETTE.slate} />
            </mesh>
          </group>
        );
      })}

      {/* Thành phố nền */}
      {cityBuildings.map(([bx, bz, bh], idx) => (
        <mesh key={idx} position={[bx, bh / 2 - 1, bz]}>
          <boxGeometry args={[9, bh, 9]} />
          <meshBasicMaterial map={skyTex} />
        </mesh>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -2.6, 0]}>
        <planeGeometry args={[300, 300]} />
        <meshBasicMaterial color={dayMode ? PALETTE.cityDay : PALETTE.cityNight} />
      </mesh>

      {/* Dây đèn trang trí (InstancedMesh) */}
      <StringLightsInstanced />

      {/* Thảm chia khu vực */}
      <mesh position={[-6.5, 0.04, 4.4]}>
        <boxGeometry args={[12.5, 0.07, 6]} />
        <meshLambertMaterial color={PALETTE.rugA} />
      </mesh>
      <mesh position={[6, 0.04, 6.4]}>
        <boxGeometry args={[11, 0.07, 6.5]} />
        <meshLambertMaterial color={PALETTE.rugB} />
      </mesh>
      <mesh position={[14.9, 0.04, -2.5]}>
        <boxGeometry args={[5, 0.07, 16.5]} />
        <meshLambertMaterial color={PALETTE.rugC} />
      </mesh>
      <mesh position={[-7, 0.04, -9]}>
        <boxGeometry args={[11, 0.07, 7]} />
        <meshLambertMaterial color={PALETTE.rugD} />
      </mesh>
      <mesh position={[7, 0.04, -9.8]}>
        <boxGeometry args={[10, 0.07, 5.6]} />
        <meshLambertMaterial color={PALETTE.rugE} />
      </mesh>
      <mesh position={[0, 0.04, 10.2]}>
        <boxGeometry args={[6.8, 0.07, 4.4]} />
        <meshLambertMaterial color={PALETTE.rugF} />
      </mesh>
      <mesh position={[11.4, 0.04, 10.2]}>
        <boxGeometry args={[5.2, 0.07, 4.4]} />
        <meshLambertMaterial color={PALETTE.rugC} />
      </mesh>

      {/* Studio kính (Video Auto + Editor) */}
      <group>
        <mesh position={[-7, 1.7, -12.35]}>
          <boxGeometry args={[10.6, 3.4, 0.12]} />
          <meshLambertMaterial color={PALETTE.glass} transparent opacity={0.16} />
        </mesh>
        <mesh position={[-12.35, 1.7, -9]}>
          <boxGeometry args={[0.12, 3.4, 6.9]} />
          <meshLambertMaterial color={PALETTE.glass} transparent opacity={0.16} />
        </mesh>
        <mesh position={[-1.65, 1.7, -11.1]}>
          <boxGeometry args={[0.12, 3.4, 2.6]} />
          <meshLambertMaterial color={PALETTE.glass} transparent opacity={0.16} />
        </mesh>
        <mesh position={[-10.3, 1.7, -5.65]}>
          <boxGeometry args={[4.2, 3.4, 0.12]} />
          <meshLambertMaterial color={PALETTE.glass} transparent opacity={0.16} />
        </mesh>
        <mesh position={[-3.2, 1.7, -5.65]}>
          <boxGeometry args={[3.4, 3.4, 0.12]} />
          <meshLambertMaterial color={PALETTE.glass} transparent opacity={0.16} />
        </mesh>
        <mesh position={[-7, 3.48, -9]}>
          <boxGeometry args={[10.9, 0.16, 7.2]} />
          <meshLambertMaterial color={PALETTE.wallCreamShade} transparent opacity={0.32} />
        </mesh>
        {/* Camera tripod + studio softbox */}
        <group position={[-11.2, 0, -6.6]}>
          {[0, 1, 2].map((i) => (
            <mesh
              key={i}
              position={[Math.sin(i * 2.1) * 0.3, 0.8, Math.cos(i * 2.1) * 0.3]}
              rotation={[0, (i * Math.PI * 2) / 3, 0.42]}
            >
              <cylinderGeometry args={[0.045, 0.045, 1.7, 10]} />
              <meshLambertMaterial color={PALETTE.slateDeep} />
            </mesh>
          ))}
          <mesh position={[0, 1.75, 0]}>
            <boxGeometry args={[0.5, 0.34, 0.4]} />
            <meshLambertMaterial color={PALETTE.nearBlack} />
          </mesh>
        </group>
        <group position={[-2.8, 0, -6.6]}>
          <mesh position={[0, 1.15, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 2.3, 10]} />
            <meshLambertMaterial color={PALETTE.slateDeep} />
          </mesh>
          <mesh position={[0, 2.45, 0]} rotation={[-0.4, 0.5, 0]}>
            <boxGeometry args={[0.9, 0.7, 0.1]} />
            <meshLambertMaterial color={PALETTE.ivoryText} emissive={PALETTE.warmYellow} emissiveIntensity={0.45} />
          </mesh>
        </group>
      </group>

      {/* Bảng ý tưởng khu Sáng tạo */}
      <group position={[-6.5, 0, 1.15]}>
        <mesh position={[-2.5, 1.2, 0]}>
          <boxGeometry args={[0.14, 2.4, 0.14]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[2.5, 1.2, 0]}>
          <boxGeometry args={[0.14, 2.4, 0.14]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[0, 2.5, 0]}>
          <boxGeometry args={[5.6, 2.5, 0.1]} />
          <meshLambertMaterial color={PALETTE.ivoryText} />
        </mesh>
        {ACCENT_SWATCHES.map((n, i) => (
          <mesh key={i} position={[-2.2 + (i % 3) * 1.1, 3.1 - Math.floor(i / 3) * 1.0, 0.08]}>
            <boxGeometry args={[0.55, 0.55, 0.03]} />
            <meshLambertMaterial color={n} />
          </mesh>
        ))}
        <mesh position={[1.6, 3.2, 0.08]}>
          <boxGeometry args={[1.6, 0.08, 0.03]} />
          <meshLambertMaterial color={PALETTE.slate} />
        </mesh>
        <mesh position={[1.4, 2.8, 0.08]}>
          <boxGeometry args={[1.2, 0.08, 0.03]} />
          <meshLambertMaterial color={PALETTE.slate} />
        </mesh>
        <mesh position={[1.7, 2.4, 0.08]}>
          <boxGeometry args={[1.8, 0.08, 0.03]} />
          <meshLambertMaterial color={PALETTE.slate} />
        </mesh>
      </group>

      {/* Khu Giám đốc: kệ tài liệu + bảng kế hoạch */}
      <group position={[10.8, 0, 3.6]}>
        <mesh position={[-1.1, 1.7, 0]}>
          <boxGeometry args={[0.12, 3.4, 1.1]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[1.1, 1.7, 0]}>
          <boxGeometry args={[0.12, 3.4, 1.1]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        {[0.5, 1.5, 2.5].map((y) => (
          <group key={y}>
            <mesh position={[0, y, 0]}>
              <boxGeometry args={[2.3, 0.1, 1.1]} />
              <meshLambertMaterial color={PALETTE.deskWood} />
            </mesh>
            {BOOK_COLORS.slice(0, 4).map((c, idx) => (
              <mesh key={idx} position={[-0.75 + idx * 0.5, y + 0.4, 0]}>
                <boxGeometry args={[0.28, 0.7, 0.7]} />
                <meshLambertMaterial color={c} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
      <group position={[6, 0, 3.1]}>
        <mesh position={[-1.9, 1.3, 0]}>
          <boxGeometry args={[0.14, 2.6, 0.14]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[1.9, 1.3, 0]}>
          <boxGeometry args={[0.14, 2.6, 0.14]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[0, 2.7, 0]}>
          <boxGeometry args={[4.2, 2.2, 0.1]} />
          <meshLambertMaterial color={PALETTE.ivoryText} />
        </mesh>
        <mesh position={[0, 3.2, 0.08]}>
          <boxGeometry args={[3.4, 0.09, 0.03]} />
          <meshLambertMaterial color={PALETTE.seaBlue} />
        </mesh>
        <mesh position={[-0.4, 2.8, 0.08]}>
          <boxGeometry args={[2.6, 0.09, 0.03]} />
          <meshLambertMaterial color={PALETTE.plantGreen} />
        </mesh>
        <mesh position={[-0.2, 2.4, 0.08]}>
          <boxGeometry args={[3.0, 0.09, 0.03]} />
          <meshLambertMaterial color={PALETTE.warmYellow} />
        </mesh>
      </group>

      {/* Khu Tài chính & Tech Lead: kệ sách + tủ hồ sơ + máy in */}
      <group position={[7, 0, -12.6]}>
        <mesh position={[-1.6, 1.6, 0]}>
          <boxGeometry args={[0.12, 3.2, 0.9]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        <mesh position={[1.6, 1.6, 0]}>
          <boxGeometry args={[0.12, 3.2, 0.9]} />
          <meshLambertMaterial color={PALETTE.deskWoodDark} />
        </mesh>
        {[0.45, 1.4, 2.35].map((y) => (
          <group key={y}>
            <mesh position={[0, y, 0]}>
              <boxGeometry args={[3.3, 0.1, 0.9]} />
              <meshLambertMaterial color={PALETTE.deskWood} />
            </mesh>
            {BOOK_COLORS.map((c, i) => (
              <mesh key={i} position={[-1.25 + i * 0.5, y + 0.43, 0]}>
                <boxGeometry args={[0.3, 0.75, 0.6]} />
                <meshLambertMaterial color={c} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
      <mesh position={[12.3, 1.3, -12.5]}>
        <boxGeometry args={[1.5, 2.6, 0.8]} />
        <meshLambertMaterial color={PALETTE.metalSoft} />
      </mesh>
      <mesh position={[11.9, 0.45, -6.4]}>
        <boxGeometry args={[0.9, 0.9, 0.7]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[11.9, 1.07, -6.4]}>
        <boxGeometry args={[1.0, 0.35, 0.8]} />
        <meshLambertMaterial color={PALETTE.ivoryShade} />
      </mesh>

      {/* Khu Server & AI Lab bên tường trái (thay cho khu bể cá mẫu) */}
      <group position={[-16.2, 0, -4.5]}>
        {[-3.2, 0, 3.2].map((zOff, i) => (
          <group key={i} position={[0, 0, zOff]}>
            <mesh position={[0, 1.7, 0]}>
              <boxGeometry args={[1.4, 3.4, 1.6]} />
              <meshLambertMaterial color={PALETTE.serverBody} />
            </mesh>
            {[0.8, 1.5, 2.2, 2.9].map((ly) => (
              <mesh key={ly} position={[0.72, ly, 0]}>
                <boxGeometry args={[0.04, 0.14, 1.2]} />
                <meshLambertMaterial
                  color={PALETTE.aqua}
                  emissive={i === 1 ? PALETTE.plantGreen : PALETTE.aqua}
                  emissiveIntensity={0.3}
                />
              </mesh>
            ))}
          </group>
        ))}
        {/* Bệ hologram AI Lab */}
        <mesh position={[2.6, 0.45, 0]}>
          <cylinderGeometry args={[0.9, 1.05, 0.9, 16]} />
          <meshLambertMaterial color={PALETTE.holoBase} />
        </mesh>
                  <mesh ref={holoRef} position={[2.6, 2.0, 0]}>
          <octahedronGeometry args={[0.62, 0]} />
          <meshLambertMaterial color={PALETTE.aqua} emissive={PALETTE.aqua} emissiveIntensity={0.32} wireframe />
        </mesh>
      </group>

      {/* Vách ngăn thấp chia khu */}
      <mesh position={[12.3, 0.53, -9.5]}>
        <boxGeometry args={[0.18, 1.05, 5.5]} />
        <meshLambertMaterial color={PALETTE.partitionWood} />
      </mesh>
      <mesh position={[5.5, 0.53, -5.9]}>
        <boxGeometry args={[9, 1.05, 0.18]} />
        <meshLambertMaterial color={PALETTE.partitionWood} />
      </mesh>
      <mesh position={[0.9, 0.53, 4.5]}>
        <boxGeometry args={[0.18, 1.05, 4.5]} />
        <meshLambertMaterial color={PALETTE.partitionWood} />
      </mesh>

      {/* Phòng họp nâng cấp - khớp /move bàn họp: { x: 0, z: 10.4 } */}
      <MeetingRoom dayMode={dayMode} />

      {/* Khu thư giãn nâng cấp - khớp /move khu nghỉ: { x: 11.4, z: 8.6 } */}
      <LoungeArea dayMode={dayMode} />

      {/* Phòng Cafe (mở rộng sang +X), nối văn phòng qua ô cửa rộng */}
      <CafeRoom dayMode={dayMode} />

      {/* Logo wall CLB - tường logo chính */}
      <group position={[0, 1.8, -13.2]}>
        <mesh position={[0, 0, 0]}>
          <boxGeometry args={[8, 4.5, 0.15]} />
          <meshLambertMaterial color={PALETTE.navyPanel} />
        </mesh>
        <mesh position={[0, 0, 0.1]}>
          <planeGeometry args={[7.5, 4]} />
          <meshBasicMaterial
            color={PALETTE.tealBase}
            transparent
            opacity={0.38}
          />
        </mesh>
        <mesh position={[0, 0.8, 0.12]}>
          <planeGeometry args={[6, 1.2]} />
          <meshBasicMaterial
            color={PALETTE.warmYellow}
            transparent
            opacity={0.7}
          />
        </mesh>
        <mesh position={[0, -0.5, 0.12]}>
          <planeGeometry args={[5, 0.8]} />
          <meshBasicMaterial
            color={PALETTE.ivoryText}
            transparent
            opacity={0.8}
          />
        </mesh>
        <mesh position={[0, -1.5, 0.12]}>
          <planeGeometry args={[4, 0.5]} />
          <meshBasicMaterial
            color={PALETTE.plantGreen}
            transparent
            opacity={0.7}
          />
        </mesh>
      </group>

      {/* Additional decorative plants */}
      <group>
        {([
          [-15, 0.4, 11],
          [-15, 0.4, 9],
          [-15, 0.4, 7],
          [16, 0.4, 11],
          [16, 0.4, 7],
          [16, 0.4, 3],
          [-10, 0.4, -11],
          [-5, 0.4, -11],
          [5, 0.4, -11],
          [10, 0.4, -11],
        ] as const).map((pos, i) => (
          <group key={i} position={[pos[0], pos[1], pos[2]]}>
            <mesh position={[0, 0.3, 0]}>
              <cylinderGeometry args={[0.35, 0.5, 0.35, 8]} />
              <meshLambertMaterial color={PALETTE.clayPot} />
            </mesh>
            <mesh position={[0, 1.2, 0]}>
              <sphereGeometry args={[0.8, 8, 8]} />
              <meshLambertMaterial color={PALETTE.plantGreen} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Real-time Wall clocks */}
      <group>
        {([
          [-15.5, 4.2, -13.1] as const,
          [15.5, 4.2, -13.1] as const,
          [0, 4.35, -13.12] as const,
        ]).map((pos, i) => (
          <RealTimeWallClock key={i} position={[pos[0], pos[1], pos[2]]} isHorizontal={pos[0] === 0} />
        ))}
      </group>

      {/* Cây xanh văn phòng (InstancedMesh) */}
      <PlantsInstanced />

      {/* Biển tên khu vực CLB */}
      <ZoneSign position={[6, 0, 10.9]} text="GIÁM ĐỐC" color={PALETTE.warmYellow} />
      <ZoneSign position={[-6.5, 0, 8.3]} text="SÁNG TẠO" color={PALETTE.coral} />
      <ZoneSign position={[-7, 0, -4.4]} text="STUDIO" color={PALETTE.aqua} />
      <ZoneSign position={[14.9, 0, 7.8]} text="VẬN HÀNH" color={PALETTE.seaBlue} />
      <ZoneSign position={[7.0, 0, -6.1]} text="TECH & TÀI CHÍNH" color={PALETTE.plantGreen} />
      <ZoneSign position={[-15.2, 0, 2.2]} text="AI LAB" color={PALETTE.aqua} />
      <ZoneSign position={[0, 0, 12.6]} text="PHÒNG HỌP" color={PALETTE.seaBlue} />
      <ZoneSign position={[11.4, 0, 12.3]} text="KHU NGHỈ" color={PALETTE.warmYellow} />
    </group>
  );
}

// Real-time wall clock component
function RealTimeWallClock({ position, isHorizontal }: { position: [number, number, number]; isHorizontal: boolean }) {
  const [texture] = useState(() => {
    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    return new THREE.CanvasTexture(cv);
  });

  const hourHandRef = useRef<THREE.Mesh>(null);
  const minuteHandRef = useRef<THREE.Mesh>(null);
  const secondHandRef = useRef<THREE.Mesh>(null);

  useEffect(() => () => texture.dispose(), [texture]);

  const lastDrawnSecondRef = useRef(-1);

  useFrame(() => {
    const now = new Date();
    const seconds = now.getSeconds();
    // Tối ưu: kim giây chỉ cần cập nhật theo từng giây. Trước đây cả ba đồng hồ
    // vẽ lại canvas 256x256 mỗi frame, gây giật rõ trên GTX 1070.
    if (seconds === lastDrawnSecondRef.current) return;
    lastDrawnSecondRef.current = seconds;
    const hours = now.getHours() % 12;
    const minutes = now.getMinutes();

    // Update hour hand
    if (hourHandRef.current) {
      hourHandRef.current.rotation.z = -((hours + minutes / 60) * Math.PI / 6);
    }
    // Update minute hand
    if (minuteHandRef.current) {
      minuteHandRef.current.rotation.z = -(minutes * Math.PI / 30);
    }
    // Update second hand
    if (secondHandRef.current) {
      secondHandRef.current.rotation.z = -(seconds * Math.PI / 30);
    }

    // Update digital time on texture
    const cx = texture.image.getContext('2d')!;
    cx.fillStyle = PALETTE.ivoryText;
    cx.fillRect(0, 0, 256, 256);
    cx.fillStyle = PALETTE.slate;
    cx.font = 'bold 48px Arial, sans-serif';
    cx.textAlign = 'center';
    cx.textBaseline = 'middle';
    const timeStr = `${String(hours === 0 ? 12 : hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    cx.fillText(timeStr, 128, 128);
    texture.needsUpdate = true;
  });

  if (isHorizontal) {
    return (
      <group position={position} rotation={[Math.PI / 2, 0, 0]}>
        <mesh position={[0, 0, 0]}>
          <cylinderGeometry args={[0.55, 0.55, 0.08, 16]} />
          <meshLambertMaterial color={PALETTE.ivoryText} />
        </mesh>
        <mesh position={[0, 0, 0.1]}>
          <circleGeometry args={[0.5, 32]} />
          <meshBasicMaterial map={texture} />
        </mesh>
        <mesh position={[0, 0, 0.12]} ref={hourHandRef}>
          <boxGeometry args={[0.05, 0.25, 0.03]} />
          <meshLambertMaterial color={PALETTE.slate} />
        </mesh>
        <mesh position={[0, 0, 0.12]} ref={minuteHandRef}>
          <boxGeometry args={[0.05, 0.35, 0.03]} />
          <meshLambertMaterial color={PALETTE.slate} />
        </mesh>
        <mesh position={[0, 0, 0.12]} ref={secondHandRef}>
          <boxGeometry args={[0.03, 0.4, 0.03]} />
          <meshLambertMaterial color={PALETTE.coral} />
        </mesh>
      </group>
    );
  }

  return (
    <group position={position}>
      <mesh position={[0, 0, 0]}>
        <cylinderGeometry args={[0.55, 0.55, 0.08, 16]} />
        <meshLambertMaterial color={PALETTE.ivoryText} />
      </mesh>
      <mesh position={[0, 0, 0.1]}>
        <circleGeometry args={[0.5, 32]} />
        <meshBasicMaterial map={texture} />
      </mesh>
      <mesh position={[0, 0, 0.12]} ref={hourHandRef}>
        <boxGeometry args={[0.05, 0.25, 0.03]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[0, 0, 0.12]} ref={minuteHandRef}>
        <boxGeometry args={[0.05, 0.35, 0.03]} />
        <meshLambertMaterial color={PALETTE.slate} />
      </mesh>
      <mesh position={[0, 0, 0.12]} ref={secondHandRef}>
        <boxGeometry args={[0.03, 0.4, 0.03]} />
        <meshLambertMaterial color={PALETTE.coral} />
      </mesh>
    </group>
  );
}
