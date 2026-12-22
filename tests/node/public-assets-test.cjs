/* eslint-env node */
'use strict';

// Run with: node --test tests/node
const assert = require('node:assert/strict');
const { test } = require('node:test');
const addon = require('../../index');

const HOST = { name: 'console' };
const ENGINE = { name: 'lazy-engine', lazyLoading: { enabled: true }, parent: HOST };

/** The folders `treeForIntlTelInput` fills for an instance of this addon under `parent`. */
function foldersUnder(parent) {
    return addon.treeForIntlTelInput.call({ ...addon, parent }).map((tree) => tree.destDir);
}

test('the console gets the phone number library', () => {
    assert.ok(foldersUnder(HOST).includes('assets/libphonenumber'));
    assert.ok(foldersUnder({ name: 'eager-engine', lazyLoading: { enabled: false }, parent: HOST }).includes('assets/libphonenumber'));
});

test('a lazy engine does not get a second copy, and keeps its other files', () => {
    for (const parent of [ENGINE, { name: 'another-addon', parent: ENGINE }, { name: 'lazy-engine', lazyLoading: true, parent: HOST }]) {
        assert.deepEqual(foldersUnder(parent), ['img', '/']);
    }
});
