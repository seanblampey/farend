/** Moves labels apart so none overlap, keeping each as near as it can be to what it points at. Expects them sorted by `at`. */
export function spreadOut<T extends { at: number }>(items: T[], gap: number, top: number, bottom: number): (T & { y: number })[] {
  const out = items.map((x) => ({ ...x, y: x.at }));
  const step = Math.min(gap, items.length > 1 ? (bottom - top) / (items.length - 1) : gap);
  for (let i = 0; i < out.length; i++) out[i].y = Math.max(out[i].y, i ? out[i - 1].y + step : top);
  for (let i = out.length - 1, limit = bottom; i >= 0; i--, limit = out[i + 1].y - step) out[i].y = Math.min(out[i].y, limit);
  return out;
}
