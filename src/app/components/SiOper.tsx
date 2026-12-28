import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useReducedMotion } from 'motion/react';

export type SiOperState = 'idle' | 'catch' | 'passing' | 'caught' | 'expired' | 'empty';

interface SiOperProps {
  state?: SiOperState;
  size?: number;
  className?: string;
  onClick?: () => void;
}

/**
 * Interactive 2D Geometric Googly-Eyes Character ("Si Oper")
 * - Pupils smoothly track cursor/touch via spring physics
 * - Natural periodic blink on idle
 * - Squash & stretch + magnetic lean on drag/catch
 */
export function SiOper({ state = 'idle', size = 196, className = '', onClick }: SiOperProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const [isBlinking, setIsBlinking] = useState(false);

  // Spring-driven pupil offsets
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const pupilX = useSpring(rawX, { stiffness: 260, damping: 20, mass: 0.45 });
  const pupilY = useSpring(rawY, { stiffness: 260, damping: 20, mass: 0.45 });

  // Subtle magnetic body lean toward cursor
  const rawLeanX = useMotionValue(0);
  const rawLeanY = useMotionValue(0);
  const leanX = useSpring(rawLeanX, { stiffness: 140, damping: 18, mass: 0.8 });
  const leanY = useSpring(rawLeanY, { stiffness: 140, damping: 18, mass: 0.8 });

  // Natural idle blink every 3.5s - 5.5s
  useEffect(() => {
    if (reduceMotion || state === 'caught' || state === 'catch') return;
    let timeoutId: number;
    let unblinkId: number;
    const schedule = () => {
      const delay = 3200 + Math.random() * 2600;
      timeoutId = window.setTimeout(() => {
        setIsBlinking(true);
        unblinkId = window.setTimeout(() => {
          setIsBlinking(false);
          schedule();
        }, 135);
      }, delay);
    };
    schedule();
    return () => {
      window.clearTimeout(timeoutId);
      window.clearTimeout(unblinkId);
    };
  }, [reduceMotion, state]);

  // Global pointer tracking for Googly Eyes
  useEffect(() => {
    if (reduceMotion) return;

    const handlePointerMove = (e: PointerEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const angle = Math.atan2(dy, dx);
      const dist = Math.min(Math.hypot(dx, dy) / 220, 1);

      const maxPupil = state === 'catch' ? 8.5 : 7;
      rawX.set(Math.cos(angle) * maxPupil * dist);
      rawY.set(Math.sin(angle) * maxPupil * dist);

      const maxLean = state === 'catch' ? 10 : 4;
      rawLeanX.set(Math.cos(angle) * maxLean * dist);
      rawLeanY.set(Math.sin(angle) * maxLean * dist);
    };

    if (state === 'passing') {
      rawX.set(8);
      rawY.set(-1);
      rawLeanX.set(0);
      rawLeanY.set(0);
      return;
    }

    if (state === 'empty') {
      rawX.set(-7);
      rawY.set(0);
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, [rawX, rawY, rawLeanX, rawLeanY, reduceMotion, state]);

  const bodyFill =
    state === 'caught' ? '#16A34A' : state === 'expired' ? '#FFB800' : '#FF5C28';
  const cheekFill = state === 'caught' ? '#4ADE80' : '#FF8F6B';

  const bodyAnim = reduceMotion
    ? {}
    : state === 'idle' || state === 'empty'
      ? { y: [0, -7, 0] }
      : state === 'catch'
        ? { scaleX: 1.07, scaleY: 0.94 }
        : state === 'passing'
          ? { x: [0, 10, 0], rotate: [-6, -9, -6] }
          : state === 'caught'
            ? { y: [0, -14, 0], scale: [0.94, 1.06, 1] }
            : {};

  const bodyTransition =
    state === 'idle' || state === 'empty'
      ? { duration: 3.2, repeat: Infinity, ease: 'easeInOut' as const }
      : state === 'passing'
        ? { duration: 0.85, repeat: Infinity, ease: 'easeInOut' as const }
        : { type: 'spring' as const, stiffness: 320, damping: 18 };

  return (
    <motion.div
      ref={containerRef}
      onClick={onClick}
      style={{
        width: size,
        height: size,
        x: state === 'idle' || state === 'catch' ? leanX : 0,
        y: state === 'idle' || state === 'catch' ? leanY : 0,
      }}
      whileHover={onClick && !reduceMotion ? { scale: 1.04 } : undefined}
      whileTap={onClick && !reduceMotion ? { scale: 0.94 } : undefined}
      transition={{ type: 'spring', stiffness: 360, damping: 20 }}
      className={`relative select-none ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 240 240"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        {/* Ground shadow */}
        <ellipse
          cx="120"
          cy="214"
          rx={state === 'catch' ? 66 : 56}
          ry="10"
          fill="#141619"
          fillOpacity="0.14"
        />

        {/* Magnetic dashed ring for Catch state */}
        {state === 'catch' && (
          <motion.circle
            cx="120"
            cy="120"
            r="104"
            stroke="#16A34A"
            strokeWidth="3.5"
            strokeDasharray="12 9"
            animate={reduceMotion ? undefined : { rotate: 360 }}
            transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
            style={{ originX: '120px', originY: '120px' }}
          />
        )}

        {/* Speed trail lines for Passing state */}
        {state === 'passing' && (
          <g>
            <motion.rect
              x="2"
              y="82"
              width="48"
              height="8"
              rx="4"
              fill="#FFB800"
              animate={reduceMotion ? undefined : { x: [-6, 4, -6], opacity: [0.6, 1, 0.6] }}
              transition={{ duration: 0.5, repeat: Infinity }}
            />
            <motion.rect
              x="14"
              y="108"
              width="40"
              height="8"
              rx="4"
              fill="#FF5C28"
              animate={reduceMotion ? undefined : { x: [-4, 6, -4], opacity: [0.7, 1, 0.7] }}
              transition={{ duration: 0.45, repeat: Infinity, delay: 0.1 }}
            />
            <motion.rect
              x="-2"
              y="134"
              width="54"
              height="8"
              rx="4"
              fill="#16A34A"
              animate={reduceMotion ? undefined : { x: [-8, 2, -8], opacity: [0.6, 1, 0.6] }}
              transition={{ duration: 0.55, repeat: Infinity, delay: 0.05 }}
            />
          </g>
        )}

        {/* Sparkles for Idle & Caught */}
        {(state === 'idle' || state === 'caught') && (
          <g>
            <motion.path
              d="M36 46L40 34L44 46L56 50L44 54L40 66L36 54L24 50L36 46Z"
              fill={state === 'caught' ? '#FF5C28' : '#FFB800'}
              animate={reduceMotion ? undefined : { scale: [0.9, 1.15, 0.9], rotate: [0, 12, 0] }}
              transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
              style={{ originX: '40px', originY: '50px' }}
            />
            <motion.circle
              cx="204"
              cy="60"
              r="7"
              fill={state === 'caught' ? '#FFB800' : '#16A34A'}
              animate={reduceMotion ? undefined : { y: [0, -5, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut', delay: 0.3 }}
            />
          </g>
        )}

        {state === 'caught' && (
          <g>
            <path
              d="M196 36L200 24L204 36L216 40L204 44L200 56L196 44L184 40L196 36Z"
              fill="#FFB800"
            />
            <circle cx="48" cy="176" r="7" fill="#FFB800" />
          </g>
        )}

        {/* Animated Ball Body Group */}
        <motion.g
          animate={bodyAnim}
          transition={bodyTransition}
          style={{ originX: '120px', originY: '120px' }}
        >
          {/* Main Circle */}
          <circle
            cx="120"
            cy="118"
            r="82"
            fill={bodyFill}
            stroke="#141619"
            strokeWidth="4.5"
          />

          {/* Subtle sport-ball seam arcs (idle/passing) */}
          {(state === 'idle' || state === 'passing') && (
            <g>
              <path
                d="M52 74C78 92 82 134 62 168"
                stroke="#E04312"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              <path
                d="M188 74C162 92 158 134 178 168"
                stroke="#E04312"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            </g>
          )}

          {/* Sweat drop on Expired */}
          {state === 'expired' && (
            <path
              d="M198 60C198 60 210 76 210 84C210 90.6 204.6 96 198 96C191.4 96 186 90.6 186 84C186 76 198 60 198 60Z"
              fill="#38BDF8"
              stroke="#141619"
              strokeWidth="3.5"
            />
          )}

          {/* Rosy Blush Cheeks */}
          {state !== 'expired' && (
            <g>
              <ellipse cx="76" cy="138" rx="15" ry="9" fill={cheekFill} />
              <ellipse cx="164" cy="138" rx="15" ry="9" fill={cheekFill} />
            </g>
          )}

          {/* EYES */}
          {state === 'caught' ? (
            <g>
              <path
                d="M80 112C87 96 105 96 112 112"
                stroke="#141619"
                strokeWidth="6"
                strokeLinecap="round"
              />
              <path
                d="M128 112C135 96 153 96 160 112"
                stroke="#141619"
                strokeWidth="6"
                strokeLinecap="round"
              />
            </g>
          ) : (
            <motion.g
              animate={{ scaleY: isBlinking ? 0.12 : 1 }}
              transition={{ duration: 0.08 }}
              style={{ originX: '120px', originY: '106px' }}
            >
              {/* Left Eye Sclera */}
              <ellipse
                cx="99"
                cy="106"
                rx={state === 'catch' ? 23 : 21}
                ry={state === 'catch' ? 27 : 26}
                fill="#FFFFFF"
                stroke="#141619"
                strokeWidth="4"
              />
              {/* Right Eye Sclera */}
              <ellipse
                cx="141"
                cy="106"
                rx={state === 'expired' ? 17 : state === 'catch' ? 23 : 21}
                ry={state === 'expired' ? 20 : state === 'catch' ? 27 : 26}
                fill="#FFFFFF"
                stroke="#141619"
                strokeWidth="4"
              />
              {/* Tracking Pupils */}
              <motion.g style={{ x: pupilX, y: pupilY }}>
                <circle cx="99" cy="106" r="11" fill="#141619" />
                <circle cx="141" cy="106" r={state === 'expired' ? 8.5 : 11} fill="#141619" />
                <circle cx="102.5" cy="101.5" r="3.4" fill="#FFFFFF" />
                <circle cx="144.5" cy="101.5" r="3.4" fill="#FFFFFF" />
              </motion.g>
            </motion.g>
          )}

          {/* MOUTH */}
          {state === 'catch' ? (
            <g>
              <ellipse cx="120" cy="154" rx="13" ry="16" fill="#141619" />
              <ellipse cx="120" cy="161" rx="8" ry="5" fill="#FF8F6B" />
            </g>
          ) : state === 'caught' ? (
            <g>
              <path
                d="M92 136C92 158 148 158 148 136Z"
                fill="#141619"
                stroke="#141619"
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
              <path
                d="M106 150C114 144 126 144 134 150C126 155 114 155 106 150Z"
                fill="#FF5C28"
              />
            </g>
          ) : state === 'expired' ? (
            <path
              d="M98 148C105 141 113 153 120 146C127 139 135 151 142 145"
              stroke="#141619"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          ) : state === 'empty' ? (
            <path
              d="M108 146C116 144 126 144 132 147"
              stroke="#141619"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M102 144C109 155 131 155 138 144"
              stroke="#141619"
              strokeWidth="5"
              strokeLinecap="round"
            />
          )}
        </motion.g>
      </motion.svg>
    </motion.div>
  );
}

/**
 * Sun Yellow Teammate Ball ("Si Tangkap") with live googly-eye cursor tracking!
 */
export function SiTangkap({ size = 58 }: { size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const px = useSpring(rawX, { stiffness: 240, damping: 20, mass: 0.5 });
  const py = useSpring(rawY, { stiffness: 240, damping: 20, mass: 0.5 });

  useEffect(() => {
    if (reduceMotion) return;
    const onMove = (e: PointerEvent) => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const angle = Math.atan2(dy, dx);
      const dist = Math.min(Math.hypot(dx, dy) / 240, 1);
      rawX.set(Math.cos(angle) * 3.2 * dist);
      rawY.set(Math.sin(angle) * 3.2 * dist);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [rawX, rawY, reduceMotion]);

  return (
    <div ref={ref} style={{ width: size, height: size }} className="select-none">
      <svg width={size} height={size} viewBox="0 0 88 88" fill="none">
        <circle cx="44" cy="44" r="38" fill="#FFB800" stroke="#141619" strokeWidth="4" />
        <ellipse cx="33" cy="40" rx="9.5" ry="11.5" fill="#FFFFFF" stroke="#141619" strokeWidth="3" />
        <ellipse cx="55" cy="40" rx="9.5" ry="11.5" fill="#FFFFFF" stroke="#141619" strokeWidth="3" />
        <motion.g style={{ x: px, y: py }}>
          <circle cx="33" cy="40" r="5" fill="#141619" />
          <circle cx="55" cy="40" r="5" fill="#141619" />
        </motion.g>
        <path d="M36 58C40 63 48 63 52 58" stroke="#141619" strokeWidth="3.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/**
 * Compact Logo Mark for Top Navbar
 */
export function LogoBall({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" fill="none" className="shrink-0">
      <circle cx="28" cy="28" r="25" fill="#FF5C28" stroke="#141619" strokeWidth="3.5" />
      <ellipse cx="21.5" cy="25.5" rx="6.5" ry="8" fill="#FFFFFF" stroke="#141619" strokeWidth="2.2" />
      <ellipse cx="34.5" cy="25.5" rx="6.5" ry="8" fill="#FFFFFF" stroke="#141619" strokeWidth="2.2" />
      <circle cx="23.5" cy="25" r="3.4" fill="#141619" />
      <circle cx="36.5" cy="25" r="3.4" fill="#141619" />
      <path d="M22.5 37C25.2 40 30.8 40 33.5 37" stroke="#141619" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
