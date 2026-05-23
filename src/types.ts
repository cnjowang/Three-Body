export interface Vector2D {
  x: number;
  y: number;
}

export interface Body {
  id: string;
  name: string;
  color: string;
  mass: number;
  pos: Vector2D;
  vel: Vector2D;
  trail: Vector2D[];
  radius: number;
  isStatic?: boolean;
}

export interface SimulationPreset {
  id: string;
  name: string;
  nameZh: string;
  description: string;
  descriptionZh: string;
  G: number;
  dt: number;
  softening: number;
  bodies: Omit<Body, 'trail'>[];
}

export interface TelemetryData {
  time: number;
  totalEnergy: number;
  kineticEnergy: number;
  potentialEnergy: number;
  momentum: Vector2D;
  dist12: number;
  dist23: number;
  dist31: number;
}
