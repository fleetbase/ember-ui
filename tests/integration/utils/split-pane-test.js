import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setEngineParent } from '@ember/engine';
import EmberObject from '@ember/object';
import {
    SPLIT_PANE,
    bootSplitPane,
    canWarmSplitPane,
    delegatingEventDispatcher,
    destroySplitPane,
    discardParkedSplitPane,
    parkSplitPane,
    warmSplitPane,
    isSplitPane,
    paneTitleService,
    renderRootOf,
    rootInstanceOf,
    splitPaneConfig,
} from '@fleetbase/ember-ui/utils/split-pane';

/**
 * The split view's pane is a second instance of the application. These tests
 * boot one of the dummy app, and check the helpers around it.
 */
module('Integration | Utility | split-pane', function (hooks) {
    setupRenderingTest(hooks);

    test('the main instance is not a split pane', function (assert) {
        assert.strictEqual(SPLIT_PANE, 'config:split-pane');
        assert.strictEqual(splitPaneConfig(this.owner), null);
        assert.false(isSplitPane(this.owner));
        assert.strictEqual(splitPaneConfig(null), null);
        assert.strictEqual(splitPaneConfig({}), null, 'not an owner');
        assert.strictEqual(splitPaneConfig({ isDestroyed: true, lookup: () => ({}) }), null, 'a destroyed owner');
        assert.strictEqual(renderRootOf(this.owner), document);
    });

    test('an engine answers for the instance it is mounted in', function (assert) {
        const element = document.createElement('div');
        const pane = { lookup: (name) => (name === SPLIT_PANE ? { element, url: '/x' } : null) };
        const engine = {};
        const nested = {};
        setEngineParent(engine, pane);
        setEngineParent(nested, engine);

        assert.strictEqual(rootInstanceOf(nested), pane);
        assert.strictEqual(rootInstanceOf(pane), pane);
        assert.strictEqual(rootInstanceOf(null), null);
        assert.true(isSplitPane(nested));
        assert.deepEqual(splitPaneConfig(engine), { element, url: '/x' });
        assert.strictEqual(renderRootOf(nested), element);
    });

    test('the pane dispatcher sets nothing up and hands events to the main one', function (assert) {
        const calls = [];
        const lazyEvents = new Map([['mouseenter', 'mouseEnter']]);
        const Base = EmberObject.extend({
            setup() {
                calls.push('base setup');
            },
            destroy() {
                calls.push(`base destroy ${this._didSetup}`);
                return this._super(...arguments);
            },
        });
        const main = {
            lazyEvents,
            setupHandlerForBrowserEvent: (event) => calls.push(`browser ${event}`),
            setupHandlerForEmberEvent: (event) => calls.push(`ember ${event}`),
        };

        const Dispatcher = delegatingEventDispatcher(main, Base);
        const dispatcher = Dispatcher.create();
        assert.ok(dispatcher instanceof Base, 'an EventDispatcher, as the instance checks');
        dispatcher.setup({}, document.createElement('div'));
        assert.strictEqual(dispatcher.lazyEvents, lazyEvents, 'the main lazy events');
        dispatcher.setupHandlerForBrowserEvent('mouseenter');
        dispatcher.setupHandlerForEmberEvent('mouseEnter');
        dispatcher.destroy();
        assert.deepEqual(calls, ['browser mouseenter', 'ember mouseEnter', 'base destroy false']);

        const lone = delegatingEventDispatcher(null, Base).create();
        lone.setup();
        lone.setupHandlerForBrowserEvent('click');
        lone.setupHandlerForEmberEvent('click');
        assert.ok(lone.lazyEvents instanceof Map, 'without a main dispatcher it has none to share');
    });

    test('the pane title service never touches the document title', function (assert) {
        class Base {
            titleDidUpdate(title) {
                this.updated = title;
            }
            toString() {
                return 'Scheduler | Fleetbase';
            }
        }
        const service = new (paneTitleService(Base))();
        const before = document.title;
        service._updateTitle();
        assert.strictEqual(service.updated, 'Scheduler | Fleetbase');
        assert.strictEqual(document.title, before);
    });

    test('destroySplitPane reports a failing teardown instead of throwing', function (assert) {
        const errors = [];
        const original = console.error;
        console.error = (...args) => errors.push(args);
        try {
            destroySplitPane(null);
            destroySplitPane({ isDestroyed: true, destroy: () => assert.ok(false) });
            destroySplitPane({ isDestroying: true, destroy: () => assert.ok(false) });
            let destroyed = 0;
            destroySplitPane({ destroy: () => destroyed++ });
            assert.strictEqual(destroyed, 1);
            destroySplitPane({
                destroy() {
                    throw new Error('boom');
                },
            });
        } finally {
            console.error = original;
        }
        assert.strictEqual(errors.length, 1);
        assert.strictEqual(errors[0][0], '[split-pane] teardown failed:');
    });

    test('bootSplitPane boots a second instance into an element, at a URL', async function (assert) {
        await render(hbs`<div class="pane-host"></div>`);
        const element = document.querySelector('.pane-host');
        const title = document.title;

        const instance = await bootSplitPane(this.owner, element, '/', { from: 'test' });
        await settled();

        assert.notStrictEqual(instance, this.owner, 'a new instance');
        assert.strictEqual(instance.application, this.owner.application, 'of the same application');
        const root = element.querySelector('.fb-split-pane-root');
        assert.ok(root, 'it renders into a root of its own in the element, which can move');
        assert.deepEqual(splitPaneConfig(instance), { from: 'test', element: root, url: '/' });
        assert.true(isSplitPane(instance));
        const router = instance.lookup('service:router');
        assert.notStrictEqual(router, this.owner.lookup('service:router'), 'its own router');
        assert.strictEqual(router.currentURL, '/components', 'at the URL (the dummy app sends / on to /components)');
        assert.notStrictEqual(this.owner.lookup('service:router').currentURL, '/components', 'the main instance stays where it was');
        assert.ok(root.childElementCount > 0, 'it rendered into the element');
        assert.strictEqual(document.title, title, 'the document title is the main instance’s');

        const dispatcher = instance.lookup('event_dispatcher:main');
        assert.strictEqual(dispatcher.lazyEvents, this.owner.lookup('event_dispatcher:main').lazyEvents, 'events go through the main dispatcher');

        destroySplitPane(instance);
        await settled();
        assert.true(instance.isDestroying, 'it is torn down');
    });

    test('a closed split’s pane is parked out of the document and shown again by the next split', async function (assert) {
        await render(hbs`<div class="pane-host first"></div><div class="pane-host second"></div>`);
        const [first, second] = document.querySelectorAll('.pane-host');

        const instance = await bootSplitPane(this.owner, first, '/');
        await settled();
        assert.true(parkSplitPane(this.owner, instance), 'parked');
        assert.strictEqual(first.childElementCount, 0, 'out of the document');
        assert.false(instance.isDestroying);

        const pending = bootSplitPane(this.owner, second, '/components', { from: 'next' });
        await Promise.resolve();
        await Promise.resolve();
        const moving = second.querySelector('.fb-split-pane-root');
        assert.dom(moving).hasClass('is-pending', 'its last page stays out of sight while the new one loads');
        const again = await pending;
        await settled();
        assert.dom(moving).doesNotHaveClass('is-pending', 'shown once the new page has drawn');
        assert.strictEqual(again, instance, 'the same instance, not booted again');
        assert.strictEqual(second.querySelector('.fb-split-pane-root'), splitPaneConfig(again).element, 'its root moved into the new pane');
        assert.strictEqual(splitPaneConfig(again).url, '/components');
        assert.strictEqual(splitPaneConfig(again).from, 'next');
        assert.strictEqual(again.lookup('service:router').currentURL, '/components');

        const other = await bootSplitPane(this.owner, first, '/');
        await settled();
        assert.notStrictEqual(other, instance, 'with none parked, a new one boots');
        assert.true(parkSplitPane(this.owner, instance));
        assert.false(parkSplitPane(this.owner, other), 'one is kept; another is destroyed');
        await settled();
        assert.true(other.isDestroying);

        discardParkedSplitPane(this.owner);
        await settled();
        assert.true(instance.isDestroying, 'the parked one goes with its main instance');
        assert.false(parkSplitPane(this.owner, instance), 'a destroyed pane is not kept');
    });

    test('panes are not warmed ahead in tests, nor for an owner that cannot build instances', function (assert) {
        assert.false(canWarmSplitPane(this.owner), 'the test application');
        assert.strictEqual(warmSplitPane(this.owner), null);
        assert.false(canWarmSplitPane({}), 'no application');
        assert.false(canWarmSplitPane(null));
    });

    module('warming a pane ahead, in the app', function () {
        /**
         * A main instance outside the test environment, whose application builds stand-in pane
         * instances: `boot` resolves, or waits on `this.release` when `hold` is set. It has no
         * page-title service to subclass.
         */
        function appInstance({ hold = false } = {}) {
            const built = [];
            const main = {
                built,
                resolveRegistration: (name) => (name === 'config:environment' ? { environment: 'development' } : undefined),
                lookup: () => new (class Dispatcher {})(),
                factoryFor: () => undefined,
                application: {
                    buildInstance() {
                        const registrations = new Map();
                        const instance = {
                            registrations,
                            visits: [],
                            isDestroying: false,
                            isDestroyed: false,
                            register: (name, value) => registrations.set(name, value),
                            lookup: (name) => registrations.get(name),
                            boot: () => (hold ? new Promise((resolve, reject) => Object.assign(main, { release: resolve, fail: reject })) : Promise.resolve()),
                            visit(url) {
                                this.visits.push(url);
                                return Promise.resolve();
                            },
                            destroy() {
                                this.isDestroying = true;
                            },
                        };
                        built.push(instance);
                        return instance;
                    },
                },
            };
            return main;
        }

        test('one pane boots out of sight at the warm URL, and warming again while it is there reuses it', async function (assert) {
            const main = appInstance();
            assert.true(canWarmSplitPane(main));

            const pending = warmSplitPane(main);
            assert.strictEqual(warmSplitPane(main), pending, 'one at a time');
            const { instance, root } = await pending;

            assert.strictEqual(main.built.length, 1);
            assert.strictEqual(instance, main.built[0]);
            assert.true(root.classList.contains('fb-split-pane-root'));
            assert.notOk(root.isConnected, 'out of the document');
            assert.deepEqual(instance.registrations.get(SPLIT_PANE), { element: root, url: '/notifications' }, 'no options of its own');
            assert.false(instance.registrations.has('service:page-title'), 'with no page-title service there is nothing to subclass');
            assert.deepEqual(instance.visits, ['/notifications']);

            discardParkedSplitPane(main);
            await settled();
            assert.true(instance.isDestroying, 'discarded with its main instance');
        });

        test('a warm boot that fails is forgotten, so the next split boots afresh', async function (assert) {
            const main = appInstance({ hold: true });
            const pending = warmSplitPane(main);
            main.fail(new Error('offline'));
            await assert.rejects(pending, /offline/);
            await settled();

            const element = document.createElement('div');
            const next = bootSplitPane(main, element, '/orders');
            main.release();
            const instance = await next;
            assert.strictEqual(main.built.length, 2, 'a second instance');
            assert.strictEqual(instance, main.built[1]);
            assert.deepEqual(instance.visits, ['/orders']);
        });

        test('a parked pane torn down meanwhile is not reused', async function (assert) {
            const main = appInstance();
            const { instance } = await warmSplitPane(main);
            instance.isDestroyed = true;

            const fresh = await bootSplitPane(main, document.createElement('div'), '/orders');
            assert.notStrictEqual(fresh, instance);
            assert.strictEqual(main.built.length, 2);
        });

        test('discarding a pane still booting, whose boot then fails, throws nothing', async function (assert) {
            const main = appInstance({ hold: true });
            const pending = warmSplitPane(main);
            discardParkedSplitPane(main);
            main.fail(new Error('offline'));
            await assert.rejects(pending, /offline/);
            await settled();
            assert.notStrictEqual(warmSplitPane(main), pending, 'nothing is left parked: warming boots a new one');
        });
    });
});
