import React, { useState, useEffect, useRef } from 'react';
import { Body, SimulationPreset, TelemetryData } from '../types';
import { PRESETS, calculateEnergy, calculateMomentum, calculateCenterOfMass } from '../physics';
import { Sliders, HelpCircle, Activity, Sparkles, Plus, Trash2, ShieldAlert, Zap, Compass, RotateCcw } from 'lucide-react';

interface SimulationConsoleProps {
  bodies: Body[];
  setBodies: React.Dispatch<React.SetStateAction<Body[]>>;
  selectedPresetId: string;
  setSelectedPresetId: (id: string) => void;
  G: number;
  setG: (val: number) => void;
  dt: number;
  setDt: (val: number) => void;
  softening: number;
  setSoftening: (val: number) => void;
  integrationMethod: 'rk4' | 'euler';
  setIntegrationMethod: (method: 'rk4' | 'euler') => void;
  onLoadPreset: (preset: SimulationPreset) => void;
  telemetryHistory: TelemetryData[];
  clearTelemetry: () => void;
}

export default function SimulationConsole({
  bodies,
  setBodies,
  selectedPresetId,
  setSelectedPresetId,
  G,
  setG,
  dt,
  setDt,
  softening,
  setSoftening,
  integrationMethod,
  setIntegrationMethod,
  onLoadPreset,
  telemetryHistory,
  clearTelemetry
}: SimulationConsoleProps) {
  const [activeTab, setActiveTab] = useState<'presets' | 'physics' | 'bodies' | 'telemetry'>('presets');
  const [selectedBodyId, setSelectedBodyId] = useState<string>('1');
  const graphCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Set selected body if it goes out of sync with active bodies
  useEffect(() => {
    if (bodies.length > 0) {
      const exists = bodies.some(b => b.id === selectedBodyId);
      if (!exists) {
        setSelectedBodyId(bodies[0].id);
      }
    }
  }, [bodies, selectedBodyId]);

  // Handle preset loading
  const handlePresetSelect = (preset: SimulationPreset) => {
    setSelectedPresetId(preset.id);
    onLoadPreset(preset);
  };

  const selectedBody = bodies.find(b => b.id === selectedBodyId);

  // Update selected body parameters safely
  const updateBodyParam = (id: string, updates: Partial<Body>) => {
    setBodies(prev => prev.map(b => b.id === id ? { ...b, ...updates } : b));
  };

  // Quick Action: Zero-out Momentum to stabilize system
  const handleZeroMomentum = () => {
    let totalMass = 0;
    let totalPx = 0;
    let totalPy = 0;

    bodies.forEach(b => {
      totalMass += b.mass;
      totalPx += b.mass * b.vel.x;
      totalPy += b.mass * b.vel.y;
    });

    if (totalMass === 0) return;

    // We subtract the average velocity coordinate to make total momentum exactly 0
    const subVx = totalPx / totalMass;
    const subVy = totalPy / totalMass;

    setBodies(prev => prev.map(b => {
      if (b.isStatic) return b;
      return {
        ...b,
        vel: {
          x: b.vel.x - subVx,
          y: b.vel.y - subVy
        }
      };
    }));
  };

  // Add random third body
  const handleAddCustomBody = () => {
    const defaultColors = ['#22d3ee', '#f43f5e', '#f59e0b', '#10b981', '#a855f7', '#ec4899', '#3b82f6'];
    const randomColor = defaultColors[Math.floor(Math.random() * defaultColors.length)];
    const existingIds = bodies.map(b => parseInt(b.id)).filter(id => !isNaN(id));
    const nextId = existingIds.length > 0 ? (Math.max(...existingIds) + 1).toString() : (bodies.length + 1).toString();

    const newBody: Body = {
      id: nextId,
      name: `Kepler-${nextId}`,
      color: randomColor,
      mass: 1.0,
      pos: {
        x: (Math.random() - 0.5) * 2.0,
        y: (Math.random() - 0.5) * 2.0
      },
      vel: {
        x: (Math.random() - 0.5) * 0.8,
        y: (Math.random() - 0.5) * 0.8
      },
      trail: [],
      radius: 12
    };

    setBodies(prev => [...prev, newBody]);
    setSelectedBodyId(newBody.id);
  };

  // Delete body
  const handleDeleteBody = (id: string) => {
    if (bodies.length <= 1) return; // Must have at least one body
    setBodies(prev => prev.filter(b => b.id !== id));
  };

  // Real-time canvas energy graph plotting
  useEffect(() => {
    if (activeTab !== 'telemetry') return;
    const canvas = graphCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    
    // Clear plot area
    ctx.fillStyle = '#0b1329'; // Cosmic background
    ctx.fillRect(0, 0, width, height);

    if (telemetryHistory.length < 2) {
      ctx.fillStyle = '#64748b';
      ctx.font = '12px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('正在收集引力能量数据... (Gathering telemetry)', width / 2, height / 2);
      return;
    }

    // Determine min/max values for scaling
    let maxVal = -Infinity;
    let minVal = Infinity;

    // Render the last 150 entries in our plot
    const maxDataPoints = 150;
    const dataSlice = telemetryHistory.slice(-maxDataPoints);

    dataSlice.forEach(pt => {
      maxVal = Math.max(maxVal, pt.potentialEnergy, pt.kineticEnergy, pt.totalEnergy);
      minVal = Math.min(minVal, pt.potentialEnergy, pt.kineticEnergy, pt.totalEnergy);
    });

    // Pad limits
    const marginRatio = 0.15;
    const scope = maxVal - minVal;
    maxVal += scope * marginRatio;
    minVal -= scope * marginRatio;
    if (Math.abs(maxVal - minVal) < 1e-3) {
      maxVal += 1.0;
      minVal -= 1.0;
    }

    const padding = { top: 15, bottom: 25, left: 45, right: 15 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    // Draw coordinate axes
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, padding.top);
    ctx.lineTo(padding.left, height - padding.bottom);
    ctx.lineTo(width - padding.right, height - padding.bottom);
    ctx.stroke();

    // Horizontal Zero energy line if inside bounds
    if (minVal < 0 && maxVal > 0) {
      const zeroY = height - padding.bottom - ((0 - minVal) / (maxVal - minVal)) * chartH;
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.25)';
      ctx.beginPath();
      ctx.moveTo(padding.left, zeroY);
      ctx.lineTo(width - padding.right, zeroY);
      ctx.stroke();
    }

    // Label coordinates
    ctx.fillStyle = '#475569';
    ctx.font = '9px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(maxVal.toFixed(2), padding.left - 6, padding.top + 4);
    ctx.fillText(minVal.toFixed(2), padding.left - 6, height - padding.bottom);

    // Plotting helper
    const drawLine = (
      points: number[],
      color: string,
      lineWidth: number = 2
    ) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      
      points.forEach((val, i) => {
        const x = padding.left + (i / (dataSlice.length - 1)) * chartW;
        const y = height - padding.bottom - ((val - minVal) / (maxVal - minVal)) * chartH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    };

    // Plot fields
    const kEnergies = dataSlice.map(pt => pt.kineticEnergy);
    const pEnergies = dataSlice.map(pt => pt.potentialEnergy);
    const tEnergies = dataSlice.map(pt => pt.totalEnergy);

    drawLine(kEnergies, '#10b981', 1.5); // Green Kinetic
    drawLine(pEnergies, '#ef4444', 1.5); // Red Potential
    drawLine(tEnergies, '#38bdf8', 2.5); // Brighter Blue Mechanical

    // Plot legends
    ctx.font = '10px Inter, sans-serif';
    ctx.textAlign = 'left';

    // Kinetic Legend
    ctx.fillStyle = '#10b981';
    ctx.fillRect(padding.left + 5, height - 12, 8, 8);
    ctx.fillText('动能 Kinetic', padding.left + 16, height - 5);

    // Potential Legend
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(padding.left + 100, height - 12, 8, 8);
    ctx.fillText('势能 Potential', padding.left + 111, height - 5);

    // Total Legend
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(padding.left + 205, height - 12, 8, 8);
    ctx.fillText('总能量 Total (K+U)', padding.left + 216, height - 5);

  }, [telemetryHistory, activeTab]);

  // Compute stats
  const totalMomentum = calculateMomentum(bodies);
  const com = calculateCenterOfMass(bodies);
  const currentEnergy = calculateEnergy(bodies, G, softening);

  // Initial energy helper (to show orbital drift percent)
  const initialEnergy = telemetryHistory[0]?.totalEnergy ?? currentEnergy.total;
  const energyDiff = Math.abs(currentEnergy.total - initialEnergy);
  const isDriftingBadly = initialEnergy !== 0 && (energyDiff / Math.abs(initialEnergy)) > 0.05;

  return (
    <div className="flex flex-col h-full bg-[#0c0f16] border border-slate-800/80 rounded overflow-hidden shadow-2xl">
      {/* Console Nav Bar Tabs */}
      <div className="flex bg-[#080a0f] border-b border-slate-850 shrink-0">
        <button
          onClick={() => setActiveTab('presets')}
          id="tab-presets"
          className={`flex-1 flex flex-col items-center py-3.5 transition text-xs font-semibold select-none cursor-pointer ${
            activeTab === 'presets'
              ? 'text-cyan-400 bg-[#0c0f16] border-b-2 border-cyan-400 font-bold'
              : 'text-slate-400 hover:text-slate-200 hover:bg-[#0c0f16]/40'
          }`}
        >
          <Sparkles className="w-4 h-4 mb-1 text-cyan-400" />
          轨道预设
        </button>
        <button
          onClick={() => setActiveTab('physics')}
          id="tab-physics"
          className={`flex-1 flex flex-col items-center py-3.5 transition text-xs font-semibold select-none cursor-pointer ${
            activeTab === 'physics'
              ? 'text-cyan-400 bg-[#0c0f16] border-b-2 border-cyan-400 font-bold'
              : 'text-slate-400 hover:text-slate-200 hover:bg-[#0c0f16]/40'
          }`}
        >
          <Sliders className="w-4 h-4 mb-1 text-cyan-400" />
          物理规律
        </button>
        <button
          onClick={() => setActiveTab('bodies')}
          id="tab-bodies"
          className={`flex-1 flex flex-col items-center py-3.5 transition text-xs font-semibold select-none cursor-pointer ${
            activeTab === 'bodies'
              ? 'text-cyan-400 bg-[#0c0f16] border-b-2 border-cyan-400 font-bold'
              : 'text-slate-400 hover:text-slate-200 hover:bg-[#0c0f16]/40'
          }`}
        >
          <Compass className="w-4 h-4 mb-1 text-cyan-400" />
          天体管理
        </button>
        <button
          onClick={() => setActiveTab('telemetry')}
          id="tab-telemetry"
          className={`flex-1 flex flex-col items-center py-3.5 transition text-xs font-semibold select-none cursor-pointer ${
            activeTab === 'telemetry'
              ? 'text-cyan-400 bg-[#0c0f16] border-b-2 border-cyan-400 font-bold'
              : 'text-slate-400 hover:text-slate-200 hover:bg-[#0c0f16]/40'
          }`}
        >
          <Activity className="w-4 h-4 mb-1 text-cyan-400" />
          能量遥测
        </button>
      </div>

      {/* Dynamic Console Scrollable Area */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#0c0f16]/40 custom-scrollbar">

        {/* TAB 1: PRESETS */}
        {activeTab === 'presets' && (
          <div className="space-y-4">
            <div className="border-l-2 border-cyan-400 pl-3">
              <h2 className="text-xs font-bold text-slate-100 uppercase tracking-widest font-sans">星图轨道预设 (Famous Orbits)</h2>
              <p className="text-[11px] text-slate-400 mt-1 leading-normal font-sans">载入天体物理学中备受瞩目的稳定解或经典混沌周期解</p>
            </div>

            <div className="grid gap-3.5 mt-2">
              {PRESETS.map(preset => {
                const isSelected = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => handlePresetSelect(preset)}
                    className={`text-left p-3.5 rounded border transition-all relative overflow-hidden group cursor-pointer ${
                      isSelected
                        ? 'bg-[#080a0f] border-cyan-500/80 ring-1 ring-cyan-500/30'
                        : 'bg-[#080a0f]/20 border-slate-800/80 hover:border-slate-700 hover:bg-[#080a0f]/70'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-xs font-bold text-white uppercase tracking-wider">{preset.nameZh}</h3>
                          <span className="text-[10px] text-cyan-400 font-mono tracking-wide">({preset.name.toUpperCase()})</span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-2 leading-relaxed font-sans">{preset.descriptionZh}</p>
                      </div>
                      
                      {isSelected && (
                        <span className="shrink-0 flex items-center justify-center w-5 h-5 bg-cyan-500 text-black rounded-sm text-[10px] font-bold">
                          ✓
                        </span>
                      )}
                    </div>

                    {/* Small preview bar representing the body masses and colors */}
                    <div className="flex items-center gap-1.5 mt-3 pt-2.5 border-t border-slate-800/60">
                      <span className="text-[9px] text-slate-500 font-mono uppercase tracking-widest mr-1">CELESTIAL MASS COMPOSITION:</span>
                      {preset.bodies.map((b, idx) => (
                        <div key={idx} className="flex items-center gap-1 bg-[#080a0f] px-2 py-0.5 rounded border border-slate-800 text-[9px] font-mono">
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: b.color }}></span>
                          <span className="text-slate-400 text-[8px]">M: {b.mass}</span>
                        </div>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="mt-4 p-3 bg-[#080a0f]/80 rounded border border-slate-800 text-[11px] leading-relaxed text-slate-400">
               <span className="font-bold text-cyan-400 block mb-1 uppercase tracking-wider">💡 Orbit Stability Index Notice:</span>
               在真正完美平衡的轨道中（如<b>阿尔法-贝塔-伽马八字形</b>），系统的重力软化因子必须设置为<b>0.00</b>，并且必须使用龙格库塔<b>RK4</b>算法以高精度积分。如果切换为普通欧拉积分，即使微弱的计算损耗也会因为混沌效应迅速拉断轨道。
            </div>
          </div>
        )}

        {/* TAB 2: PHYSICS PROPERTIES SETUP */}
        {activeTab === 'physics' && (
          <div className="space-y-5">
            <div className="border-l-2 border-indigo-500 pl-3">
              <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider">基础物理引擎参数</h2>
              <p className="text-xs text-slate-400 mt-1">调控三体时空底盘的重力场强度、时间积分算式</p>
            </div>

            <div className="space-y-4 bg-slate-950/40 border border-slate-800 p-4 rounded-xl">
              {/* Gravitation Const (G) */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-semibold text-slate-300">万有引力常数 (G-Constant)</span>
                  <span className="text-indigo-400 font-mono font-bold bg-slate-950 px-2 py-0.5 rounded border border-slate-800/80">
                    {G.toFixed(3)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="10.0"
                  step="0.1"
                  value={G}
                  onChange={e => setG(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                />
                <p className="text-[10px] text-slate-500">控制天体间的引力加速度。G值越大，吸引力与轨道运行频率越高。</p>
              </div>

              {/* Time Step (dt) */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-semibold text-slate-300">时间积分步长 (Time Step dt)</span>
                  <span className="text-indigo-400 font-mono font-bold bg-slate-950 px-2 py-0.5 rounded border border-slate-800/80">
                    {dt.toFixed(5)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.001"
                  max="0.035"
                  step="0.001"
                  value={dt}
                  onChange={e => setDt(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                />
                <p className="text-[10px] text-slate-500">模拟的量子时间。步长越小，物理积分精度越高，轨迹模拟越完美。</p>
              </div>

              {/* Softening Factor */}
              <div className="space-y-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-semibold text-slate-300">重力软化因子 (Softening ε)</span>
                  <span className="text-indigo-400 font-mono font-bold bg-slate-950 px-2 py-0.5 rounded border border-slate-800/80">
                    {softening.toFixed(3)}
                  </span>
                </div>
                <input
                  type="range"
                  min="0.0"
                  max="0.10"
                  step="0.005"
                  value={softening}
                  onChange={e => setSoftening(parseFloat(e.target.value))}
                  className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                />
                <p className="text-[10px] text-slate-500">
                  消除微观碰撞时的奇点。ε &gt; 0 会在特近遭遇时限制极限吸引力，有效阻挡“速度溢出飞走”的问题。
                </p>
              </div>
            </div>

            {/* Integration Method comparison card */}
            <div className="border-l-2 border-indigo-500 pl-3">
              <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider">核心时间积分算法</h2>
              <p className="text-xs text-slate-400 mt-1">切换支撑微观物理微分方程求值的数理方案</p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setIntegrationMethod('rk4')}
                className={`p-3 rounded-lg border text-left transition relative cursor-pointer ${
                  integrationMethod === 'rk4'
                    ? 'bg-indigo-950/20 border-indigo-500 text-indigo-300 shadow-md ring-1 ring-indigo-500/30'
                    : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs text-slate-200">
                  <Zap className="w-3.5 h-3.5 text-yellow-400" />
                  龙格－库塔 RK4
                </div>
                <p className="text-[10px] text-slate-400 mt-1 leading-normal">
                  4阶高阶多点预测。高精度，能够长时期稳固保存能量守恒轨道。
                </p>
              </button>

              <button
                type="button"
                onClick={() => setIntegrationMethod('euler')}
                className={`p-3 rounded-lg border text-left transition relative cursor-pointer ${
                  integrationMethod === 'euler'
                    ? 'bg-indigo-950/20 border-indigo-500 text-indigo-300 shadow-md ring-1 ring-indigo-500/30'
                    : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold text-xs text-slate-200">
                  <Sliders className="w-3.5 h-3.5 text-sky-400" />
                  改进欧拉 (Euler)
                </div>
                <p className="text-[10px] text-slate-400 mt-1 leading-normal">
                  1阶单步差分算法。简单极快，但机械能量会不断积累漂移。
                </p>
              </button>
            </div>

            {/* Quick Calibration Actions panel */}
            <div className="p-4 bg-slate-950/40 border border-slate-800 rounded-xl space-y-3">
              <span className="text-xs font-bold text-slate-300 block">⚡ 系统动力学校调 (Calibration)</span>
              
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={handleZeroMomentum}
                  className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 font-medium rounded-lg border border-slate-700 hover:border-slate-600 transition flex items-center justify-center gap-1.5 cursor-pointer"
                  title="Subtract average center-of-mass velocity to make total momentum vector equal (0,0)"
                >
                  <Compass className="w-3.5 h-3.5" />
                  消除总动量漂移
                </button>

                <button
                  onClick={clearTelemetry}
                  className="py-2 px-3 bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 font-medium rounded-lg border border-slate-700 hover:border-slate-600 transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  清空能量历史
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: CELESTIAL INDIVIDUAL CONTROL */}
        {activeTab === 'bodies' && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <div className="border-l-2 border-indigo-500 pl-3">
                <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider">宇宙天体控制台</h2>
                <p className="text-xs text-slate-400 mt-1">创建、编辑、销毁个别核心天体要素</p>
              </div>
              <button
                onClick={handleAddCustomBody}
                id="btn-add-body"
                className="py-1.5 px-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                增设星体
              </button>
            </div>

            {/* Quick list of current bodies */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {bodies.map(b => {
                const isSelected = selectedBodyId === b.id;
                return (
                  <button
                    key={b.id}
                    onClick={() => setSelectedBodyId(b.id)}
                    className={`shrink-0 flex items-center gap-1.5 py-1.5 px-3 border rounded-full text-xs transition cursor-pointer ${
                      isSelected
                        ? 'bg-slate-100 border-white text-slate-950 font-bold'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full block shrink-0 animate-pulse" style={{ backgroundColor: b.color }} />
                    {b.name}
                  </button>
                );
              })}
            </div>

            {selectedBody ? (
              <div className="bg-slate-950/40 border border-slate-800 p-4 rounded-xl space-y-4.5">
                {/* Header item with deletion */}
                <div className="flex justify-between items-center pb-2.5 border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <div className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: selectedBody.color }}></div>
                    <span className="text-xs font-bold text-slate-200">属性配置: {selectedBody.name}</span>
                  </div>
                  {bodies.length > 2 && (
                    <button
                      onClick={() => {
                        handleDeleteBody(selectedBody.id);
                        // fallback selection
                        const remaining = bodies.filter(b => b.id !== selectedBody.id);
                        if (remaining.length > 0) setSelectedBodyId(remaining[0].id);
                      }}
                      className="p-1 px-2.5 bg-red-950/40 border border-red-900 text-red-400 hover:bg-red-900 hover:text-white rounded-md text-[10px] font-bold transition flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      移除天体
                    </button>
                  )}
                </div>

                {/* Edit fields details */}
                <div className="space-y-4 text-xs">
                  {/* Name field */}
                  <div className="space-y-1.5">
                    <label className="text-slate-400 font-medium">星体显示代号 (Label Name)</label>
                    <input
                      type="text"
                      value={selectedBody.name}
                      onChange={e => updateBodyParam(selectedBody.id, { name: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 px-3 py-2 rounded-lg text-slate-200 text-xs font-semibold focus:outline-none focus:border-indigo-500"
                    />
                  </div>

                  {/* Mass scale slider */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between items-center">
                      <label className="text-slate-400 font-medium">相对机械质量 (Mass Range)</label>
                      <span className="font-mono text-indigo-400 font-bold bg-slate-950 px-2 py-0.5 rounded border border-slate-800">
                        {selectedBody.mass.toFixed(3)}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min="0.001"
                        max="15.0"
                        step="0.01"
                        value={selectedBody.mass}
                        onChange={e => {
                          const newMass = parseFloat(e.target.value);
                          // Scale display radius slightly to represent mass changes
                          const newRadius = Math.round(12 * Math.pow(newMass, 0.25));
                          updateBodyParam(selectedBody.id, {
                            mass: newMass,
                            radius: Math.max(newRadius, 4)
                          });
                        }}
                        className="flex-1 h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-indigo-500"
                      />
                    </div>
                    <div className="flex justify-between text-[9px] text-slate-500">
                      <span>0.001 (如尘埃行星)</span>
                      <span>15.0 (超大恒星)</span>
                    </div>
                  </div>

                  {/* Positioning text coordinate view */}
                  <div className="space-y-2 border-t border-slate-900 pt-3">
                    <span className="text-slate-400 font-medium block">位置坐标 Vector-Position (x, y)</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg text-slate-300">
                        <span className="text-[10px] text-slate-500 font-mono">X.</span>
                        <input
                          type="number"
                          step="0.1"
                          value={parseFloat(selectedBody.pos.x.toFixed(4))}
                          onChange={e => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val)) {
                              updateBodyParam(selectedBody.id, {
                                pos: { ...selectedBody.pos, x: val },
                                trail: []
                              });
                            }
                          }}
                          className="bg-transparent text-xs font-mono w-full focus:outline-none text-right font-bold text-slate-200"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg text-slate-300">
                        <span className="text-[10px] text-slate-500 font-mono">Y.</span>
                        <input
                          type="number"
                          step="0.1"
                          value={parseFloat(selectedBody.pos.y.toFixed(4))}
                          onChange={e => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val)) {
                              updateBodyParam(selectedBody.id, {
                                pos: { ...selectedBody.pos, y: val },
                                trail: []
                              });
                            }
                          }}
                          className="bg-transparent text-xs font-mono w-full focus:outline-none text-right font-bold text-slate-200"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Velocity coordinates */}
                  <div className="space-y-2">
                    <span className="text-slate-400 font-medium block">运动初速度 Speed-Velocity (vx, vy)</span>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg text-slate-300">
                        <span className="text-[10px] text-slate-500 font-mono">VX.</span>
                        <input
                          type="number"
                          step="0.05"
                          value={parseFloat(selectedBody.vel.x.toFixed(4))}
                          onChange={e => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val)) {
                              updateBodyParam(selectedBody.id, {
                                vel: { ...selectedBody.vel, x: val }
                              });
                            }
                          }}
                          className="bg-transparent text-xs font-mono w-full focus:outline-none text-right font-bold text-indigo-300"
                        />
                      </div>
                      <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 px-2.5 py-1.5 rounded-lg text-slate-300">
                        <span className="text-[10px] text-slate-500 font-mono">VY.</span>
                        <input
                          type="number"
                          step="0.05"
                          value={parseFloat(selectedBody.vel.y.toFixed(4))}
                          onChange={e => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val)) {
                              updateBodyParam(selectedBody.id, {
                                vel: { ...selectedBody.vel, y: val }
                              });
                            }
                          }}
                          className="bg-transparent text-xs font-mono w-full focus:outline-none text-right font-bold text-indigo-300"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Anchor / Locked star toggle */}
                  <div className="flex justify-between items-center bg-slate-900 p-2.5 rounded-lg border border-slate-800/80 mt-2">
                    <div>
                      <span className="font-bold text-xs text-slate-200 block">锁定为空间静止锚点 (Static Anchor)</span>
                      <span className="text-[10px] text-slate-500">
                        选中后天体的位置将固定不动，作为固定的独立重力中心，类似黑洞。
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={!!selectedBody.isStatic}
                      onChange={e => updateBodyParam(selectedBody.id, { isStatic: e.target.checked })}
                      className="w-4 h-4 text-indigo-600 border-slate-800 rounded focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-slate-500 text-xs text-center py-5">请选择或放置星体以激活修改面板</p>
            )}
          </div>
        )}

        {/* TAB 4: ENERGY & CONSERVATION ANALYTICS HISTORY */}
        {activeTab === 'telemetry' && (
          <div className="space-y-4">
            <div className="border-l-2 border-indigo-500 pl-3">
              <h2 className="text-sm font-bold text-slate-100 uppercase tracking-wider">星际总机械能量统计表</h2>
              <p className="text-xs text-slate-400 mt-1">计算系统动能、势能，监测时间积分是否发生混沌退化</p>
            </div>

            {/* Custom high-performance mini Energy Graph canvas */}
            <div className="bg-slate-950 rounded-xl overflow-hidden border border-slate-800/80 p-3 shadow-inner">
              <span className="text-[10px] font-mono text-slate-400 block mb-2 font-bold uppercase tracking-wider">
                📈 实时机械能振荡图形终端 (Mechanical Energy Stream)
              </span>
              <canvas
                ref={graphCanvasRef}
                width={380}
                height={165}
                className="w-full h-[165px] block bg-[#0b1329] rounded"
              />
              <span className="text-[9px] text-slate-500 block text-right mt-1.5 italic">
                *提示：Total(蓝色)越平直，代表积分数值守恒性越高。
              </span>
            </div>

            {/* Grid of numeric telemetry indicators */}
            <div className="grid grid-cols-2 gap-3 mt-4">
              <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800 text-xs">
                <span className="text-slate-400 block mb-1">系统动能 Kinetic (K):</span>
                <span className="text-emerald-400 font-mono text-sm font-bold">
                  {currentEnergy.kinetic.toFixed(4)} J
                </span>
              </div>

              <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800 text-xs">
                <span className="text-slate-400 block mb-1">系统势能 Potential (U):</span>
                <span className="text-red-400 font-mono text-sm font-bold">
                  {currentEnergy.potential.toFixed(4)} J
                </span>
              </div>

              <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800 text-xs col-span-2">
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 block mb-1">总机械能量 Total Mechanical (E):</span>
                  {isDriftingBadly && (
                    <span className="flex items-center gap-1 text-[9px] text-amber-500 font-bold bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/30">
                      <ShieldAlert className="w-3 h-3" />
                      漂移中 Drifting
                    </span>
                  )}
                </div>
                <div className="flex justify-between items-end mt-1">
                  <span className="text-sky-300 font-mono text-sm font-bold">
                    {currentEnergy.total.toFixed(5)} J
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    飘移: 
                    <span className={`ml-1 font-bold ${isDriftingBadly ? 'text-amber-400' : 'text-slate-400'}`}>
                      {energyDiff.toFixed(6)}
                    </span>
                  </span>
                </div>
              </div>

              <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800 text-xs col-span-2 space-y-2">
                <span className="text-slate-400 block">系统总动量 P-Momentum (Vector):</span>
                <div className="grid grid-cols-2 gap-1 text-slate-300 font-mono text-[11px] font-semibold">
                  <span className="bg-slate-950 border border-slate-900/60 px-2 py-1 rounded">
                    Px: {totalMomentum.x.toFixed(6)}
                  </span>
                  <span className="bg-slate-950 border border-slate-900/60 px-2 py-1 rounded">
                    Py: {totalMomentum.y.toFixed(6)}
                  </span>
                </div>
                <span className="text-[9px] text-slate-500 block">
                  守恒定理：由于重力是系统内力，系统初始合动量在没有外部摩擦力下永远保持为常数!
                </span>
              </div>

              <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800 text-xs col-span-2">
                <span className="text-slate-400 block mb-1">系统质量平衡质心 Center of Mass:</span>
                <span className="text-slate-200 font-mono font-semibold">
                  ({com.x.toFixed(4)}, {com.y.toFixed(4)})
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
