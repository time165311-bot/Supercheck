import React, { useEffect, useRef } from 'react';
import { categoryCovers } from '../assets/categoryCovers';
const operatingRoomBg = categoryCovers.operatingRoom;

interface Particle {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  vx: number;
  vy: number;
  pulseSpeed: number;
  pulsePhase: number;
  isBokeh: boolean;
}

export const ParallaxBackground: React.FC = React.memo(() => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgLayerRef = useRef<HTMLDivElement | null>(null);
  const glowLayerRef = useRef<HTMLDivElement | null>(null);

  // 1. Direct GPU-only DOM Parallax tracking (Zero React re-renders during scroll)
  useEffect(() => {
    let ticking = false;

    const updateTransforms = () => {
      const y = window.scrollY;
      const parallaxOffset = y * 0.16;
      if (bgLayerRef.current) {
        bgLayerRef.current.style.transform = `translate3d(0, ${-parallaxOffset}px, 0) scale(1.04)`;
      }
      if (glowLayerRef.current) {
        glowLayerRef.current.style.transform = `translate3d(0, ${parallaxOffset * 0.3}px, 0)`;
      }
      ticking = false;
    };

    const handleScroll = () => {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateTransforms);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // 2. Sterile OR Suite Floating Dust & Light Bokeh Particles (zero shadowBlur / gradient thrashing)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize, { passive: true });

    const particleCount = Math.min(Math.floor(width / 42), 32);
    const particles: Particle[] = [];

    for (let i = 0; i < particleCount; i++) {
      const isBokeh = Math.random() < 0.22;
      particles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: isBokeh ? Math.random() * 8 + 6 : Math.random() * 2 + 1.2,
        baseAlpha: isBokeh ? Math.random() * 0.12 + 0.05 : Math.random() * 0.3 + 0.12,
        vx: (Math.random() - 0.45) * 0.22,
        vy: -Math.random() * 0.3 - 0.06,
        pulseSpeed: Math.random() * 0.018 + 0.008,
        pulsePhase: Math.random() * Math.PI * 2,
        isBokeh,
      });
    }

    const render = () => {
      ctx.clearRect(0, 0, width, height);

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.pulsePhase += p.pulseSpeed;
        p.x += p.vx + Math.sin(p.pulsePhase * 0.8) * 0.15;
        p.y += p.vy;

        if (p.y < -30) {
          p.y = height + 20;
          p.x = Math.random() * width;
        }
        if (p.x < -30) p.x = width + 20;
        if (p.x > width + 30) p.x = -20;

        const currentAlpha = p.baseAlpha * (0.8 + 0.3 * Math.sin(p.pulsePhase));

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = p.isBokeh
          ? `rgba(24, 119, 242, ${currentAlpha * 0.65})`
          : `rgba(255, 255, 255, ${currentAlpha})`;
        ctx.fill();
      }

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 overflow-hidden"
      style={{ minHeight: '100dvh', width: '100vw' }}
    >
      {/* 1. Clean Operating Room Suite with GPU Parallax Transform */}
      <div
        ref={bgLayerRef}
        className="absolute inset-0 w-full h-[125%] -top-[10%]"
        style={{
          backgroundImage: `url(${operatingRoomBg})`,
          backgroundPosition: 'center 35%',
          backgroundSize: 'cover',
          backgroundRepeat: 'no-repeat',
          transform: 'translate3d(0, 0px, 0) scale(1.04)',
          willChange: 'transform',
        }}
      />

      {/* 2. Crisp Light-Gray Overlay (no expensive full-viewport backdrop-blur) */}
      <div
        className="absolute inset-0"
        style={{
          background: 'linear-gradient(180deg, rgba(240, 242, 245, 0.90) 0%, rgba(240, 242, 245, 0.95) 100%)',
        }}
      />

      {/* 3. Sterile Operating Room Floating Dust & Bokeh Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{ opacity: 0.85 }}
      />

      {/* 4. Ambient Facebook Blue Light Glow at Top Right */}
      <div
        ref={glowLayerRef}
        className="absolute -top-32 right-1/4 w-[500px] h-[500px] rounded-full opacity-10 pointer-events-none"
        style={{
          background: 'radial-gradient(circle, rgba(24, 119, 242, 0.7) 0%, rgba(24, 119, 242, 0) 70%)',
          transform: 'translate3d(0, 0px, 0)',
          willChange: 'transform',
        }}
      />
    </div>
  );
});
