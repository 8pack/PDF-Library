// IS_PERSONAL chooses the version: true (or not set) runs on this PC with the helper, false is the website.
export function isPersonal(env = process.env) {
  const v = (env.IS_PERSONAL ?? '').trim().toLowerCase();
  if (!['', 'true', 'false'].includes(v)) throw new Error(`IS_PERSONAL is “${env.IS_PERSONAL}”. Use true for the version on this PC, or false for the website.`);
  return v !== 'false';
}
