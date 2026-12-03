export const enum Cell {
  Empty = 0,
  Soil = 1,
  Clay = 2,
  Rock = 3,
  HardRock = 4,
  Bedrock = 5,
  Ice = 6,
  Mud = 7,
  LooseRock = 8,
  LooseHardRock = 9,
  OreCopper = 10,
  OreSilver = 11,
  OreGold = 12,
  OreCrystal = 13,
  OreExplosive = 14,
  Brittle = 15,
  Bounce = 16,
  Sand = 17,
  HotRock = 18,
}

export function isSolid(cell: number): boolean {
  return cell !== Cell.Empty;
}

/** Collectible gems only. Explosive ore is dug, not picked up by contact. */
export function isOre(cell: number): boolean {
  return cell >= Cell.OreCopper && cell <= Cell.OreCrystal;
}

export function isExplosiveOre(cell: number): boolean {
  return cell === Cell.OreExplosive;
}

export function isIce(cell: number): boolean {
  return cell === Cell.Ice;
}

export function isMud(cell: number): boolean {
  return cell === Cell.Mud;
}

export function isLoose(cell: number): boolean {
  return cell === Cell.LooseRock || cell === Cell.LooseHardRock;
}

export function isBrittle(cell: number): boolean {
  return cell === Cell.Brittle;
}

export function isBounce(cell: number): boolean {
  return cell === Cell.Bounce;
}

export function isSand(cell: number): boolean {
  return cell === Cell.Sand;
}

export function isHotRock(cell: number): boolean {
  return cell === Cell.HotRock;
}

export function isDiggable(cell: number): boolean {
  return cell !== Cell.Empty && cell !== Cell.Bedrock && !isOre(cell);
}

/** Energy spent to erase one cell. Ore is collected by body contact, not digging. */
export function digCost(cell: number): number {
  switch (cell) {
    case Cell.Soil:
      return 0.24;
    case Cell.Clay:
      return 0.45;
    case Cell.Rock:
      return 0.80;
    case Cell.HardRock:
      return 1.30;
    case Cell.Ice:
      return 0.35;
    case Cell.Mud:
      return 0.12;
    case Cell.LooseRock:
      return 0.80;
    case Cell.LooseHardRock:
      return 1.30;
    case Cell.OreExplosive:
      return 0.3;
    case Cell.Brittle:
      return 0.22;
    case Cell.Bounce:
      return 0.50;
    case Cell.Sand:
      return 0.16;
    case Cell.HotRock:
      return 1.55;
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
    case Cell.Ice:
      return 2;
    case Cell.Mud:
      return 1;
    case Cell.LooseRock:
      return 3;
    case Cell.LooseHardRock:
      return 4;
    case Cell.Brittle:
      return 1;
    case Cell.Bounce:
      return 2;
    case Cell.Sand:
      return 1;
    case Cell.HotRock:
      return 4;
    default:
      return isOre(cell) || isExplosiveOre(cell) ? 2 : 0;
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
    case Cell.Ice:
      return { fill: "#D5E4F0", speckle: "#F2F7FB", edge: "#B7C9D8" };
    case Cell.Mud:
      return { fill: "#8A6A4E", speckle: "#A48468", edge: "#6E5340" };
    case Cell.LooseRock:
      return { fill: "#7A8088", speckle: "#939AA4", edge: "#5E646C" };
    case Cell.LooseHardRock:
      return { fill: "#585F6C", speckle: "#727A88", edge: "#444A56" };
    case Cell.OreCopper:
      return { fill: "#E08A4A", speckle: "#F0B078", edge: "#C46E32", glow: "#F0A060" };
    case Cell.OreSilver:
      return { fill: "#D4DEE8", speckle: "#F4F8FC", edge: "#9AB0C0", glow: "#E0ECF6" };
    case Cell.OreGold:
      return { fill: "#E8C04A", speckle: "#FFE889", edge: "#C4A030", glow: "#F0D46A" };
    case Cell.OreCrystal:
      return { fill: "#C46AD4", speckle: "#E8A8F0", edge: "#A44AB8", glow: "#E090F0" };
    case Cell.OreExplosive:
      return { fill: "#C45C3E", speckle: "#E8A878", edge: "#8E3A28", glow: "#F0A060" };
    case Cell.Brittle:
      return { fill: "#D5CDE8", speckle: "#F0E8FA", edge: "#A898C0", glow: "#E8D8F8" };
    case Cell.Bounce:
      return { fill: "#7B9B86", speckle: "#9BB8A4", edge: "#5E7A68" };
    case Cell.Sand:
      return { fill: "#D2B484", speckle: "#E8D0A0", edge: "#B89868" };
    case Cell.HotRock:
      return { fill: "#B54A32", speckle: "#E07850", edge: "#8A3224", glow: "#F07840" };
    default:
      return { fill: "#000000", speckle: "#000000", edge: "#000000" };
  }
}
