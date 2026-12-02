import type { EnergySystem } from "../mining/EnergySystem";
import type { MinerBody } from "../physics/MinerBody";
import type { ParticleSystem } from "../render/particles";
import type { TerrainWorld } from "../terrain/TerrainWorld";

export type Phase = "title" | "playing" | "paused" | "gameover";

export interface GameState {
  phase: Phase;
  world: TerrainWorld;
  miner: MinerBody;
  energy: EnergySystem;
  particles: ParticleSystem;
  cameraX: number;
  cameraY: number;
  time: number;
  depthMeters: number;
  digActive: boolean;
  digBlocked: boolean;
  hintTime: number;
  pixelRatio: number;
  newBest: boolean;
  seed: number;
}
