import { Feedback } from "../audio/feedback";
import { PointerRouter, type PointerRole } from "../input/PointerRouter";
import { EnergySystem } from "../mining/EnergySystem";
import { digAt, digFromBody, laneAimPoint } from "../mining/DigSystem";
import { oreCellKey, ResonanceSystem } from "../mining/ResonanceSystem";
import { spawnBrittleDebris, pruneShards, shatterBrittle, stepBrittleShard } from "../physics/brittleDebris";
import { collectIsolatedDebris } from "../physics/debris";
import { attractExposedOre, createMagnetClock, type MagnetClock } from "../physics/magnetOre";
import { MinerBody } from "../physics/MinerBody";
import { contourCacheFor, resolveCircleCircle, stepMiner } from "../physics/collide";
import {
  detonateDue,
  nudgeCharges,
  pruneCharges,
  spawnCharge,
  stepCharge,
  type ExplosiveCharge,
} from "../physics/explosives";
import { pruneRocks, releaseUnsupportedLoose, stepLooseRock, type LooseRock } from "../physics/looseRocks";
import type { HighScore, PlatformAdapter, SafeArea } from "../platform/types";
import { ParticleSystem } from "../render/particles";
import { biomeAtDepthMeters, themeStateAt } from "../terrain/biomes";
import { slumpSand } from "../terrain/slump";
import { surfaceWorldY } from "../terrain/generate";
import { applySpawnPlatform, placeMinerOnSpawn, spawnMinerX } from "../terrain/spawn";
import { PoseAssist } from "../physics/poseAssist";
import { Cell, isExplosiveOre, materialPaint } from "../terrain/materials";
import { TerrainWorld } from "../terrain/TerrainWorld";
import {
  allInteractiveButtons,
  hitButton,
  layoutDigButtons,
  layoutSoftlockPrompt,
  viewToWorld,
  type UiButton,
  type ViewLayout,
} from "../ui/layout";
import {
  CAMERA_FOLLOW,
  CELL,
  DEBUG_COLLISION_KEY,
  DIG_BUDGET_ACTIVE_CAP,
  DIG_BUDGET_IDLE_CAP,
  DIG_CELLS_PER_SECOND,
  ENERGY_GRACE,
  FIXED_DT,
  HAPTICS_KEY,
  HIGH_SCORE_KEY,
  LOOSE_MAX_BODIES,
  MAGNET_ORE_ENERGY,
  MAX_FRAME_DT,
  MAX_PHYSICS_STEPS,
  PERF_HUD_KEY,
  QUALITY_KEY,
  SFX_KEY,
  SAND_SLUMP_COOLDOWN,
  SURFACE_Y,
  VIEW_HEIGHT,
  VIEW_WIDTH,
  WORLD_WIDTH,
} from "./constants";
import { dateKey, dailySeed, loadDailyBoard, recordDailyScore, type DailyEntry } from "./daily";
import type { EndReason, GameState, Phase } from "./GameState";
import { emptyRunStats, formatRunStats, type RunDebugStats } from "./RunStats";
import { ReplayRecorder } from "./ReplayRecorder";
import { SoftlockDetector } from "./SoftlockDetector";
import { nowMs, PerfStats } from "./perf";
import { parseQuality, QUALITY_PRESETS, type QualityId } from "./quality";

export class Game implements GameState {
  phase: Phase = "title";
  world: TerrainWorld;
  miner: MinerBody;
  energy: EnergySystem;
  particles = new ParticleSystem();
  cameraX = 0;
  cameraY = 0;
  time = 0;
  depthMeters = 0;
  digActive = false;
  digBlocked = false;
  hintTime = 0;
  pixelRatio = 1;
  uiPixelRatio = 1;
  newBest = false;
  seed = 1;
  viewWidth = VIEW_WIDTH;
  viewHeight = VIEW_HEIGHT;
  safeView: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 };
  quality: QualityId = "med";
  showPerf = false;
  perf = new PerfStats();
  sfxOn = true;
  hapticsOn = true;
  debugCollision = false;
  settingsFrom: Phase = "title";
  lastContacts: { nx: number; ny: number; pen: number; px: number; py: number }[] = [];
  lastContour: { ax: number; ay: number; bx: number; by: number }[] = [];
  uiDirty = true;
  worldDirty = true;
  reticleX = 0;
  reticleY = 0;
  hasReticle = false;
  invalidHint = 0;
  heldLeft = false;
  heldForward = false;
  heldRight = false;
  pointers = new PointerRouter();
  feedback: Feedback;
  endReason: EndReason | null = null;
  softlock = new SoftlockDetector();
  poseAssist = new PoseAssist();
  resonance = new ResonanceSystem();
  charges: ExplosiveCharge[] = [];
  rocks: LooseRock[] = [];
  shards: LooseRock[] = [];
  replay = new ReplayRecorder();
  dailyRun = false;
  dailyDate = dateKey();
  dailyBoard: DailyEntry[] = [];
  biggestBlast = 0;
  biggestCollapse = 0;
  biome: import("../terrain/biomes").BiomeId = "normal";
  runStats: RunDebugStats = emptyRunStats();
  lastRunStats: RunDebugStats | null = null;

  pointerDown = false;
  pointerViewX = 0;
  pointerViewY = 0;
  pointerWorldX = 0;
  pointerWorldY = 0;
  lastDigX = 0;
  lastDigY = 0;
  hasLastDig = false;
  highScore: HighScore | null = null;
  pausedByHide = false;
  layout: ViewLayout | null = null;

  private acc = 0;
  private digBudget = 0;
  private magnetClock: MagnetClock = createMagnetClock();
  private slumpCool = 0;
  private readonly platform: PlatformAdapter;
  private lastInvalidBeep = -999;

  constructor(platform: PlatformAdapter, seed?: number) {
    this.platform = platform;
    this.feedback = new Feedback(platform);
    this.energy = new EnergySystem();
    this.world = new TerrainWorld(seed ?? 1);
    this.miner = new MinerBody(WORLD_WIDTH / 2, SURFACE_Y - 80);
    this.loadPrefs();
    this.snapCamera();
    this.loadHighScore();
    this.dailyBoard = loadDailyBoard(this.platform);
    this.preparePreview(seed ?? 0x51a77e11);
  }

  setLayout(layout: ViewLayout): void {
    this.layout = layout;
    this.viewWidth = layout.viewWidth;
    this.viewHeight = layout.viewHeight;
    this.safeView = layout.safeView;
    this.requestWorldRedraw();
  }

  interactiveButtons(): UiButton[] {
    const buttons = allInteractiveButtons(this.phase, this.viewHeight, this.safeView, this.quality, {
      sfxOn: this.sfxOn,
      hapticsOn: this.hapticsOn,
      showPerf: this.showPerf,
      debugCollision: this.debugCollision,
    });
    if (this.phase === "playing" && this.softlock.promptVisible) {
      return [...buttons, ...layoutSoftlockPrompt(this.viewHeight, this.safeView)];
    }
    return buttons;
  }

  requestUiRedraw(): void {
    this.uiDirty = true;
  }

  requestWorldRedraw(): void {
    this.worldDirty = true;
    this.uiDirty = true;
  }

  isStaticScreen(): boolean {
    return this.phase === "title" || this.phase === "paused" || this.phase === "settings";
  }

  /** A quiet title-screen diorama: miner at rest in a carved hollow. */
  preparePreview(seed: number): void {
    this.seed = seed;
    this.world = new TerrainWorld(seed);
    const x = WORLD_WIDTH / 2;
    const surface = surfaceWorldY(x, seed);
    this.world.syncWindow(surface);
    this.world.carveCircle(x, surface + 8, 70);
    this.world.carveCircle(x, surface - 30, 40);
    this.world.plantOre(x + 48, surface + 22, Cell.OreGold, 6);
    this.world.plantOre(x - 52, surface + 34, Cell.OreCopper, 6);
    this.miner = new MinerBody(x, surface - 10);
    this.miner.angle = -0.25;
    this.energy.reset();
    this.particles.clear();
    this.resetInput();
    this.snapCamera();
    this.phase = "title";
    this.settingsFrom = "title";
    this.time = 0;
    this.hintTime = 0;
    this.newBest = false;
    this.pausedByHide = false;
    this.endReason = null;
    this.softlock.reset();
    this.resetGameplay();
    this.lastContacts = [];
    this.requestWorldRedraw();
  }

  startDailyRun(): void {
    this.dailyDate = dateKey();
    this.startRun(dailySeed(this.dailyDate), { daily: true });
  }

  startRun(seed?: number, opts?: { daily?: boolean }): void {
    this.dailyRun = !!opts?.daily;
    if (this.dailyRun) this.dailyDate = dateKey();
    this.seed =
      seed ??
      ((Math.imul((this.platform.now() ^ (Math.random() * 0x7fffffff)) | 0, 0x9e3779b1) >>>
        0) ||
        1);
    this.world = new TerrainWorld(this.seed);
    const x = spawnMinerX();
    const spawn = applySpawnPlatform(this.world, this.seed, x);
    this.world.plantOre(x + 52, spawn.floorY + 28, Cell.OreCopper, 8);
    this.world.plantOre(x - 52, spawn.floorY + 40, Cell.OreCopper, 8);
    this.miner = placeMinerOnSpawn(spawn.x, spawn.floorY);
    this.energy.reset();
    this.particles.clear();
    this.resetInput();
    this.snapCamera();
    this.phase = "playing";
    this.time = 0;
    this.acc = 0;
    this.resetRunStats();
    this.digBudget = 0;
    this.hintTime = 6.5;
    this.newBest = false;
    this.digActive = false;
    this.digBlocked = false;
    this.depthMeters = 0;
    this.pausedByHide = false;
    this.invalidHint = 0;
    this.endReason = null;
    this.softlock.reset();
    this.resetGameplay();
    this.lastContacts = [];
    this.requestWorldRedraw();
  }

  private resetGameplay(): void {
    this.poseAssist.reset();
    this.resonance.resetRun();
    this.energy.costScale = 1;
    this.charges = [];
    this.rocks = [];
    this.shards = [];
    this.magnetClock = createMagnetClock();
    this.slumpCool = 0;
    this.replay.reset();
    this.biggestBlast = 0;
    this.biggestCollapse = 0;
    this.biome = "normal";
  }

  private resetInput(): void {
    this.pointers.clear();
    this.pointerDown = false;
    this.hasLastDig = false;
    this.heldLeft = false;
    this.heldForward = false;
    this.heldRight = false;
    this.hasReticle = false;
    this.digBudget = 0;
  }

  pause(): void {
    if (this.phase === "playing") {
      this.phase = "paused";
      this.resetInput();
      this.requestWorldRedraw();
    }
  }

  resume(): void {
    if (this.phase === "paused") {
      this.phase = "playing";
      this.acc = 0;
      this.digBudget = 0;
      this.hasLastDig = false;
      this.pausedByHide = false;
      this.requestWorldRedraw();
    }
  }

  togglePause(): void {
    if (this.phase === "playing") this.pause();
    else if (this.phase === "paused") this.resume();
  }

  /** Lifecycle: backgrounding pauses a run and must not accumulate catch-up. */
  handleVisibility(visible: boolean): void {
    if (!visible) {
      if (this.phase === "playing") {
        this.pausedByHide = true;
        this.pause();
      }
      this.acc = 0;
      return;
    }
    this.acc = 0;
  }

  setQuality(id: QualityId): void {
    this.quality = id;
    this.platform.setStorage(QUALITY_KEY, id);
    this.requestWorldRedraw();
  }

  togglePerf(): void {
    this.showPerf = !this.showPerf;
    this.platform.setStorage(PERF_HUD_KEY, this.showPerf ? "1" : "0");
    this.requestUiRedraw();
  }

  toggleSfx(): void {
    this.sfxOn = !this.sfxOn;
    this.feedback.sfx = this.sfxOn;
    this.platform.setStorage(SFX_KEY, this.sfxOn ? "1" : "0");
    this.requestUiRedraw();
  }

  toggleHaptics(): void {
    this.hapticsOn = !this.hapticsOn;
    this.feedback.haptics = this.hapticsOn;
    this.platform.setStorage(HAPTICS_KEY, this.hapticsOn ? "1" : "0");
    this.requestUiRedraw();
  }

  toggleDebug(): void {
    this.debugCollision = !this.debugCollision;
    this.platform.setStorage(DEBUG_COLLISION_KEY, this.debugCollision ? "1" : "0");
    this.requestWorldRedraw();
  }

  openSettings(): void {
    if (this.phase === "settings") return;
    if (this.phase === "playing") this.pause();
    if (this.phase !== "title" && this.phase !== "paused") return;
    this.settingsFrom = this.phase;
    this.phase = "settings";
    this.resetInput();
    this.requestUiRedraw();
  }

  closeSettings(): void {
    if (this.phase !== "settings") return;
    this.phase = this.settingsFrom === "paused" ? "paused" : "title";
    this.resetInput();
    this.requestWorldRedraw();
  }

  /**
   * Route a pointer in view coordinates. `pendingUi` is the id of a click-style
   * button captured on down (not a hold-to-dig button).
   */
  handlePointer(
    id: number,
    kind: "down" | "move" | "up" | "cancel" | "lost",
    viewX: number,
    viewY: number,
  ): { uiClick?: string } | void {
    this.requestUiRedraw();
    if (kind === "down") {
      const hit = hitButton(this.interactiveButtons(), viewX, viewY);
      const role = this.roleForButton(hit?.id);
      this.pointers.down(id, viewX, viewY, role, hit?.id);
      this.syncPointerLegacy();
      if (role === "dig-left" || role === "dig-forward" || role === "dig-right") {
        this.feedback.button();
        this.hasLastDig = false;
      }
      if (role === "ui") return {};
      return;
    }

    if (kind === "move") {
      const p = this.pointers.move(id, viewX, viewY);
      if (p && this.phase === "playing") this.maybeSwitchDigLane(p, viewX, viewY);
      this.syncPointerLegacy();
      return;
    }

    const was = this.pointers.end(id);
    this.syncPointerLegacy();
    if (!was) return;
    if (was.role === "ui" && kind === "up") {
      const hit = hitButton(this.interactiveButtons(), viewX, viewY);
      if (hit && this.roleForButton(hit.id) === "ui" && hit.id === was.buttonId) {
        return { uiClick: hit.id };
      }
    }
  }

  applyUiAction(id: string): void {
    if (id === "play" || id === "again" || id === "restart") {
      this.startRun();
      return;
    }
    if (id === "daily") {
      this.startDailyRun();
      return;
    }
    if (id === "pause") {
      this.pause();
      return;
    }
    if (id === "resume") {
      this.resume();
      return;
    }
    if (id === "abandon") {
      this.abandonRun();
      return;
    }
    if (id === "softlock-dismiss") {
      this.softlock.dismissPrompt();
      this.requestUiRedraw();
      return;
    }
    if (id === "settings") {
      this.openSettings();
      return;
    }
    if (id === "settings-back") {
      this.closeSettings();
      return;
    }
    if (id === "quality-low") this.setQuality("low");
    if (id === "quality-med") this.setQuality("med");
    if (id === "quality-high") this.setQuality("high");
    if (id === "perf-toggle") this.togglePerf();
    if (id === "sfx-toggle") this.toggleSfx();
    if (id === "haptics-toggle") this.toggleHaptics();
    if (id === "debug-toggle") this.toggleDebug();
  }

  private roleForButton(id: string | undefined): PointerRole {
    if (id === "dig-left") return "dig-left";
    if (id === "dig-forward") return "dig-forward";
    if (id === "dig-right") return "dig-right";
    if (id) return "ui";
    if (this.phase === "playing") return "swipe";
    return "none";
  }

  /**
   * One-finger lane switch: while a dig button is held, a horizontal slide
   * onto another dig button changes the lane. Leaving the row keeps the
   * last lane (the hold is not dropped and does not become a swipe).
   */
  private maybeSwitchDigLane(
    p: { role: PointerRole; buttonId?: string },
    viewX: number,
    viewY: number,
  ): void {
    if (p.role !== "dig-left" && p.role !== "dig-forward" && p.role !== "dig-right") return;
    const buttons = layoutDigButtons(this.viewHeight, this.safeView);
    const padY = 32;
    let hit: (typeof buttons)[number] | undefined;
    for (const b of buttons) {
      if (viewX >= b.x && viewX <= b.x + b.w && viewY >= b.y - padY && viewY <= b.y + b.h + 8) {
        hit = b;
        break;
      }
    }
    if (!hit) return;
    const role = this.roleForButton(hit.id);
    if (role === p.role) return;
    if (role !== "dig-left" && role !== "dig-forward" && role !== "dig-right") return;
    p.role = role;
    p.buttonId = hit.id;
  }

  private syncPointerLegacy(): void {
    const swipe = this.pointers.firstOf("swipe");
    this.pointerDown = !!swipe;
    if (swipe) {
      this.pointerViewX = swipe.viewX;
      this.pointerViewY = swipe.viewY;
    }
    const lanes = this.pointers.heldDigLanes();
    this.heldLeft = lanes.has(-1);
    this.heldForward = lanes.has(0);
    this.heldRight = lanes.has(1);
  }

  /** Recompute swipe world coordinates from the current camera (held finger stays put on screen). */
  syncSwipeWorldFromCamera(): void {
    const swipe = this.pointers.firstOf("swipe");
    if (!swipe) {
      if (!this.pointerDown) return;
      this.pointerWorldX = this.pointerViewX + this.cameraX;
      this.pointerWorldY = this.pointerViewY + this.cameraY;
      return;
    }
    const w = viewToWorld(this.cameraX, this.cameraY, swipe.viewX, swipe.viewY);
    this.pointerViewX = swipe.viewX;
    this.pointerViewY = swipe.viewY;
    this.pointerWorldX = w.x;
    this.pointerWorldY = w.y;
    this.pointerDown = true;
  }

  tick(frameDt: number): void {
    const dt = Math.min(Math.max(frameDt, 0), MAX_FRAME_DT);
    if (this.isStaticScreen()) {
      // Title, pause, and settings are redrawn on demand only.
      return;
    }
    this.time += dt;
    if (this.invalidHint > 0) this.invalidHint = Math.max(0, this.invalidHint - dt);

    if (this.phase === "playing") {
      const t0 = nowMs();
      this.acc += dt;
      let steps = 0;
      const cache = contourCacheFor(this.world);
      const rebuildsBefore = cache.rebuilds;
      this.world.lastMapGenMs = 0;
      while (this.acc >= FIXED_DT && steps < MAX_PHYSICS_STEPS) {
        this.fixedUpdate(FIXED_DT);
        this.acc -= FIXED_DT;
        steps++;
      }
      if (this.acc > FIXED_DT * 2) this.acc = FIXED_DT * 2;
      const phys = nowMs() - t0;
      this.perf.addMapGen(this.world.lastMapGenMs);
      this._lastPhysicsMs = phys;
      this._lastRebuilds = cache.rebuilds - rebuildsBefore;

      if (this.hintTime > 0) this.hintTime -= dt;
      this.particles.update(dt);
      this.updateCamera(dt);
      this.syncSwipeWorldFromCamera();
      this.updateReticle();
      this.replay.record(dt, {
        x: this.miner.x,
        y: this.miner.y,
        angle: this.miner.angle,
        digging: this.digActive,
      });
      if (this.phase === "playing") this.tickSoftlock(dt);
      this.runStats = this.debugRunStats();
    } else if (this.phase === "gameover") {
      this.particles.update(dt);
      this.replay.tickPlayback(dt);
      const pose = this.replay.poseAt();
      if (pose) {
        const tx = pose.x - this.viewWidth * 0.5;
        const ty = pose.y - this.viewHeight * 0.38;
        const k = 1 - Math.exp(-CAMERA_FOLLOW * dt);
        this.cameraX += (tx - this.cameraX) * k;
        this.cameraY += (ty - this.cameraY) * k;
      } else {
        this.updateCamera(dt);
      }
    }
  }

  /** Exposed for the frame loop / benches. */
  _lastPhysicsMs = 0;
  _lastRebuilds = 0;

  private fixedUpdate(dt: number): void {
    this.lastContacts = stepMiner(this.miner, this.world, dt);
    if (this.phase === "playing") this.poseAssist.apply(this.miner, dt);
    if (this.debugCollision) {
      const cache = contourCacheFor(this.world);
      this.lastContour = cache.segments.slice(0, cache.used);
    } else if (this.lastContour.length) {
      this.lastContour = [];
    }
    this.world.syncWindow(this.miner.y);
    this.world.pumpPrefetch();

    this.stepDynamicBodies(dt);

    this.syncSwipeWorldFromCamera();
    const surface = surfaceWorldY(this.miner.x, this.seed);
    this.depthMeters = Math.max(0, (this.miner.y - surface) / 12);
    this.biome = biomeAtDepthMeters(this.depthMeters, this.seed);
    this.applyDig(dt);
    const theme = themeStateAt(this.depthMeters, this.seed);
    attractExposedOre(this.world, this.miner.x, this.miner.y, theme.params.magnet, this.magnetClock, dt);
    this.collectOres();
    this.resolveExplosions();
    if (this.slumpCool > 0) this.slumpCool = Math.max(0, this.slumpCool - dt);

    this.resonance.tick(dt);
    this.energy.costScale = this.resonance.digCostScale;
    this.energy.tickDepleted(dt);
    if (this.energy.isGameOver(ENERGY_GRACE)) {
      this.finishRun("ENERGY_DEPLETED");
    }
  }

  private stepDynamicBodies(dt: number): void {
    const miner = this.miner;
    for (const c of this.charges) {
      stepCharge(c, this.world, dt);
      if (c.alive) resolveCircleCircle(miner, c.body);
    }
    let smash = 0;
    for (const r of this.rocks) {
      smash += stepLooseRock(r, this.world, dt);
      resolveCircleCircle(miner, r.body, 0.08, 0.4);
    }
    if (smash > this.biggestCollapse) this.biggestCollapse = smash;
    for (const s of this.shards) {
      stepBrittleShard(s, this.world, dt);
      resolveCircleCircle(miner, s.body, 0.06, 0.2);
    }
    for (let i = 0; i < this.shards.length; i++) {
      for (let j = i + 1; j < this.shards.length; j++) {
        resolveCircleCircle(this.shards[i]!.body, this.shards[j]!.body, 0.05, 0.2);
      }
      for (const r of this.rocks) resolveCircleCircle(this.shards[i]!.body, r.body, 0.05, 0.25);
    }
    for (let i = 0; i < this.rocks.length; i++) {
      for (let j = i + 1; j < this.rocks.length; j++) {
        resolveCircleCircle(this.rocks[i]!.body, this.rocks[j]!.body, 0.08, 0.35);
      }
      for (const c of this.charges) {
        if (c.alive) resolveCircleCircle(this.rocks[i]!.body, c.body);
      }
    }
    this.charges = pruneCharges(this.charges);
    this.rocks = pruneRocks(this.rocks, miner.y);
    this.shards = pruneShards(this.shards, miner.y);
  }

  private resolveExplosions(): void {
    const bodies = [this.miner, ...this.charges.filter((c) => c.alive).map((c) => c.body), ...this.rocks.map((r) => r.body)];
    const blasts = detonateDue(this.world, this.charges, bodies);
    const preset = QUALITY_PRESETS[this.quality];
    for (const blast of blasts) {
      if (blast.carved > this.biggestBlast) this.biggestBlast = blast.carved;
      this.replay.note("blast", blast.carved, blast.x, blast.y);
      this.particles.spawnDust(blast.x, blast.y, "#C45C3E", Math.min(preset.dustPerCell * 8, 24));
      this.feedback.ore();
      this.absorbOres(blast.ores);
      const loose = releaseUnsupportedLoose(this.world, cellSeedsAround(blast.x, blast.y, blast.radius), this.rocks, LOOSE_MAX_BODIES);
      this.ingestLoose(loose);
      this.requestWorldRedraw();
    }
    this.charges = pruneCharges(this.charges);
  }

  private ingestLoose(result: { rocks: LooseRock[]; droppedCells: number; overflowed: number }): void {
    if (result.droppedCells > this.biggestCollapse) this.biggestCollapse = result.droppedCells;
    if (result.rocks.length) {
      this.rocks.push(...result.rocks);
      const r = result.rocks[0]!;
      this.replay.note("collapse", result.droppedCells, r.body.x, r.body.y);
    }
  }

  private absorbOres(items: { cell: number; x: number; y: number; i: number; j: number }[]): void {
    const preset = QUALITY_PRESETS[this.quality];
    for (const item of items) {
      const same = new Set(
        items.filter((it) => it.cell === item.cell).map((it) => oreCellKey(it.i, it.j)),
      );
      const mult = this.resonance.collect(this.world, item.i, item.j, item.cell, item.x, item.y, same);
      const magnet = themeStateAt(this.depthMeters, this.seed).params.magnet;
      this.energy.collectOre(item.cell, mult, magnet > 0.25 ? MAGNET_ORE_ENERGY : 1);
      this.particles.spawnCollect(item.x, item.y, item.cell, preset.sparkCount);
      this.feedback.ore();
      if (this.resonance.layer > 1) this.replay.note("resonance", this.resonance.layer, item.x, item.y);
      else this.replay.note("collect", 1, item.x, item.y);
    }
  }

  private applyDig(dt: number): void {
    this.digActive = false;
    this.digBlocked = false;
    const lanes = this.pointers.heldDigLanes();
    const holding = lanes.size > 0 || this.pointerDown;
    this.digBudget += DIG_CELLS_PER_SECOND * dt;
    const cap = holding ? DIG_BUDGET_ACTIVE_CAP : DIG_BUDGET_IDLE_CAP;
    if (this.digBudget > cap) this.digBudget = cap;
    if (this.phase !== "playing") {
      this.hasLastDig = false;
      return;
    }

    const swipeTargets: { x: number; y: number }[] = [];
    if (this.pointerDown) {
      if (this.hasLastDig) {
        const dx = this.pointerWorldX - this.lastDigX;
        const dy = this.pointerWorldY - this.lastDigY;
        const dist = Math.hypot(dx, dy);
        const n = Math.max(1, Math.ceil(dist / 6));
        for (let i = 1; i <= n; i++) {
          swipeTargets.push({
            x: this.lastDigX + (dx * i) / n,
            y: this.lastDigY + (dy * i) / n,
          });
        }
      } else {
        swipeTargets.push({ x: this.pointerWorldX, y: this.pointerWorldY });
      }
    }

    if (lanes.size === 0 && swipeTargets.length === 0) {
      this.hasLastDig = false;
      this.hasReticle = false;
      return;
    }

    let anyOut = false;
    let anyEmpty = false;
    let anyErase = false;
    let remaining = this.digBudget;
    const preset = QUALITY_PRESETS[this.quality];
    const erasedCells: { i: number; j: number; cell: number; x: number; y: number }[] = [];

    for (const lane of lanes) {
      if (remaining < 1) break;
      const res = digFromBody(this.world, this.miner, this.energy, lane, {
        maxCells: Math.floor(remaining),
      });
      if (res.rejectedOutOfSector) anyOut = true;
      if (res.rejectedNoEnergy) anyEmpty = true;
      remaining -= res.erased.length;
      erasedCells.push(...res.erased);
    }

    for (const t of swipeTargets) {
      if (remaining < 1) break;
      const res = digAt(this.world, this.miner, this.energy, t.x, t.y, {
        maxCells: Math.floor(remaining),
      });
      if (res.rejectedOutOfSector) anyOut = true;
      if (res.rejectedNoEnergy) anyEmpty = true;
      remaining -= res.erased.length;
      erasedCells.push(...res.erased);
    }

    if (erasedCells.length > 0) {
      const debris = collectIsolatedDebris(this.world, erasedCells);
      erasedCells.push(...debris);
      const shattered = shatterBrittle(this.world, this.energy, erasedCells);
      erasedCells.push(...shattered);
      const bits = spawnBrittleDebris(erasedCells, this.shards);
      this.shards.push(...bits.shards);
      if (this.slumpCool <= 0) {
        const slump = slumpSand(this.world, this.miner.x, this.miner.y, erasedCells);
        if (slump.filled > 0) this.slumpCool = SAND_SLUMP_COOLDOWN;
      }
    }

    for (const c of erasedCells) {
      anyErase = true;
      const paint = materialPaint(c.cell);
      this.particles.spawnDust(c.x, c.y, paint.fill, preset.dustPerCell);
      this.resonance.noteDig(c.cell);
      if (isExplosiveOre(c.cell)) {
        this.charges.push(spawnCharge(c.x, c.y));
      }
      nudgeCharges(this.charges, c.x, c.y);
    }
    if (erasedCells.length > 0) {
      this.ingestLoose(releaseUnsupportedLoose(this.world, erasedCells, this.rocks, LOOSE_MAX_BODIES));
    }

    this.digBudget = Math.max(0, remaining);
    if (this.digBudget > cap) this.digBudget = cap;

    this.digActive = anyErase;
    this.digBlocked = (anyOut || anyEmpty) && !anyErase;
    if (this.digBlocked) {
      this.invalidHint = 0.45;
      if (this.time - this.lastInvalidBeep > 0.3) {
        this.feedback.invalid();
        this.lastInvalidBeep = this.time;
      }
    }
    if (anyErase) {
      this.feedback.dig();
      if (this.hintTime > 0) this.hintTime = Math.min(this.hintTime, 0.8);
    }

    if (this.pointerDown) {
      this.lastDigX = this.pointerWorldX;
      this.lastDigY = this.pointerWorldY;
      this.hasLastDig = true;
    } else {
      this.hasLastDig = false;
    }
  }

  private updateReticle(): void {
    const lanes = this.pointers.heldDigLanes();
    if (lanes.size > 0) {
      let x = 0;
      let y = 0;
      let n = 0;
      for (const lane of lanes) {
        const t = laneAimPoint(this.world, this.miner, lane);
        x += t.x;
        y += t.y;
        n++;
      }
      this.reticleX = x / n;
      this.reticleY = y / n;
      this.hasReticle = true;
      return;
    }
    if (this.pointerDown) {
      this.reticleX = this.pointerWorldX;
      this.reticleY = this.pointerWorldY;
      this.hasReticle = true;
      return;
    }
    this.hasReticle = false;
  }

  private collectOres(): void {
    const got = this.world.collectOresAt(
      this.miner.x,
      this.miner.y,
      this.miner.radius + 2,
    );
    this.absorbOres(got);
  }

  abandonRun(): void {
    if (this.phase === "playing" || this.phase === "paused") {
      this.finishRun("ABANDONED");
    }
  }

  private tickSoftlock(dt: number): void {
    const action = this.softlock.update(
      {
        body: this.miner,
        world: this.world,
        energy: this.energy,
        attempting: this.heldLeft || this.heldForward || this.heldRight || this.pointerDown,
        dug: this.digActive,
        score: this.energy.score,
        assisting: this.poseAssist.engaged,
        recovering: this.poseAssist.recovering,
      },
      dt,
      true,
    );
    if (action === "trapped") {
      this.finishRun("TRAPPED");
      return;
    }
    if (this.softlock.trapArmed || this.softlock.promptVisible) this.requestUiRedraw();
  }

  private finishRun(reason: EndReason): void {
    if (this.phase === "gameover") return;
    this.endReason = reason;
    this.phase = "gameover";
    this.softlock.reset();
    this.resetInput();
    this.replay.finalize();
    this.captureRunStats(reason);
    this.requestWorldRedraw();
    if (this.dailyRun) {
      this.dailyBoard = recordDailyScore(this.platform, {
        date: this.dailyDate,
        score: this.energy.score,
        depth: this.depthMeters,
        at: Date.now(),
      });
    }
    const rec: HighScore = {
      score: this.energy.score,
      depth: this.depthMeters,
      at: Date.now(),
    };
    if (
      !this.highScore ||
      rec.score > this.highScore.score ||
      (rec.score === this.highScore.score && rec.depth > this.highScore.depth)
    ) {
      if (rec.score > 0) {
        this.highScore = rec;
        this.newBest = true;
        this.saveHighScore();
      }
    }
  }

  private resetRunStats(): void {
    this.runStats = emptyRunStats();
    // lastRunStats keeps the previous settlement for the profiler / console.
  }

  private captureRunStats(reason: EndReason): void {
    this.runStats = {
      energyGained: this.energy.gained,
      energySpent: this.energy.spent,
      energyCapped: this.energy.capped,
      duration: this.time,
      endReason: reason,
    };
    this.lastRunStats = { ...this.runStats };
    if (this.showPerf) {
      console.info(`[GRAVIMINER run] ${formatRunStats(this.runStats)}`);
    }
  }

  /** Live energy-economy snapshot for the current or just-settled run. */
  debugRunStats(): RunDebugStats {
    if (this.lastRunStats && this.phase === "gameover") return this.lastRunStats;
    return {
      energyGained: this.energy.gained,
      energySpent: this.energy.spent,
      energyCapped: this.energy.capped,
      duration: this.time,
      endReason: this.endReason,
    };
  }

  private snapCamera(): void {
    this.cameraX = this.miner.x - this.viewWidth * 0.5;
    this.cameraY = this.miner.y - this.viewHeight * 0.38;
  }

  private updateCamera(dt: number): void {
    const tx = this.miner.x - this.viewWidth * 0.5;
    const ty = this.miner.y - this.viewHeight * 0.38;
    const k = 1 - Math.exp(-CAMERA_FOLLOW * dt);
    this.cameraX += (tx - this.cameraX) * k;
    this.cameraY += (ty - this.cameraY) * k;
  }

  /** @deprecated Prefer handlePointer; kept so older call sites still compile. */
  setPointerWorld(wx: number, wy: number, down: boolean): void {
    this.pointerWorldX = wx;
    this.pointerWorldY = wy;
    if (down && !this.pointerDown) this.hasLastDig = false;
    this.pointerDown = down;
    if (!down) this.hasLastDig = false;
    if (down) {
      this.pointerViewX = wx - this.cameraX;
      this.pointerViewY = wy - this.cameraY;
    }
  }

  setPointerView(vx: number, vy: number): void {
    this.pointerViewX = vx;
    this.pointerViewY = vy;
  }

  private loadPrefs(): void {
    this.quality = parseQuality(this.platform.getStorage(QUALITY_KEY));
    this.showPerf = this.platform.getStorage(PERF_HUD_KEY) === "1";
    const sfx = this.platform.getStorage(SFX_KEY);
    this.sfxOn = sfx !== "0";
    const hap = this.platform.getStorage(HAPTICS_KEY);
    this.hapticsOn = hap !== "0";
    this.debugCollision = this.platform.getStorage(DEBUG_COLLISION_KEY) === "1";
    this.feedback.sfx = this.sfxOn;
    this.feedback.haptics = this.hapticsOn;
  }

  private loadHighScore(): void {
    const raw = this.platform.getStorage(HIGH_SCORE_KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as HighScore;
      if (typeof parsed.score === "number") this.highScore = parsed;
    } catch {
      // ignore corrupt storage
    }
  }

  private saveHighScore(): void {
    if (!this.highScore) return;
    this.platform.setStorage(HIGH_SCORE_KEY, JSON.stringify(this.highScore));
  }
}

function cellSeedsAround(x: number, y: number, radius: number): { i: number; j: number }[] {
  const i0 = Math.floor((x - radius) / CELL);
  const j0 = Math.floor((y - radius) / CELL);
  const i1 = Math.floor((x + radius) / CELL);
  const j1 = Math.floor((y + radius) / CELL);
  const seeds: { i: number; j: number }[] = [];
  const step = 2;
  for (let j = j0; j <= j1; j += step) {
    for (let i = i0; i <= i1; i += step) seeds.push({ i, j });
  }
  return seeds;
}

export function defaultDigButtons(viewHeight = VIEW_HEIGHT): UiButton[] {
  return layoutDigButtons(viewHeight, { top: 0, right: 0, bottom: 0, left: 0 });
}
