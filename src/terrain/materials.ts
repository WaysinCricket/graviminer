export const enum Cell {
  Empty = 0,
  Soil = 1,
  Clay = 2,
  Rock = 3,
  HardRock = 4,
  Bedrock = 5,
  OreCopper = 10,
  OreSilver = 11,
  OreGold = 12,
  OreCrystal = 13,
}

export function isSolid(cell: number): boolean {
  return cell !== Cell.Empty;
}

export function isOre(cell: number): boolean {
  return cell >= Cell.OreCopper && cell <= Cell.OreCrystal;
}

export function isDiggable(cell: number): boolean {
  return cell !== Cell.Empty && cell !== Cell.Bedrock && !isOre(cell);
}

/** Energy spent to erase one cell. Ore is collected by body contact, not digging. */
export function digCost(cell: number): number {
  switch (cell) {
    case Cell.Soil:
      return 0.32;
    case Cell.Clay:
      return 0.65;
    case Cell.Rock:
      return 1.25;
    case Cell.HardRock:
      return 2.2;
    default:
      return 0;
  }
}

export function oreEnergy(cell: number): number {
  switch (cell) {
    case Cell.OreCopper:
      return 10;
    case Cell.OreSilver:
      return 16;
    case Cell.OreGold:
      return 24;
    case Cell.OreCrystal:
      return 36;
    default:
      return 0;
  }
}

export function oreScore(cell: number): number {
  switch (cell) {
    case Cell.OreCopper:
      return 15;
    case Cell.OreSilver:
      return 40;
    case Cell.OreGold:
      return 90;
    case Cell.OreCrystal:
      return 200;
    default:
      return 0;
  }
}

export function hardness(cell: number): number {
  switch (cell) {
    case Cell.Soil:
      return 1;
    case Cell.Clay:
      return 2;
    case Cell.Rock:
      return 3;
    case Cell.HardRock:
      return 4;
    case Cell.Bedrock:
      return 99;
    default:
      return isOre(cell) ? 2 : 0;
  }
}

export interface MaterialPaint {
  fill: string;
  speckle: string;
  edge: string;
  glow?: string;
}

export function materialPaint(cell: number): MaterialPaint {
  switch (cell) {
    case Cell.Soil:
      return { fill: "#7a4a28", speckle: "#5c3418", edge: "#3d2110" };
    case Cell.Clay:
      return { fill: "#8a4638", speckle: "#6a2e26", edge: "#3a1814" };
    case Cell.Rock:
      return { fill: "#5c585f", speckle: "#3f3c44", edge: "#1e1c22" };
    case Cell.HardRock:
      return { fill: "#3a3d4a", speckle: "#262834", edge: "#101018" };
    case Cell.Bedrock:
      return { fill: "#1a1618", speckle: "#0d0b0c", edge: "#050405" };
    case Cell.OreCopper:
      return { fill: "#c56a2d", speckle: "#f0a24a", edge: "#7a3a12", glow: "#ffb060" };
    case Cell.OreSilver:
      return { fill: "#9eb6c8", speckle: "#e8f4ff", edge: "#4a6578", glow: "#c8e8ff" };
    case Cell.OreGold:
      return { fill: "#e0b025", speckle: "#ffe789", edge: "#7a5a08", glow: "#ffd45a" };
    case Cell.OreCrystal:
      return { fill: "#b44ad8", speckle: "#f0a0ff", edge: "#5a1878", glow: "#e090ff" };
    default:
      return { fill: "#000000", speckle: "#000000", edge: "#000000" };
  }
}
