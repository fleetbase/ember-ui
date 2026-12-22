import { module, test } from 'qunit';
import { destroy } from '@ember/destroyable';
import { settled } from '@ember/test-helpers';
import LazyLibrary, { importModules } from '@fleetbase/ember-ui/utils/lazy-library';

/** A library whose downloads the test settles, one per try. */
function controlled(options) {
    const tries = [];
    const library = new LazyLibrary('The thing', () => new Promise((resolve, reject) => tries.push({ resolve, reject })), options);
    return { library, tries };
}

module('Unit | Utility | lazy-library', function () {
    test('it downloads once, however many ask, and answers at once after that', async function (assert) {
        const { library, tries } = controlled();
        const got = [];

        assert.strictEqual(library.state, 'idle');
        library.whenReady({}, (value) => got.push(['first', value]));
        library.whenReady({}, (value) => got.push(['second', value]));
        const joined = library.load();

        assert.strictEqual(tries.length, 1);
        assert.strictEqual(library.state, 'loading');

        tries[0].resolve('lib');
        assert.strictEqual(await joined, 'lib');
        await settled();

        assert.true(library.isReady);
        assert.deepEqual(got, [
            ['first', 'lib'],
            ['second', 'lib'],
        ]);

        library.whenReady({}, (value) => got.push(['third', value]));
        assert.deepEqual(got[2], ['third', 'lib'], 'synchronously');
        assert.strictEqual(await library.load(), 'lib');
        assert.strictEqual(tries.length, 1);
    });

    test('a failed download is told, and those who wait get the library from the next try', async function (assert) {
        const { library, tries } = controlled();
        const got = [];
        library.whenReady({}, (value) => got.push(value));

        const first = library.load();
        tries[0].reject(new Error('offline'));

        assert.strictEqual(await first, null, 'it does not reject');
        assert.true(library.isFailed);
        assert.strictEqual(library.failures, 1);

        const second = library.load();
        assert.strictEqual(library.state, 'loading');
        tries[1].resolve('lib');
        await second;
        await settled();

        assert.deepEqual(got, ['lib']);
        assert.true(library.isReady);
    });

    test('a component that is gone by then is left alone', async function (assert) {
        const { library, tries } = controlled();
        const owner = {};
        library.whenReady(owner, () => assert.ok(false, 'not called'));
        destroy(owner);

        const loading = library.load();
        tries[0].resolve('lib');
        await loading;
        await settled();

        assert.true(library.isReady);
    });

    test('a download that does not end counts as failed, and is still used when it does', async function (assert) {
        const { library, tries } = controlled({ timeout: 10 });

        assert.strictEqual(await library.load(), null);
        assert.true(library.isFailed);

        tries[0].resolve('late');
        await Promise.resolve();
        await settled();

        assert.true(library.isReady);
        assert.strictEqual(library.library, 'late');
    });

    test('importModules makes loader.js forget a failed import, so the next one asks again', async function (assert) {
        let asked = 0;
        window.define('_eai_dyn_lazy-library-test', [], () => {
            asked += 1;
            return asked === 1 ? Promise.reject(new Error('gone')) : Promise.resolve('module');
        });
        // What ember-auto-import turns `import('lazy-library-test')` into.
        const load = () => window.require('_eai_dyn_lazy-library-test');

        await assert.rejects(importModules({ 'lazy-library-test': load }), /gone/);
        assert.deepEqual(await importModules({ 'lazy-library-test': load }), ['module']);
        assert.strictEqual(asked, 2);

        delete window.requirejs.entries['_eai_dyn_lazy-library-test'];
    });
    test('a second load joins the one under way', async function (assert) {
        const { library, tries } = controlled();
        const first = library.load();
        const second = library.load();

        assert.strictEqual(first, second);
        assert.strictEqual(tries.length, 1);
        tries[0].resolve('lib');
        assert.strictEqual(await second, 'lib');
    });

    test('a timed-out try that answers after a later one did changes nothing', async function (assert) {
        const { library, tries } = controlled({ timeout: 10 });

        assert.strictEqual(await library.load(), null, 'the first try runs out of time');
        const retry = library.load();
        tries[1].resolve('second');
        assert.strictEqual(await retry, 'second');
        await settled();

        tries[0].resolve('first');
        await Promise.resolve();
        await settled();
        assert.strictEqual(library.library, 'second', 'the late first answer is ignored');
        assert.strictEqual(library.failures, 1);
    });

    test('a try that fails after it already ran out of time is counted once', async function (assert) {
        const { library, tries } = controlled({ timeout: 10 });

        assert.strictEqual(await library.load(), null);
        tries[0].reject('refused');
        await Promise.resolve();
        await settled();

        assert.true(library.isFailed);
        assert.strictEqual(library.failures, 1);
    });

    test('a failure that is not an Error is told as it is', async function (assert) {
        const { library, tries } = controlled();
        const loading = library.load();
        tries[0].reject('refused');

        assert.strictEqual(await loading, null);
        assert.true(library.isFailed);
    });

    test('importModules passes on a failure loader.js holds nothing for', async function (assert) {
        await assert.rejects(importModules({ 'never-registered': () => Promise.reject(new Error('gone')) }), /gone/);
    });
});
