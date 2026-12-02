import type { Feedback } from "../audio/feedback";
import type { PointerRouter } from "../input/PointerRouter";
import type { EnergySystem } from "../mining/EnergySystem";
import type { MinerBody } from "../physics/MinerBody";
import type { SafeArea } from "../platform/types";
import type { ParticleSystem } from "../render/particles";
import type { TerrainWorld } from "../terrain/TerrainWorld";
import type { PerfStats } from "./perf";
import type { QualityId } from "./quality";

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
  uiPixelRatio: number;
  newBest: boolean;
  seed: number;
  viewWidth: number;
  viewHeight: number;
  safeView: SafeArea;
  quality: QualityId;
  showPerf: boolean;
  perf: PerfStats;
  sfxOn: boolean;
  reticleX: number;
  reticleY: number;
  hasReticle: boolean;
  invalidHint: number;
  heldLeft: boolean;
  heldForward: boolean;
  heldRight: boolean;
  pointers: PointerRouter;
  feedback: Feedback;
}
