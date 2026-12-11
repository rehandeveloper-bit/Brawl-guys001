import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { InputState } from '../game-state/types';

interface MobileControlsProps {
  inputRef: React.MutableRefObject<InputState>;
  sensitivity: number;
  invertY: boolean;
  hasAbility?: boolean;
  abilityCooldown?: number;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  inputRef,
  sensitivity,
  invertY,
  hasAbility = false,
  abilityCooldown = 0,
}) => {
  const joyBaseRef = useRef<HTMLDivElement>(null);
  const joyTouchId = useRef<number | null>(null);
  const camTouchId = useRef<number | null>(null);
  const lastCamPos = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const maxRadius = 46;
  const deadzonePx = 5;

  const updateJoystick = (clientX: number, clientY: number) => {
    const base = joyBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist < deadzonePx) {
      setKnobOffset({ x: 0, y: 0 });
      inputRef.current.moveX = 0;
      inputRef.current.moveZ = 0;
      return;
    }
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnobOffset({ x: dx, y: dy });
    inputRef.current.moveX = dx / maxRadius;
    inputRef.current.moveZ = -dy / maxRadius;
  };

  const resetAllTouchInputs = useCallback(() => {
    joyTouchId.current = null;
    camTouchId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    inputRef.current.moveX = 0;
    inputRef.current.moveZ = 0;
    inputRef.current.jumpPressed = false;
    inputRef.current.divePressed = false;
    inputRef.current.abilityPressed = false;
  }, [inputRef]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) resetAllTouchInputs();
    };
    window.addEventListener('blur', resetAllTouchInputs);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', resetAllTouchInputs);
      document.removeEventListener('visibilitychange', onVisibility);
      resetAllTouchInputs();
    };
  }, [resetAllTouchInputs]);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none">
      {/* Camera touch area (upper/center background) */}
      <div
        className="absolute inset-0 pointer-events-auto"
        onTouchStart={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (camTouchId.current === null) {
              camTouchId.current = t.identifier;
              lastCamPos.current = { x: t.clientX, y: t.clientY };
            }
          }
        }}
        onTouchMove={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === camTouchId.current) {
              const dx = t.clientX - lastCamPos.current.x;
              const dy = t.clientY - lastCamPos.current.y;
              lastCamPos.current = { x: t.clientX, y: t.clientY };
              inputRef.current.cameraYaw -= dx * 0.006 * sensitivity;
              const ySign = invertY ? -1 : 1;
              inputRef.current.cameraPitch = Math.max(
                0.15,
                Math.min(1.0, inputRef.current.cameraPitch + dy * 0.004 * sensitivity * ySign)
              );
            }
          }
        }}
        onTouchEnd={(e) => {
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === camTouchId.current) {
              camTouchId.current = null;
            }
          }
        }}
        onTouchCancel={() => {
          camTouchId.current = null;
        }}
      />

      {/* Left Virtual Joystick */}
      <div
        ref={joyBaseRef}
        className="absolute bottom-7 left-7 w-32 h-32 rounded-full bg-slate-900/70 border-2 border-white/25 flex items-center justify-center pointer-events-auto touch-none"
        onTouchStart={(e) => {
          e.stopPropagation();
          if (joyTouchId.current === null) {
            const t = e.changedTouches[0];
            if (t) {
              joyTouchId.current = t.identifier;
              updateJoystick(t.clientX, t.clientY);
            }
          }
        }}
        onTouchMove={(e) => {
          e.stopPropagation();
          for (let i = 0; i < e.changedTouches.length; i++) {
            const t = e.changedTouches[i];
            if (t.identifier === joyTouchId.current) {
              updateJoystick(t.clientX, t.clientY);
            }
          }
        }}
        onTouchEnd={(e) => {
          e.stopPropagation();
          for (let i = 0; i < e.changedTouches.length; i++) {
            if (e.changedTouches[i].identifier === joyTouchId.current) {
              resetAllTouchInputs();
              return;
            }
          }
          if (e.touches.length === 0) {
            resetAllTouchInputs();
          }
        }}
        onTouchCancel={resetAllTouchInputs}
      >
        <div
          className="w-14 h-14 rounded-full bg-amber-400 border-2 border-white shadow-lg"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Right Action Buttons: Ability, Dive & Jump */}
      <div className="absolute bottom-7 right-7 flex items-end gap-3 pointer-events-auto">
        {hasAbility && (
          <button
            type="button"
            onTouchStart={(e) => {
              e.stopPropagation();
              inputRef.current.abilityQueued = true;
              inputRef.current.abilityPressed = true;
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
              inputRef.current.abilityPressed = false;
            }}
            onTouchCancel={() => {
              inputRef.current.abilityPressed = false;
            }}
            className={`w-20 h-20 rounded-full active:scale-95 border-4 border-white/80 font-display font-bold text-xs text-slate-950 shadow-xl flex flex-col items-center justify-center ${
              abilityCooldown > 0 ? 'bg-slate-400/80 text-white' : 'bg-amber-400'
            }`}
          >
            <span>SKILL</span>
            {abilityCooldown > 0 && (
              <span className="font-mono-nums text-[10px]">{abilityCooldown.toFixed(0)}s</span>
            )}
          </button>
        )}

        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            inputRef.current.divePressed = true;
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            inputRef.current.divePressed = false;
          }}
          onTouchCancel={() => {
            inputRef.current.divePressed = false;
          }}
          className="w-20 h-20 rounded-full bg-sky-500 active:scale-95 border-4 border-white/80 font-display font-bold text-sm text-white shadow-xl flex items-center justify-center"
        >
          DIVE
        </button>

        <button
          type="button"
          onTouchStart={(e) => {
            e.stopPropagation();
            inputRef.current.jumpPressed = true;
          }}
          onTouchEnd={(e) => {
            e.stopPropagation();
            inputRef.current.jumpPressed = false;
          }}
          onTouchCancel={() => {
            inputRef.current.jumpPressed = false;
          }}
          className="w-24 h-24 rounded-full bg-pink-500 active:scale-95 border-4 border-white/80 font-display font-bold text-base text-white shadow-xl flex items-center justify-center"
        >
          JUMP
        </button>
      </div>
    </div>
  );
};
