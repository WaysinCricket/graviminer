export type PointerRole =
  | "swipe"
  | "dig-left"
  | "dig-forward"
  | "dig-right"
  | "ui"
  | "none";

export interface PointerState {
  id: number;
  role: PointerRole;
  viewX: number;
  viewY: number;
  /** Interactive button id captured on down; required to match on up for a click. */
  buttonId?: string;
}

/**
 * Owns each pointer id until up / cancel / lost capture so multi-touch
 * (swipe + a hold button, or two UI fingers) does not steal the wrong action.
 */
export class PointerRouter {
  private readonly pointers = new Map<number, PointerState>();

  get size(): number {
    return this.pointers.size;
  }

  get(id: number): PointerState | undefined {
    return this.pointers.get(id);
  }

  all(): PointerState[] {
    return [...this.pointers.values()];
  }

  down(
    id: number,
    viewX: number,
    viewY: number,
    role: PointerRole,
    buttonId?: string,
  ): PointerState {
    const p: PointerState = { id, role, viewX, viewY, buttonId };
    this.pointers.set(id, p);
    return p;
  }

  move(id: number, viewX: number, viewY: number): PointerState | undefined {
    const p = this.pointers.get(id);
    if (!p) return undefined;
    p.viewX = viewX;
    p.viewY = viewY;
    return p;
  }

  end(id: number): PointerState | undefined {
    const p = this.pointers.get(id);
    this.pointers.delete(id);
    return p;
  }

  hasRole(role: PointerRole): boolean {
    for (const p of this.pointers.values()) {
      if (p.role === role) return true;
    }
    return false;
  }

  firstOf(role: PointerRole): PointerState | undefined {
    for (const p of this.pointers.values()) {
      if (p.role === role) return p;
    }
    return undefined;
  }

  heldDigLanes(): Set<-1 | 0 | 1> {
    const lanes = new Set<-1 | 0 | 1>();
    for (const p of this.pointers.values()) {
      if (p.role === "dig-left") lanes.add(-1);
      else if (p.role === "dig-forward") lanes.add(0);
      else if (p.role === "dig-right") lanes.add(1);
    }
    return lanes;
  }

  clear(): void {
    this.pointers.clear();
  }
}
