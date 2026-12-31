// Saving a new file can succeed while its answer is lost. Trying again must not make a second file, so each file being made has a
// key that the server knows it by, and the next try for the same thing sends the same key.
import { newClientId } from "../offline/outbox.js";

const waiting = new Map(); // what is being made -> key

/** A clear no: the file was not made. After no answer, a server in trouble or a sign-in that ran out, it may exist all the same. */
const REFUSED = new Set([400, 404, 409, 413, 415, 422]);

/** True when an earlier try for `what` may have made the file: a file with that name can be our own. */
export const mayBeMade = (what) => waiting.has(what);

/** Runs `create(clientId)`; the key is used again until a try for `what` gets a clear answer. */
export async function createOnce(what, create) {
  const clientId = waiting.get(what) || newClientId();
  waiting.set(what, clientId);
  try {
    const result = await create(clientId);
    waiting.delete(what);
    return result;
  } catch (error) {
    if (REFUSED.has(error?.status)) waiting.delete(what);
    throw error;
  }
}
