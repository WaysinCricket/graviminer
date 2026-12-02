import type { PlatformAdapter, PointerHandler } from "./types";

export const webPlatform: PlatformAdapter = {
  now: () => (typeof performance !== "undefined" ? performance.now() : Date.now()),

  requestFrame: (cb) => requestAnimationFrame(cb),
  cancelFrame: (id) => cancelAnimationFrame(id),

  getStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },

  setStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Private mode or quota — ignore; high score just will not persist.
    }
  },

  attachInput(canvas, handler: PointerHandler) {
    const toLocal = (ev: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      return {
        id: ev.pointerId,
        x: ev.clientX - rect.left,
        y: ev.clientY - rect.top,
      };
    };

    const onDown = (ev: PointerEvent) => {
      ev.preventDefault();
      try {
        canvas.setPointerCapture(ev.pointerId);
      } catch {
        // Some environments reject capture; movement still arrives on the canvas.
      }
      const p = toLocal(ev);
      handler({ ...p, kind: "down" });
    };
    const onMove = (ev: PointerEvent) => {
      ev.preventDefault();
      const p = toLocal(ev);
      handler({ ...p, kind: "move" });
    };
    const onUp = (ev: PointerEvent) => {
      ev.preventDefault();
      const p = toLocal(ev);
      handler({ ...p, kind: ev.type === "pointercancel" ? "cancel" : "up" });
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
    };
  },

  getPixelRatio() {
    return typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2.5) : 1;
  },

  getCssSize(canvas) {
    const rect = canvas.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  },
};
