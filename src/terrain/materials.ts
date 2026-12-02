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
      return { fill: "#C9A887", speckle: "#D8C0A0", edge: "#B08E6E" };
    case Cell.Clay:
      return { fill: "#C08A78", speckle: "#D4A898", edge: "#A87264" };
    case Cell.Rock:
      return { fill: "#8E939C", speckle: "#A8ADB6", edge: "#747882" };
    case Cell.HardRock:
      return { fill: "#6A7384", speckle: "#8892A0", edge: "#545C6A" };
    case Cell.Bedrock:
      return { fill: "#3E3D42", speckle: "#55545A", edge: "#2A292E" };
    case Cell.OreCopper:
      return { fill: "#E08A4A", speckle: "#F0B078", edge: "#C46E32", glow: "#F0A060" };
    case Cell.OreSilver:
      return { fill: "#D4DEE8", speckle: "#F4F8FC", edge: "#9AB0C0", glow: "#E0ECF6" };
    case Cell.OreGold:
      return { fill: "#E8C04A", speckle: "#FFE889", edge: "#C4A030", glow: "#F0D46A" };
    case Cell.OreCrystal:
      return { fill: "#C46AD4", speckle: "#E8A8F0", edge: "#A44AB8", glow: "#E090F0" };
    default:
      return { fill: "#000000", speckle: "#000000", edge: "#000000" };
  }
}
