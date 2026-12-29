// Runs a person's own regular expression with a time limit. Some take practically forever, and would stop the helper.
import vm from 'node:vm';
import { look, TOO_SLOW } from '../shared/find.js';
import { fail } from '../shared/routes.js';

const context = vm.createContext({}), script = new vm.Script('job()');
export function careful(re, texts, ms = 1500) {
  context.job = () => look(re, texts);
  try { return script.runInContext(context, { timeout: ms }); } catch (e) { throw e.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? fail(400, TOO_SLOW) : e; } finally { context.job = null; }
}
