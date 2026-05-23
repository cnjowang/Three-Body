import React, { useRef, useEffect, useState, MouseEvent } from 'react';
import { Vector2D, Body } from '../types';
import { vecDist, vecScale, vecAdd, vecSub } from '../physics';
import { Play, Pause, ZoomIn, ZoomOut, Anchor, RefreshCw, Eye, EyeOff, Sliders, Maximize2, Minimize2 } from 'lucide-react';

interface SimulationCanvasProps {
  bodies: Body[];
  setBodies: React.Dispatch<React.SetStateAction<Body[]>>;
  isPaused: boolean;
  setIsPaused: React.Dispatch<React.SetStateAction<boolean>>;
  onUpdateBody: (id: string, updated: Partial<Body>) => void;
  autoCenter: boolean;
  setAutoCenter: (val: boolean) => void;
  isConsoleCollapsed?: boolean;
  onToggleConsole?: () => void;
}

export default function SimulationCanvas({
  bodies,
  setBodies,
  isPaused,
  setIsPaused,
  onUpdateBody,
  autoCenter,
  setAutoCenter,
  isConsoleCollapsed = false,
  onToggleConsole
}: SimulationCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  
  // Camera state
  const [zoom, setZoom] = useState<number>(140); // Pixels per unit
  const [offset, setOffset] = useState<Vector2D>({ x: 0, y: 0 }); // Physics units offset from center
  const [isDraggingCanvas, setIsDraggingCanvas] = useState<boolean>(false);
  const [dragStartMouse, setDragStartMouse] = useState<Vector2D>({ x: 0, y: 0 });
  const [dragStartOffset, setDragStartOffset] = useState<Vector2D>({ x: 0, y: 0 });
  
  // Selection and interactive editing state
  const [selectedBodyId, setSelectedBodyId] = useState<string | null>(null);
  const [dragMode, setDragMode] = useState<'none' | 'body' | 'velocity'>('none');
  const [dragOffset, setDragOffset] = useState<Vector2D>({ x: 0, y: 0 }); // Offset between mouse and body pos when starting body drag
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showVectors, setShowVectors] = useState<boolean>(true);

  // Velocity scale for drawing vector arrow length (1 unit in velocity space = 1.0 unit in positions space)
  const VELOCITY_DRAW_SCALE = 1.2;

  // Track size of container
  const [canvasSize, setCanvasSize] = useState({ width: 680, height: 500 });
  
  useEffect(() => {
    const handleResize = () => {
      if (canvasRef.current && canvasRef.current.parentElement) {
        const rect = canvasRef.current.parentElement.getBoundingClientRect();
        setCanvasSize({
          width: Math.max(rect.width, 300),
          height: Math.max(rect.height - 20, 450)
        });
      }
    };
    
    // Initial size
    handleResize();
    
    // Resize observer
    const observer = new ResizeObserver(handleResize);
    if (canvasRef.current && canvasRef.current.parentElement) {
      observer.observe(canvasRef.current.parentElement);
    }
    
    return () => observer.disconnect();
  }, []);

  // Set selected body to first one if none selected
  useEffect(() => {
    if (bodies.length > 0 && !selectedBodyId) {
      setSelectedBodyId(bodies[0].id);
    }
  }, [bodies, selectedBodyId]);

  // Center coordinate of canvas in pixels
  const cx = canvasSize.width / 2;
  const cy = canvasSize.height / 2;

  // Convert physics coordinates to canvas pixel coordinates
  const toCanvasCoords = (v: Vector2D): Vector2D => {
    return {
      x: cx + (v.x - offset.x) * zoom,
      y: cy - (v.y - offset.y) * zoom // Flip y for standard cartesian coordinate feel
    };
  };

  // Convert canvas pixel coordinates back to physics dimensions
  const toPhysicsCoords = (pixelX: number, pixelY: number): Vector2D => {
    return {
      x: offset.x + (pixelX - cx) / zoom,
      y: offset.y - (pixelY - cy) / zoom
    };
  };

  // Autocenter logic
  useEffect(() => {
    if (autoCenter && bodies.length > 0) {
      // Calculate center of mass or midpoint
      let totalMass = 0;
      let sumX = 0;
      let sumY = 0;
      
      for (const b of bodies) {
        totalMass += b.mass;
        sumX += b.pos.x * b.mass;
        sumY += b.pos.y * b.mass;
      }
      
      const targetX = totalMass > 0 ? sumX / totalMass : 0;
      const targetY = totalMass > 0 ? sumY / totalMass : 0;
      
      // Smoothly interpolate camera offset towards center of mass
      setOffset(prev => ({
        x: prev.x * 0.95 + targetX * 0.05,
        y: prev.y * 0.95 + targetY * 0.05
      }));
    }
  }, [bodies, autoCenter]);

  // Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear with premium sleek canvas dark background
    ctx.clearRect(0, 0, canvasSize.width, canvasSize.height);
    ctx.fillStyle = '#080a0f'; // Deep space slate black
    ctx.fillRect(0, 0, canvasSize.width, canvasSize.height);

    // Draw grid if enabled
    if (showGrid) {
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)'; // Slate 700 with opacity
      ctx.lineWidth = 1;
      
      // We draw vertical grid lines
      // Calculate spacing based on zoom.
      // If zoom is high, draw dense grid; if zoom is low, draw sparse grid
      let spacing = 1.0;
      if (zoom > 250) spacing = 0.25;
      else if (zoom < 80) spacing = 2.0;
      else if (zoom < 30) spacing = 5.0;

      // Start calculating viewport bounds in physics coordinates
      const leftBound = toPhysicsCoords(0, 0).x;
      const rightBound = toPhysicsCoords(canvasSize.width, 0).x;
      const bottomBound = toPhysicsCoords(0, canvasSize.height).y;
      const topBound = toPhysicsCoords(0, 0).y;

      const firstGridX = Math.floor(leftBound / spacing) * spacing;
      const lastGridX = Math.ceil(rightBound / spacing) * spacing;
      const firstGridY = Math.floor(bottomBound / spacing) * spacing;
      const lastGridY = Math.ceil(topBound / spacing) * spacing;

      for (let x = firstGridX; x <= lastGridX; x += spacing) {
        const canvasX = toCanvasCoords({ x, y: 0 }).x;
        ctx.beginPath();
        ctx.moveTo(canvasX, 0);
        ctx.lineTo(canvasX, canvasSize.height);
        ctx.stroke();

        // Labelling
        if (Math.abs(x) > 1e-5) {
          ctx.fillStyle = '#64748b'; // Slate 500
          ctx.font = '10px monospace';
          ctx.fillText(x.toFixed(2), canvasX + 4, canvasSize.height - 10);
        }
      }

      for (let y = firstGridY; y <= lastGridY; y += spacing) {
        const canvasY = toCanvasCoords({ x: 0, y }).y;
        ctx.beginPath();
        ctx.moveTo(0, canvasY);
        ctx.lineTo(canvasSize.width, canvasY);
        ctx.stroke();

        if (Math.abs(y) > 1e-5) {
          ctx.fillStyle = '#64748b';
          ctx.font = '10px monospace';
          ctx.fillText(y.toFixed(2), 10, canvasY - 4);
        }
      }

      // Draw Main Origin Axes
      const origin = toCanvasCoords({ x: 0, y: 0 });
      ctx.strokeStyle = 'rgba(74, 85, 104, 0.7)'; // Brighter slate for origin
      ctx.lineWidth = 1.5;

      // Vertical X-axis line
      ctx.beginPath();
      ctx.moveTo(origin.x, 0);
      ctx.lineTo(origin.x, canvasSize.height);
      ctx.stroke();

      // Horizontal Y-axis line
      ctx.beginPath();
      ctx.moveTo(0, origin.y);
      ctx.lineTo(canvasSize.width, origin.y);
      ctx.stroke();

      // label (0, 0)
      ctx.fillStyle = '#94a3b8';
      ctx.font = '11px monospace';
      ctx.fillText('(0,0)', origin.x + 8, origin.y - 6);
    }

    // Draw celestial trajectory trails (drawn first, behind the stars)
    bodies.forEach(b => {
      if (b.trail.length < 2) return;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Advanced trailing drawing: fading gradient
      for (let i = 1; i < b.trail.length; i++) {
        const p1 = toCanvasCoords(b.trail[i - 1]);
        const p2 = toCanvasCoords(b.trail[i]);
        
        // Calculate fade opacity based on age (fade out older points)
        const ageRatio = i / b.trail.length;
        ctx.strokeStyle = `${b.color}${Math.floor(ageRatio * 255).toString(16).padStart(2, '0')}`;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
    });

    // Draw gravity vectors (lines connecting bodies) to visualize gravity pulls conceptually
    if (showVectors && bodies.length >= 2) {
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.2)';
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          const c1 = toCanvasCoords(bodies[i].pos);
          const c2 = toCanvasCoords(bodies[j].pos);
          ctx.moveTo(c1.x, c1.y);
          ctx.lineTo(c2.x, c2.y);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]); // Reset dash
    }

    // Draw Celestial Bodies
    bodies.forEach(b => {
      const c = toCanvasCoords(b.pos);
      
      // Selection highlight ring
      const isSelected = selectedBodyId === b.id;
      if (isSelected) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, b.radius + 6, 0, Math.PI * 2);
        ctx.stroke();
        
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.arc(c.x, c.y, b.radius + 10, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 3D-like Spherical Glow & Gradient Engine
      const gradient = ctx.createRadialGradient(
        c.x - b.radius * 0.3, 
        c.y - b.radius * 0.3, 
        b.radius * 0.1, 
        c.x, 
        c.y, 
        b.radius
      );
      
      // Brighter highlight color
      // E.g. convert #ec4899 (magenta) style colors to high glow
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.35, b.color);
      gradient.addColorStop(1, '#020617'); // Dark slate at edge

      // Draw outer atmosphere glow circle
      ctx.shadowBlur = isSelected ? 24 : 12;
      ctx.shadowColor = b.color;
      ctx.fillStyle = gradient;
      ctx.beginPath();
      // Adjust visual radius depending on its mass (log-scale feel)
      const visualRadius = Math.max(b.radius, 4);
      ctx.arc(c.x, c.y, visualRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0; // Reset shadow

      // Draw star text label
      ctx.fillStyle = '#f8fafc'; // White
      ctx.font = 'bold 11px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.name, c.x, c.y - visualRadius - 8);

      // Mass overlay
      ctx.fillStyle = '#94a3b8';
      ctx.font = '9px monospace';
      ctx.fillText(`M: ${b.mass.toFixed(1)}`, c.x, c.y + visualRadius + 15);

      // Render velocity vectors
      if (showVectors) {
        const velEnd = vecAdd(b.pos, vecScale(b.vel, VELOCITY_DRAW_SCALE));
        const cEnd = toCanvasCoords(velEnd);

        // Vector line
        ctx.strokeStyle = b.color;
        ctx.lineWidth = isSelected ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(cEnd.x, cEnd.y);
        ctx.stroke();

        // Visual design for interactive vector head
        ctx.fillStyle = isSelected ? '#ffffff' : b.color;
        ctx.beginPath();
        ctx.arc(cEnd.x, cEnd.y, isSelected ? 4.5 : 3, 0, Math.PI * 2);
        ctx.fill();
        if (isSelected) {
          ctx.strokeStyle = b.color;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    });

  }, [bodies, selectedBodyId, zoom, offset, showGrid, showVectors, canvasSize]);

  // User input handlers
  const handleMouseDown = (e: MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    
    // Mouse coords inside canvas
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const clickPhysics = toPhysicsCoords(mx, my);

    // 1. Check if user clicked on a velocity handle of the SELECTED body
    if (selectedBodyId && showVectors) {
      const selectedBody = bodies.find(b => b.id === selectedBodyId);
      if (selectedBody) {
        const velEnd = vecAdd(selectedBody.pos, vecScale(selectedBody.vel, VELOCITY_DRAW_SCALE));
        const cEnd = toCanvasCoords(velEnd);
        const mouseVectorDist = Math.hypot(mx - cEnd.x, my - cEnd.y);
        
        if (mouseVectorDist < 12) {
          // User clicked exactly on the velocity handle!
          setDragMode('velocity');
          setIsPaused(true); // Pause while editing velocity vectors for maximum control
          return;
        }
      }
    }

    // 2. Check if user clicked on any celestial body
    let foundBody = false;
    for (const b of bodies) {
      const c = toCanvasCoords(b.pos);
      const distPixels = Math.hypot(mx - c.x, my - c.y);
      
      if (distPixels <= Math.max(b.radius + 6, 16)) {
        setSelectedBodyId(b.id);
        setDragMode('body');
        setDragOffset({
          x: clickPhysics.x - b.pos.x,
          y: clickPhysics.y - b.pos.y
        });
        setIsPaused(true); // Pause during manual repositioning
        foundBody = true;
        break;
      }
    }

    // 3. Otherwise, drag the canvas space
    if (!foundBody) {
      setIsDraggingCanvas(true);
      setDragStartMouse({ x: e.clientX, y: e.clientY });
      setDragStartOffset({ ...offset });
    }
  };

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const currentPhysics = toPhysicsCoords(mx, my);

    if (dragMode === 'body' && selectedBodyId) {
      // Reposition selected body
      const newPos = {
        x: currentPhysics.x - dragOffset.x,
        y: currentPhysics.y - dragOffset.y
      };
      
      setBodies(prev => prev.map(b => {
        if (b.id === selectedBodyId) {
          return { ...b, pos: newPos, trail: [] }; // Reset trails on manual teleportation to prevent chaotic visual lines
        }
        return b;
      }));
    } else if (dragMode === 'velocity' && selectedBodyId) {
      // Modify selected body's velocity
      const selectedBody = bodies.find(b => b.id === selectedBodyId);
      if (selectedBody) {
        // we scale the relative vector
        const relativeVector = vecSub(currentPhysics, selectedBody.pos);
        const newVel = vecScale(relativeVector, 1 / VELOCITY_DRAW_SCALE);
        
        onUpdateBody(selectedBodyId, { vel: newVel });
      }
    } else if (isDraggingCanvas) {
      const dxPx = e.clientX - dragStartMouse.x;
      const dyPx = e.clientY - dragStartMouse.y;
      
      // Center of Mass manual override
      setAutoCenter(false);
      
      setOffset({
        x: dragStartOffset.x - dxPx / zoom,
        y: dragStartOffset.y + dyPx / zoom
      });
    }
  };

  const handleMouseUp = () => {
    setDragMode('none');
    setIsDraggingCanvas(false);
  };

  const handleWheel = (e: any) => {
    // Zoom in/out at the mouse position
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    
    // Capture position before zoom change
    const zoomBefore = zoom;
    const physicsPivot = toPhysicsCoords(mx, my);

    const zoomStep = 1.15;
    let nextZoom = zoom;
    if (e.deltaY < 0) {
      nextZoom = Math.min(zoom * zoomStep, 1500);
    } else {
      nextZoom = Math.max(zoom / zoomStep, 10);
    }

    setZoom(nextZoom);

    // Pin camera focus on physics pivot point to keep visual anchor intact!
    // posAfterZoom = (pixels - Center) / nextZoom + nextOffset
    // We want physical pivot to remain identical:
    // (pixel - center) / zoomBefore + offsetBefore = (pixel - center) / nextZoom + nextOffset
    // nextOffset = offsetBefore + (pixel - center) * (1 / zoomBefore - 1/nextZoom)
    setOffset(prev => ({
      x: prev.x + (mx - cx) * (1 / zoomBefore - 1 / nextZoom),
      y: prev.y - (my - cy) * (1 / zoomBefore - 1 / nextZoom)
    }));
  };

  // Reset zoom & coordinates helper
  const handleResetCamera = () => {
    setZoom(145);
    setOffset({ x: 0, y: 0 });
    setAutoCenter(true);
  };

  const selectedBodyInfo = bodies.find(b => b.id === selectedBodyId);

  return (
    <div className="relative flex flex-col h-full bg-[#0c0f16] border border-slate-800/80 rounded shadow-2xl">
      {/* Simulation overlay controls header */}
      <div className="absolute top-4 left-4 z-10 flex flex-wrap gap-2 pointer-events-auto">
        <button
          onClick={() => setIsPaused(!isPaused)}
          id="btn-toggle-play"
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-sm text-xs font-bold uppercase tracking-wider transition-all shadow-md cursor-pointer ${
            isPaused
              ? 'bg-emerald-600 hover:bg-emerald-500 border border-emerald-400 text-white animate-pulse'
              : 'bg-cyan-600 hover:bg-cyan-500 border border-cyan-400 text-white shadow-[0_0_12px_rgba(6,182,212,0.3)]'
          }`}
        >
          {isPaused ? <Play className="w-3.5 h-3.5 fill-white" /> : <Pause className="w-3.5 h-3.5 fill-white" />}
          {isPaused ? 'RESUME 启动' : 'PAUSE 暂停'}
        </button>

        <button
          onClick={handleResetCamera}
          id="btn-reset-cam"
          className="flex items-center gap-1.5 px-3 py-1.5 bg-[#080a0f]/90 border border-slate-800 hover:border-slate-700 hover:bg-[#0c0f16] rounded-sm text-[10px] font-bold uppercase tracking-wider text-slate-300 transition shadow-md cursor-pointer"
          title="Reset Zoom and Offset"
        >
          <Anchor className="w-3.5 h-3.5 text-cyan-400" />
          RESET VIEW 视距重设
        </button>

        <button
          onClick={() => setAutoCenter(!autoCenter)}
          id="btn-toggle-center"
          className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-sm text-[10px] font-bold uppercase tracking-wider transition shadow-md cursor-pointer ${
            autoCenter
              ? 'bg-cyan-950/20 border-cyan-500/40 text-cyan-400'
              : 'bg-[#080a0f]/90 border-slate-800 text-slate-500 hover:bg-[#0c0f16] hover:text-slate-300'
          }`}
        >
          <div className={`w-1.5 h-1.5 rounded-full ${autoCenter ? 'bg-cyan-400 animate-ping' : 'bg-slate-700'}`}></div>
          {autoCenter ? 'FOCUS ON CENTER (LOCK)' : 'FREE CAMERA (MANUAL)'}
        </button>

        {onToggleConsole && (
          <button
            onClick={onToggleConsole}
            id="btn-toggle-console"
            className={`flex items-center gap-1.5 px-3 py-1.5 border rounded-sm text-[10px] font-bold uppercase tracking-wider transition shadow-md cursor-pointer ${
              isConsoleCollapsed
                ? 'bg-cyan-600 hover:bg-cyan-500 border border-cyan-400 text-white shadow-[0_0_8px_rgba(6,182,212,0.4)]'
                : 'bg-[#080a0f]/90 border-slate-800 text-slate-400 hover:bg-[#0c0f16] hover:text-white font-medium'
            }`}
            title={isConsoleCollapsed ? "展开控制面板 (Show Console)" : "收起控制面板 (Collapse Console)"}
          >
            {isConsoleCollapsed ? <Maximize2 className="w-3.5 h-3.5 text-white" /> : <Minimize2 className="w-3.5 h-3.5" />}
            {isConsoleCollapsed ? 'EXPAND PANEL 展开面板' : 'COLLAPSE 收起面板'}
          </button>
        )}
      </div>

      <div className="absolute top-4 right-4 z-10 flex gap-2">
        <button
          onClick={() => setShowGrid(!showGrid)}
          className={`p-2 rounded-sm border transition-all cursor-pointer ${
            showGrid ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-400' : 'bg-[#080a0f]/90 border-slate-800 text-slate-500 hover:bg-[#0c0f16]'
          }`}
          title={showGrid ? "隐藏网格" : "显示网格"}
        >
          {showGrid ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
        </button>

        <button
          onClick={() => setShowVectors(!showVectors)}
          className={`p-2 rounded-sm border transition-all cursor-pointer ${
            showVectors ? 'bg-cyan-500/10 border-cyan-500/40 text-cyan-400 font-bold' : 'bg-[#080a0f]/90 border-slate-800 text-slate-500 hover:bg-[#0c0f16]'
          }`}
          title={showVectors ? "隐藏速度矢量" : "显示速度矢量"}
        >
          <span className="text-[9px] font-mono tracking-widest font-bold">V-VEC</span>
        </button>
      </div>

      {/* Actual Simulation Canvas */}
      <div className="relative flex-1 bg-[#080a0f] overflow-hidden cursor-crosshair">
        <canvas
          ref={canvasRef}
          width={canvasSize.width}
          height={canvasSize.height}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          onWheel={handleWheel}
          className="block w-full h-full"
        />

        {/* Hover instructions inside Canvas */}
        <div className="absolute bottom-3 left-4 text-[10px] font-mono text-slate-500 bg-[#0c0f16]/95 backdrop-blur-sm px-3 py-2 rounded-sm border border-slate-800/80 leading-relaxed pointer-events-none">
          <p className="text-cyan-400 font-bold mb-1 uppercase tracking-widest text-[9px]">SYSTEM DIAGNOSTics & PROBES:</p>
          <p>• PAN SPACE BACKGROUND ⎯⎯⎯ DRAG & TRANSLATE VIEWPORT</p>
          <p>• ZOOM GRAVITATIONAL GRID ⎯⎯⎯ USE SCROLL WHEEL</p>
          <p>• TELEPORT CELESTIAL STARS ⎯⎯⎯ CLICK & DRAG STRENGTH CENTERS</p>
          <p>• CALIBRATE ACCELERATION VECTORS ⎯⎯⎯ DRAG HIGHLIGHTED DIRECTION TIPS</p>
        </div>

        {/* Selected Body Telemetry HUD (Bottom Right of Screen) */}
        {selectedBodyInfo && (
          <div className="absolute bottom-3 right-4 bg-[#0c0f16]/95 backdrop-blur-md border border-cyan-500/20 p-3 rounded-sm w-52 text-xs font-mono shadow-xl pointer-events-auto">
            <div className="flex items-center gap-1.5 border-b border-slate-800/80 pb-2 mb-2">
              <span className="w-2.5 h-2.5 rounded-full block animate-pulse" style={{ backgroundColor: selectedBodyInfo.color }}></span>
              <span className="font-bold text-white uppercase tracking-wider">{selectedBodyInfo.name}</span>
            </div>
            <div className="space-y-1 text-slate-400 text-[10px]">
              <div className="flex justify-between">
                <span>MASS 质量:</span>
                <span className="text-white font-semibold font-mono">{selectedBodyInfo.mass.toFixed(3)}</span>
              </div>
              <div className="flex justify-between">
                <span>POS X 坐标:</span>
                <span className="text-slate-300 font-mono">{selectedBodyInfo.pos.x.toFixed(4)}</span>
              </div>
              <div className="flex justify-between">
                <span>POS Y 坐标:</span>
                <span className="text-slate-300 font-mono">{selectedBodyInfo.pos.y.toFixed(4)}</span>
              </div>
              <div className="flex justify-between">
                <span>VEL X 速度:</span>
                <span className="text-slate-300 font-mono">{selectedBodyInfo.vel.x.toFixed(4)}</span>
              </div>
              <div className="flex justify-between">
                <span>VEL Y 速度:</span>
                <span className="text-slate-300 font-mono">{selectedBodyInfo.vel.y.toFixed(4)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-850 pt-1.5 mt-1.5 text-[10px]">
                <span className="text-slate-500">SPEED SCALAR</span>
                <span className="text-cyan-400 font-bold font-mono">
                  {Math.hypot(selectedBodyInfo.vel.x, selectedBodyInfo.vel.y).toFixed(4)}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Manual zoom panel overlay */}
      <div className="absolute right-4 top-20 flex flex-col gap-1.5 pointer-events-auto">
        <button
          onClick={() => setZoom(z => Math.min(z * 1.2, 1000))}
          className="p-1.5 rounded-sm bg-[#080a0f]/95 border border-slate-800 text-slate-400 hover:text-white hover:bg-[#0c0f16] transition cursor-pointer"
          title="Zoom In"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => setZoom(z => Math.max(z / 1.2, 10))}
          className="p-1.5 rounded-sm bg-[#080a0f]/95 border border-slate-800 text-slate-400 hover:text-white hover:bg-[#0c0f16] transition cursor-pointer"
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
