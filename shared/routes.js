// The requests that only read or change the library itself. The helper answers them over HTTP, the website inside the browser.
export const fail = (status, message) => Object.assign(new Error(message), { status });
export const need = (v, msg) => { if (!v) throw fail(400, msg); return v; };
const ids = (v) => (Array.isArray(v) ? v.filter(Number.isInteger) : []);

/** Each route is [method, pattern, answer({ id, id2, params, body })]. */
export function libraryRoutes({ store, emit, kick }) {
  const tagIds = (v) => (Array.isArray(v) ? v : []).map((t) => (typeof t === 'string' ? store.ensureTag(t) : t)).filter(Number.isInteger);
  const manualId = (id) => { if (!store.row(id)) throw fail(404, 'That PDF isn’t in the library.'); return id; };
  const tell = (id) => { const m = store.manual(id); if (m) emit('manual', m); return m; };
  return { manualId, tagIds, routes: [
    ['GET', /^\/api\/search$/, ({ params }) => store.answerSearch(params)],
    ['PATCH', /^\/api\/manuals\/(\d+)$/, ({ id, body }) => { store.updateManual(manualId(id), body); kick(); return tell(id); }],
    ['DELETE', /^\/api\/manuals\/(\d+)$/, ({ id }) => { if (!store.forget(id)) throw fail(409, 'Only PDFs whose file is missing can be removed.'); emit('library'); }],
    ['GET', /^\/api\/manuals\/(\d+)\/find$/, ({ id, params }) => store.answerFind(manualId(id), params)],
    ['POST', /^\/api\/manuals\/(\d+)\/saved$/, ({ id, body: b }) => { need(Number.isInteger(b.page) && b.page > 0, 'Which page?'); store.savePage(manualId(id), b.page, b); return tell(id); }],
    ['DELETE', /^\/api\/manuals\/(\d+)\/saved\/(\d+)$/, ({ id, id2 }) => { store.deleteSavedPage(manualId(id), id2); return tell(id); }],
    ['POST', /^\/api\/manuals\/(\d+)\/highlights$/, ({ id, body: b }) => { need(Number.isInteger(b.page) && b.page > 0 && b.rects?.length, 'Select some text first.'); store.addHighlight(manualId(id), b); return tell(id); }],
    ['PATCH', /^\/api\/manuals\/(\d+)\/highlights\/(\d+)$/, ({ id, id2, body }) => { store.updateHighlight(manualId(id), id2, body); return tell(id); }],
    ['DELETE', /^\/api\/manuals\/(\d+)\/highlights\/(\d+)$/, ({ id, id2 }) => { store.deleteHighlight(manualId(id), id2); return tell(id); }],
    ['GET', /^\/api\/suggestions$/, () => store.suggestions()],
    ['POST', /^\/api\/suggestions$/, ({ body: b }) => { store.answerSuggestions({ items: (Array.isArray(b.items) ? b.items : []).filter((i) => Number.isInteger(i?.id)), off: ids(b.off), on: ids(b.on) }); emit('library'); }],
    ['POST', /^\/api\/manuals\/bulk$/, ({ body: b }) => {
      const list = ids(b.ids);
      store.tagManuals(list, { add: tagIds(b.add), remove: ids(b.remove) });
      const all = {}; // The same for each of them.
      if (typeof b.favourite === 'boolean') all.favourite = b.favourite;
      for (const k of ['device', 'brand']) if (typeof b[k] === 'string') all[k] = b[k].trim();
      if (Object.keys(all).length) store.tx(() => { for (const i of list) store.updateManual(i, all); });
      emit('library');
      return { tags: store.tags(), manuals: list.map((i) => store.manual(i)).filter(Boolean) };
    }],
    ['POST', /^\/api\/tags$/, ({ body }) => { const id = need(store.ensureTag(String(body.name ?? '')), 'Type a name for the tag.'); emit('library'); return { id, tags: store.tags() }; }],
    ['POST', /^\/api\/tags\/restore$/, ({ body: b }) => { need(b.tag?.name, 'Nothing to restore.'); const id = store.restoreTag(b); emit('library'); return { id, tags: store.tags() }; }],
    ['PATCH', /^\/api\/tags\/(\d+)$/, ({ id, body }) => { store.updateTag(id, body); emit('library'); return { tags: store.tags() }; }],
    ['DELETE', /^\/api\/tags\/(\d+)$/, ({ id }) => { const snap = store.deleteTag(id); if (!snap) throw fail(404, 'That tag is already gone.'); emit('library'); return snap; }],
    ['PATCH', /^\/api\/folders\/(\d+)$/, ({ id, body: b }) => {
      if (typeof b.name === 'string' && b.name.trim()) store.run('UPDATE folders SET name = ? WHERE id = ?', b.name.trim().slice(0, 100), id);
      store.tagFolder(id, { add: tagIds(b.add), remove: ids(b.remove) });
      emit('library');
      return { folders: store.folders(), tags: store.tags() };
    }],
    ['DELETE', /^\/api\/folders\/(\d+)$/, ({ id }) => { // Forgets where the files are. Tags and notes stay, and come back if the folder does.
      const f = store.get('SELECT kind FROM folders WHERE id = ?', id);
      if (f?.kind === 'inbox') throw fail(409, 'The Inbox holds the only copy of PDFs you dropped in.');
      if (f?.kind === 'default') throw fail(409, 'The Default folder is part of the app.');
      store.run('DELETE FROM folders WHERE id = ?', id); emit('library');
    }],
  ] };
}
