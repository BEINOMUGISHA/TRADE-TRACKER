import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function TradeReplay({ executions = [], direction = 'BUY', pair = 'EURUSD' }) {
  const mountRef = useRef(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 500;
    const height = container.clientHeight || 350;

    // Create scene, camera, renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070a12);

    const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 1000);
    camera.position.set(0, 5, 15);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    // Add lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
    dirLight.position.set(10, 20, 10);
    scene.add(dirLight);

    // Helper: Add Grid
    const gridHelper = new THREE.GridHelper(20, 20, 0x4facfe, 0x1f2a3f);
    gridHelper.position.y = -2;
    scene.add(gridHelper);

    // Let's create a simulated price path.
    // We will base the path on the executions.
    // If no executions are provided, create a mock template path.
    let parsedExecs = [...executions];
    if (parsedExecs.length === 0) {
      // Mock some executions for the visual display
      parsedExecs = [
        { type: 'ENTRY', side: direction, lots: 0.5, price: 1.1000, time: '09:00' },
        { type: 'ENTRY', side: direction, lots: 0.5, price: 1.1010, time: '10:15' },
        { type: 'EXIT', side: direction === 'BUY' ? 'SELL' : 'BUY', lots: 1.0, price: 1.1050, time: '11:30' }
      ];
    }

    // Sort executions by time or order
    const points = [];
    const executionSpheres = [];

    // Let's map executions into 3D positions
    // X axis: Time/Step
    // Y axis: Price offset
    // Z axis: Random depth to make it 3D
    const minPrice = Math.min(...parsedExecs.map(e => e.price));
    const maxPrice = Math.max(...parsedExecs.map(e => e.price));
    const priceRange = (maxPrice - minPrice) || 1;

    // Generate smooth curve points
    const stepCount = 50;
    const curvePoints = [];

    for (let i = 0; i <= stepCount; i++) {
      const t = i / stepCount;
      const x = (t - 0.5) * 14; // spread across X
      
      // Interpolate price path with some noise/sinewave to look like real price action
      let priceVal = minPrice;
      if (parsedExecs.length >= 2) {
        // Simple piecewise interpolation
        const segmentCount = parsedExecs.length - 1;
        const segment = Math.min(Math.floor(t * segmentCount), segmentCount - 1);
        const segmentT = (t * segmentCount) - segment;
        
        const p1 = parsedExecs[segment].price;
        const p2 = parsedExecs[segment + 1].price;
        priceVal = p1 + (p2 - p1) * segmentT;
      }

      // Add a nice realistic price wiggle
      const wiggle = Math.sin(t * 15) * (priceRange * 0.15) + Math.cos(t * 35) * (priceRange * 0.08);
      const y = (((priceVal + wiggle) - minPrice) / priceRange - 0.5) * 5;
      const z = Math.sin(t * Math.PI) * 1.5;

      curvePoints.push(new THREE.Vector3(x, y, z));
    }

    // Draw price path line
    const curve = new THREE.CatmullRomCurve3(curvePoints);
    const pathGeometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(100));
    
    // Glowing custom shader/colored material for the line path
    const pathMaterial = new THREE.LineBasicMaterial({
      color: direction === 'BUY' ? 0x00f2fe : 0xf7b733,
      linewidth: 3,
    });
    const priceLine = new THREE.Line(pathGeometry, pathMaterial);
    scene.add(priceLine);

    // Place Execution Spheres along the curve matching executions
    parsedExecs.forEach((exec, idx) => {
      const t = idx / Math.max(parsedExecs.length - 1, 1);
      const pos = curve.getPointAt(t);

      // Sphere Geometry
      const sphereGeo = new THREE.SphereGeometry(exec.type === 'ENTRY' ? 0.35 : 0.4, 16, 16);
      
      // Color: Green (BUY), Red (SELL)
      const color = exec.side === 'BUY' ? 0x2ed573 : 0xff4757;
      const sphereMat = new THREE.MeshPhongMaterial({
        color: color,
        emissive: color,
        emissiveIntensity: 0.4,
        shininess: 100,
        flatShading: true
      });

      const mesh = new THREE.Mesh(sphereGeo, sphereMat);
      mesh.position.copy(pos);
      scene.add(mesh);
      executionSpheres.push({ mesh, data: exec });

      // Add a small 3D target ring around exits
      if (exec.type === 'EXIT') {
        const ringGeo = new THREE.RingGeometry(0.5, 0.6, 16);
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xff4757, side: THREE.DoubleSide });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.position.copy(pos);
        ringMesh.rotation.x = Math.PI / 2;
        scene.add(ringMesh);
      }
    });

    // Add camera rotation control via mouse dragging
    let isDragging = false;
    let previousMousePosition = { x: 0, y: 0 };
    let theta = Math.PI / 2;
    let phi = Math.PI / 3;
    let radius = 15;

    const updateCameraPosition = () => {
      camera.position.x = radius * Math.sin(phi) * Math.sin(theta);
      camera.position.y = radius * Math.cos(phi);
      camera.position.z = radius * Math.sin(phi) * Math.cos(theta);
      camera.lookAt(new THREE.Vector3(0, 0, 0));
    };

    updateCameraPosition();

    const handleMouseDown = () => { isDragging = true; };
    const handleMouseMove = (e) => {
      const deltaMove = {
        x: e.offsetX - previousMousePosition.x,
        y: e.offsetY - previousMousePosition.y
      };

      if (isDragging) {
        theta -= deltaMove.x * 0.007;
        phi = Math.max(0.1, Math.min(Math.PI - 0.1, phi - deltaMove.y * 0.007));
        updateCameraPosition();
      }

      previousMousePosition = {
        x: e.offsetX,
        y: e.offsetY
      };
    };
    const handleMouseUp = () => { isDragging = false; };
    const handleWheel = (e) => {
      e.preventDefault();
      radius = Math.max(5, Math.min(40, radius + e.deltaY * 0.02));
      updateCameraPosition();
    };

    container.addEventListener('mousedown', handleMouseDown);
    container.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    container.addEventListener('wheel', handleWheel, { passive: false });

    // Animate loop
    let reqId;
    const animate = () => {
      reqId = requestAnimationFrame(animate);

      // Rotate execution spheres gently
      executionSpheres.forEach(s => {
        s.mesh.rotation.y += 0.01;
      });

      renderer.render(scene, camera);
    };
    animate();

    // Resize handler
    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(reqId);
      container.removeEventListener('mousedown', handleMouseDown);
      container.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      container.removeEventListener('wheel', handleWheel);
      window.removeEventListener('resize', handleResize);
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      scene.clear();
      renderer.dispose();
    };
  }, [executions, direction, pair]);

  return (
    <div className="trade-replay-canvas-wrapper" style={{ position: 'relative', width: '100%', height: '350px' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%', borderRadius: '12px', overflow: 'hidden' }} />
      <div style={{
        position: 'absolute',
        bottom: '12px',
        left: '12px',
        background: 'rgba(7, 10, 18, 0.85)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        borderRadius: '8px',
        padding: '8px 12px',
        pointerEvents: 'none',
        fontSize: '0.75rem',
        color: '#a4b0be',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px'
      }}>
        <span style={{ fontWeight: 'bold', color: '#e8ecf4' }}>3D Interactive Canvas</span>
        <span>• Left Click + Drag to Rotate</span>
        <span>• Scroll to Zoom</span>
        <div style={{ display: 'flex', gap: '12px', marginTop: '4px' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#2ed573', display: 'inline-block' }} /> BUY (Entry)
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#ff4757', display: 'inline-block' }} /> SELL (Exit)
          </span>
        </div>
      </div>
    </div>
  );
}
