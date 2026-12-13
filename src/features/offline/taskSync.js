/**
 * Conflict-safe task sync with a remote store (Custom Postgres). Merge, then write only what changed.
 * Dependencies are injected so the whole flow is unit-tested without a browser or a database.
 */
import { mergeTaskPayloads } from "./taskMerge.js";

export async function syncTasks({ remote, local, baseStore }) {
  const [remotePayload, localPayload, base] = await Promise.all([remote.load(), local.load(), baseStore.get()]);
  const result = mergeTaskPayloads({ base, local: localPayload, remote: remotePayload });
  if (result.changedRemote) await remote.save(result.merged);
  if (result.changedLocal) await local.save(result.merged);
  await baseStore.set(result.merged);
  return { ...result, wroteRemote: result.changedRemote, wroteLocal: result.changedLocal };
}
