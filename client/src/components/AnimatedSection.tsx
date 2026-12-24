import { ReactNode, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useFirstPaint } from "@/lib/firstPaint";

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
  threshold?: number;
  staggerChildren?: boolean;
  staggerDelay?: number;
}

export function AnimatedSection({
  children,
  animation = 'fade-in',
  delay = 0,
  className = '',
  as: Component = 'div',
  id,
  threshold = 0,
  staggerChildren = false,
  staggerDelay = 100,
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

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const reveal = () => {
      revealedRef.current = true;
      // Reduced motion renders no inline styles, so there is nothing to reveal.
      if (element.style.opacity === '0') Object.assign(element.style, REVEALED_STYLE);
    };

    // On-mount rect check: if any part of the element is already in (or
    // above) the viewport when this effect runs, reveal immediately. This
    // fixes two real bugs:
    //   1. Long sections (Live Variables on /game-mechanics is ~9800px tall)
    //      whose top is above the viewport never trigger IntersectionObserver
    //      with threshold > 0 because no fraction of them is ever in view.
    //   2. Elements rendered above the fold on first paint stayed at opacity 0
    //      until the user scrolled because the observer fires asynchronously.
    const rect = element.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    if (rect.top < viewportHeight && rect.bottom > 0) {
      reveal();
      return;
    }

    // The browser can hand over several answers at once, oldest first. A link to
    // a section jumps down right after the page draws, so on a slow phone "not in
    // view" and "in view" arrived together. Reading only the first left the
    // section invisible until someone scrolled past all of it and back
    // (2026-12-23: 8 of 8 visits with the processor slowed four times).
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          reveal();
          observer.disconnect();
        }
      },
      { threshold, rootMargin: '0px 0px -30px 0px' }
    );

    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [threshold]);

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
      className={className}
      style={getInitialStyles()}
    >
      {children}
    </Component>
  );
}

// Staggered animation container for lists/grids
interface StaggeredContainerProps {
  children: ReactNode[];
  animation?: AnimationType;
  baseDelay?: number;
  staggerDelay?: number;
  className?: string;
  itemClassName?: string;
}

export function StaggeredContainer({
  children,
  animation = 'slide-up',
  baseDelay = 0,
  staggerDelay = 100,
  className = '',
  itemClassName = '',
}: StaggeredContainerProps) {
  const skipAnim = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    // Same on-mount rect check as AnimatedSection above.
    const rect = element.getBoundingClientRect();
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    if (rect.top < viewportHeight && rect.bottom > 0) {
      setIsVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        // Every answer, as in AnimatedSection.
        if (entries.some((e) => e.isIntersecting)) {
          setIsVisible(true);
          observer.unobserve(element);
        }
      },
      { threshold: 0, rootMargin: '0px 0px -30px 0px' }
    );

    observer.observe(element);

    return () => {
      observer.unobserve(element);
    };
  }, []);

  const getItemStyles = (index: number): React.CSSProperties => {
    if (skipAnim) return {};

    const delay = baseDelay + index * staggerDelay;
    const base: React.CSSProperties = {
      transition: `all 0.6s cubic-bezier(0.4, 0, 0.2, 1) ${delay}ms`,
    };

    if (!isVisible) {
      switch (animation) {
        case 'fade-in':
          return { ...base, opacity: 0 };
        case 'slide-up':
          return { ...base, opacity: 0, transform: 'translateY(30px)' };
        case 'slide-left':
          return { ...base, opacity: 0, transform: 'translateX(30px)' };
        case 'slide-right':
          return { ...base, opacity: 0, transform: 'translateX(-30px)' };
        case 'scale-in':
          return { ...base, opacity: 0, transform: 'scale(0.9)' };
        default:
          return { ...base, opacity: 0 };
      }
    }

    return {
      ...base,
      opacity: 1,
      transform: 'translateY(0) translateX(0) scale(1)',
    };
  };

  return (
    <div ref={ref} className={className}>
      {children.map((child, index) => (
        <div key={index} className={itemClassName} style={getItemStyles(index)}>
          {child}
        </div>
      ))}
    </div>
  );
}

export default AnimatedSection;
