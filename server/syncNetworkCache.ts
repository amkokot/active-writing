/** Share one OS adapter observation across homes in a multi-project reader.
 * Each caller still applies its own network policy and gateway check.
 */
export function networkObservationCache<T>(load: () => Promise<T>, now = Date.now) {
  let entry: { key: string; at: number; value: Promise<T> } | undefined;
  return (key: string) => {
    const time = now();
    if (entry?.key === key && time >= entry.at && time - entry.at < 30_000) return entry.value;
    entry = { key, at: time, value: Promise.resolve().then(load) };
    return entry.value;
  };
}
