export function summarizeMeasurements(values: Iterable<number | null | undefined>) {
  let sum = 0;
  let count = 0;
  for (const value of values) {
    if (value == null) continue;
    sum += value;
    count++;
  }
  return { total: count ? sum : null, mean: count ? sum / count : null, count };
}
