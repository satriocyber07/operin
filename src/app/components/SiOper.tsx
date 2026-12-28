import { useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useReducedMotion } from 'motion/react';

export type SiOperState = 'idle' | 'catch' | 'passing' | 'caught' | 'expired';

interface SiOperProps {
  state?: SiOperState;
  size?: number;
  className?: string;
  onClick?: () => void;
}

/**
 * "Si Oper" — Pitch Green 2D Football Character with animated Kicking Boot & Googly Eyes
 * - Pupils smoothly track cursor/touch via spring physics
 * - Natural periodic blink on idle
 * - Animated football boot winding up to kick/pass on idle
 * - Goalkeeper gloves hugging the ball on 'caught'
 */
export function SiOper({ state = 'idle', size = 160, className = '', onClick }: SiOperProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const [isBlinking, setIsBlinking] = useState(false);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const pupilX = useSpring(rawX, { stiffness: 260, damping: 20, mass: 0.45 });
  const pupilY = useSpring(rawY, { stiffness: 260, damping: 20, mass: 0.45 });

  // Natural idle blink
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

      const maxPupil = state === 'catch' ? 8 : 6.5;
      rawX.set(Math.cos(angle) * maxPupil * dist);
      rawY.set(Math.sin(angle) * maxPupil * dist);
    };

    if (state === 'passing') {
      rawX.set(7.5);
      rawY.set(-1);
      return;
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, [rawX, rawY, reduceMotion, state]);

  const bodyFill = state === 'expired' ? '#FFB800' : '#22C55E';
  const patchFill = state === 'expired' ? '#F59E0B' : '#15803D';
  const cheekFill = state === 'expired' ? '#FDE047' : '#86EFAC';

  const ballAnim = reduceMotion
    ? {}
    : state === 'idle'
      ? { y: [0, -6, 0], x: [0, 3, 0] }
      : state === 'catch'
        ? { scaleX: 1.07, scaleY: 0.94 }
        : state === 'passing'
          ? { x: [0, 10, 0], rotate: [-6, -10, -6] }
          : state === 'caught'
            ? { y: [0, -10, 0], scale: [0.96, 1.05, 1] }
            : {};

  const ballTransition =
    state === 'idle'
      ? { duration: 2.4, repeat: Infinity, ease: 'easeInOut' as const }
      : state === 'passing'
        ? { duration: 0.75, repeat: Infinity, ease: 'easeInOut' as const }
        : { type: 'spring' as const, stiffness: 320, damping: 18 };

  return (
    <div
      ref={containerRef}
      onClick={onClick}
      style={{ width: size, height: size }}
      className={`relative select-none ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 240 240"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        {/* Ground Turf Shadow */}
        <ellipse cx="120" cy="216" rx="56" ry="9" fill="#111814" fillOpacity="0.16" />

        {/* Magnetic Dashed Ring on Catch */}
        {state === 'catch' && (
          <motion.circle
            cx="120"
            cy="120"
            r="102"
            stroke="#22C55E"
            strokeWidth="3.5"
            strokeDasharray="12 9"
            animate={reduceMotion ? undefined : { rotate: 360 }}
            transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}
            style={{ originX: '120px', originY: '120px' }}
          />
        )}

        {/* Speed Trails on Passing */}
        {state === 'passing' && (
          <g>
            <motion.rect
              x="2"
              y="82"
              width="48"
              height="8"
              rx="4"
              fill="#B5F23A"
              animate={reduceMotion ? undefined : { x: [-6, 4, -6], opacity: [0.6, 1, 0.6] }}
              transition={{ duration: 0.45, repeat: Infinity }}
            />
            <motion.rect
              x="14"
              y="108"
              width="40"
              height="8"
              rx="4"
              fill="#22C55E"
              animate={reduceMotion ? undefined : { x: [-4, 6, -4], opacity: [0.7, 1, 0.7] }}
              transition={{ duration: 0.4, repeat: Infinity, delay: 0.08 }}
            />
            <motion.rect
              x="0"
              y="134"
              width="52"
              height="8"
              rx="4"
              fill="#FFB800"
              animate={reduceMotion ? undefined : { x: [-8, 2, -8], opacity: [0.6, 1, 0.6] }}
              transition={{ duration: 0.5, repeat: Infinity, delay: 0.04 }}
            />
          </g>
        )}

        {/* Celebratory Sparkles on Idle & Caught */}
        {(state === 'idle' || state === 'caught') && (
          <g>
            <motion.path
              d="M198 44L202 32L206 44L218 48L206 52L202 64L198 52L186 48L198 44Z"
              fill="#B5F23A"
              animate={reduceMotion ? undefined : { scale: [0.88, 1.15, 0.88], rotate: [0, 14, 0] }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
              style={{ originX: '202px', originY: '48px' }}
            />
            <motion.circle
              cx="46"
              cy="56"
              r="6.5"
              fill="#FFB800"
              animate={reduceMotion ? undefined : { y: [0, -5, 0] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
            />
          </g>
        )}

        {/* Two Cute Football-Boot Legs on Idle (Option 3: Playful 2D Runner/Kicker!) */}
        {state === 'idle' && (
          <g>
            {/* Left Leg (Standing / Bouncing) */}
            <motion.g
              animate={reduceMotion ? undefined : { rotate: [-6, 8, -6], y: [0, -4, 0] }}
              transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
              style={{ originX: '94px', originY: '164px' }}
            >
              <path
                d="M94 162C90 176 86 184 82 192"
                stroke="#111814"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <path
                d="M94 162C90 176 86 184 82 192"
                stroke="#86EFAC"
                strokeWidth="6"
                strokeLinecap="round"
              />
              {/* Left Cleat (facing left-forward) */}
              <path
                d="M92 188H68C61 188 57 193 58 199C59 204 64 206 70 206H94C99 206 101 201 100 196C99 191 96 188 92 188Z"
                fill="#FFFFFF"
                stroke="#111814"
                strokeWidth="3.8"
                strokeLinejoin="round"
              />
              <path d="M70 197H88" stroke="#16A34A" strokeWidth="4" strokeLinecap="round" />
              <rect x="65" y="206" width="6" height="5" rx="2" fill="#B5F23A" stroke="#111814" strokeWidth="2" />
              <rect x="82" y="206" width="6" height="5" rx="2" fill="#B5F23A" stroke="#111814" strokeWidth="2" />
            </motion.g>

            {/* Right Leg (Kicking / Ready to Pass!) */}
            <motion.g
              animate={reduceMotion ? undefined : { rotate: [10, -14, 10], y: [-2, -7, -2] }}
              transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
              style={{ originX: '146px', originY: '164px' }}
            >
              <path
                d="M146 162C150 176 156 184 162 191"
                stroke="#111814"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <path
                d="M146 162C150 176 156 184 162 191"
                stroke="#86EFAC"
                strokeWidth="6"
                strokeLinecap="round"
              />
              {/* Right Cleat (facing right-forward) */}
              <path
                d="M150 186H174C181 186 186 191 185 197C184 202 179 204 173 204H149C144 204 142 199 143 194C144 189 146 186 150 186Z"
                fill="#FFFFFF"
                stroke="#111814"
                strokeWidth="3.8"
                strokeLinejoin="round"
              />
              <path d="M154 195H172" stroke="#16A34A" strokeWidth="4" strokeLinecap="round" />
              <rect x="153" y="204" width="6" height="5" rx="2" fill="#B5F23A" stroke="#111814" strokeWidth="2" />
              <rect x="170" y="204" width="6" height="5" rx="2" fill="#B5F23A" stroke="#111814" strokeWidth="2" />
            </motion.g>
          </g>
        )}

        {/* Main Football Body Group */}
        <motion.g
          animate={ballAnim}
          transition={ballTransition}
          style={{ originX: '120px', originY: '112px' }}
        >
          {/* Ball Circle */}
          <circle
            cx="120"
            cy={state === 'idle' ? 108 : 116}
            r={state === 'idle' ? 68 : 74}
            fill={bodyFill}
            stroke="#111814"
            strokeWidth="4.5"
          />

          {/* Subtle Soccer Ball Geometric Patches */}
          {state !== 'expired' && (
            <g transform={state === 'idle' ? 'translate(0, -6) scale(0.92)' : ''} style={{ originX: '120px', originY: '116px' }}>
              <path
                d="M120 42L134 54L128 66H112L106 54L120 42Z"
                fill={patchFill}
                fillOpacity="0.55"
              />
              <path
                d="M54 92L66 100L62 116L48 118C46 108 49 99 54 92Z"
                fill={patchFill}
                fillOpacity="0.55"
              />
              <path
                d="M186 92L174 100L178 116L192 118C194 108 191 99 186 92Z"
                fill={patchFill}
                fillOpacity="0.55"
              />
            </g>
          )}

          {/* Sweat drop on Expired */}
          {state === 'expired' && (
            <path
              d="M192 60C192 60 204 76 204 84C204 90.6 198.6 96 192 96C185.4 96 180 90.6 180 84C180 76 192 60 192 60Z"
              fill="#38BDF8"
              stroke="#111814"
              strokeWidth="3.5"
            />
          )}

          {/* Face Group */}
          <g transform={state === 'idle' ? 'translate(0, -8)' : ''}>
            {/* Blush Cheeks */}
            {state !== 'expired' && (
              <g>
                <ellipse cx="80" cy="134" rx="13" ry="8" fill={cheekFill} />
                <ellipse cx="160" cy="134" rx="13" ry="8" fill={cheekFill} />
              </g>
            )}

            {/* Eyes */}
            {state === 'caught' ? (
              <g>
                <path
                  d="M84 110C90 96 106 96 112 110"
                  stroke="#111814"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                />
                <path
                  d="M128 110C134 96 150 96 156 110"
                  stroke="#111814"
                  strokeWidth="5.5"
                  strokeLinecap="round"
                />
              </g>
            ) : (
              <motion.g
                animate={{ scaleY: isBlinking ? 0.12 : 1 }}
                transition={{ duration: 0.08 }}
                style={{ originX: '120px', originY: '106px' }}
              >
                <ellipse
                  cx="100"
                  cy="106"
                  rx={state === 'catch' ? 21 : 19}
                  ry={state === 'catch' ? 25 : 23}
                  fill="#FFFFFF"
                  stroke="#111814"
                  strokeWidth="3.8"
                />
                <ellipse
                  cx="140"
                  cy="106"
                  rx={state === 'expired' ? 16 : state === 'catch' ? 21 : 19}
                  ry={state === 'expired' ? 19 : state === 'catch' ? 25 : 23}
                  fill="#FFFFFF"
                  stroke="#111814"
                  strokeWidth="3.8"
                />
                <motion.g style={{ x: pupilX, y: pupilY }}>
                  <circle cx="100" cy="106" r="10" fill="#111814" />
                  <circle cx="140" cy="106" r={state === 'expired' ? 8 : 10} fill="#111814" />
                  <circle cx="103" cy="102" r="3" fill="#FFFFFF" />
                  <circle cx="143" cy="102" r="3" fill="#FFFFFF" />
                </motion.g>
              </motion.g>
            )}

            {/* Mouth */}
            {state === 'catch' ? (
              <g>
                <ellipse cx="120" cy="150" rx="12" ry="14" fill="#111814" />
                <ellipse cx="120" cy="156" rx="7" ry="4.5" fill="#86EFAC" />
              </g>
            ) : state === 'caught' ? (
              <g>
                <path
                  d="M94 134C94 154 146 154 146 134Z"
                  fill="#111814"
                  stroke="#111814"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                <path
                  d="M107 146C114 141 126 141 133 146C126 150 114 150 107 146Z"
                  fill="#B5F23A"
                />
              </g>
            ) : state === 'expired' ? (
              <path
                d="M98 146C105 139 113 151 120 144C127 137 135 149 142 143"
                stroke="#111814"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M104 140C110 150 130 150 136 140"
                stroke="#111814"
                strokeWidth="4.8"
                strokeLinecap="round"
              />
            )}
          </g>

          {/* Goalkeeper Gloves Hugging Ball on 'caught'! */}
          {state === 'caught' && (
            <g>
              {/* Left Glove */}
              <rect
                x="28"
                y="108"
                width="32"
                height="44"
                rx="14"
                transform="rotate(-14 28 108)"
                fill="#FFB800"
                stroke="#111814"
                strokeWidth="4"
              />
              {/* Right Glove */}
              <rect
                x="180"
                y="102"
                width="32"
                height="44"
                rx="14"
                transform="rotate(14 180 102)"
                fill="#FFB800"
                stroke="#111814"
                strokeWidth="4"
              />
            </g>
          )}
        </motion.g>
      </svg>
    </div>
  );
}

/**
 * "Si Kiper" (exported as SiTangkap for compatibility) — Goalkeeper Character with
 * Goalkeeper Gloves raised & Googly Eyes tracking the cursor!
 */
export function SiTangkap({ size = 124 }: { size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const px = useSpring(rawX, { stiffness: 240, damping: 20, mass: 0.45 });
  const py = useSpring(rawY, { stiffness: 240, damping: 20, mass: 0.45 });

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
      rawX.set(Math.cos(angle) * 6 * dist);
      rawY.set(Math.sin(angle) * 6 * dist);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [rawX, rawY, reduceMotion]);

  return (
    <div ref={ref} style={{ width: size, height: size }} className="select-none">
      <svg
        width={size}
        height={size}
        viewBox="0 0 240 240"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="overflow-visible"
      >
        {/* Ground Shadow */}
        <ellipse cx="120" cy="212" rx="58" ry="9" fill="#111814" fillOpacity="0.14" />

        {/* Left Goalkeeper Glove (bobbing ready to catch!) */}
        <motion.g
          animate={reduceMotion ? undefined : { y: [0, -7, 0], rotate: [-12, -18, -12] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
          style={{ originX: '42px', originY: '126px' }}
        >
          {/* Wrist cuff */}
          <rect x="34" y="142" width="24" height="14" rx="5" fill="#111814" />
          {/* Padded Glove Palm */}
          <rect
            x="22"
            y="88"
            width="44"
            height="58"
            rx="18"
            fill="#FFFFFF"
            stroke="#111814"
            strokeWidth="4"
          />
          {/* Green grip pad */}
          <rect x="31" y="98" width="26" height="36" rx="10" fill="#22C55E" />
          {/* Thumb */}
          <ellipse
            cx="66"
            cy="126"
            rx="10"
            ry="14"
            transform="rotate(24 66 126)"
            fill="#FFFFFF"
            stroke="#111814"
            strokeWidth="4"
          />
        </motion.g>

        {/* Right Goalkeeper Glove */}
        <motion.g
          animate={reduceMotion ? undefined : { y: [0, -7, 0], rotate: [12, 18, 12] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut', delay: 0.15 }}
          style={{ originX: '198px', originY: '126px' }}
        >
          <rect x="182" y="142" width="24" height="14" rx="5" fill="#111814" />
          <rect
            x="174"
            y="88"
            width="44"
            height="58"
            rx="18"
            fill="#FFFFFF"
            stroke="#111814"
            strokeWidth="4"
          />
          <rect x="183" y="98" width="26" height="36" rx="10" fill="#22C55E" />
          <ellipse
            cx="174"
            cy="126"
            rx="10"
            ry="14"
            transform="rotate(-24 174 126)"
            fill="#FFFFFF"
            stroke="#111814"
            strokeWidth="4"
          />
        </motion.g>

        {/* Goalkeeper Body (Keeper Yellow Jersey!) */}
        <motion.g
          animate={reduceMotion ? undefined : { y: [0, -4, 0] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
        >
          <circle cx="120" cy="124" r="68" fill="#FFB800" stroke="#111814" strokeWidth="4.5" />

          {/* Sporty Goalkeeper Cap / Visor */}
          <path
            d="M62 84C72 52 168 52 178 84Z"
            fill="#16A34A"
            stroke="#111814"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            d="M54 84H186"
            stroke="#111814"
            strokeWidth="6"
            strokeLinecap="round"
          />
          {/* Cap stripe */}
          <circle cx="120" cy="68" r="6" fill="#B5F23A" />

          {/* Blush */}
          <ellipse cx="82" cy="144" rx="12" ry="7" fill="#FDE047" />
          <ellipse cx="158" cy="144" rx="12" ry="7" fill="#FDE047" />

          {/* Focused Googly Eyes */}
          <ellipse cx="101" cy="116" rx="18" ry="22" fill="#FFFFFF" stroke="#111814" strokeWidth="3.8" />
          <ellipse cx="139" cy="116" rx="18" ry="22" fill="#FFFFFF" stroke="#111814" strokeWidth="3.8" />
          <motion.g style={{ x: px, y: py }}>
            <circle cx="101" cy="116" r="9.5" fill="#111814" />
            <circle cx="139" cy="116" r="9.5" fill="#111814" />
            <circle cx="104" cy="112" r="2.8" fill="#FFFFFF" />
            <circle cx="142" cy="112" r="2.8" fill="#FFFFFF" />
          </motion.g>

          {/* Confident Catch Smile */}
          <path
            d="M104 150C110 159 130 159 136 150"
            stroke="#111814"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
        </motion.g>
      </svg>
    </div>
  );
}

/**
 * Compact Pitch Green Soccer Ball Logo Mark for Top Navbar
 */
export function LogoBall({ size = 34 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" fill="none" className="shrink-0">
      <circle cx="28" cy="28" r="25" fill="#22C55E" stroke="#111814" strokeWidth="3.5" />
      <path d="M28 3L34 10L31 15H25L22 10L28 3Z" fill="#15803D" fillOpacity="0.6" />
      <ellipse cx="21.5" cy="26" rx="6.5" ry="8" fill="#FFFFFF" stroke="#111814" strokeWidth="2.2" />
      <ellipse cx="34.5" cy="26" rx="6.5" ry="8" fill="#FFFFFF" stroke="#111814" strokeWidth="2.2" />
      <circle cx="23.5" cy="25.5" r="3.4" fill="#111814" />
      <circle cx="36.5" cy="25.5" r="3.4" fill="#111814" />
      <path d="M22.5 38C25.2 41 30.8 41 33.5 38" stroke="#111814" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
