// Tabs: what is kept between visits, and where closing one leads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanTabs, nextTo } from '../src/lib/tablist.js';

test('saved tabs come back without anything that is not a tab', () => {
  assert.deepEqual(cleanTabs(null), []); assert.deepEqual(cleanTabs({ id: 1 }), []);
  const got = cleanTabs([{ id: 3, page: 7, zoom: 1.5, side: false, info: true }, { id: 3, page: 1 }, null, { id: 'x' }, { id: 4, page: -2, zoom: 'huge', side: 'yes' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(got)), [{ id: 3, page: 7, zoom: 1.5, side: false, info: true }, { id: 4 }]);
});
test('closing a tab goes to the one after it, then the one before, then the library', () => {
  const l = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.deepEqual([nextTo(l, 1), nextTo(l, 2), nextTo(l, 3), nextTo([{ id: 9 }], 9)], [2, 3, 2, null]);
});
