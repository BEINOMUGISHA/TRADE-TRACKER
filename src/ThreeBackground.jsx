import { useEffect, useRef } from 'react';
import * as THREE from 'three';

/**
 * ThreeBackground — Animated 3D Candlestick Chart Background
 *
 * Renders rows of floating green/red 3D candles that drift, sway,
 * and breathe — creating a fully immersive trading atmosphere.
 *
 * Props:
 *   particleCount  – controls how many candle columns (default 130 maps to ~22 columns)
 *   opacity        – overall transparency (default 1)
 *   faint          – lighter version for sub-sections (default false)
 */

const GREEN = 0x00e6b4;   // electric emerald (matches new palette)
const RED   = 0xff4d6d;   // hot coral-red    (matches new palette)
const WICK_GREEN = 0x00c49a;
const WICK_RED   = 0xd63055;

// Generate a random OHLC-like candle
function makeCandle(x, y, z, scene, opacity = 1) {
  const isBull = Math.random() > 0.42; // slight bullish bias

  const bodyH = 0.5 + Math.random() * 2.2;  // candle body height
  const bodyW = 0.55;                         // body width
  const wickH = bodyH * (0.6 + Math.random() * 0.9); // wick total
  const color = isBull ? GREEN : RED;
  const wickColor = isBull ? WICK_GREEN : WICK_RED;

  const group = new THREE.Group();

  // ── Body (box) ──
  const bodyGeo = new THREE.BoxGeometry(bodyW, bodyH, bodyW * 0.6);
  const bodyMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: (0.55 + Math.random() * 0.30) * opacity,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  group.add(body);

  // ── Top Wick ──
  const topWickH = wickH * (0.35 + Math.random() * 0.35);
  const topWickGeo = new THREE.CylinderGeometry(0.04, 0.04, topWickH, 6);
  const wickMat = new THREE.MeshBasicMaterial({
    color: wickColor,
    transparent: true,
    opacity: (0.4 + Math.random() * 0.25) * opacity,
  });
  const topWick = new THREE.Mesh(topWickGeo, wickMat);
  topWick.position.y = bodyH / 2 + topWickH / 2;
  group.add(topWick);

  // ── Bottom Wick ──
  const botWickH = wickH * (0.25 + Math.random() * 0.3);
  const botWickGeo = new THREE.CylinderGeometry(0.04, 0.04, botWickH, 6);
  const botWick = new THREE.Mesh(botWickGeo, wickMat.clone());
  botWick.position.y = -(bodyH / 2 + botWickH / 2);
  group.add(botWick);

  // ── Glow halo (sprite-like plane) ──
  const glowGeo = new THREE.PlaneGeometry(bodyW * 2.5, bodyH * 1.6);
  const glowMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.04 * opacity,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.z = -0.1;
  group.add(glow);

  group.position.set(x, y, z);
  scene.add(group);

  // Animation metadata
  return {
    group,
    bodyMat,
    wickMat,
    glowMat,
    bodyGeo,
    topWickGeo,
    botWickGeo,
    glowGeo,
    isBull,
    baseY: y,
    driftSpeed: 0.008 + Math.random() * 0.018,   // upward drift
    swaySpeed:  0.0008 + Math.random() * 0.0012,  // side sway
    swayAmp:    0.6 + Math.random() * 1.2,
    breatheSpeed: 0.004 + Math.random() * 0.006,
    breathePhase: Math.random() * Math.PI * 2,
    t: Math.random() * Math.PI * 2,  // time offset
    resetY: -30,   // when it drifts past top, reset here
    topBound: 30,
  };
}

export default function ThreeBackground({ particleCount = 130, opacity = 1, faint = false }) {
  const mountRef = useRef(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let W = container.clientWidth  || window.innerWidth;
    let H = container.clientHeight || window.innerHeight;

    // ── Renderer ──
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);
    container.appendChild(renderer.domElement);

    // ── Scene / Camera ──
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, W / H, 0.1, 600);
    camera.position.z = faint ? 40 : 48;

    // ── Spawn Candles in a grid pattern ──
    // Number of columns and rows derived from particleCount
    const cols = Math.max(6, Math.floor(particleCount / 6));
    const rows = 6;
    const spreadX = faint ? 100 : 80;
    const spreadY = faint ? 70 : 56;
    const effOpacity = (faint ? 0.38 : 0.82) * opacity;

    const candles = [];

    for (let col = 0; col < cols; col++) {
      // Stagger each column vertically so candles cascade nicely
      const stagger = (col % 3) * 1.8;
      for (let row = 0; row < rows; row++) {
        const x = -spreadX / 2 + (col / (cols - 1)) * spreadX + (Math.random() - 0.5) * 3.5;
        const y = -spreadY / 2 + (row / (rows - 1)) * spreadY + stagger + (Math.random() - 0.5) * 3;
        const z = (Math.random() - 0.5) * (faint ? 8 : 20);
        candles.push(makeCandle(x, y, z, scene, effOpacity));
      }
    }

    // ── Mouse Parallax ──
    let mouseX = 0, mouseY = 0;
    const onMouseMove = (e) => {
      mouseX = (e.clientX / window.innerWidth  - 0.5) * 2;
      mouseY = -(e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMouseMove);

    // ── Animation Loop ──
    let animId;
    const animate = () => {
      animId = requestAnimationFrame(animate);

      // Camera gentle parallax
      camera.position.x += (mouseX * (faint ? 1.2 : 2.8) - camera.position.x) * 0.016;
      camera.position.y += (mouseY * (faint ? 0.8 : 2.0) - camera.position.y) * 0.016;
      camera.lookAt(scene.position);

      candles.forEach(c => {
        c.t += 0.016;

        // Drift upward
        c.group.position.y += c.driftSpeed;

        // Gentle horizontal sway (sine wave)
        c.group.position.x = c.group.position.x + Math.sin(c.t * c.swaySpeed * 60) * 0.004;

        // Slight z-axis rotation wobble
        c.group.rotation.z = Math.sin(c.t * 0.6) * 0.04;

        // Breathe: opacity pulse on body
        const breathe = 0.5 + 0.5 * Math.sin(c.t * c.breatheSpeed * 60 + c.breathePhase);
        const baseOpacity = (c.isBull ? 0.58 : 0.52) * effOpacity;
        c.bodyMat.opacity = (baseOpacity + breathe * 0.18 * effOpacity);

        // Reset when candle drifts off the top
        if (c.group.position.y > c.topBound) {
          c.group.position.y = c.resetY;
          // Randomise x slightly on reset for variety
          c.group.position.x += (Math.random() - 0.5) * 6;
        }
      });

      renderer.render(scene, camera);
    };
    animate();

    // ── Resize ──
    const onResize = () => {
      if (!container) return;
      W = container.clientWidth;
      H = container.clientHeight;
      if (!W || !H) return;
      camera.aspect = W / H;
      camera.updateProjectionMatrix();
      renderer.setSize(W, H);
    };
    window.addEventListener('resize', onResize);

    // ── Cleanup ──
    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      candles.forEach(c => {
        c.bodyGeo.dispose();
        c.topWickGeo.dispose();
        c.botWickGeo.dispose();
        c.glowGeo.dispose();
        c.bodyMat.dispose();
        c.wickMat.dispose();
        c.glowMat.dispose();
        scene.remove(c.group);
      });
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      style={{
        position: 'absolute',
        inset: 0,
        pointerEvents: 'none',
        zIndex: 0,
        overflow: 'hidden',
        borderRadius: 'inherit',
      }}
    />
  );
}
