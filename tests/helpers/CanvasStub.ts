import { vi } from "vitest";

/**
 * A vi.fn()-backed stand-in for CanvasRenderingContext2D covering every
 * method the renderer calls. Extend here (not in individual tests) when the
 * renderer starts using a new context method.
 */
export function createMockCanvasContext() {
  return {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    ellipse: vi.fn(),
    rect: vi.fn(),
    closePath: vi.fn(),
    fillText: vi.fn(),
    strokeText: vi.fn(),
    drawImage: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    translate: vi.fn(),
    setTransform: vi.fn(),
    setLineDash: vi.fn(),
    createLinearGradient: vi.fn().mockReturnValue({ addColorStop: vi.fn() }),
    createRadialGradient: vi.fn().mockReturnValue({ addColorStop: vi.fn() }),
    createPattern: vi.fn().mockReturnValue(null),
    getImageData: vi.fn(() => ({ data: new Uint8ClampedArray(4) })),
    putImageData: vi.fn(),
    createImageData: vi.fn(),
    measureText: vi.fn(() => ({ width: 0 })),
    clip: vi.fn(),
    quadraticCurveTo: vi.fn(),
    bezierCurveTo: vi.fn(),
  };
}

/**
 * A plain-object canvas stand-in for code that takes a canvas reference
 * directly (returns the same mock context from getContext).
 */
export function createMockCanvas(width = 800, height = 600) {
  const context = createMockCanvasContext();
  return {
    canvas: {
      getContext: vi.fn(() => context),
      width,
      height,
      getBoundingClientRect: vi.fn(() => ({
        left: 0,
        top: 0,
        width,
        height,
      })),
    },
    context,
  };
}

/**
 * Installs the mock context on HTMLCanvasElement.prototype.getContext for
 * DOM-based tests (jsdom has no canvas). Returns the shared mock context.
 * Call from beforeEach; vi.fn is re-created per call so no reset is needed.
 */
export function stubCanvasGetContext() {
  const context = createMockCanvasContext();
  Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
    configurable: true,
    writable: true,
    value: vi.fn().mockReturnValue(context),
  });
  return context;
}
