// Runs code that someone typed, or that came with a file, once they press Run.
//
// A Worker alone would share the site's address: its requests would carry the sign-in cookie. So the Worker lives in a
// hidden frame with an address of its own ("sandbox" without "allow-same-origin") and a policy that forbids every
// request. Such code can calculate, and nothing else. The Worker is stopped after a time limit.

export const TIME_LIMIT = 1000;
const START_LIMIT = 8000; // for a slow device to open the frame

/** Runs inside the Worker, so it may not use anything from outside. Exported for the tests. */
export function runInside({ code, name, calls }) {
  const plain = (value) => (typeof value === "number" ? value : Array.isArray(value) ? value.slice(0, 20).map((item) => (typeof item === "number" ? item : null)) : { not: value === undefined ? "nothing" : typeof value });
  let made;
  try {
    made = new Function(`"use strict";\n${code}\nreturn typeof ${name} === "function" ? ${name} : null;`)();
  } catch (error) { return { error: `${error?.name || "Error"}: ${error?.message || error}` }; }
  if (!made) return { error: `There is no function called ${name}.` };
  try { return { values: calls.map((args) => plain(made(...args))) }; } catch (error) { return { error: `${error?.name || "Error"}: ${error?.message || error}` }; }
}

const page = () => {
  const inside = `const run=${runInside.toString()};onmessage=(event)=>postMessage(run(event.data));postMessage({ready:true});`;
  const frame = `let worker;
    const tell=(reply)=>parent.postMessage(reply,"*");
    addEventListener("message",(event)=>{
      if(event.source!==parent||worker)return;
      worker=new Worker(URL.createObjectURL(new Blob([${JSON.stringify(inside)}],{type:"text/javascript"})));
      worker.onerror=(error)=>{worker.terminate();tell({error:error.message||"The code could not run."});};
      worker.onmessage=(reply)=>{
        if(reply.data&&reply.data.ready){worker.postMessage(event.data);setTimeout(()=>{worker.terminate();tell({late:true});},${TIME_LIMIT});return;}
        worker.terminate();tell(reply.data);
      };
    });`;
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:"><script>${frame.replaceAll("</", "<\\/")}</script>`;
};

/** What came back is not trusted either: numbers, lists of numbers, or a short text. */
export function readReply(reply, count) {
  if (reply?.late) return { error: `Stopped: the code did not finish within ${TIME_LIMIT / 1000} second. Is there a loop that never ends?` };
  if (Array.isArray(reply?.values) && reply.values.length === count) return { values: reply.values.map((value) => (typeof value === "number" ? value : Array.isArray(value) ? value.slice(0, 20).map((item) => (typeof item === "number" ? item : null)) : { not: String(value?.not || "something else").slice(0, 20) })) };
  return { error: typeof reply?.error === "string" ? reply.error.slice(0, 300) : "The code gave no result." };
}

/** Calls the function `name` of `code` once for each list of arguments: `{ values }` or `{ error }`. */
export function runCode({ code, name, calls }) {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.title = "Code runner";
    frame.style.display = "none";
    let timer = 0;
    const finish = (reply) => { window.clearTimeout(timer); window.removeEventListener("message", listen); frame.remove(); resolve(readReply(reply, calls.length)); };
    const listen = (event) => { if (event.source === frame.contentWindow) finish(event.data); };
    window.addEventListener("message", listen);
    timer = window.setTimeout(() => finish({ late: true }), START_LIMIT + TIME_LIMIT);
    frame.onload = () => frame.contentWindow?.postMessage({ code, name, calls }, "*");
    frame.srcdoc = page();
    document.body.append(frame);
  });
}
