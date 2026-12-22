import { module, test } from 'qunit';
import { setupTest } from 'dummy/tests/helpers';

// A stand-in for the real Leaflet global. No script is ever loaded and no tile is
// ever requested; the service only cares that `window.L` is a non-null object.
function fakeLeaflet(name) {
    return { name, map: () => ({}) };
}

module('Unit | Service | leaflet', function (hooks) {
    setupTest(hooks);

    hooks.beforeEach(function () {
        this.originalL = window.L;
        this.originalLeaflet = window.leaflet;
        this.originalAddEventListener = window.addEventListener;

        delete window.L;
        delete window.leaflet;

        // `load` listeners the service registers are captured, not attached, so a
        // test fires the page's load itself without dispatching a real `load`.
        this.loadListeners = [];
        const loadListeners = this.loadListeners;
        const addEventListener = this.originalAddEventListener;
        window.addEventListener = function (type, listener, options) {
            if (type === 'load') {
                loadListeners.push({ listener, options });
                return;
            }
            return addEventListener.call(this, type, listener, options);
        };

        /** Pretends the page is still loading until the returned function is called. */
        this.pageLoading = () => {
            Object.defineProperty(document, 'readyState', { value: 'loading', configurable: true });
            return () => delete document.readyState;
        };

        this.service = this.owner.lookup('service:leaflet');
    });

    hooks.afterEach(function () {
        window.addEventListener = this.originalAddEventListener;
        delete document.readyState;

        if (this.originalL === undefined) {
            delete window.L;
        } else {
            window.L = this.originalL;
        }

        if (this.originalLeaflet === undefined) {
            delete window.leaflet;
        } else {
            window.leaflet = this.originalLeaflet;
        }
    });

    test('it starts uninitialized with no instances', function (assert) {
        assert.deepEqual(this.service.instances, []);
        assert.false(this.service.initialized);
        assert.strictEqual(this.service.instance, undefined);
    });

    test('setInstance publishes the instance on the service and both globals', function (assert) {
        const leaflet = fakeLeaflet('primary');

        this.service.setInstance(leaflet);

        assert.strictEqual(this.service.instance, leaflet);
        assert.strictEqual(window.L, leaflet, 'window.L is aliased');
        assert.strictEqual(window.leaflet, leaflet, 'window.leaflet is aliased');
    });

    test('getInstance prefers the tracked instance', function (assert) {
        const tracked = fakeLeaflet('tracked');
        this.service.instance = tracked;
        window.L = fakeLeaflet('global');

        assert.strictEqual(this.service.getInstance(), tracked);
    });

    test('getInstance falls back to the window globals', function (assert) {
        const global = fakeLeaflet('global');
        window.L = global;

        assert.strictEqual(this.service.getInstance(), global, 'window.L is used when nothing is tracked');

        delete window.L;
        window.leaflet = global;

        assert.strictEqual(this.service.getInstance(), global, 'window.leaflet is the last resort');
    });

    test('getInstance returns undefined when Leaflet is absent everywhere', function (assert) {
        assert.strictEqual(this.service.getInstance(), undefined);
    });

    module('load', function () {
        test('with Leaflet already there, onReady runs at once with it (no polling, no delay)', async function (assert) {
            const leaflet = fakeLeaflet('vendor');
            window.L = leaflet;
            const readyWith = [];

            const promise = this.service.load({ onReady: (instance) => readyWith.push(instance) });

            assert.deepEqual(readyWith, [leaflet], 'called synchronously, before the promise settles');
            assert.true(this.service.initialized);
            assert.strictEqual(this.service.instance, leaflet);
            assert.strictEqual(window.leaflet, leaflet, 'both globals are aliased to the instance');
            assert.deepEqual(this.service.instances, [], 'the first load is not recorded as a re-initialization');
            assert.strictEqual(await promise, leaflet, 'the promise resolves with the instance');
            assert.deepEqual(this.loadListeners, [], 'the page load is not waited for');
        });

        test('window.leaflet is found as well as window.L', async function (assert) {
            const leaflet = fakeLeaflet('vendor');
            window.leaflet = leaflet;

            assert.strictEqual(await this.service.load(), leaflet);
            assert.strictEqual(window.L, leaflet);
        });

        test('without Leaflet on a loaded page, onReady runs at once with undefined', async function (assert) {
            const readyWith = [];

            const result = await this.service.load({ onReady: (instance) => readyWith.push(instance) });

            assert.strictEqual(result, undefined);
            assert.deepEqual(readyWith, [undefined], 'the callback still runs so callers can handle failure');
            assert.false(this.service.initialized);
            assert.deepEqual(this.loadListeners, []);
        });

        test('a non-object Leaflet global is ignored', async function (assert) {
            window.L = function LeafletFn() {};

            await this.service.load();

            assert.false(this.service.initialized, 'only object globals count as Leaflet');
            assert.strictEqual(this.service.instance, undefined);
        });

        test('while the page is still loading without Leaflet, it waits for the page load', async function (assert) {
            const restore = this.pageLoading();
            const readyWith = [];
            let promise;
            try {
                promise = this.service.load({ onReady: (instance) => readyWith.push(instance) });
            } finally {
                restore();
            }

            assert.deepEqual(readyWith, [], 'nothing yet');
            assert.strictEqual(this.loadListeners.length, 1, 'one load listener');
            assert.deepEqual(this.loadListeners[0].options, { once: true }, 'that removes itself');

            const leaflet = fakeLeaflet('host-script');
            window.L = leaflet;
            this.loadListeners[0].listener();

            assert.strictEqual(await promise, leaflet);
            assert.deepEqual(readyWith, [leaflet]);
            assert.true(this.service.initialized);
        });

        test('a page that loads without Leaflet still calls onReady, with undefined', async function (assert) {
            const restore = this.pageLoading();
            const readyWith = [];
            let promise;
            try {
                promise = this.service.load({ onReady: (instance) => readyWith.push(instance) });
            } finally {
                restore();
            }

            this.loadListeners[0].listener();

            assert.strictEqual(await promise, undefined);
            assert.deepEqual(readyWith, [undefined]);
        });

        test('Leaflet present while the page is loading is not waited for', async function (assert) {
            const restore = this.pageLoading();
            try {
                window.L = fakeLeaflet('vendor');
                assert.strictEqual((await this.service.load()).name, 'vendor');
                assert.deepEqual(this.loadListeners, []);
            } finally {
                restore();
            }
        });

        test('load tolerates a missing options object and a non-function onReady', async function (assert) {
            window.L = fakeLeaflet('first');

            assert.strictEqual((await this.service.load()).name, 'first');
            assert.strictEqual((await this.service.load({ onReady: 'not a function' })).name, 'first', 'a non-callable onReady is skipped rather than invoked');
        });

        test('each load calls its own onReady once', async function (assert) {
            window.L = fakeLeaflet('first');
            const readyWith = [];

            await this.service.load({ onReady: () => readyWith.push('first-load') });
            await this.service.load({ onReady: () => readyWith.push('second-load') });

            assert.deepEqual(readyWith, ['first-load', 'second-load']);
        });

        test('loading again with the same global changes nothing', async function (assert) {
            const leaflet = fakeLeaflet('first');
            window.L = leaflet;

            await this.service.load();
            await this.service.load();
            await this.service.load();

            assert.strictEqual(this.service.instance, leaflet, 'the instance is stable');
            assert.deepEqual(this.service.instances, [], 'no re-initializations are recorded');
        });

        test('a replacement global is recorded once and the original instance is re-pinned', async function (assert) {
            const first = fakeLeaflet('first');
            window.L = first;
            await this.service.load();

            const second = fakeLeaflet('second');
            window.L = second;
            await this.service.load();

            assert.strictEqual(this.service.instance, first, 'the service keeps the instance it initialized with');
            assert.strictEqual(window.L, first, 'and restores window.L to it');
            assert.strictEqual(window.leaflet, first);
            assert.deepEqual(this.service.instances, [second], 'the re-initialization is recorded');

            window.L = second;
            await this.service.load();
            assert.strictEqual(this.service.instances.length, 1, 'once, however often it is seen');
        });

        test('an instance already set is kept, and a later global is noticed as a re-initialization', async function (assert) {
            const existing = fakeLeaflet('preset');
            this.service.instance = existing;
            window.L = fakeLeaflet('later');

            await this.service.load();
            assert.strictEqual(this.service.instance, existing, 'the preset instance is kept');
            assert.true(this.service.initialized);

            window.L = fakeLeaflet('later still');
            await this.service.load();
            assert.strictEqual(this.service.instance, existing);
            assert.strictEqual(this.service.instances.length, 1);
        });
    });
});
