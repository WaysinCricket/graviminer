import { describe, expect, it } from "vitest";
import { CELL, EVICTED_SET_CAP, FIXED_DT, CHUNK_CELLS, CHUNK_SIZE, WORLD_CELLS_X } from "../src/game/constants";
import { MinerBody } from "../src/physics/MinerBody";
import { collideMiner, contourCacheFor, stepMiner } from "../src/physics/collide";
import { makeTestPlatform } from "../src/platform/testPlatform";
import { bindRenderPlatform, setPixelsPerCell } from "../src/render/context";
import {
  getChunkCanvas,
  resetTextureCacheStats,
  textureCanvasAllocations,
} from "../src/render/textures";
import { Cell } from "../src/terrain/materials";
import { TerrainWorld, fillRect } from "../src/terrain/TerrainWorld";

function floorWorld(floorJ = 50): TerrainWorld {
  const world = new TerrainWorld(1);
  fillRect(world, 0, 0, WORLD_CELLS_X - 1, floorJ + 40, Cell.Empty);
  fillRect(world, 0, floorJ, WORLD_CELLS_X - 1, floorJ + 40, Cell.Rock);
  return world;
}

describe("collision contour cache", () => {
  it("reuses a versioned contour while the miner rests on unchanged terrain", () => {
    const world = floorWorld(50);
    const floorY = 50 * CELL;
    const body = new MinerBody(80 * CELL, floorY - 16);
    for (let i = 0; i < 180; i++) stepMiner(body, world, FIXED_DT);
    const cache = contourCacheFor(world);
    cache.resetCounters();
    for (let i = 0; i < 60; i++) stepMiner(body, world, FIXED_DT);
    // 60 steps × 5 iterations would be 300 rebuilds without a cache.
    expect(cache.rebuilds).toBeLessThan(20);
  });

  it("invalidates the cache when a cell in the query window is dug", () => {
    const world = floorWorld(50);
    const floorY = 50 * CELL;
    const body = new MinerBody(80 * CELL, floorY - 16);
    for (let i = 0; i < 120; i++) stepMiner(body, world, FIXED_DT);
    const cache = contourCacheFor(world);
    cache.resetCounters();
    stepMiner(body, world, FIXED_DT);
    const before = cache.rebuilds;
    const j = Math.floor((body.y + body.radius + 2) / CELL);
    const i = Math.floor(body.x / CELL);
    world.setCell(i, j, Cell.Empty);
    stepMiner(body, world, FIXED_DT);
    expect(cache.rebuilds).toBeGreaterThan(before);
  });

  it("invalidates across a chunk boundary when the neighboring chunk changes", () => {
    const world = new TerrainWorld(1);
    fillRect(world, 0, 0, WORLD_CELLS_X - 1, 80, Cell.Rock);
    // Floor exactly on the cy 0 / cy 1 border so the miner query covers both chunks.
    const edge = CHUNK_CELLS;
    fillRect(world, 20, 0, 50, edge - 1, Cell.Empty);
    const body = new MinerBody(30 * CELL, edge * CELL - 16);
    body.vy = 0;
    for (let i = 0; i < 120; i++) stepMiner(body, world, FIXED_DT);
    const cache = contourCacheFor(world);
    cache.resetCounters();
    collideMiner(body, world, FIXED_DT);
    const before = cache.rebuilds;

    const di = Math.floor(body.x / CELL);
    const minerCy = Math.floor(Math.floor(body.y / CELL) / CHUNK_CELLS);
    const neighborJ = minerCy === 0 ? edge : edge - 1;
    world.setCell(di, neighborJ, Cell.Empty);
    collideMiner(body, world, FIXED_DT);
    expect(cache.rebuilds).toBeGreaterThan(before);
  });
});

describe("evicted-set bound", () => {
  it("does not grow without limit as the miner travels a long way down", () => {
    const world = new TerrainWorld(0x51a77e11);
    for (let y = 200; y <= 200 + CHUNK_SIZE * 80; y += CHUNK_SIZE) {
      world.syncWindow(y);
    }
    expect(world.evictedCount()).toBeLessThanOrEqual(EVICTED_SET_CAP);
    expect(world.loadedCount()).toBeGreaterThan(0);
  });

  it("still reports a recently evicted chunk", () => {
    const world = new TerrainWorld(0x51a77e11);
    world.syncWindow(200);
    const firstCy = Math.floor(200 / CHUNK_SIZE);
    world.syncWindow(200 + CHUNK_SIZE * 20);
    expect(world.wasEvicted(0, firstCy)).toBe(true);
  });
});


function fakeCtx() {
  return {
    fillStyle: "",
    strokeStyle: "",
    globalAlpha: 1,
    lineWidth: 1,
    imageSmoothingEnabled: false,
    fillRect() {},
    clearRect() {},
    drawImage() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    fill() {},
    closePath() {},
    arc() {},
    arcTo() {},
    ellipse() {},
    translate() {},
    save() {},
    restore() {},
    clip() {},
    rect() {},
    setTransform() {},
  };
}

describe("terrain cache local updates", () => {
  it("reuses the chunk canvas on a dirty update instead of allocating a new one", () => {
    const world = floorWorld(50);
    const chunk = world.getChunk(0, 1);
    bindRenderPlatform(
      makeTestPlatform({
        createOffscreen(width, height) {
          const canvas = { width, height } as OffscreenCanvas;
          return { canvas, ctx: fakeCtx() as unknown as OffscreenCanvasRenderingContext2D };
        },
      }),
    );
    setPixelsPerCell(8);
    resetTextureCacheStats();
    const first = getChunkCanvas(world, chunk);
    expect(first).not.toBeNull();
    const afterWarm = textureCanvasAllocations();
    expect(afterWarm).toBeGreaterThan(0);

    world.setCell(2, 52, Cell.Empty);
    expect(chunk.dirty).toBe(true);
    const second = getChunkCanvas(world, chunk);
    expect(second).toBe(first);
    expect(textureCanvasAllocations()).toBe(afterWarm);
    expect(chunk.dirty).toBe(false);
  });

  it("does not generate new chunks while painting a cache", () => {
    const world = new TerrainWorld(7);
    world.syncWindow(200);
    const loaded = world.loadedCount();
    bindRenderPlatform(
      makeTestPlatform({
        createOffscreen(width, height) {
          const canvas = { width, height } as OffscreenCanvas;
          return { canvas, ctx: fakeCtx() as unknown as OffscreenCanvasRenderingContext2D };
        },
      }),
    );
    setPixelsPerCell(8);
    for (const chunk of world.chunks.values()) {
      getChunkCanvas(world, chunk);
    }
    expect(world.loadedCount()).toBe(loaded);
  });

  it("marks the neighboring chunk dirty when a border cell changes", () => {
    const world = new TerrainWorld(1);
    fillRect(world, 0, 0, WORLD_CELLS_X - 1, 80, Cell.Rock);
    const left = world.getChunk(0, 0);
    const right = world.getChunk(1, 0);
    left.dirty = false;
    right.dirty = false;
    left.dirtyAll = false;
    right.dirtyAll = false;
    // Last cell of chunk 0, first row — shared vertical border with chunk 1.
    world.setCell(CHUNK_CELLS - 1, 4, Cell.Empty);
    expect(left.dirty).toBe(true);
    expect(right.dirty).toBe(true);
    expect(right.revision).toBeGreaterThan(1);
  });
});
