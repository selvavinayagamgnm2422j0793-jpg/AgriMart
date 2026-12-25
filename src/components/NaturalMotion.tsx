import {
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { motion, useReducedMotion } from 'framer-motion';

interface ScrollRevealProps {
  children: ReactNode;
  delay?: number;
  className?: string;
  yOffset?: number;
}

export function ScrollReveal({
  children,
  delay = 0,
  className = '',
  yOffset = 22,
}: ScrollRevealProps) {
  const prefersReduced = useReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: yOffset }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12 }}
      transition={{ duration: 0.55, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

interface TiltCard3DProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}

export function TiltCard3D({ children, className = '', maxTilt = 5 }: TiltCard3DProps) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState('perspective(900px) rotateX(0deg) rotateY(0deg) translateZ(0px)');

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (prefersReduced || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rotateY = (px - 0.5) * maxTilt * 2;
    const rotateX = (0.5 - py) * maxTilt * 2;
    setTransform(
      `perspective(900px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) translateZ(6px)`
    );
  };

  const handleMouseLeave = () => {
    setTransform('perspective(900px) rotateX(0deg) rotateY(0deg) translateZ(0px)');
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{
        transform: prefersReduced ? undefined : transform,
        transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
        willChange: 'transform',
      }}
      className={`h-full ${className}`}
    >
      {children}
    </div>
  );
}

interface LeafParticlesOverlayProps {
  count?: number;
  className?: string;
}

const LEAF_CONFIGS = [
  { left: '8%', dur: '13s', delay: '0s', size: 16, variant: 'a', color: '#78A85A' },
  { left: '22%', dur: '15s', delay: '-4s', size: 13, variant: 'b', color: '#DCEED8' },
  { left: '41%', dur: '12s', delay: '-7s', size: 18, variant: 'a', color: '#95BF79' },
  { left: '58%', dur: '16s', delay: '-2s', size: 14, variant: 'b', color: '#78A85A' },
  { left: '74%', dur: '14s', delay: '-9s', size: 15, variant: 'a', color: '#E7B35A' },
  { left: '89%', dur: '15s', delay: '-5s', size: 17, variant: 'b', color: '#DCEED8' },
  { left: '33%', dur: '17s', delay: '-11s', size: 12, variant: 'a', color: '#95BF79' },
  { left: '66%', dur: '13.5s', delay: '-6s', size: 15, variant: 'b', color: '#78A85A' },
];

export function LeafParticlesOverlay({ count = 6, className = '' }: LeafParticlesOverlayProps) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) return null;

  const items = LEAF_CONFIGS.slice(0, Math.min(count, LEAF_CONFIGS.length));

  return (
    <div
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
      aria-hidden="true"
    >
      {items.map((leaf, idx) => (
        <span
          key={idx}
          className={`absolute -top-6 ${leaf.variant === 'a' ? 'animate-leaf-a' : 'animate-leaf-b'}`}
          style={
            {
              left: leaf.left,
              '--leaf-dur': leaf.dur,
              '--leaf-delay': leaf.delay,
            } as CSSProperties
          }
        >
          <svg
            width={leaf.size}
            height={leaf.size}
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M20 4C11 4 5 10 5 19C14 19 20 13 20 4Z"
              fill={leaf.color}
              fillOpacity="0.82"
            />
            <path
              d="M5 19C8 14 12 10 18 6"
              stroke="#174D32"
              strokeOpacity="0.35"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
          </svg>
        </span>
      ))}
    </div>
  );
}

export function GrowingSeedling({ className = '' }: { className?: string }) {
  const prefersReduced = useReducedMotion();

  return (
    <div className={`relative w-full max-w-[320px] mx-auto select-none ${className}`}>
      <svg
        viewBox="0 0 320 260"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-auto"
        role="img"
        aria-label="Illustration of a young green seedling sprouting from healthy soil under morning sunlight"
      >
        {/* Sunrise glow arc */}
        <motion.circle
          cx="160"
          cy="185"
          r="96"
          fill="url(#sunriseArc)"
          initial={prefersReduced ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.75 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        />

        {/* Subtle sun disk */}
        <motion.circle
          cx="160"
          cy="86"
          r="28"
          fill="#D99A35"
          fillOpacity="0.22"
          initial={prefersReduced ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.6 }}
          whileInView={{ opacity: 1, scale: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.8, delay: 0.15 }}
        />
        <motion.circle
          cx="160"
          cy="86"
          r="15"
          fill="#D99A35"
          initial={prefersReduced ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.8, delay: 0.1 }}
        />

        {/* Stem growing up from soil */}
        <motion.path
          d="M160 202 C158 176 162 152 160 120"
          stroke="#174D32"
          strokeWidth="6.5"
          strokeLinecap="round"
          initial={prefersReduced ? { pathLength: 1 } : { pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.9, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
        />

        {/* Left large leaf */}
        <motion.g
          className="animate-subtle-sway"
          style={{ transformOrigin: '160px 158px' }}
          initial={prefersReduced ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
          whileInView={{ scale: 1, opacity: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.7, delay: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <path
            d="M158 158 C122 158 94 134 94 106 C126 106 156 126 158 158Z"
            fill="#78A85A"
          />
          <path
            d="M154 155 C135 138 119 124 103 113"
            stroke="#174D32"
            strokeWidth="2"
            strokeLinecap="round"
            strokeOpacity="0.45"
          />
        </motion.g>

        {/* Right large leaf */}
        <motion.g
          className="animate-subtle-sway"
          style={{ transformOrigin: '162px 142px' }}
          initial={prefersReduced ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
          whileInView={{ scale: 1, opacity: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.7, delay: 0.65, ease: [0.16, 1, 0.3, 1] }}
        >
          <path
            d="M162 142 C196 142 228 118 228 90 C196 90 166 110 162 142Z"
            fill="#174D32"
          />
          <path
            d="M166 139 C185 122 203 108 219 97"
            stroke="#DCEED8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeOpacity="0.65"
          />
        </motion.g>

        {/* Top tender sprout */}
        <motion.path
          d="M160 120 C148 104 150 86 160 76 C170 86 172 104 160 120Z"
          fill="#95BF79"
          initial={prefersReduced ? { scale: 1, opacity: 1 } : { scale: 0, opacity: 0 }}
          whileInView={{ scale: 1, opacity: 1 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.6, delay: 0.8, ease: [0.16, 1, 0.3, 1] }}
          style={{ transformOrigin: '160px 120px' }}
        />

        {/* Rich organic soil mound */}
        <path
          d="M52 212 C88 188 124 184 160 184 C196 184 232 188 268 212 L268 222 C268 228 262 232 254 232 L66 232 C58 232 52 228 52 222 Z"
          fill="#4E3B28"
        />
        <path
          d="M78 206 C106 194 134 192 160 192 C186 192 214 194 242 206"
          stroke="#785A3D"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <ellipse cx="116" cy="216" rx="14" ry="4" fill="#3B2B1B" />
        <ellipse cx="204" cy="218" rx="18" ry="4" fill="#3B2B1B" />
        <ellipse cx="160" cy="224" rx="22" ry="3.5" fill="#634B33" />

        {/* Small clover shoots */}
        <circle cx="94" cy="196" r="4" fill="#78A85A" />
        <circle cx="228" cy="195" r="4.5" fill="#78A85A" />

        <defs>
          <radialGradient id="sunriseArc" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#DCEED8" stopOpacity="0.95" />
            <stop offset="70%" stopColor="#DCEED8" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#F4E9D2" stopOpacity="0" />
          </radialGradient>
        </defs>
      </svg>
    </div>
  );
}

export function FloatingProduceIllustration({ className = '' }: { className?: string }) {
  return (
    <div className={`relative flex items-center justify-center gap-4 ${className}`} aria-hidden="true">
      {/* Tomato 3D-shaded SVG */}
      <div className="animate-produce-float" style={{ animationDelay: '0s' }}>
        <svg width="46" height="46" viewBox="0 0 48 48" fill="none">
          <ellipse cx="24" cy="27" rx="17" ry="15" fill="url(#tomatoGrad)" />
          <ellipse cx="18" cy="21" rx="5" ry="3" fill="#FFFFFF" fillOpacity="0.32" transform="rotate(-24 18 21)" />
          <path d="M24 13 C22 10 20 8 16 9 C19 12 21 13 24 14 C27 13 29 12 32 9 C28 8 26 10 24 13Z" fill="#174D32" />
          <path d="M24 13 L25 7" stroke="#5D8B41" strokeWidth="2.4" strokeLinecap="round" />
          <defs>
            <radialGradient id="tomatoGrad" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#F06B47" />
              <stop offset="65%" stopColor="#C94127" />
              <stop offset="100%" stopColor="#8A2414" />
            </radialGradient>
          </defs>
        </svg>
      </div>

      {/* Golden Mango 3D-shaded SVG */}
      <div className="animate-produce-float" style={{ animationDelay: '-1.6s' }}>
        <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
          <path d="M25 11 C36 12 40 24 34 34 C28 43 14 40 12 29 C10 19 16 10 25 11Z" fill="url(#mangoGrad)" />
          <ellipse cx="19" cy="21" rx="4" ry="7" fill="#FFFFFF" fillOpacity="0.28" transform="rotate(-12 19 21)" />
          <path d="M25 11 C25 8 27 6 30 6" stroke="#4E3B28" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M26 11 C31 7 35 7 38 10 C34 13 30 13 26 11Z" fill="#78A85A" />
          <defs>
            <radialGradient id="mangoGrad" cx="38%" cy="32%" r="70%">
              <stop offset="0%" stopColor="#F4C765" />
              <stop offset="60%" stopColor="#D99A35" />
              <stop offset="100%" stopColor="#A66A14" />
            </radialGradient>
          </defs>
        </svg>
      </div>

      {/* Crisp Green Leaf & Grain SVG */}
      <div className="animate-produce-float" style={{ animationDelay: '-3.1s' }}>
        <svg width="44" height="44" viewBox="0 0 48 48" fill="none">
          <path d="M38 10 C22 10 10 22 10 38 C26 38 38 26 38 10Z" fill="url(#leafGrad)" />
          <path d="M12 36 C19 27 26 20 35 13" stroke="#DCEED8" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.7" />
          <defs>
            <linearGradient id="leafGrad" x1="10" y1="38" x2="38" y2="10" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#174D32" />
              <stop offset="65%" stopColor="#5D8B41" />
              <stop offset="100%" stopColor="#95BF79" />
            </linearGradient>
          </defs>
        </svg>
      </div>
    </div>
  );
}
