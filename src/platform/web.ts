import type { PlatformAdapter, PointerHandler, SafeArea } from "./types";

function readSafeArea(): SafeArea {
  if (typeof window === "undefined" || typeof getComputedStyle === "undefined") {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const s = getComputedStyle(document.documentElement);
  const num = (name: string) => {
    const v = s.getPropertyValue(name);
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  return {
    top: num("--gm-safe-top"),
    right: num("--gm-safe-right"),
    bottom: num("--gm-safe-bottom"),
    left: num("--gm-safe-left"),
  };
}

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
      // Private mode or quota — ignore.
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
    const onLost = (ev: PointerEvent) => {
      const p = toLocal(ev);
      handler({ ...p, kind: "lost" });
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("lostpointercapture", onLost);
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("lostpointercapture", onLost);
    };
  },

  getPixelRatio() {
    return typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2.5) : 1;
  },

  getCssSize(canvas) {
    if (typeof window !== "undefined" && window.visualViewport) {
      const vv = window.visualViewport;
      // Prefer the visible viewport so mobile browser chrome does not lie about height.
      if (vv.width > 0 && vv.height > 0) {
        return { width: vv.width, height: vv.height };
      }
    }
    const rect = canvas.getBoundingClientRect();
    return { width: rect.width, height: rect.height };
  },

  getSafeArea: readSafeArea,

  createOffscreen(width, height) {
    if (width < 1 || height < 1) return null;
    try {
      if (typeof OffscreenCanvas !== "undefined") {
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext("2d");
        if (ctx) return { canvas, ctx };
      }
    } catch {
      // Fall through to a document canvas.
    }
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    return { canvas, ctx };
  },

  onVisibility(handler) {
    if (typeof document === "undefined") return () => {};
    const onVis = () => handler(document.visibilityState !== "hidden");
    const onPageShow = () => handler(true);
    const onPageHide = () => handler(false);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("pagehide", onPageHide);
    };
  },

  onResize(handler) {
    if (typeof window === "undefined") return () => {};
    window.addEventListener("resize", handler);
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener("resize", handler);
      vv.addEventListener("scroll", handler);
    }
    return () => {
      window.removeEventListener("resize", handler);
      if (vv) {
        vv.removeEventListener("resize", handler);
        vv.removeEventListener("scroll", handler);
      }
    };
  },

  vibrate(ms) {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(ms);
      }
    } catch {
      // Ignore environments that expose but reject vibration.
    }
  },
};
