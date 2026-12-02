export const VIEW_WIDTH = 390;
/** Fallback / default portrait height; the live layout may use a clamped aspect height. */
export const VIEW_HEIGHT = 844;
export const VIEW_HEIGHT_MIN = 640;
export const VIEW_HEIGHT_MAX = 920;

/** Terrain mask cell size in world units. Visual resolution is independent of this. */
export const CELL = 4;
export const CHUNK_CELLS = 32;
export const CHUNK_SIZE = CELL * CHUNK_CELLS;

export const WORLD_CHUNKS_X = 5;
export const WORLD_WIDTH = WORLD_CHUNKS_X * CHUNK_SIZE;
export const WORLD_CELLS_X = WORLD_CHUNKS_X * CHUNK_CELLS;
export const WALL_CELLS = 3;

/** Average surface depth in world units (y increases downward). */
export const SURFACE_Y = 280;

export const FIXED_DT = 1 / 120;
export const MAX_FRAME_DT = 0.08;
/** Cap physics catch-up so a hitch cannot spiral. Fixed timestep is unchanged. */
export const MAX_PHYSICS_STEPS = 6;
export const CONTACT_ITERATIONS = 5;

export const GRAVITY = 1450;
export const MINER_RADIUS = 16;
export const MINER_MASS = 1.25;
export const MINER_FRICTION = 0.62;
export const MINER_RESTITUTION = 0.04;
export const MINER_LINEAR_DRAG = 0.35;
export const MINER_ANGULAR_DRAG = 1.4;
export const MAX_SPEED = 820;
export const MAX_SPIN = 16;
export const CONTACT_SLOP = 0.35;
export const CORRECTION_PERCENT = 0.8;

/** Dig sector is bound to the miner's facing (angle 0 = downward). */
export const DIG_RANGE = 90;
export const DIG_HALF_ANGLE = (42 * Math.PI) / 180;
export const DIG_BRUSH = 13;
/** Button tunnels are wide enough for the miner to fall through. */
export const DIG_TUNNEL_RADIUS = MINER_RADIUS + CELL;
/** Cells carved per second while digging; independent of display FPS. */
export const DIG_CELLS_PER_SECOND = 70;
/** Max unused cells banked while no dig input is held. */
export const DIG_BUDGET_IDLE_CAP = 3;
/** Max unused cells banked while a dig input is held. */
export const DIG_BUDGET_ACTIVE_CAP = 14;

export const DEBRIS_MAX_SIZE = 8;
export const DEBRIS_SEARCH_CAP = 20;

export const ENERGY_MAX = 100;
export const ENERGY_GRACE = 2.4;

export const CAMERA_FOLLOW = 7;
export const KEEP_CHUNKS_ABOVE = 3;
export const KEEP_CHUNKS_BELOW = 6;
/** Extra rows generated ahead of the miner, in small batches. */
export const PREFETCH_CHUNKS_BELOW = 2;
export const PREFETCH_CHUNKS_PER_PUMP = 2;
export const EVICTED_SET_CAP = 192;

export const HIGH_SCORE_KEY = "graviminer-highscore";
export const QUALITY_KEY = "graviminer-quality";
export const PERF_HUD_KEY = "graviminer-perf-hud";
export const SFX_KEY = "graviminer-sfx";
export const HAPTICS_KEY = "graviminer-haptics";
export const DEBUG_COLLISION_KEY = "graviminer-debug-collision";
export const PARTICLE_CAP = 90;

export const GAME_TITLE = "GRAVIMINER";
export const CREDIT_LINE = "DavidHWaysin / WaysinCricket";
export const STUDIO_CREDIT = "Polaris Productions";

export const maxLoadedChunks = (): number =>
  WORLD_CHUNKS_X * (KEEP_CHUNKS_ABOVE + KEEP_CHUNKS_BELOW + 1 + PREFETCH_CHUNKS_BELOW);
