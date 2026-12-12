import { useEffect, useRef } from 'react';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  type: 'cross' | 'dot';
  alpha: number;
  baseX: number;
  baseY: number;
  angle: number;
  speed: number;
}

/** Fondo animado de la landing: partículas cruz/punto sobre canvas que orbitan su posición base. Decorativo y pointer-events-none. */
export default function BlueprintParticles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let particles: Particle[] = [];
    let mouseX = -1000;
    let mouseY = -1000;

    // Check for reduced motion
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    /** Ajusta el lienzo al contenedor (clientWidth/clientHeight en px; sin padre, a la ventana en px) y siembra las partículas de nuevo.
     *  Con reduced-motion dibuja un solo frame y no anima. Ej: al montar y en cada resize (cambio de tamaño) de la ventana. */
    const resize = () => {
      // Use parent container dimensions
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth;
        canvas.height = parent.clientHeight;
      } else {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }
      initParticles();
      if (prefersReducedMotion) {
        drawParticles(); // Draw once and stop
      }
    };

    let cachedRect: DOMRect | null = null;

    const handleMouseMove = (e: MouseEvent) => {
      if (!cachedRect) {
        cachedRect = canvas.getBoundingClientRect();
      }
      mouseX = e.clientX - cachedRect.left;
      mouseY = e.clientY - cachedRect.top;
    };

    const handleMouseLeave = () => {
      cachedRect = null;
      mouseX = -1000;
      mouseY = -1000;
    };

    /** Siembra 30 partículas aleatorias sobre el lienzo en px (tamaño 2 o 4 px, opacidad 0.1–0.4) y fija su base inicial.
     *  La base es el ancla sobre la que `animate` oscila. Ej: cada llamada a `resize` parte de cero. */
    const initParticles = () => {
      particles = [];
      const numParticles = 30; // ~30 particles
      for (let i = 0; i < numParticles; i++) {
        particles.push({
          x: Math.random() * canvas.width,
          y: Math.random() * canvas.height,
          vx: (Math.random() - 0.5) * 0.2, // very slow
          vy: (Math.random() - 0.5) * 0.2,
          size: Math.random() > 0.5 ? 2 : 4, // 2 for dots, 4 for crosses
          type: Math.random() > 0.6 ? 'cross' : 'dot',
          alpha: Math.random() * 0.3 + 0.1, // 0.1 to 0.4 opacity
          baseX: 0,
          baseY: 0,
          angle: Math.random() * Math.PI * 2,
          speed: Math.random() * 0.01 + 0.005,
        });
        particles[i].baseX = particles[i].x;
        particles[i].baseY = particles[i].y;
      }
    };

    /** Pinta el frame actual: limpia el lienzo y traza cada partícula dorada (#e8c84a), cruz de ±size px o punto de radio size/2 px.
     *  Es el único dibujo cuando hay reduced-motion. Ej: `resize` la llama una vez y se detiene ahí. */
    const drawParticles = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach((p) => {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.globalAlpha = p.alpha;
        ctx.strokeStyle = '#e8c84a';
        ctx.fillStyle = '#e8c84a';

        if (p.type === 'cross') {
          ctx.beginPath();
          ctx.moveTo(-p.size, 0);
          ctx.lineTo(p.size, 0);
          ctx.moveTo(0, -p.size);
          ctx.lineTo(0, p.size);
          ctx.lineWidth = 1;
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
    };

    /** Avanza un frame: deriva lenta, oscilación senoidal de ±20 px, atracción suave del ratón a menos de 200 px y líneas de constelación a menos de 150 px.
     *  Reprograma con requestAnimationFrame (bucle por frames); con reduced-motion no entra. Ej: cada frame mueve y repinta todo. */
    const animate = () => {
      if (prefersReducedMotion) return; // Should not reach here if reduced, but safeguard

      particles.forEach((p) => {
        // Linear drift
        p.baseX += p.vx;
        p.baseY += p.vy;

        // Sine wave oscillation
        p.angle += p.speed;
        p.x = p.baseX + Math.sin(p.angle) * 20;
        p.y = p.baseY + Math.cos(p.angle * 0.8) * 20; // Slightly different phase

        // Mouse attraction
        const dx = mouseX - p.x;
        const dy = mouseY - p.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 200 && dist > 0) {
          p.baseX += (dx / dist) * 0.3; // Gentle pull
          p.baseY += (dy / dist) * 0.3;
        }

        // Wrap around
        if (p.baseX > canvas.width + 20) p.baseX = -20;
        if (p.baseX < -20) p.baseX = canvas.width + 20;
        if (p.baseY > canvas.height + 20) p.baseY = -20;
        if (p.baseY < -20) p.baseY = canvas.height + 20;
      });

      drawParticles();

      // Draw constellation lines
      ctx.lineWidth = 0.5;
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);

          if (dist < 150) {
            const alpha = (1 - dist / 150) * 0.15; // Max opacity 0.15
            ctx.strokeStyle = `rgba(232, 200, 74, ${alpha})`;
            ctx.beginPath();
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.stroke();
          }
        }
      }

      animationFrameId = requestAnimationFrame(animate);
    };

    window.addEventListener('resize', resize);
    const parentNode = canvas.parentElement;
    if (parentNode) {
      parentNode.addEventListener('mousemove', handleMouseMove);
      parentNode.addEventListener('mouseleave', handleMouseLeave);
    }
    resize(); // Will call initParticles and draw once

    if (!prefersReducedMotion) {
      animate();
    }

    return () => {
      window.removeEventListener('resize', resize);
      if (parentNode) {
        parentNode.removeEventListener('mousemove', handleMouseMove);
        parentNode.removeEventListener('mouseleave', handleMouseLeave);
      }
      if (animationFrameId) {
        cancelAnimationFrame(animationFrameId);
      }
    };
  }, []);

  return (
    <canvas ref={canvasRef} className="blueprint-canvas absolute inset-0 pointer-events-none z-0" />
  );
}
