import { describe, expect, it } from "vitest";
import { EnergySystem } from "../src/mining/EnergySystem";
import { ENERGY_GRACE, ENERGY_MAX } from "../src/game/constants";
import { Cell, digCost, oreEnergy, oreScore } from "../src/terrain/materials";

describe("EnergySystem", () => {
  it("defaults to a full ENERGY_MAX tank", () => {
    const e = new EnergySystem();
    expect(e.max).toBe(ENERGY_MAX);
    expect(e.energy).toBe(ENERGY_MAX);
    expect(ENERGY_MAX).toBe(200);
    expect(ENERGY_GRACE).toBe(4);
  });

  it("uses the v0.5 dig costs", () => {
    expect(digCost(Cell.Soil)).toBeCloseTo(0.24, 8);
    expect(digCost(Cell.Clay)).toBeCloseTo(0.45, 8);
    expect(digCost(Cell.Rock)).toBeCloseTo(0.80, 8);
    expect(digCost(Cell.HardRock)).toBeCloseTo(1.30, 8);
  });

  it("starts at max energy with zero score", () => {
    const e = new EnergySystem(100);
    expect(e.energy).toBe(100);
    expect(e.max).toBe(100);
    expect(e.score).toBe(0);
    expect(e.isDepleted()).toBe(false);
    expect(e.isGameOver(2)).toBe(false);
  });

  it("never goes negative and reports a partial spend", () => {
    const e = new EnergySystem(100, 1);
    const r = e.spend(3);
    expect(r.spent).toBe(1);
    expect(r.paid).toBe(false);
    expect(e.energy).toBe(0);
    expect(e.isDepleted()).toBe(true);
  });

  it("full spend is paid exactly", () => {
    const e = new EnergySystem(100);
    const r = e.spend(12.5);
    expect(r.paid).toBe(true);
    expect(r.spent).toBe(12.5);
    expect(e.energy).toBeCloseTo(87.5, 8);
  });

  it("zero or negative cost is a no-op", () => {
    const e = new EnergySystem(50, 10);
    expect(e.spend(0)).toEqual({ spent: 0, paid: true });
    expect(e.spend(-4)).toEqual({ spent: 0, paid: true });
    expect(e.energy).toBe(10);
  });

  it("charges more energy for harder cells", () => {
    expect(digCost(Cell.HardRock)).toBeGreaterThan(digCost(Cell.Rock));
    expect(digCost(Cell.Rock)).toBeGreaterThan(digCost(Cell.Clay));
    expect(digCost(Cell.Clay)).toBeGreaterThan(digCost(Cell.Soil));
    expect(digCost(Cell.Bedrock)).toBe(0);
    expect(digCost(Cell.OreGold)).toBe(0);

    const e = new EnergySystem(100);
    expect(e.tryDigCell(Cell.Soil)).toBe(true);
    const afterSoil = e.energy;
    e.tryDigCell(Cell.HardRock);
    expect(100 - afterSoil).toBeCloseTo(digCost(Cell.Soil), 8);
    expect(afterSoil - e.energy).toBeCloseTo(digCost(Cell.HardRock), 8);
  });

  it("refuses a dig when energy is gone", () => {
    const e = new EnergySystem(100, 0);
    expect(e.tryDigCell(Cell.Soil)).toBe(false);
    expect(e.energy).toBe(0);
  });

  it("collecting ore restores energy (capped) and adds score", () => {
    const e = new EnergySystem(100, 20);
    const r = e.collectOre(Cell.OreGold);
    expect(r.energy).toBe(oreEnergy(Cell.OreGold));
    expect(r.score).toBe(oreScore(Cell.OreGold));
    expect(e.energy).toBe(20 + oreEnergy(Cell.OreGold));
    expect(e.score).toBe(oreScore(Cell.OreGold));

    e.energy = 95;
    e.collectOre(Cell.OreCrystal);
    expect(e.energy).toBe(100);
    expect(e.score).toBe(oreScore(Cell.OreGold) + oreScore(Cell.OreCrystal));
  });

  it("better ore is worth more energy and score", () => {
    expect(oreEnergy(Cell.OreCrystal)).toBeGreaterThan(oreEnergy(Cell.OreGold));
    expect(oreEnergy(Cell.OreGold)).toBeGreaterThan(oreEnergy(Cell.OreSilver));
    expect(oreEnergy(Cell.OreSilver)).toBeGreaterThan(oreEnergy(Cell.OreCopper));
    expect(oreScore(Cell.OreCrystal)).toBeGreaterThan(oreScore(Cell.OreGold));
  });

  it("ends the game only after a grace period at zero energy", () => {
    const e = new EnergySystem(100, 0);
    e.tickDepleted(1);
    expect(e.isGameOver(2)).toBe(false);
    e.tickDepleted(1.2);
    expect(e.isGameOver(2)).toBe(true);
  });

  it("uses a 4 second default grace window", () => {
    const e = new EnergySystem(ENERGY_MAX, 0);
    e.tickDepleted(3.9);
    expect(e.isGameOver()).toBe(false);
    e.tickDepleted(0.2);
    expect(e.isGameOver()).toBe(true);
  });

  it("touching ore during the grace window cancels game over", () => {
    const e = new EnergySystem(100, 0);
    e.tickDepleted(1.8);
    expect(e.depletedTime).toBeCloseTo(1.8, 8);
    e.collectOre(Cell.OreCopper);
    expect(e.depletedTime).toBe(0);
    expect(e.isDepleted()).toBe(false);
    expect(e.isGameOver(2)).toBe(false);
  });

  it("reset restores energy and clears score", () => {
    const e = new EnergySystem(80);
    e.spend(40);
    e.collectOre(Cell.OreCopper);
    e.tickDepleted(1);
    e.reset();
    expect(e.energy).toBe(80);
    expect(e.score).toBe(0);
    expect(e.depletedTime).toBe(0);
  });
});
