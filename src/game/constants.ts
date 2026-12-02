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

export const GRAVITY = 650;
export const MINER_RADIUS = 16;
export const MINER_MASS = 1.25;
export const MINER_FRICTION = 0.50;
export const MINER_RESTITUTION = 0.04;
export const MINER_LINEAR_DRAG = 0.35;
export const MINER_ANGULAR_DRAG = 1.8;
export const MAX_SPEED = 450;
export const MAX_SPIN = 5;
export const CONTACT_SLOP = 0.35;
export const CORRECTION_PERCENT = 0.8;

/** Dig sector is bound to the miner's facing (angle 0 = downward). */
export const DIG_RANGE = 90;
export const DIG_HALF_ANGLE = (42 * Math.PI) / 180;
export const DIG_BRUSH = 13;
/** Side-button tunnels are wide enough for the miner to fall through. */
export const DIG_TUNNEL_RADIUS = MINER_RADIUS + CELL;
/** Center-button rounded channel radius (width 52, miner diameter 32 + margin). */
export const DIG_CENTER_RADIUS = 26;
/** Cells carved per second while digging; independent of display FPS. */
export const DIG_CELLS_PER_SECOND = 90;
/** Modest center-lane energy discount so the wider channel is not 30% more expensive per metre. */
export const DIG_CENTER_COST_SCALE = 0.8;
/** Max unused cells banked while no dig input is held. */
export const DIG_BUDGET_IDLE_CAP = 3;
/** Max unused cells banked while a dig input is held. */
export const DIG_BUDGET_ACTIVE_CAP = 14;

export const DEBRIS_MAX_SIZE = 8;
export const DEBRIS_SEARCH_CAP = 20;

export const ENERGY_MAX = 200;
export const ENERGY_GRACE = 4;

/** Softlock detector: expensive read-only queries run at this rate. */
export const SOFTLOCK_CHECK_INTERVAL = 0.25;
/** Confirmed immobile trap auto-ends after this countdown. */
export const SOFTLOCK_TRAP_TIME = 3;
/** Attempting without progress for this long shows an end-run prompt. */
export const SOFTLOCK_PROMPT_TIME = 8;
/** Linear speed at or below this is treated as stationary (world units / s). */
export const SOFTLOCK_STILL_SPEED = 18;
/** Angular speed at or below this is treated as no effective spin (rad / s). */
export const SOFTLOCK_STILL_OMEGA = 0.45;
/** Displacement from the last progress anchor that counts as progress. */
export const SOFTLOCK_PROGRESS_DISTANCE = 10;
/** Absolute angle change from the last progress anchor that counts as progress. */
export const SOFTLOCK_PROGRESS_ANGLE = 0.3;

/** Half-width of the flat, obstacle-free spawn platform (world units). */
export const SPAWN_HALF_WIDTH = 96;
/** Clear air above the spawn floor (world units). */
export const SPAWN_CLEAR_ABOVE = 96;
/** Solid floor thickness under the spawn pad (world units). */
export const SPAWN_FLOOR_DEPTH = 64;

/** |angle| from upright (0 = facing down) treated as severely inverted. */
export const POSE_ASSIST_INVERT_ANGLE = (120 * Math.PI) / 180;
/** Linear speed at or below this can start pose assist (world units / s). */
export const POSE_ASSIST_STILL_SPEED = 16;
/** Angular speed at or below this can start pose assist (rad / s). */
export const POSE_ASSIST_STILL_OMEGA = 0.35;
/** Must stay still and inverted this long before assist engages. */
export const POSE_ASSIST_STILL_TIME = 0.35;
/** Limited uprighting torque (N·px). Raw value is high because floor friction and angular drag cancel most of it; visible cap is POSE_ASSIST_MAX_OMEGA. Player miner only. */
export const POSE_ASSIST_TORQUE = 2800;
/** Stop assist once |angle| is within this of upright. */
export const POSE_ASSIST_DONE_ANGLE = (25 * Math.PI) / 180;
/** Linear speed that interrupts an engaged assist (blast, rock, slide). */
export const POSE_ASSIST_INTERRUPT_SPEED = 100;
/** Grounded flicker shorter than this does not count as leaving the ground. */
export const POSE_ASSIST_AIRBORNE_GRACE = 0.12;

/** Cap on assist-driven spin so the nudge stays gentle. */
export const POSE_ASSIST_MAX_OMEGA = 2.4;

export const CAMERA_FOLLOW = 7;
export const KEEP_CHUNKS_ABOVE = 3;
export const KEEP_CHUNKS_BELOW = 6;
/** Extra rows generated ahead of the miner, in small batches. */
export const PREFETCH_CHUNKS_BELOW = 2;
export const PREFETCH_CHUNKS_PER_PUMP = 2;
export const EVICTED_SET_CAP = 192;

export const RESONANCE_MAX_LAYER = 5;
export const RESONANCE_RESET = 1.5;
/** Score multipliers by resonance layer (index 0 unused, 1..5). */
export const RESONANCE_SCORE_MULT = [1, 1, 1.25, 1.6, 2.1, 2.8] as const;
/** Dig cost scale by resonance layer. */
export const RESONANCE_DIG_SCALE = [1, 1, 0.88, 0.76, 0.64, 0.52] as const;

export const EXPLOSIVE_FUSE = 2;
export const EXPLOSIVE_RADIUS = 56;
export const EXPLOSIVE_IMPULSE = 520;
export const EXPLOSIVE_CHAIN_DELAY = 0.12;
export const EXPLOSIVE_DIG_COST = 0.3;

export const THEME_GAP_MIN = 300;
export const THEME_GAP_MAX = 500;
export const THEME_THICKNESS_MIN = 70;
export const THEME_THICKNESS_MAX = 120;
export const ICE_FRICTION = 0.08;

export const LOOSE_MAX_BODIES = 8;
export const LOOSE_MAX_CELLS = 10;
export const LOOSE_SMASH_SPEED = 140;

export const REPLAY_HZ = 30;
export const REPLAY_WINDOW = 3;

export const HIGH_SCORE_KEY = "graviminer-highscore";
export const DAILY_BOARD_KEY = "graviminer-daily-board";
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
