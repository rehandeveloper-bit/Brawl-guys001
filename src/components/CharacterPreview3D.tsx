import React, { Component, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { RotateCcw, Sparkles } from 'lucide-react';
import { CharacterModel } from '../characters/CharacterModel';
import { getCharacterById } from '../game-state/gameData';
import type { CharacterAnimState } from '../game-state/types';

interface CharacterPreview3DProps {
  characterId?: string;
  skinId: string;
  hatId: string;
  costumeId: string;
  faceId: string;
  celebrationId: string;
  victoryPoseId: string;
  animState?: CharacterAnimState;
  heightClassName?: string;
  transparentBg?: boolean;
  pedestalAccentColor?: string;
  rotateHint?: boolean;
}

interface PreviewBoundaryProps {
  fallbackTitle: string;
  accentColor: string;
  onRetry: () => void;
  children: React.ReactNode;
}

interface PreviewBoundaryState {
  hasError: boolean;
}

class PreviewErrorBoundary extends Component<PreviewBoundaryProps, PreviewBoundaryState> {
  state: PreviewBoundaryState = { hasError: false };

  static getDerivedStateFromError(): PreviewBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-full h-full flex flex-col items-center justify-center gap-3 p-4 text-center bg-slate-950/75 rounded-2xl border border-white/10">
          <div
            className="w-16 h-16 rounded-2xl border-2 border-white/25 flex items-center justify-center shadow-lg"
            style={{
              background: `linear-gradient(135deg, ${this.props.accentColor}, #0f172a)`,
            }}
          >
            <Sparkles className="w-8 h-8 text-white" />
          </div>
          <div className="text-sm font-bold text-white">{this.props.fallbackTitle}</div>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onRetry();
            }}
            className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reload 3D View
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const TurntableStage: React.FC<{
  characterId?: string;
  skinId: string;
  hatId: string;
  costumeId: string;
  faceId: string;
  celebrationId: string;
  victoryPoseId: string;
  animState: CharacterAnimState;
  pedestalAccentColor?: string;
}> = ({
  characterId = 'char-classic',
  skinId,
  hatId,
  costumeId,
  faceId,
  celebrationId,
  victoryPoseId,
  animState,
  pedestalAccentColor = '#FACC15',
}) => {
  const pedestalRef = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (pedestalRef.current && animState !== 'celebrate') {
      pedestalRef.current.rotation.y += delta * 0.35;
    }
  });

  return (
    <group position={[0, -0.32, 0]}>
      <ambientLight intensity={0.72} />
      <hemisphereLight args={['#BAE6FD', '#0F172A', 0.95]} />
      <directionalLight position={[4, 7, 5]} intensity={1.5} color="#FFFBEB" />
      <pointLight position={[-3, 3, 4]} intensity={1.05} color="#38BDF8" />
      <pointLight position={[3, 2, -3]} intensity={1.05} color="#A855F7" />

      <group ref={pedestalRef}>
        <CharacterModel
          characterId={characterId}
          skinId={skinId}
          hatId={hatId}
          costumeId={costumeId}
          faceId={faceId}
          celebrationId={celebrationId}
          victoryPoseId={victoryPoseId}
          animState={animState}
          scale={1.32}
        />
        <mesh position={[0, -1.24, 0]}>
          <cylinderGeometry args={[1.32, 1.48, 0.32, 28]} />
          <meshStandardMaterial color="#1E293B" roughness={0.35} metalness={0.35} />
        </mesh>
        <mesh position={[0, -1.07, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.32, 0.055, 10, 32]} />
          <meshStandardMaterial
            color={pedestalAccentColor}
            emissive={pedestalAccentColor}
            emissiveIntensity={0.65}
            metalness={0.7}
            roughness={0.2}
          />
        </mesh>
      </group>
    </group>
  );
};

export const CharacterPreview3D: React.FC<CharacterPreview3DProps> = ({
  characterId = 'char-classic',
  skinId,
  hatId,
  costumeId,
  faceId,
  celebrationId,
  victoryPoseId,
  animState = 'victory',
  heightClassName = 'h-64',
  transparentBg = false,
  pedestalAccentColor = '#FACC15',
  rotateHint = true,
}) => {
  const [contextLost, setContextLost] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const character = getCharacterById(characterId);

  const handleReload = () => {
    setContextLost(false);
    setIsReady(false);
    setCanvasKey((k) => k + 1);
  };

  return (
    <div
      className={`w-full min-h-[220px] ${heightClassName} ${
        transparentBg
          ? 'bg-transparent'
          : 'rounded-2xl bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900 border border-slate-800'
      } overflow-hidden relative`}
    >
      <PreviewErrorBoundary
        fallbackTitle={character.name}
        accentColor={pedestalAccentColor || character.accentColor}
        onRetry={handleReload}
      >
        {contextLost ? (
          <button
            type="button"
            onClick={handleReload}
            className="w-full h-full flex flex-col items-center justify-center gap-2.5 text-xs font-semibold text-slate-200 bg-slate-950/75 hover:bg-slate-900/85 transition cursor-pointer"
          >
            <RotateCcw className="w-5 h-5 text-amber-300" />
            <span>3D preview paused — click to reload view</span>
          </button>
        ) : (
          <>
            {!isReady && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/35">
                <div className="w-8 h-8 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
                <span className="text-[11px] font-semibold text-slate-300">Loading 3D Showcase...</span>
              </div>
            )}
            <Canvas
              key={canvasKey}
              dpr={[1, 1.5]}
              shadows={false}
              camera={{ fov: 36, position: [0, 0.55, 4.75], near: 0.1, far: 50 }}
              gl={{
                antialias: true,
                alpha: transparentBg,
                powerPreference: 'high-performance',
              }}
              onCreated={({ gl }) => {
                setIsReady(true);
                const canvas = gl.domElement;
                canvas.addEventListener(
                  'webglcontextlost',
                  (e) => {
                    e.preventDefault();
                    setContextLost(true);
                  },
                  false
                );
                canvas.addEventListener(
                  'webglcontextrestored',
                  () => {
                    setContextLost(false);
                    setIsReady(true);
                  },
                  false
                );
              }}
            >
              <TurntableStage
                characterId={characterId}
                skinId={skinId}
                hatId={hatId}
                costumeId={costumeId}
                faceId={faceId}
                celebrationId={celebrationId}
                victoryPoseId={victoryPoseId}
                animState={animState}
                pedestalAccentColor={pedestalAccentColor}
              />
              <OrbitControls
                enableZoom={false}
                enablePan={false}
                target={[0, -0.08, 0]}
                minPolarAngle={0.7}
                maxPolarAngle={1.65}
              />
            </Canvas>
          </>
        )}
      </PreviewErrorBoundary>
      {rotateHint && !contextLost && (
        <div className="pointer-events-none absolute bottom-2 right-3 text-[10px] font-medium text-slate-400">
          Drag to rotate 3D preview
        </div>
      )}
    </div>
  );
};
