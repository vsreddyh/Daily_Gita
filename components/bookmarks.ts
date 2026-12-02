/**
 * One serialization queue shared by every screen that touches bookmarks.
 * Tabs stay mounted, so an in-flight write on one tab overlaps reads on
 * another: a Home save still committing while Saved loads reads
 * pre-commit (false "No saved verses"), and vice versa for a Saved
 * delete vs Home's badge re-read. Routing mutations and the reads that
 * must observe them through this queue makes every read see committed
 * state. Reads stay fast — they only ever wait for in-flight writes.
 */
let tail: Promise<unknown> = Promise.resolve();

export function enqueueBookmarkTask<T>(fn: () => Promise<T>): Promise<T> {
  const task = tail.then(fn, fn);
  // Keep the chain alive no matter what; callers still observe their
  // own task's outcome via the returned promise.
  tail = task.then(
    (): undefined => undefined,
    (): undefined => undefined,
  );
  return task;
}
