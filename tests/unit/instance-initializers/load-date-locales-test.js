import { module, test } from 'qunit';
import { destroy } from '@ember/destroyable';
import loadDateLocalesInitializer, { IDLE_AFTER, initialize } from '@fleetbase/ember-ui/instance-initializers/load-date-locales';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module('Unit | Instance Initializer | load-date-locales', function (hooks) {
    hooks.beforeEach(function () {
        this.idle = Object.getOwnPropertyDescriptor(window, 'requestIdleCallback');
    });

    hooks.afterEach(function () {
        if (this.idle) {
            Object.defineProperty(window, 'requestIdleCallback', this.idle);
        } else {
            delete window.requestIdleCallback;
        }
    });

    test('the tests download nothing: the console waits ten seconds for its spare time', function (assert) {
        assert.strictEqual(IDLE_AFTER, 10000);
        assert.strictEqual(loadDateLocalesInitializer.name, 'load-date-locales');
        const owner = {};
        assert.strictEqual(loadDateLocalesInitializer.initialize(owner), undefined, 'under test it schedules nothing');
        assert.strictEqual(initialize(owner, { load: () => assert.step('load') }), undefined);
        assert.verifySteps([]);
    });

    test('it loads them when the browser is idle after the delay', async function (assert) {
        window.requestIdleCallback = (callback) => {
            assert.step('idle');
            callback();
        };
        initialize({}, { delay: 0, isTest: false, load: () => assert.step('load') });
        await wait(10);
        assert.verifySteps(['idle', 'load']);
    });

    test('a browser without idle callbacks loads them at once after the delay', async function (assert) {
        delete window.requestIdleCallback;
        Object.defineProperty(window, 'requestIdleCallback', { value: undefined, configurable: true, writable: true });
        initialize({}, { delay: 0, isTest: false, load: () => assert.step('load') });
        await wait(10);
        assert.verifySteps(['load']);
    });

    test('a console torn down before the delay loads nothing', async function (assert) {
        const owner = {};
        initialize(owner, { delay: 5, isTest: false, load: () => assert.step('load') });
        destroy(owner);
        await wait(20);
        assert.verifySteps([]);
    });
});
