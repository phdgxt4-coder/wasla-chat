import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { create } = require('../public/read-cursors.js');
const cursors = create();

assert.equal(cursors.get('rana'), 0, 'a new peer starts with no read cursor');
assert.equal(cursors.advance('rana', 18), 18, 'a peer cursor advances to the server value');
assert.equal(cursors.advance('mona', 7), 7, 'another peer gets an independent cursor');
assert.equal(cursors.get('rana'), 18, 'advancing a second peer does not overwrite the first peer cursor');
assert.equal(cursors.advance('rana', 12), 18, 'a delayed older event cannot move a cursor backwards');
assert.equal(cursors.advance('rana', 'invalid'), 18, 'invalid cursor values are ignored');
assert.equal(cursors.advance('rana', -1), 18, 'negative cursor values are ignored');
assert.equal(cursors.get('mona'), 7, 'the second peer cursor remains unchanged');

console.log('all per-chat read cursor checks passed');
