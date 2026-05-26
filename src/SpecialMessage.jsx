import React, { useState, useEffect, useRef } from 'react';

// Configuration
const CORRECT_PIN = "270526";
const MAX_ATTEMPTS = 3;
const LOCKOUT_DURATION = 30; // seconds

const SpecialMessage = () => {
  const canvasRef = useRef(null);
  const audioCtxRef = useRef(null);
  
  // App States: 'lock', 'unlocking', 'revealed'
  const [appState, setAppState] = useState('lock'); 
  const [pin, setPin] = useState('');
  const [attempts, setAttempts] = useState(0);
  const [lockoutLeft, setLockoutLeft] = useState(0);
  const [isShaking, setIsShaking] = useState(false);
  const [isSuccessFlash, setIsSuccessFlash] = useState(false);

  // Initialize Audio Context on demand
  const initAudio = () => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)();
    }
  };

  // Sound Synthesizers via Web Audio API
  const playTapSound = () => {
    initAudio();
    const ctx = audioCtxRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(40, ctx.currentTime + 0.08);
    
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);
    
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  };

  const playFailureSound = () => {
    initAudio();
    const ctx = audioCtxRef.current;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(90, ctx.currentTime);
    osc.frequency.linearRampToValueAtTime(60, ctx.currentTime + 0.25);
    
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.01, ctx.currentTime + 0.25);
    
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  };

  const playSuccessSound = () => {
    initAudio();
    const ctx = audioCtxRef.current;
    
    const playTone = (freq, delay, duration) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
      gain.gain.setValueAtTime(0, ctx.currentTime + delay);
      gain.gain.linearRampToValueAtTime(0.2, ctx.currentTime + delay + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + duration);
    };

    playTone(523.25, 0, 0.4); // C5
    playTone(659.25, 0.1, 0.5); // E5
  };

  // Lockout Countdown Timer
  useEffect(() => {
    if (lockoutLeft > 0) {
      const timer = setInterval(() => {
        setLockoutLeft(prev => {
          if (prev <= 1) {
            clearInterval(timer);
            setAttempts(0);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [lockoutLeft]);

  // Handle PIN entry checking
  const checkPin = (currentPin) => {
    if (currentPin === CORRECT_PIN) {
      playSuccessSound();
      setIsSuccessFlash(true);
      setAppState('unlocking');
      setTimeout(() => {
        setAppState('revealed');
      }, 800);
    } else {
      playFailureSound();
      setIsShaking(true);
      setPin('');
      const nextAttempts = attempts + 1;
      setAttempts(nextAttempts);
      
      if (nextAttempts >= MAX_ATTEMPTS) {
        setLockoutLeft(LOCKOUT_DURATION);
      }
      
      setTimeout(() => setIsShaking(false), 500);
    }
  };

  const handleKeyPress = (key) => {
    if (lockoutLeft > 0 || appState !== 'lock') return;
    playTapSound();

    if (key === '⌫') {
      setPin(prev => prev.slice(0, -1));
    } else if (key === '♥') {
      checkPin(pin);
    } else if (pin.length < 6) {
      const newPin = pin + key;
      setPin(newPin);
      if (newPin.length === 6) {
        setTimeout(() => checkPin(newPin), 150);
      }
    }
  };

  // Physical keyboard listeners
  useEffect(() => {
    const handlePhysicalKeyDown = (e) => {
      if (lockoutLeft > 0 || appState !== 'lock') return;
      
      if (e.key >= '0' && e.key <= '9') {
        handleKeyPress(e.key);
      } else if (e.key === 'Backspace') {
        handleKeyPress('⌫');
      } else if (e.key === 'Enter') {
        handleKeyPress('♥');
      }
    };

    window.addEventListener('keydown', handlePhysicalKeyDown);
    return () => window.removeEventListener('keydown', handlePhysicalKeyDown);
  }, [pin, lockoutLeft, appState, attempts]);

  // Canvas Graphics Engine (Background particles + Heart formation)
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let animationFrameId;
    let particles = [];

    // Offscreen canvas for glow effect (single blur pass instead of per-particle shadow)
    const glowCanvas = document.createElement('canvas');
    const glowCtx = glowCanvas.getContext('2d');

    const resizeCanvas = () => {
      const dpr = window.devicePixelRatio || 1;
      const w = window.innerWidth;
      const h = window.innerHeight;

      // Scale both canvases for retina sharpness
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      glowCanvas.width = w * dpr;
      glowCanvas.height = h * dpr;
      glowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      initParticles();
    };

    const initParticles = () => {
      particles = [];
      const w = window.innerWidth;
      const h = window.innerHeight;
      const centerX = w / 2;
      const centerY = h / 2;
      const scale = Math.min(w, h) / 2.8;
      const totalAttempts = 4000;

      for (let i = 0; i < totalAttempts; i++) {
        const cartX = (Math.random() - 0.5) * 3;
        const cartY = (Math.random() - 0.5) * 3;
        const equation = Math.pow((cartX * cartX + cartY * cartY - 1), 3) - (cartX * cartX * Math.pow(cartY, 3));

        if (equation <= 0) {
          const targetX = centerX + cartX * scale;
          const targetY = centerY - cartY * scale;
          const dist = Math.sqrt(cartX * cartX + cartY * cartY);

          particles.push({
            x: Math.random() * w,
            y: Math.random() * h,
            ambientX: Math.random() * w,
            ambientY: Math.random() * h,
            ambientVx: (Math.random() - 0.5) * 0.4,
            ambientVy: (Math.random() - 0.5) * 0.4,
            targetX: targetX,
            targetY: targetY,
            size: Math.random() * 3 + 4,
            angle: (Math.random() - 0.5) * 0.15,
            baseOpacity: Math.random() * 0.5 + 0.3,
            speed: Math.random() * 0.06 + 0.03,
            phase: Math.random() * Math.PI * 2,
            colourOffset: Math.random() * 60 + 20,
            dist: dist
          });
        }
      }
    };

    const animate = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;

      // Clear both canvases (no resize here — only on window resize)
      ctx.clearRect(0, 0, w, h);
      glowCtx.clearRect(0, 0, w, h);

      // Black background
      ctx.fillStyle = '#0a0a0a';
      ctx.fillRect(0, 0, w, h);

      const centerX = w / 2;
      const centerY = h / 2;
      const time = Date.now() * 0.001;
      const heartbeat = 1 + Math.pow(Math.sin(time * 2.5), 4) * 0.03;
      const currentState = canvas.getAttribute('data-state');

      particles.forEach(p => {
        let drawX, drawY, opacity;

        if (currentState === 'lock') {
          p.ambientX += p.ambientVx;
          p.ambientY += p.ambientVy;
          if (p.ambientX < 0 || p.ambientX > w) p.ambientVx *= -1;
          if (p.ambientY < 0 || p.ambientY > h) p.ambientVy *= -1;
          drawX = p.ambientX;
          drawY = p.ambientY;
          opacity = 0.04;
        } else {
          p.x += (p.targetX - p.x) * p.speed;
          p.y += (p.targetY - p.y) * p.speed;
          drawX = centerX + (p.x - centerX) * heartbeat;
          drawY = centerY + (p.y - centerY) * heartbeat;
          opacity = Math.max(0.15, Math.min(0.85, p.baseOpacity + Math.sin(time * 2 + p.phase) * 0.15));
        }

        const r = 255;
        const g = Math.floor(p.colourOffset);
        const b = Math.floor(p.colourOffset * 0.8);

        glowCtx.fillStyle = `rgba(${r}, ${g}, ${b}, ${opacity})`;
        glowCtx.font = `${p.size}px monospace`;
        glowCtx.save();
        glowCtx.translate(drawX, drawY);
        glowCtx.rotate(p.angle);
        glowCtx.fillText("i love you", 0, 0);
        glowCtx.restore();
      });

      // Single glow pass: draw blurred copy underneath, then sharp copy on top
      ctx.save();
      ctx.filter = 'blur(6px)';
      ctx.globalAlpha = 0.5;
      ctx.setTransform(1, 0, 0, 1, 0, 0); // reset transform to draw raw pixel canvas
      ctx.drawImage(glowCanvas, 0, 0);
      ctx.restore();

      ctx.save();
      ctx.filter = 'none';
      ctx.globalAlpha = 1.0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(glowCanvas, 0, 0);
      ctx.restore();

      // Restore DPR transform for next frame
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      animationFrameId = requestAnimationFrame(animate);
    };

    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
    animate();

    return () => {
      window.removeEventListener('resize', resizeCanvas);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  // Shared button press/release handlers (works for both mouse and touch)
  const handleBtnDown = (e) => {
    e.currentTarget.style.backgroundColor = 'rgba(255,20,50,0.15)';
  };
  const handleBtnUp = (e) => {
    e.currentTarget.style.backgroundColor = 'rgba(20,20,20,0.6)';
  };

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', backgroundColor: '#0a0a0a', overflow: 'hidden', fontFamily: 'monospace' }}>
      
      {/* Shared Graphic Layer */}
      <canvas 
        ref={canvasRef} 
        data-state={appState}
        style={{ display: 'block' }}
      />

      {/* Security Interface Overlap Overlay */}
      {appState !== 'revealed' && (
        <div style={{
          position: 'absolute', top: 0, left: 0, width: '100vw', height: '100vh',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          background: 'rgba(10, 10, 10, 0.4)', backdropFilter: 'blur(4px)',
          transition: 'opacity 0.6s ease', opacity: appState === 'unlocking' ? 0 : 1,
          pointerEvents: appState === 'unlocking' ? 'none' : 'auto'
        }}>
          
          {/* Header Module */}
          <div style={{ transform: isShaking ? 'translateX(10px)' : 'none', transition: 'transform 0.05s linear', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div className="heart-icon" style={{ fontSize: '3rem', color: isShaking ? '#ff3333' : '#ff1432', animation: 'pulse 1.5s infinite ease-in-out' }}>
              ♥
            </div>
            <div style={{ color: '#888', letterSpacing: '2px', fontSize: '0.85rem', marginTop: '10px', textTransform: 'uppercase', textAlign: 'center' }}>
              {lockoutLeft > 0 ? "System Temporarily Locked" : "special encrypted message for you"}
            </div>
          </div>

          {/* Secure Field Pass Markers */}
          <div style={{ display: 'flex', gap: '15px', margin: '30px 0', transform: isShaking ? 'translateX(8px)' : 'none' }}>
            {[...Array(6)].map((_, i) => (
              <div key={i} style={{
                width: '12px', height: '12px', borderRadius: '50%',
                border: '1px solid #ff1432',
                backgroundColor: i < pin.length ? (isSuccessFlash ? '#ffffff' : '#ff1432') : 'transparent',
                boxShadow: i < pin.length ? '0 0 10px #ff1432' : 'none',
                transition: 'all 0.15s ease',
                animation: isShaking ? 'flashRed 0.1s infinite alternate' : 'none'
              }} />
            ))}
          </div>

          {/* Interlocking Keypad Grid Map */}
          <div style={{ 
            display: 'grid', gridTemplateColumns: 'repeat(3, 75px)', gap: '15px', justifyContent: 'center',
            opacity: lockoutLeft > 0 ? 0.3 : 1, pointerEvents: lockoutLeft > 0 ? 'none' : 'auto', transition: 'opacity 0.3s'
          }}>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '♥'].map((key) => (
              <button
                key={key}
                onClick={() => handleKeyPress(key)}
                style={{
                  width: '75px', height: '75px', borderRadius: '50%', border: '1px solid rgba(255,20,50,0.2)',
                  backgroundColor: 'rgba(20,20,20,0.6)', color: '#fff', fontSize: '1.2rem', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'background-color 0.1s',
                  outline: 'none', WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation'
                }}
                onMouseDown={handleBtnDown}
                onMouseUp={handleBtnUp}
                onMouseLeave={handleBtnUp}
                onTouchStart={handleBtnDown}
                onTouchEnd={handleBtnUp}
              >
                {key}
              </button>
            ))}
          </div>

          {/* Lockout Screen Overlay Alerts */}
          {lockoutLeft > 0 && (
            <div style={{ color: '#ff3333', marginTop: '20px', fontSize: '0.9rem' }}>
              Too many attempts. Try again in {lockoutLeft}s
            </div>
          )}
        </div>
      )}

      {/* Global CSS Inject Engine */}
      <style>{`
        @keyframes pulse {
          0% { transform: scale(1); opacity: 0.8; }
          50% { transform: scale(1.15); opacity: 1; filter: drop-shadow(0 0 12px #ff1432); }
          100% { transform: scale(1); opacity: 0.8; }
        }
      `}</style>
    </div>
  );
};

export default SpecialMessage;
