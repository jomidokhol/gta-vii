import { Camera, Car, Feather, Globe, Zap } from 'lucide-react';
import { useRef, useState } from 'react';

interface MobileControlsProps {
  visible: boolean;
  gliding: boolean;
  actionLabel?: string | null;
  onMoveVector: (x: number, y: number, sprinting: boolean) => void;
  onJumpOrGlide: () => void;
  onInteract?: () => void;
  onCycleCamera: () => void;
  onOpenGlobe: () => void;
}

const STICK_RADIUS = 46;

export function MobileControls({
  visible,
  gliding,
  actionLabel,
  onMoveVector,
  onJumpOrGlide,
  onInteract,
  onCycleCamera,
  onOpenGlobe,
}: MobileControlsProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  if (!visible) return null;

  const updateStick = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(STICK_RADIUS, dist);
    if (dist > 0.001) {
      dx = (dx / dist) * clamped;
      dy = (dy / dist) * clamped;
    }
    setKnob({ x: dx, y: dy, active: true });

    // Normalized x = strafe (-1..1), y = forward (-1..1), auto-sprint when pushed near rim
    const nx = dx / STICK_RADIUS;
    const ny = -dy / STICK_RADIUS;
    const mag = Math.hypot(nx, ny);
    onMoveVector(nx, ny, mag > 0.86);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnob({ x: 0, y: 0, active: false });
    onMoveVector(0, 0, false);
  };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-30 flex items-end justify-between px-5 sm:px-8">
      {/* Left Thumb: Floating Analog Joystick */}
      <div
        ref={baseRef}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (pointerIdRef.current !== null) return;
          pointerIdRef.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerId !== pointerIdRef.current) return;
          e.stopPropagation();
          updateStick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerId !== pointerIdRef.current) return;
          e.stopPropagation();
          resetStick();
        }}
        onPointerCancel={(e) => {
          if (e.pointerId !== pointerIdRef.current) return;
          resetStick();
        }}
        aria-label="Movement Joystick"
        className="pointer-events-auto relative flex h-28 w-28 items-center justify-center rounded-full border border-white/25 bg-[#0a131f]/62 shadow-xl touch-none select-none"
      >
        {/* Inner sprint threshold ring */}
        <div className="absolute h-20 w-20 rounded-full border border-dashed border-white/15" />
        {/* Cardinal directional ticks */}
        <div className="absolute top-2 h-1.5 w-1.5 rounded-full bg-white/30" />
        <div className="absolute bottom-2 h-1.5 w-1.5 rounded-full bg-white/30" />
        <div className="absolute left-2 h-1.5 w-1.5 rounded-full bg-white/30" />
        <div className="absolute right-2 h-1.5 w-1.5 rounded-full bg-white/30" />
        {/* Thumb knob */}
        <div
          className={`flex h-12 w-12 items-center justify-center rounded-full border shadow-lg transition-colors ${
            knob.active
              ? 'border-[#f5e6c8] bg-[#d99b43]/85 text-[#101822]'
              : 'border-white/35 bg-white/18 text-white/80'
          }`}
          style={{
            transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
          }}
        >
          <div className="h-3 w-3 rounded-full bg-current opacity-60" />
        </div>
      </div>

      {/* Right Thumb: Compact Action Pad (Jump/Glide, Camera, Globe) */}
      <div className="pointer-events-auto flex flex-col items-end gap-2.5 touch-none">
        <div className="flex items-center gap-2">
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              onOpenGlobe();
            }}
            aria-label="Open Globe"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-[#0a131f]/72 text-[#f2dfc0] active:bg-[#d99b43] active:text-[#101822] shadow-lg"
          >
            <Globe size={17} />
          </button>
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              onCycleCamera();
            }}
            aria-label="Cycle Camera"
            className="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-[#0a131f]/72 text-slate-100 active:bg-white/25 shadow-lg"
          >
            <Camera size={17} />
          </button>
        </div>

        {actionLabel && onInteract && (
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              onInteract();
            }}
            aria-label={actionLabel}
            className="flex items-center gap-1.5 rounded-full border border-[#f5e6c8]/70 bg-[#d99b43]/92 px-3.5 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#101822] shadow-xl active:scale-95 transition-transform"
          >
            <Car size={14} />
            <span>{actionLabel}</span>
          </button>
        )}

        <button
          onPointerDown={(e) => {
            e.stopPropagation();
            onJumpOrGlide();
          }}
          aria-label={gliding ? 'Stow Paraglider' : 'Jump or Deploy Paraglider'}
          className={`flex h-16 w-16 flex-col items-center justify-center gap-0.5 rounded-full border shadow-xl font-semibold text-[10px] uppercase tracking-wider active:scale-95 transition-transform ${
            gliding
              ? 'border-[#f5e6c8] bg-[#d99b43]/90 text-[#101822]'
              : 'border-white/30 bg-[#0a131f]/76 text-[#f8f2e6]'
          }`}
        >
          {gliding ? <Feather size={20} /> : <Zap size={19} />}
          <span>{gliding ? 'Stow' : 'Jump'}</span>
        </button>
      </div>
    </div>
  );
}
