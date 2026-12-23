/** Open against the parent row, overlapping it only when neither side fits. */
export function submenuPosition(
  row: Pick<DOMRect, "left" | "right" | "top">,
  menu: Pick<DOMRect, "width" | "height">,
  width: number,
  height: number,
) {
  const gap = 4;
  const right = width - row.right;
  const left = right >= menu.width + gap || right >= row.left ? row.right : row.left - menu.width;
  return {
    left: Math.max(gap, Math.min(left, width - menu.width - gap)),
    top: Math.max(gap, Math.min(row.top - gap, height - menu.height - gap)),
  };
}
