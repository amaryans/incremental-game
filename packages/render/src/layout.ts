// Fits the grid into the visible area and converts between screen pixels and grid cells.

export interface Insets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface GridLayout {
  /** Pixels per cell. */
  cell: number;
  /** Screen position of the grid's top-left corner. */
  originX: number;
  originY: number;
}

/** Largest whole-pixel cell size that fits the grid inside the view minus insets, centred. */
export function fitGrid(viewW: number, viewH: number, grid: { w: number; h: number }, insets: Insets, margin = 16): GridLayout {
  const availW = Math.max(1, viewW - insets.left - insets.right - margin * 2);
  const availH = Math.max(1, viewH - insets.top - insets.bottom - margin * 2);
  const cell = Math.max(8, Math.floor(Math.min(availW / grid.w, availH / grid.h)));
  return {
    cell,
    originX: Math.round(insets.left + margin + (availW - cell * grid.w) / 2),
    originY: Math.round(insets.top + margin + (availH - cell * grid.h) / 2),
  };
}

/** Screen pixel (relative to the canvas) to fractional grid cell coordinates. */
export function screenToGrid(layout: GridLayout, px: number, py: number): { x: number; y: number } {
  return { x: (px - layout.originX) / layout.cell, y: (py - layout.originY) / layout.cell };
}
