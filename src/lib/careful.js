// Runs a person's own regular expression where it can be stopped. Some take practically forever, and would freeze the page.
import { TOO_SLOW } from '../../shared/find.js';

let worker = null, queue = Promise.resolve();
const once = (re, texts, ms) => new Promise((resolve, reject) => {
  worker ??= new Worker(new URL('./careful-worker.js', import.meta.url), { type: 'module' });
  let timer;
  const stop = (message) => { clearTimeout(timer); worker.terminate(); worker = null; reject(Object.assign(new Error(message), { status: 400 })); };
  worker.onerror = () => stop('The search didn’t start. Refresh the page and try again.');
  worker.onmessage = ({ data }) => { if (data === 'started') timer = setTimeout(() => stop(TOO_SLOW), ms); else { clearTimeout(timer); resolve(data); } };
  worker.postMessage({ source: re.source, flags: re.flags, texts });
});
/** The same as look(), one at a time. */
export function careful(re, texts, ms = 1500) { const job = queue.then(() => once(re, texts, ms)); queue = job.catch(() => {}); return job; }
