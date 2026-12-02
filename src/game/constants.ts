export const VIEW_WIDTH = 390;
export const VIEW_HEIGHT = 844;

/** Terrain mask cell size in world units. Fine enough to avoid a blocky look. */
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
export const DIG_RANGE = 74;
export const DIG_HALF_ANGLE = (42 * Math.PI) / 180;
export const DIG_BRUSH = 10;

export const ENERGY_MAX = 100;
export const ENERGY_GRACE = 2.4;

export const CAMERA_FOLLOW = 7;
export const KEEP_CHUNKS_ABOVE = 3;
export const KEEP_CHUNKS_BELOW = 6;

export const HIGH_SCORE_KEY = "graviminer-highscore";
export const PARTICLE_CAP = 90;

export const GAME_TITLE = "GRAVIMINER";
export const CREDIT_LINE = "DavidHWaysin / WaysinCricket";
export const STUDIO_CREDIT = "Polaris Productions";
