import { Vector2D, Body, SimulationPreset } from './types';

// Vector Math Helpers
export const vecAdd = (v1: Vector2D, v2: Vector2D): Vector2D => ({ x: v1.x + v2.x, y: v1.y + v2.y });
export const vecSub = (v1: Vector2D, v2: Vector2D): Vector2D => ({ x: v1.x - v2.x, y: v1.y - v2.y });
export const vecScale = (v: Vector2D, s: number): Vector2D => ({ x: v.x * s, y: v.y * s });
export const vecLenSq = (v: Vector2D): number => v.x * v.x + v.y * v.y;
export const vecLen = (v: Vector2D): number => Math.sqrt(vecLenSq(v));
export const vecDistSq = (v1: Vector2D, v2: Vector2D): number => {
  const dx = v1.x - v2.x;
  const dy = v1.y - v2.y;
  return dx * dx + dy * dy;
};
export const vecDist = (v1: Vector2D, v2: Vector2D): number => Math.sqrt(vecDistSq(v1, v2));

/**
 * Calculates acceleration for each body given their positions and masses.
 */
export function getAccelerations(positions: Vector2D[], masses: number[], G: number, softening: number): Vector2D[] {
  const n = positions.length;
  const accs: Vector2D[] = Array(n).fill(null).map(() => ({ x: 0, y: 0 }));

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const dx = positions[j].x - positions[i].x;
      const dy = positions[j].y - positions[i].y;
      const distSq = dx * dx + dy * dy;
      
      // We use a softening parameter softening^2 to avoid division-by-zero or numerical explosion
      const denom = Math.pow(distSq + softening * softening, 1.5);
      if (denom > 1e-9) {
        const factor = (G * masses[j]) / denom;
        accs[i].x += dx * factor;
        accs[i].y += dy * factor;
      }
    }
  }
  return accs;
}

/**
 * Perform one step of Euler-Cromer integration (Standard Simple Integration).
 */
export function integrateEuler(bodies: Body[], G: number, dt: number, softening: number): Body[] {
  const positions = bodies.map(b => b.pos);
  const masses = bodies.map(b => b.mass);
  const accs = getAccelerations(positions, masses, G, softening);

  return bodies.map((b, i) => {
    if (b.isStatic) return { ...b };
    
    const nextVel = vecAdd(b.vel, vecScale(accs[i], dt));
    const nextPos = vecAdd(b.pos, vecScale(nextVel, dt)); // Euler-Cromer uses next velocity
    
    // Add position to trail
    const nextTrail = [...b.trail, b.pos];
    if (nextTrail.length > 300) {
      nextTrail.shift();
    }

    return {
      ...b,
      pos: nextPos,
      vel: nextVel,
      trail: nextTrail
    };
  });
}

/**
 * Perform one step of Runge-Kutta 4th Order (RK4) integration (High Precision).
 */
export function integrateRK4(bodies: Body[], G: number, dt: number, softening: number): Body[] {
  const n = bodies.length;
  const masses = bodies.map(b => b.mass);

  // States at RK4 steps
  // State is [pos_0..pos_n, vel_0..vel_n]
  const pos0 = bodies.map(b => b.pos);
  const vel0 = bodies.map(b => b.vel);

  // k1 derivatives
  const acc0 = getAccelerations(pos0, masses, G, softening);
  const dp1 = vel0;
  const dv1 = acc0;

  // k2 state
  const pos1 = pos0.map((p, i) => vecAdd(p, vecScale(dp1[i], dt * 0.5)));
  const vel1 = vel0.map((v, i) => vecAdd(v, vecScale(dv1[i], dt * 0.5)));
  const acc1 = getAccelerations(pos1, masses, G, softening);
  const dp2 = vel1;
  const dv2 = acc1;

  // k3 state
  const pos2 = pos0.map((p, i) => vecAdd(p, vecScale(dp2[i], dt * 0.5)));
  const vel2 = vel0.map((v, i) => vecAdd(v, vecScale(dv2[i], dt * 0.5)));
  const acc2 = getAccelerations(pos2, masses, G, softening);
  const dp3 = vel2;
  const dv3 = acc2;

  // k4 state
  const pos3 = pos0.map((p, i) => vecAdd(p, vecScale(dp3[i], dt)));
  const vel3 = vel0.map((v, i) => vecAdd(v, vecScale(dv3[i], dt)));
  const acc3 = getAccelerations(pos3, masses, G, softening);
  const dp4 = vel3;
  const dv4 = acc3;

  // Blend
  return bodies.map((b, i) => {
    if (b.isStatic) return { ...b };

    // dx/dt blend
    const dx = vecScale(
      vecAdd(
        vecAdd(dp1[i], vecScale(dp2[i], 2)),
        vecAdd(vecScale(dp3[i], 2), dp4[i])
      ),
      1 / 6
    );

    // dv/dt blend
    const dv = vecScale(
      vecAdd(
        vecAdd(dv1[i], vecScale(dv2[i], 2)),
        vecAdd(vecScale(dv3[i], 2), dv4[i])
      ),
      1 / 6
    );

    const nextPos = vecAdd(b.pos, vecScale(dx, dt));
    const nextVel = vecAdd(b.vel, vecScale(dv, dt));

    // Update trail
    const nextTrail = [...b.trail, b.pos];
    if (nextTrail.length > 500) {
      nextTrail.shift();
    }

    return {
      ...b,
      pos: nextPos,
      vel: nextVel,
      trail: nextTrail
    };
  });
}

/**
 * Calculates system energy.
 * Total Energy E = Kinetic (K) + Potential (U)
 */
export function calculateEnergy(bodies: Body[], G: number, softening: number) {
  let kinetic = 0;
  let potential = 0;

  for (let i = 0; i < bodies.length; i++) {
    const b1 = bodies[i];
    const speedSq = vecLenSq(b1.vel);
    kinetic += 0.5 * b1.mass * speedSq;

    for (let j = i + 1; j < bodies.length; j++) {
      const b2 = bodies[j];
      const dist = Math.sqrt(vecDistSq(b1.pos, b2.pos) + softening * softening);
      if (dist > 1e-9) {
        potential -= (G * b1.mass * b2.mass) / dist;
      }
    }
  }

  return { kinetic, potential, total: kinetic + potential };
}

/**
 * Calculates system momentum.
 */
export function calculateMomentum(bodies: Body[]): Vector2D {
  let px = 0;
  let py = 0;
  for (const b of bodies) {
    px += b.mass * b.vel.x;
    py += b.mass * b.vel.y;
  }
  return { x: px, y: py };
}

/**
 * Calculates center of mass.
 */
export function calculateCenterOfMass(bodies: Body[]): Vector2D {
  let totalMass = 0;
  let rx = 0;
  let ry = 0;
  for (const b of bodies) {
    totalMass += b.mass;
    rx += b.mass * b.pos.x;
    ry += b.mass * b.pos.y;
  }
  if (totalMass === 0) return { x: 0, y: 0 };
  return { x: rx / totalMass, y: ry / totalMass };
}

// Famous orbital presets
export const PRESETS: SimulationPreset[] = [
  {
    id: 'figure-eight',
    name: 'Figure-Eight Orbit',
    nameZh: '完美八字形轨道',
    description: 'A stable periodic orbit where three equal masses follow each other in a figure-eight path. Perfect gravity balance.',
    descriptionZh: '物理学中著名的稳定轨道，三个相同质量的天体以完全一样的八字形轨迹交替追逐，动量与能量实现完美平衡。',
    G: 1.0,
    dt: 0.015,
    softening: 0.0, // Needs 0 or extremely low softening to stay perfectly periodic
    bodies: [
      {
        id: '1',
        name: 'Alpha (阿尔法)',
        color: '#22d3ee', // Cyan
        mass: 1.0,
        pos: { x: -0.97000436, y: 0.24308753 },
        vel: { x: 0.46620531, y: 0.43236573 },
        radius: 12
      },
      {
        id: '2',
        name: 'Beta (贝塔)',
        color: '#f43f5e', // Rose/Magenta
        mass: 1.0,
        pos: { x: 0.97000436, y: -0.24308753 },
        vel: { x: 0.46620531, y: 0.43236573 },
        radius: 12
      },
      {
        id: '3',
        name: 'Gamma (伽马)',
        color: '#f59e0b', // Amber/Orange
        mass: 1.0,
        pos: { x: 0, y: 0 },
        vel: { x: -2 * 0.46620531, y: -2 * 0.43236573 },
        radius: 12
      }
    ]
  },
  {
    id: 'lagrange-triangle',
    name: 'Lagrangian Equilateral',
    nameZh: '拉格朗日正三角形',
    description: 'Three bodies placed on the vertices of an equilateral triangle, rotating steadily around their center of mass.',
    descriptionZh: '三个相等质量的天体处于等边三角形的顶点，绕着共同的质心平稳旋转。这是拉格朗日解在三等质量下的经典案例。',
    G: 1.0,
    dt: 0.01,
    softening: 0.0,
    bodies: (() => {
      const L = 2.0; // side length
      const R = L / Math.sqrt(3); // distance to center
      const v = Math.sqrt(1.0 / L); // velocity magnitude
      return [
        {
          id: '1',
          name: 'Star A (天体 A)',
          color: '#38bdf8', // Light Blue
          mass: 1.0,
          pos: { x: R, y: 0 },
          vel: { x: 0, y: v },
          radius: 12
        },
        {
          id: '2',
          name: 'Star B (天体 B)',
          color: '#ec4899', // Pink
          mass: 1.0,
          pos: { x: -R / 2, y: (R * Math.sqrt(3)) / 2 },
          vel: { x: -v * (Math.sqrt(3) / 2), y: -v / 2 },
          radius: 12
        },
        {
          id: '3',
          name: 'Star C (天体 C)',
          color: '#eab308', // Yellow
          mass: 1.0,
          pos: { x: -R / 2, y: -(R * Math.sqrt(3)) / 2 },
          vel: { x: v * (Math.sqrt(3) / 2), y: -v / 2 },
          radius: 12
        }
      ];
    })()
  },
  {
    id: 'binary-planet',
    name: 'Binary Stars & Planet',
    nameZh: '双星与轻捷行星',
    description: 'Two massive stars in close orbit with a tiny, lightweight planet dancing and weaving in chaotic loops between them.',
    descriptionZh: '两颗质量巨大的恒星在中庭互相环绕，第三颗极其轻盈的行星在复杂的引力场间来回穿梭，刻画出梦幻般的双星混乱轨迹。',
    G: 1.0,
    dt: 0.01,
    softening: 0.1, // Softening prevents escape on very close flybys
    bodies: [
      {
        id: '1',
        name: 'Binary Alpha',
        color: '#6366f1', // Indigo
        mass: 2.0,
        pos: { x: -1.0, y: 0 },
        vel: { x: 0, y: -0.8 },
        radius: 16
      },
      {
        id: '2',
        name: 'Binary Beta',
        color: '#ec4899', // Rose/Pink
        mass: 2.0,
        pos: { x: 1.0, y: 0 },
        vel: { x: 0, y: 0.8 },
        radius: 16
      },
      {
        id: '3',
        name: 'Planet Wanderer',
        color: '#10b981', // Emerald Green
        mass: 0.005,
        pos: { x: 0.1, y: 0.2 },
        vel: { x: 0.5, y: 0.5 },
        radius: 6
      }
    ]
  },
  {
    id: 'chaotic-dance',
    name: 'Chaotic Dynamic Dance',
    nameZh: '三体混沌混战',
    description: 'Unstable, highly chaotic combination. Watch them exchange orbits, undergo extremely close encounters, and eject elements!',
    descriptionZh: '极具观赏性的经典混沌演化轨道。天体之间会疯狂交换轨道并产生极靠近的掠过。多次引力弹弓效应后往往会弹射出一个天体。',
    G: 1.0,
    dt: 0.008,
    softening: 0.1,
    bodies: [
      {
        id: '1',
        name: 'Star Red',
        color: '#ef4444', // Red
        mass: 1.5,
        pos: { x: -1.2, y: -0.2 },
        vel: { x: 0.1, y: 0.4 },
        radius: 14
      },
      {
        id: '2',
        name: 'Star Blue',
        color: '#3b82f6', // Blue
        mass: 1.0,
        pos: { x: 1.0, y: 0.3 },
        vel: { x: -0.2, y: -0.5 },
        radius: 11
      },
      {
        id: '3',
        name: 'Star Green',
        color: '#10b981', // Emerald
        mass: 1.2,
        pos: { x: -0.1, y: -0.9 },
        vel: { x: 0.4, y: 0.0 },
        radius: 12
      }
    ]
  },
  {
    id: 'trisolaris-system',
    name: 'Trisolaris (3 Stars + 1 Planet)',
    nameZh: '三体星系 (三日一星)',
    description: 'The iconic setting from "The Three-Body Problem": three massive stellar bodies in chaotic dance, and one microscopic, highly vulnerable planet weaving between them.',
    descriptionZh: '《三体》小说的真实物理写照：三颗质量庞大的恒星（飞星）在太空中进行激烈的混沌混战，而一颗质量极微小的恒星系行星（三体世界）在其引力夹口中艰难穿梭，交替经历恒纪元与乱纪元。',
    G: 1.0,
    dt: 0.007,
    softening: 0.1,
    bodies: [
      {
        id: 'ts-star-1',
        name: 'Alpha Centauri A (恒星甲)',
        color: '#ff6b00',
        mass: 1.4,
        pos: { x: -1.2, y: -0.25 },
        vel: { x: 0.1, y: 0.4 },
        radius: 14
      },
      {
        id: 'ts-star-2',
        name: 'Alpha Centauri B (恒星乙)',
        color: '#06b6d4',
        mass: 1.0,
        pos: { x: 1.1, y: 0.35 },
        vel: { x: -0.2, y: -0.5 },
        radius: 11
      },
      {
        id: 'ts-star-3',
        name: 'Alpha Centauri C (恒星丙)',
        color: '#f43f5e',
        mass: 1.25,
        pos: { x: -0.15, y: -0.95 },
        vel: { x: 0.45, y: -0.05 },
        radius: 13
      },
      {
        id: 'ts-planet',
        name: 'Trisolaris Planet (三体行星)',
        color: '#10b981',
        mass: 0.0001,
        pos: { x: 0.3, y: 0.2 },
        vel: { x: -0.4, y: 0.65 },
        radius: 6
      }
    ]
  },
  {
    id: 'yin-yang-clover',
    name: 'Butterfly / Clover Loop',
    nameZh: '三叶草/蝴蝶结轨道',
    description: 'An elegant self-intersecting choreography that loops in a perfect clover-like symmetry before slowly drifting.',
    descriptionZh: '三颗天体在一套自我纠缠、自相交叠的对称轨迹中运行，形成类似三叶草或蝴蝶结的图案。同样需要精密的高保真积分维持。',
    G: 1.0,
    dt: 0.01,
    softening: 0.0,
    bodies: [
      {
        id: '1',
        name: 'Nova A',
        color: '#a855f7', // Purple
        mass: 1.0,
        pos: { x: -0.551, y: 1.048 },
        vel: { x: 0.428, y: 0.231 },
        radius: 12
      },
      {
        id: '2',
        name: 'Nova B',
        color: '#06b6d4', // Cyan
        mass: 1.0,
        pos: { x: 0.551, y: -1.048 },
        vel: { x: 0.428, y: 0.231 },
        radius: 12
      },
      {
        id: '3',
        name: 'Nova C',
        color: '#10b981', // Green
        mass: 1.0,
        pos: { x: 0, y: 0 },
        vel: { x: -2 * 0.428, y: -2 * 0.231 },
        radius: 12
      }
    ]
  }
];
