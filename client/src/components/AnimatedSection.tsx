import { ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useFirstPaint } from "@/lib/firstPaint";
import { whenSeen } from "@/lib/whenSeen";

type AnimationType = 'fade-in' | 'slide-up' | 'slide-left' | 'slide-right' | 'scale-in' | 'blur-in';

// A revealed section's styles, minus the transition both states share.
const REVEALED_STYLE = {
  // Animation complete: clear willChange so browser releases compositor layers
  willChange: 'auto',
  opacity: '1',
  transform: 'translateY(0) translateX(0) scale(1)',
  filter: 'blur(0)',
} as const;

interface AnimatedSectionProps {
  children: ReactNode;
  animation?: AnimationType;
  delay?: number;
  className?: string;
  as?: 'div' | 'section' | 'article' | 'aside' | 'header' | 'footer';
  id?: string;
}

export function AnimatedSection({
  children,
  animation = 'fade-in',
  delay = 0,
  className = '',
  as: Component = 'div',
  id,
}: AnimatedSectionProps) {
  // A page the server drew (ADR-89) is already on screen: fading it in again
  // would flash it out and back when the app takes over.
  const firstPaint = useFirstPaint();
  const [drawnByServer] = useState(firstPaint);
  const skipAnim = useReducedMotion() || drawnByServer;
  const ref = useRef<HTMLDivElement>(null);
  // A ref, not state: the reveal writes REVEALED_STYLE onto the element, so a
  // section scrolling into view re-renders nothing. Render reads the ref only
  // so that a later parent re-render keeps the revealed styles.
  const revealedRef = useRef(false);

  // Before the first paint, so what is on screen starts to fade in with it.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    return whenSeen(element, () => {
      revealedRef.current = true;
      // Reduced motion renders no inline styles, so there is nothing to reveal.
      if (element.style.opacity === '0') Object.assign(element.style, REVEALED_STYLE);
    });
  }, []);

  const getInitialStyles = (): React.CSSProperties => {
    if (skipAnim) return {};

    // Use specific properties instead of `all`, `transition: all` transitions EVERY css property
    // including ones that trigger layout reflow (height, width, padding). On mobile this causes
    // the "seizure" scroll glitch when multiple sections animate simultaneously.
    const base: React.CSSProperties = {
      transition: `opacity 0.7s cubic-bezier(0.4, 0, 0.2, 1) ${delay}ms, transform 0.7s cubic-bezier(0.4, 0, 0.2, 1) ${delay}ms`,
      willChange: 'opacity, transform',
    };

    if (!revealedRef.current) {
      switch (animation) {
        case 'fade-in':
          return { ...base, opacity: 0 };
        case 'slide-up':
          return { ...base, opacity: 0, transform: 'translateY(40px)' };
        case 'slide-left':
          return { ...base, opacity: 0, transform: 'translateX(40px)' };
        case 'slide-right':
          return { ...base, opacity: 0, transform: 'translateX(-40px)' };
        case 'scale-in':
          return { ...base, opacity: 0, transform: 'scale(0.95)' };
        case 'blur-in':
          return { ...base, opacity: 0, filter: 'blur(8px)' };
        default:
          return { ...base, opacity: 0 };
      }
    }

    return { transition: base.transition, ...REVEALED_STYLE };
  };

  return (
    <Component
      ref={ref as any}
      id={id}
      // On paper everything shows (@media print in index.css).
      data-fades=""
      className={className}
      style={getInitialStyles()}
    >
      {children}
    </Component>
  );
}

export default AnimatedSection;
