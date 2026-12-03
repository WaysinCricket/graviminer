import { ENERGY_GRACE, ENERGY_MAX } from "../game/constants";
import { digCost, oreEnergy, oreScore } from "../terrain/materials";

export class EnergySystem {
  energy: number;
  readonly max: number;
  score = 0;
  /** Time spent at zero energy, used for the game-over grace window. */
  depletedTime = 0;
  /** Extra scale applied to dig costs (resonance). */
  costScale = 1;
  /** Actual energy spent this run (debug economy). */
  spent = 0;
  /** Actual energy added to the tank this run, after the cap (debug economy). */
  gained = 0;
  /** Ore energy discarded because the tank was already at cap (debug economy). */
  capped = 0;

  constructor(max = ENERGY_MAX, start?: number) {
    this.max = max;
    this.energy = start ?? max;
  }

  /**
   * Spend up to `cost` energy. Returns the amount spent and whether the full
   * cost was covered. Energy is never negative.
   */
  spend(cost: number): { spent: number; paid: boolean } {
    if (cost <= 0) return { spent: 0, paid: true };
    if (this.energy <= 0) return { spent: 0, paid: false };
    const spent = Math.min(cost, this.energy);
    this.energy -= spent;
    this.spent += spent;
    if (this.energy < 1e-10) this.energy = 0;
    return { spent, paid: spent + 1e-10 >= cost };
  }

  /** Pay for a diggable cell. Returns false if there is not enough energy. */
  tryDigCell(cell: number, extraScale = 1): boolean {
    const cost = digCost(cell) * this.costScale * extraScale;
    if (cost <= 0) return false;
    return this.spend(cost).paid;
  }

  collectOre(cell: number, scoreMult = 1, energyScale = 1): { energy: number; score: number } {
    const energy = oreEnergy(cell) * energyScale;
    const score = Math.round(oreScore(cell) * scoreMult);
    const room = this.max - this.energy;
    const added = Math.min(room, energy);
    this.energy += added;
    this.gained += added;
    this.capped += energy - added;
    this.score += score;
    if (this.energy > 0) this.depletedTime = 0;
    return { energy, score };
  }

  tickDepleted(dt: number): void {
    if (this.energy <= 0) this.depletedTime += dt;
    else this.depletedTime = 0;
  }

  isDepleted(): boolean {
    return this.energy <= 0;
  }

  isGameOver(grace = ENERGY_GRACE): boolean {
    return this.energy <= 0 && this.depletedTime >= grace;
  }

  reset(): void {
    this.energy = this.max;
    this.score = 0;
    this.depletedTime = 0;
    this.costScale = 1;
    this.spent = 0;
    this.gained = 0;
    this.capped = 0;
  }
}
