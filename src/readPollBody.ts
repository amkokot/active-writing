/** A superseded poll can still own a multi-megabyte response. Explicitly
 * release the connection instead of waiting for browser garbage collection. */
export async function readPollBody<T>(response: Response, valid: () => boolean): Promise<T | undefined> {
  if (response.status === 304) return;
  if (!valid() || !response.ok) {
    await response.body?.cancel().catch(() => undefined);
    if (!response.ok && valid()) throw new Error("Checking saved work is temporarily unavailable.");
    return;
  }
  const data = await response.json() as T;
  return valid() ? data : undefined;
}
