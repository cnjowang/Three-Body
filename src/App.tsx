import { useState, useEffect, useRef } from 'react';
import { Body, SimulationPreset, TelemetryData } from './types';
import { PRESETS, integrateRK4, integrateEuler, calculateEnergy, calculateMomentum, calculateCenterOfMass } from './physics';
import SimulationCanvas from './components/SimulationCanvas';
import SimulationConsole from './components/SimulationConsole';
import { Sparkles, HelpCircle, Activity, Github, Compass, Info, RotateCcw, Play, Pause, ChevronRight, Sliders, Maximize2, Minimize2 } from 'lucide-react';

export default function App() {
  // Base configuration states
  const [selectedPresetId, setSelectedPresetId] = useState<string>('figure-eight');
  const [G, setG] = useState<number>(1.0);
  const [dt, setDt] = useState<number>(0.015);
  const [softening, setSoftening] = useState<number>(0.0);
  const [integrationMethod, setIntegrationMethod] = useState<'rk4' | 'euler'>('rk4');
  
  // Simulation player states
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [physicsMultiplier, setPhysicsMultiplier] = useState<number>(2); // Steps per frame (controls speed of simulation)
  const [autoCenter, setAutoCenter] = useState<boolean>(true);
  const [stepCount, setStepCount] = useState<number>(0);
  const [realTimeDelta, setRealTimeDelta] = useState<number>(0);
  const [isConsoleCollapsed, setIsConsoleCollapsed] = useState<boolean>(false);

  // Auto-collapse on medium or portrait tablet display sizes
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setIsConsoleCollapsed(true);
    }
  }, []);

  // Core physical entities state
  const [bodies, setBodies] = useState<Body[]>([]);
  
  // Real-time telemetry history tracker
  const [telemetryHistory, setTelemetryHistory] = useState<TelemetryData[]>([]);

  // Function to load presets with full status reset
  const loadPreset = (preset: SimulationPreset) => {
    // We deep-copy the preset bodies to prevent mutating original templates
    const initialBodies: Body[] = preset.bodies.map(b => ({
      ...b,
      trail: [],
    }));

    setBodies(initialBodies);
    setG(preset.G);
    setDt(preset.dt);
    setSoftening(preset.softening);
    setStepCount(0);
    setRealTimeDelta(0);
    
    // Empty historic charts
    const initialEnergy = calculateEnergy(initialBodies, preset.G, preset.softening);
    const initialCom = calculateCenterOfMass(initialBodies);
    const initialMomentum = calculateMomentum(initialBodies);
    
    setTelemetryHistory([
      {
        time: 0,
        totalEnergy: initialEnergy.total,
        kineticEnergy: initialEnergy.kinetic,
        potentialEnergy: initialEnergy.potential,
        momentum: initialMomentum,
        dist12: initialBodies.length >= 2 ? Math.hypot(initialBodies[0].pos.x - initialBodies[1].pos.x, initialBodies[0].pos.y - initialBodies[1].pos.y) : 0,
        dist23: initialBodies.length >= 3 ? Math.hypot(initialBodies[1].pos.x - initialBodies[2].pos.x, initialBodies[1].pos.y - initialBodies[2].pos.y) : 0,
        dist31: initialBodies.length >= 3 ? Math.hypot(initialBodies[2].pos.x - initialBodies[0].pos.x, initialBodies[2].pos.y - initialBodies[0].pos.y) : 0,
      }
    ]);
  };

  // On mount, load Figure-Eight periodic preset
  useEffect(() => {
    const defaultPreset = PRESETS.find(p => p.id === 'figure-eight') || PRESETS[0];
    loadPreset(defaultPreset);
  }, []);

  // Frame physics update loop
  useEffect(() => {
    let animationId: number;

    const tick = () => {
      if (!isPaused && bodies.length > 0) {
        setBodies(currentBodies => {
          let updated = [...currentBodies];
          
          // Execute multiple steps per drawing frame to speed up simulation nicely
          for (let step = 0; step < physicsMultiplier; step++) {
            if (integrationMethod === 'rk4') {
              updated = integrateRK4(updated, G, dt, softening);
            } else {
              updated = integrateEuler(updated, G, dt, softening);
            }
          }

          // Track simulation measurements
          setStepCount(prev => {
            const nextFrameCount = prev + physicsMultiplier;
            
            // Append math diagnostics coordinates periodically
            if (nextFrameCount % 4 === 0) {
              const energy = calculateEnergy(updated, G, softening);
              const momentum = calculateMomentum(updated);
              
              setTelemetryHistory(history => {
                const nextHistory = [
                  ...history,
                  {
                    time: nextFrameCount * dt,
                    totalEnergy: energy.total,
                    kineticEnergy: energy.kinetic,
                    potentialEnergy: energy.potential,
                    momentum,
                    dist12: updated.length >= 2 ? Math.hypot(updated[0].pos.x - updated[1].pos.x, updated[0].pos.y - updated[1].pos.y) : 0,
                    dist23: updated.length >= 3 ? Math.hypot(updated[1].pos.x - updated[2].pos.x, updated[1].pos.y - updated[2].pos.y) : 0,
                    dist31: updated.length >= 3 ? Math.hypot(updated[2].pos.x - updated[0].pos.x, updated[2].pos.y - updated[0].pos.y) : 0,
                  }
                ];
                // Keep max 500 records to save memory
                if (nextHistory.length > 500) {
                  nextHistory.shift();
                }
                return nextHistory;
              });
            }

            return nextFrameCount;
          });

          return updated;
        });
      }

      animationId = requestAnimationFrame(tick);
    };

    animationId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(animationId);
  }, [isPaused, G, dt, softening, integrationMethod, physicsMultiplier, bodies.length]);

  // Update a single body directly from the canvas or inputs
  const handleUpdateBody = (id: string, updatedFields: Partial<Body>) => {
    setBodies(prev =>
      prev.map(b => (b.id === id ? { ...b, ...updatedFields } : b))
    );
  };

  // Re-sync all trails (Clear historic trajectories)
  const handleClearTrails = () => {
    setBodies(prev => prev.map(b => ({ ...b, trail: [] })));
  };

  // Load a preset completely
  const handlePresetChange = (presetId: string) => {
    const preset = PRESETS.find(p => p.id === presetId);
    if (preset) {
      loadPreset(preset);
    }
  };

  return (
    <div className="min-h-screen bg-[#080a0f] text-slate-200 flex flex-col font-sans select-none antialiased space-dot-grid">
      {/* Top Navigation HUD Header */}
      <header className="border-b border-slate-800/60 bg-[#0c0f16]/95 backdrop-blur-md px-6 py-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4 shrink-0 shadow-[0_4px_20px_rgba(0,0,0,0.5)]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded bg-[#080a0f] border border-cyan-500/40 flex items-center justify-center shadow-[0_0_15px_rgba(6,182,212,0.15)]">
            <Compass className="w-6 h-6 text-cyan-400 animate-spin-slow" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-base font-bold tracking-tight text-white uppercase font-sans">
                TRISOLARIS ENGINE
              </h1>
              <span className="text-[9px] bg-cyan-950/40 border border-cyan-500/40 text-cyan-400 font-bold px-2 py-0.5 rounded-sm uppercase tracking-widest font-mono">
                CHAOS CORE RK4
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1 font-sans">
              Three-Body Precise Gravitational N-Body Mechanics Simulator
            </p>
          </div>
        </div>

        {/* Real-time Status HUD Items */}
        <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
          <div className="bg-[#080a0f] border border-slate-800/80 rounded px-3 py-1.5 flex items-center gap-2.5">
            <span className="text-slate-500 text-[10px] uppercase font-mono">STEPS 步数</span>
            <span className="text-cyan-400 font-bold">{stepCount.toLocaleString()}</span>
          </div>

          <div className="bg-[#080a0f] border border-slate-800/80 rounded px-3 py-1.5 flex items-center gap-2.5">
            <span className="text-slate-500 text-[10px] uppercase font-mono">PRECISE MULTIPLIER</span>
            <div className="flex items-center gap-1.5">
              {[1, 2, 4, 8].map(m => (
                <button
                  key={m}
                  onClick={() => setPhysicsMultiplier(m)}
                  className={`px-1.5 py-0.5 rounded-sm text-[10px] font-bold transition cursor-pointer ${
                    physicsMultiplier === m
                      ? 'bg-cyan-600 border border-cyan-400 text-white shadow-[0_0_8px_rgba(6,182,212,0.4)]'
                      : 'bg-slate-850 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-slate-200'
                  }`}
                  title={`${m} integration steps per frame`}
                >
                  {m}x
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#080a0f] border border-slate-800/80 rounded px-3 py-1.5 flex items-center gap-2">
            <button
              onClick={handleClearTrails}
              id="btn-clear-trails"
              className="text-[10px] text-slate-400 hover:text-cyan-400 font-bold transition flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500 hover:text-cyan-400" />
              清空遗留轨迹 (RESET PATHS)
            </button>
          </div>

          <div className="bg-[#080a0f] border border-slate-800/80 rounded px-3 py-1.5 flex items-center gap-2">
            <button
              onClick={() => setIsConsoleCollapsed(!isConsoleCollapsed)}
              id="btn-header-toggle-console"
              className={`text-[10px] font-bold transition flex items-center gap-1.5 cursor-pointer ${
                isConsoleCollapsed
                  ? 'text-cyan-400'
                  : 'text-slate-400 hover:text-cyan-400'
              }`}
            >
              <Sliders className="w-3.5 h-3.5 text-cyan-500 animate-pulse" />
              {isConsoleCollapsed ? '展开控制面板 (SHOW CONSOLE)' : '收起控制面板 (HIDE CONSOLE)'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Interactive Work Area */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch min-h-0">
        
        {/* Interactive Canvas Viewport Panel (Left Column) */}
        <div className={`flex flex-col min-h-0 transition-all duration-300 ease-in-out ${
          isConsoleCollapsed 
            ? 'col-span-1 lg:col-span-12 h-[560px] lg:h-[720px] xl:h-[760px]' 
            : 'col-span-1 lg:col-span-7 h-[520px] lg:h-[620px] xl:h-[650px]'
        }`}>
          <SimulationCanvas
            bodies={bodies}
            setBodies={setBodies}
            isPaused={isPaused}
            setIsPaused={setIsPaused}
            onUpdateBody={handleUpdateBody}
            autoCenter={autoCenter}
            setAutoCenter={setAutoCenter}
            isConsoleCollapsed={isConsoleCollapsed}
            onToggleConsole={() => setIsConsoleCollapsed(!isConsoleCollapsed)}
          />
        </div>

        {/* Configurations Console Side Panel (Right Column) */}
        {!isConsoleCollapsed && (
          <div className="col-span-1 lg:col-span-5 flex flex-col h-[520px] lg:h-[620px] xl:h-[650px] min-h-0 transition-all duration-300">
            <SimulationConsole
              bodies={bodies}
              setBodies={setBodies}
              selectedPresetId={selectedPresetId}
              setSelectedPresetId={setSelectedPresetId}
              G={G}
              setG={setG}
              dt={dt}
              setDt={setDt}
              softening={softening}
              setSoftening={setSoftening}
              integrationMethod={integrationMethod}
              setIntegrationMethod={setIntegrationMethod}
              onLoadPreset={loadPreset}
              telemetryHistory={telemetryHistory}
              clearTelemetry={() => setTelemetryHistory(telemetryHistory.slice(0, 1))}
            />
          </div>
        )}

      </main>

      {/* Educational & Explanatory Science Section at Footer */}
      <footer className="border-t border-slate-800/60 bg-[#0c0f16]/90 py-8 px-6 mt-6 shrink-0 text-xs">
        <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6 md:gap-8 text-slate-400">
          <div className="bg-[#080a0f]/60 p-5 rounded border border-slate-800/80 space-y-2.5">
            <h4 className="flex items-center gap-2 text-white font-bold text-sm tracking-wide uppercase font-sans">
              <Info className="w-4 h-4 text-cyan-400" />
              什么是三体问题 (Three-Body Problem)?
            </h4>
            <p className="leading-relaxed">
              三体问题是在天体力学中，研究三个在万有引力相互作用下的质点的运动规律问题。
              1887年著名的数学家<b>庞加莱</b>证明，一般的三个及以上的天体运动系统<b>无法求出解析解</b>，该系统在绝大多数初始条件下都呈现极端敏感的<b>混沌效应 (Chaos)</b>。
            </p>
          </div>

          <div className="bg-[#080a0f]/60 p-5 rounded border border-slate-800/80 space-y-2.5">
            <h4 className="flex items-center gap-2 text-white font-bold text-sm tracking-wide uppercase font-sans">
              <Sparkles className="w-4 h-4 text-cyan-400" />
              为什么本项目采用 RK4 积分器?
            </h4>
            <p className="leading-relaxed">
              由于该系统无代数通解，我们必须通过初值并伴随极小时间步长 $\Delta t$ 累进近似。
              普通的<b>一阶欧拉积分</b>在处理微小近距遭遇时会产生极大的数值发散，导致轨道迅速解体。
              <b>四阶龙格库塔 (RK4)</b> 算法通过采样前、中、后多点加速度进行四阶插值混合，能够完美再现“八字形”等精密周期平衡轨道。
            </p>
          </div>

          <div className="bg-[#080a0f]/60 p-5 rounded border border-slate-800/80 space-y-2.5">
            <h4 className="flex items-center gap-2 text-white font-bold text-sm tracking-wide uppercase font-sans">
              <Activity className="w-4 h-4 text-cyan-400" />
              系统的守恒与非守恒 (Conservation Law)
            </h4>
            <p className="leading-relaxed">
              在我们的物理空间，由于重力是粒子间内力，系统的<b>总动量永远守恒 (Center of Mass remains constant)</b>。
              在不加设摩擦力且重力软化设为 0 时，理论上<b>能量也会守恒</b>。
              你可以打开<b>能量遥测面板</b>查看动能（绿线）与势能（红线）由于轨迹靠近而疯狂摇摆，但在 RK4 积分下其总能量（蓝线）会保持呈完美的绝对平行直线！
            </p>
          </div>
        </div>

        <div className="max-w-7xl mx-auto mt-8 pt-4 border-t border-slate-800/60 flex justify-between items-center text-[10px] text-slate-500 font-mono uppercase tracking-wider">
          <span>TRISOLARIS SPACE STATION MECHANICS MANUAL</span>
          <span>© 1887-2026 POINCARÉ-KEPLER GRAVITATIONAL COMPUTATIONAL INSTRUMENT</span>
        </div>
      </footer>
    </div>
  );
}
