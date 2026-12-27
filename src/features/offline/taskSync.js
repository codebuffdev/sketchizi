/**
 * Conflict-safe task sync with a remote store (the account, or Custom Postgres). Merge, then write only what changed.
 * Dependencies are injected so the whole flow is unit-tested without a browser or a database.
 *
 * This device's list is read only after the remote answer is there, and written before anything else is waited
 * for: a task added while a request is under way must not be overwritten by a merge that never saw it.
 */
import { mergeTaskPayloads } from "./taskMerge.js";

export async function syncTasks({ remote, local, baseStore }) {
  const remotePayload = await remote.load();
  const base = await baseStore.get(remotePayload);
  const result = mergeTaskPayloads({ base, local: await local.load(), remote: remotePayload });
  if (result.changedLocal) await local.save(result.merged);
  if (result.changedRemote) await remote.save(result.merged);
  await baseStore.set(result.merged);
  return { ...result, wroteRemote: result.changedRemote, wroteLocal: result.changedLocal };
}
