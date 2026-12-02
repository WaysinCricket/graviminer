export type QualityId = "low" | "med" | "high";

export interface QualityPreset {
  id: QualityId;
  /** Button label (Chinese, as specified). */
  label: string;
  /** Pixels per physics cell on cached terrain (visual resolution only). */
  pixelsPerCell: number;
  /** Soft cap on world-pass device pixel ratio. UI may still use a sharper cap. */
  dprCap: number;
  particles: number;
  orePulse: boolean;
  dustPerCell: number;
  sparkCount: number;
}

export const QUALITY_PRESETS: Record<QualityId, QualityPreset> = {
  low: {
    id: "low",
    label: "省电",
    pixelsPerCell: 4,
    dprCap: 1.25,
    particles: 32,
    orePulse: false,
    dustPerCell: 1,
    sparkCount: 4,
  },
  med: {
    id: "med",
    label: "均衡",
    pixelsPerCell: 8,
    dprCap: 1.75,
    particles: 64,
    orePulse: true,
    dustPerCell: 1,
    sparkCount: 6,
  },
  high: {
    id: "high",
    label: "高清",
    pixelsPerCell: 12,
    dprCap: 2.5,
    particles: 90,
    orePulse: true,
    dustPerCell: 2,
    sparkCount: 8,
  },
};

export function parseQuality(raw: string | null | undefined): QualityId {
  if (raw === "low" || raw === "high" || raw === "med") return raw;
  return "med";
}
