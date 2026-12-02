import { Cell } from "../terrain/materials";
import { materialPaint } from "../terrain/materials";
import { surfaceWorldY } from "../terrain/generate";
import { TerrainWorld } from "../terrain/TerrainWorld";
import { MinerBody } from "../physics/MinerBody";
import { stepMiner } from "../physics/collide";
import { EnergySystem } from "../mining/EnergySystem";
import { digAt } from "../mining/DigSystem";
import { ParticleSystem } from "../render/particles";
import type { HighScore, PlatformAdapter } from "../platform/types";
import {
  CAMERA_FOLLOW,
  ENERGY_GRACE,
  FIXED_DT,
  HIGH_SCORE_KEY,
  MAX_FRAME_DT,
  SURFACE_Y,
  VIEW_HEIGHT,
  VIEW_WIDTH,
  WORLD_WIDTH,
} from "./constants";
import type { GameState, Phase } from "./GameState";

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
  newBest = false;
  seed = 1;

  pointerDown = false;
  pointerViewX = 0;
  pointerViewY = 0;
  pointerWorldX = 0;
  pointerWorldY = 0;
  lastDigX = 0;
  lastDigY = 0;
  hasLastDig = false;
  highScore: HighScore | null = null;

  private acc = 0;
  private readonly platform: PlatformAdapter;

  constructor(platform: PlatformAdapter, seed?: number) {
    this.platform = platform;
    this.energy = new EnergySystem();
    this.world = new TerrainWorld(seed ?? 1);
    this.miner = new MinerBody(WORLD_WIDTH / 2, SURFACE_Y - 80);
    this.snapCamera();
    this.loadHighScore();
    this.preparePreview(seed ?? 0x51a77e11);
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
    this.miner = new MinerBody(x, surface - 10);
    this.miner.angle = -0.25;
    this.energy.reset();
    this.particles.clear();
    this.snapCamera();
    this.phase = "title";
    this.time = 0;
    this.hintTime = 0;
    this.newBest = false;
  }

  startRun(seed?: number): void {
    this.seed =
      seed ??
      ((Math.imul((this.platform.now() ^ (Math.random() * 0x7fffffff)) | 0, 0x9e3779b1) >>>
        0) ||
        1);
    this.world = new TerrainWorld(this.seed);
    const x = WORLD_WIDTH * 0.5;
    const surface = surfaceWorldY(x, this.seed);
    this.world.syncWindow(surface + 40);
    this.world.carveCircle(x, surface - 8, 42);
    this.world.carveCircle(x, surface + 28, 50);
    this.world.carveCircle(x + 36, surface + 58, 24);
    this.world.carveCircle(x - 10, surface + 80, 18);
    this.world.plantOre(x + 56, surface + 78, Cell.OreCopper, 9);
    this.world.plantOre(x - 48, surface + 96, Cell.OreCopper, 8);
    this.miner = new MinerBody(x, surface - 36);
    this.miner.vy = 20;
    this.energy.reset();
    this.particles.clear();
    this.snapCamera();
    this.phase = "playing";
    this.time = 0;
    this.acc = 0;
    this.hintTime = 6.5;
    this.newBest = false;
    this.digActive = false;
    this.digBlocked = false;
    this.hasLastDig = false;
    this.depthMeters = 0;
  }

  pause(): void {
    if (this.phase === "playing") this.phase = "paused";
  }

  resume(): void {
    if (this.phase === "paused") {
      this.phase = "playing";
      this.acc = 0;
      this.hasLastDig = false;
    }
  }

  togglePause(): void {
    if (this.phase === "playing") this.pause();
    else if (this.phase === "paused") this.resume();
  }

  tick(frameDt: number): void {
    const dt = Math.min(Math.max(frameDt, 0), MAX_FRAME_DT);
    this.time += dt;
    if (this.phase === "title") {
      this.world.syncWindow(this.miner.y);
      return;
    }
    if (this.phase === "paused") return;

    if (this.phase === "playing") {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= FIXED_DT && steps < 10) {
        this.fixedUpdate(FIXED_DT);
        this.acc -= FIXED_DT;
        steps++;
      }
      if (this.hintTime > 0) this.hintTime -= dt;
      this.particles.update(dt);
      this.updateCamera(dt);
    } else if (this.phase === "gameover") {
      this.particles.update(dt);
      this.updateCamera(dt);
    }
  }

  private fixedUpdate(dt: number): void {
    stepMiner(this.miner, this.world, dt);
    this.world.syncWindow(this.miner.y);

    this.applyDig(dt);
    this.collectOres();

    const surface = surfaceWorldY(this.miner.x, this.seed);
    this.depthMeters = Math.max(0, (this.miner.y - surface) / 12);

    this.energy.tickDepleted(dt);
    if (this.energy.isGameOver(ENERGY_GRACE)) {
      this.finishRun();
    }
  }

  private applyDig(_dt: number): void {
    this.digActive = false;
    this.digBlocked = false;
    if (!this.pointerDown || this.phase !== "playing") {
      this.hasLastDig = false;
      return;
    }

    const targets: { x: number; y: number }[] = [];
    if (this.hasLastDig) {
      const dx = this.pointerWorldX - this.lastDigX;
      const dy = this.pointerWorldY - this.lastDigY;
      const dist = Math.hypot(dx, dy);
      const n = Math.max(1, Math.ceil(dist / 6));
      for (let i = 1; i <= n; i++) {
        targets.push({
          x: this.lastDigX + (dx * i) / n,
          y: this.lastDigY + (dy * i) / n,
        });
      }
    } else {
      targets.push({ x: this.pointerWorldX, y: this.pointerWorldY });
    }

    let anyOut = false;
    let anyEmpty = false;
    let anyErase = false;
    for (const t of targets) {
      const res = digAt(this.world, this.miner, this.energy, t.x, t.y);
      if (res.rejectedOutOfSector) anyOut = true;
      if (res.rejectedNoEnergy) anyEmpty = true;
      for (const c of res.erased) {
        anyErase = true;
        const paint = materialPaint(c.cell);
        this.particles.spawnDust(c.x, c.y, paint.fill, 1);
      }
    }
    this.digActive = anyErase;
    this.digBlocked = (anyOut || anyEmpty) && !anyErase;
    if (anyErase && this.hintTime > 0) this.hintTime = Math.min(this.hintTime, 0.8);

    this.lastDigX = this.pointerWorldX;
    this.lastDigY = this.pointerWorldY;
    this.hasLastDig = true;
  }

  private collectOres(): void {
    const got = this.world.collectOresAt(
      this.miner.x,
      this.miner.y,
      this.miner.radius + 2,
    );
    for (const cell of got) {
      this.energy.collectOre(cell);
      const paint = materialPaint(cell);
      this.particles.spawnSpark(
        this.miner.x,
        this.miner.y,
        paint.glow ?? paint.fill,
        8,
      );
    }
  }

  private finishRun(): void {
    this.phase = "gameover";
    this.pointerDown = false;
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

  private snapCamera(): void {
    this.cameraX = this.clampCamX(this.miner.x - VIEW_WIDTH * 0.5);
    this.cameraY = this.miner.y - VIEW_HEIGHT * 0.38;
  }

  private updateCamera(dt: number): void {
    const tx = this.clampCamX(this.miner.x - VIEW_WIDTH * 0.5);
    const ty = this.miner.y - VIEW_HEIGHT * 0.38;
    const k = 1 - Math.exp(-CAMERA_FOLLOW * dt);
    this.cameraX += (tx - this.cameraX) * k;
    this.cameraY += (ty - this.cameraY) * k;
  }

  private clampCamX(x: number): number {
    const max = Math.max(0, WORLD_WIDTH - VIEW_WIDTH);
    return Math.max(0, Math.min(max, x));
  }

  setPointerWorld(wx: number, wy: number, down: boolean): void {
    this.pointerWorldX = wx;
    this.pointerWorldY = wy;
    if (down && !this.pointerDown) this.hasLastDig = false;
    this.pointerDown = down;
    if (!down) this.hasLastDig = false;
  }

  setPointerView(vx: number, vy: number): void {
    this.pointerViewX = vx;
    this.pointerViewY = vy;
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
