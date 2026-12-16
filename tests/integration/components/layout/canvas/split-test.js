import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, clearRender, click, settled, triggerEvent, triggerKeyEvent, find, focus, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { windowControlsSlot } from '@fleetbase/ember-ui/utils/window-controls';
import EmberObject from '@ember/object';
import Evented from '@ember/object/evented';
import { setupShellTheme } from '@fleetbase/ember-ui/test-support';
import { WorkspaceStub } from '../../../../helpers/workspace-stub';
import { SPLIT_PANE, discardParkedSplitPane } from '@fleetbase/ember-ui/utils/split-pane';
import { paneCenterSlot } from '@fleetbase/ember-ui/utils/pane-center-slot';
import { registerWindowSkeleton } from '@fleetbase/ember-ui/utils/window-loading';
import { SPLIT_KEY_STEP, SPLIT_LIMITS, SPLIT_GAP } from '@fleetbase/ember-ui/components/layout/canvas/split';
import { toggleSplitMaximized } from '@fleetbase/ember-ui/components/layout/canvas';
import { shellState } from '@fleetbase/ember-ui/services/shell';
import { run } from '@ember/runloop';

const SPLIT = { url: '/fleet-ops/scheduler', title: 'Scheduler', ratio: 0.6, focus: 'main' };

/** The pane instance's router: it moves when told to and says so. */
class PaneRouter extends EmberObject.extend(Evented) {
    transitions = [];

    transitionTo(url) {
        this.transitions.push(url);
        this.currentURL = url;
        this.trigger('routeDidChange');
    }
}

/**
 * Stands in for `bootSplitPane`: records the boot, draws a page into the pane
 * and returns an instance with a router and a context bar.
 */
function fakeBoot(context, { fail = false, crumbs = [{ label: 'Fleet-Ops' }, { label: 'Scheduler' }], page = '<p class="pane-page" data-window-claim>pane page</p>' } = {}) {
    return async (owner, element, url) => {
        context.booted.push({ owner, url });
        if (fail) {
            throw new Error('no such page');
        }

        const router = PaneRouter.create({ currentURL: url });
        const contextBar = { crumbs };
        context.paneRouter = router;
        context.paneContextBar = contextBar;
        element.innerHTML = page;

        return (context.paneInstance = {
            isDestroyed: false,
            lookup(name) {
                return { 'service:router': router, 'service:context-bar': contextBar }[name] ?? null;
            },
            destroy() {
                this.isDestroyed = true;
                context.destroyed++;
            },
        });
    };
}

/** The pane boots asynchronously: wait until it has, or has failed to. */
async function waitForPane(context) {
    await waitUntil(() => context.booted.length > 0 && !find('[data-test-pane-subtitle]')?.textContent.includes('loading'));
    await settled();
}

/** Makes the browser prefer reduced motion; returns what restores it. */
function preferReducedMotion() {
    const real = window.matchMedia;
    window.matchMedia = (query) =>
        query.includes('prefers-reduced-motion')
            ? { matches: true, media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }
            : real.call(window, query);
    return () => (window.matchMedia = real);
}

function splitCalls(workspace) {
    return workspace.calls.filter(([method]) => method.toLowerCase().includes('split'));
}

module('Integration | Component | layout/canvas/split', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);

    hooks.beforeEach(function () {
        this.owner.register('service:workspace', WorkspaceStub);
        this.workspace = this.owner.lookup('service:workspace');
        this.booted = [];
        this.destroyed = 0;
        this.boot = fakeBoot(this);
        this.setSplit = (split) => this.workspace.setSplit(split);
        shellState.splitMaximizedTabId = null;
    });

    hooks.afterEach(function () {
        shellState.splitMaximizedTabId = null;
    });

    module('Layout::Canvas', function () {
        test('without a split the stage is the whole canvas and nothing else renders', async function (assert) {
            await render(hbs`<Layout::Canvas><p class="page">Orders</p></Layout::Canvas>`);
            assert.dom('.fb-canvas').doesNotHaveClass('is-split');
            assert.dom('.fb-canvas-stage').doesNotHaveAttribute('aria-label');
            assert.dom('[data-test-split-main-header]').doesNotExist();
            assert.dom('[data-test-split-pane]').doesNotExist();
            assert.dom('[data-test-split-separator]').doesNotExist();
        });

        test('a split pane instance never splits again', async function (assert) {
            this.owner.register(SPLIT_PANE, { url: '/x' }, { instantiate: false });
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas />`);
            assert.dom('.fb-canvas').doesNotHaveClass('is-split');
        });

        test('with a split the stage stays whole, its map behind both windows', async function (assert) {
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas @splitBoot={{this.boot}}><p class="page">Orders</p></Layout::Canvas>`);

            assert.dom('.fb-canvas').hasClass('is-split').hasClass('is-main-focused');
            assert.strictEqual(find('.fb-canvas').style.getPropertyValue('--fb-split-ratio').trim(), '0.6');
            assert.dom('.fb-canvas-stage').hasClass('is-focused').doesNotHaveAttribute('aria-label');
            assert.dom('[data-test-split-main-header]').doesNotExist('the page window has its own bar');
            assert.dom('.fb-canvas-stage .fb-canvas-backdrop .fb-canvas-backdrop-host').exists('the map stays');
            assert.dom('.fb-canvas-stage .page').hasText('Orders', 'the page stays in the stage');
        });

        test('the guide opens beside the page as the right window, the page keeping 62%', async function (assert) {
            const docs = this.owner.lookup('service:docs-panel');
            await render(hbs`<Layout::Canvas><p class="page">Orders</p></Layout::Canvas>`);

            assert.ok(docs.besideHost, 'the canvas hosts the guide');
            assert.dom('.fb-canvas').doesNotHaveClass('is-docs-beside').doesNotHaveClass('is-split');
            assert.strictEqual(find('.fb-canvas').style.getPropertyValue('--fb-split-ratio'), '', 'no split share while closed');
            assert.dom('[data-test-docs-window]').doesNotExist();

            docs.open('https://example.com/help', { title: 'Orders guide' });
            await settled();

            assert.true(docs.isBeside);
            assert.dom('.fb-canvas').hasClass('is-split').hasClass('is-docs-beside');
            assert.strictEqual(find('.fb-canvas').style.getPropertyValue('--fb-split-ratio').trim(), '0.62');
            assert.dom('[data-test-docs-window] [data-test-pane-title]').hasText('Orders guide');
            assert.dom('.fb-canvas-stage .page').hasText('Orders', 'the page stays in the stage');

            await click('[data-test-docs-window-close]');
            assert.dom('.fb-canvas').doesNotHaveClass('is-docs-beside');
            assert.dom('[data-test-docs-window]').doesNotExist();

            await clearRender();
            assert.strictEqual(docs.besideHost, null, 'an unmounted canvas hosts nothing');
        });

        test('with a split open the guide does not take the right window', async function (assert) {
            const docs = this.owner.lookup('service:docs-panel');
            this.setSplit({ ...SPLIT });
            docs.open('https://example.com/help', { title: 'Orders guide' });

            await render(hbs`<Layout::Canvas @splitBoot={{this.boot}} />`);

            assert.false(docs.isBeside, 'it stays the classic overlay');
            assert.dom('.fb-canvas').doesNotHaveClass('is-docs-beside');
            assert.strictEqual(find('.fb-canvas').style.getPropertyValue('--fb-split-ratio').trim(), '0.6');
            assert.dom('[data-test-docs-window]').doesNotExist();
            await waitForPane(this);
        });

        test('a split pane never hosts the guide', async function (assert) {
            const docs = this.owner.lookup('service:docs-panel');
            this.owner.register(SPLIT_PANE, { url: '/x' }, { instantiate: false });
            docs.open('https://example.com/help');

            await render(hbs`<Layout::Canvas />`);

            assert.strictEqual(docs.besideHost, null);
            assert.dom('.fb-canvas').doesNotHaveClass('is-docs-beside');
            assert.dom('[data-test-docs-window]').doesNotExist();

            await clearRender();
            assert.strictEqual(docs.besideHost, null);
        });

        test('a split pane has no map of its own', async function (assert) {
            this.owner.register(SPLIT_PANE, { url: '/x' }, { instantiate: false });
            await render(hbs`<Layout::Canvas><p class="page">Scheduler</p></Layout::Canvas>`);
            assert.dom('.fb-canvas-backdrop').exists();
            assert.dom('.fb-canvas-backdrop-host').doesNotExist();
            assert.dom('.page').exists();
        });

        test('the divider and the right window sit right of the main share of the content area', async function (assert) {
            this.setSplit({ ...SPLIT });
            await render(hbs`<div class="host"><Layout::Canvas @splitBoot={{this.boot}} /></div>`);
            const host = find('.host');
            host.style.width = '1440px';
            host.style.height = '900px';
            await settled();

            // Offsets, not client rects: the test container is zoomed.
            const canvas = find('.fb-canvas');
            const separator = find('[data-test-split-separator]');
            const pane = find('[data-test-split-pane]');
            const right = (element) => element.offsetLeft + element.offsetWidth;
            const main = Math.round((1440 - 72 - 12 - SPLIT_GAP) * 0.6);

            assert.strictEqual(find('.fb-canvas-stage').offsetWidth, 1440, 'the stage spans the canvas');
            assert.strictEqual(separator.offsetLeft, 72 + main, 'the divider follows 60% of the room after it');
            assert.strictEqual(separator.offsetWidth, SPLIT_GAP);
            assert.strictEqual(pane.offsetLeft, right(separator), 'then the right window');
            assert.strictEqual(pane.offsetTop, 64);
            assert.strictEqual(canvas.clientWidth - right(pane), 12, 'up to the right inset');
            assert.strictEqual(canvas.clientHeight - pane.offsetTop - pane.offsetHeight, 80, 'above the taskbar');
            assert.strictEqual(getComputedStyle(pane).borderRadius, '14px');
            assert.notStrictEqual(getComputedStyle(pane).transform, 'none', 'it contains what its page fixes to the screen');
        });

        test('maximizing keeps the right window alive but hidden, per tab', async function (assert) {
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas @splitBoot={{this.boot}} />`);

            run(() => toggleSplitMaximized(this.workspace));
            await settled();
            assert.dom('.fb-canvas').hasClass('is-split-maximized');
            assert.dom('[data-test-split-pane]').exists('the pane stays alive');
            assert.strictEqual(getComputedStyle(find('[data-test-split-pane]')).visibility, 'hidden');

            this.workspace.focusTab('scheduler');
            this.setSplit({ ...SPLIT });
            await settled();
            assert.dom('.fb-canvas').doesNotHaveClass('is-split-maximized', 'maximizing is per tab');

            this.workspace.focusTab('orders-map');
            await settled();
            assert.dom('.fb-canvas').hasClass('is-split-maximized');
            run(() => toggleSplitMaximized(this.workspace));
            await settled();
            assert.dom('.fb-canvas').doesNotHaveClass('is-split-maximized');

            run(() => toggleSplitMaximized(null));
            assert.strictEqual(shellState.splitMaximizedTabId, null, 'no workspace, nothing to maximize');
        });

        test('pointing at a pane focuses it', async function (assert) {
            this.setSplit({ ...SPLIT, focus: 'split' });
            await render(hbs`<Layout::Canvas @splitBoot={{this.boot}} />`);
            assert.dom('.fb-canvas-stage').doesNotHaveClass('is-focused');
            assert.dom('.fb-canvas').doesNotHaveClass('is-main-focused');
            assert.dom('[data-test-split-pane]').hasClass('is-focused').hasAttribute('aria-label', 'Right pane: Scheduler (focused)');

            await triggerEvent('.fb-canvas-stage', 'pointerdown');
            assert.deepEqual(splitCalls(this.workspace).slice(-1), [['updateSplit', { focus: 'main' }]]);
            assert.dom('.fb-canvas-stage').hasClass('is-focused');

            await triggerEvent('.fb-canvas-stage', 'pointerdown');
            assert.deepEqual(splitCalls(this.workspace).slice(-1), [['updateSplit', { focus: 'main' }]], 'already focused: no change');

            await triggerEvent('[data-test-split-pane]', 'pointerdown');
            assert.deepEqual(splitCalls(this.workspace).slice(-1), [['updateSplit', { focus: 'split' }]]);
            const count = splitCalls(this.workspace).length;
            await focus('[data-test-split-close]');
            assert.strictEqual(splitCalls(this.workspace).length, count, 'focusing inside the focused pane changes nothing');
        });
    });

    module('the right pane', function () {
        test('a map page in the right window says its map is the one behind, and offers the main window', async function (assert) {
            this.setSplit({ ...SPLIT });
            this.boot = fakeBoot(this, { page: '<p class="pane-page">map tools</p>' });
            await render(hbs`<Layout::Canvas @splitBoot={{this.boot}} />`);
            await waitForPane(this);

            assert.dom('[data-test-split-map-note]').isVisible().containsText('Scheduler is a map page');
            await click('[data-test-split-map-note-open]');
            assert.deepEqual(splitCalls(this.workspace).pop(), ['openSplitAsTab']);
        });

        test('a window page in the right window has no map note', async function (assert) {
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas @splitBoot={{this.boot}} />`);
            await waitForPane(this);

            assert.dom('[data-test-split-map-note]').isNotVisible();
        });

        test('it boots the split page into its body and names it from the page', async function (assert) {
            this.setSplit({ ...SPLIT, title: null });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);

            assert.strictEqual(this.booted.length, 1);
            assert.strictEqual(this.booted[0].owner, this.owner, 'a second instance of this application');
            assert.strictEqual(this.booted[0].url, '/fleet-ops/scheduler');
            assert.dom('[data-test-split-pane-body] .pane-page').hasText('pane page');
            assert.dom('[data-test-split-pane-header] [data-test-pane-title]').hasText('Scheduler', 'the last crumb of the pane');
            assert.deepEqual(splitCalls(this.workspace), [
                ['updateSplit', { url: '/fleet-ops/scheduler' }],
                ['updateSplit', { title: 'Scheduler' }],
            ]);
        });

        test('it shows the split title or URL until the page names itself, and says it is loading', async function (assert) {
            let resolve;
            this.slowBoot = (...args) => new Promise((done) => (resolve = () => done(this.boot(...args))));
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.slowBoot}} />`);
            assert.dom('[data-test-pane-title]').hasText('Scheduler');
            assert.dom('[data-test-pane-subtitle]').hasText('loading…');
            assert.dom('[data-test-split-pane-skeleton] > [role="status"]').hasAttribute('data-skeleton-view', 'window-table', "a window's table while it loads");
            assert.dom('[data-test-split-map-note]').doesNotExist();

            this.setSplit({ ...SPLIT, title: null });
            await settled();
            assert.dom('[data-test-pane-title]').hasText('/fleet-ops/scheduler');
            resolve();
            await settled();
            assert.dom('[data-test-pane-subtitle]').doesNotExist();
            assert.dom('[data-test-split-pane-skeleton]').doesNotExist();
        });

        test("a pane moving to another page shows that page's shape until it arrives, and none for an aborted move", async function (assert) {
            this.setSplit({ ...SPLIT, url: '/fleet-ops/manage/drivers/driver_qT49LFY3yn' });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);
            assert.dom('[data-test-split-pane-skeleton]').doesNotExist();

            const transition = (to, from = 'a') => {
                const settledBy = [];
                return { to: { name: to }, from: { name: from }, finally: (callback) => settledBy.push(callback), settle: () => settledBy.forEach((callback) => callback()) };
            };

            const move = transition('b');
            this.paneRouter.trigger('routeWillChange', move);
            await settled();
            assert.dom('[data-test-pane-subtitle]').hasText('loading…');
            assert.dom('[data-test-split-pane-skeleton] .ui-skeleton-page').hasAttribute('data-skeleton-view', 'panel', "a record's shape");
            this.paneRouter.trigger('routeDidChange');
            move.settle();
            await settled();
            assert.dom('[data-test-split-pane-skeleton]').doesNotExist();

            const aborted = transition('c');
            const next = transition('d');
            this.paneRouter.trigger('routeWillChange', aborted);
            this.paneRouter.trigger('routeWillChange', next);
            aborted.settle();
            await settled();
            assert.dom('[data-test-split-pane-skeleton]').exists('an earlier, aborted move does not end a later one');
            next.settle();
            await settled();
            assert.dom('[data-test-split-pane-skeleton]').doesNotExist('the last move settled without arriving');

            this.paneRouter.trigger('routeWillChange', transition('a', 'a'));
            this.paneRouter.trigger('routeWillChange', {});
            await settled();
            assert.dom('[data-test-split-pane-skeleton]').doesNotExist('query params, or no destination, are no move');
        });

        test('crumbs with a tab title, and none at all', async function (assert) {
            this.boot = fakeBoot(this, { crumbs: [{ label: 'Orders', tabTitle: 'Orders · Map' }] });
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);
            assert.dom('[data-test-pane-title]').hasText('Orders · Map');

            this.paneContextBar.crumbs = null;
            this.paneRouter.transitionTo('/fleet-ops/scheduler');
            await settled();
            assert.dom('[data-test-pane-title]').hasText('Orders · Map', 'the saved title, without crumbs');
        });

        test('as the pane moves, the split follows it', async function (assert) {
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);
            this.workspace.calls = [];

            this.paneContextBar.crumbs = [{ label: 'Fleet-Ops' }, { label: 'Fleet Schedule' }];
            this.paneRouter.transitionTo('/fleet-ops/scheduler/fleet-schedule');
            await settled();
            assert.deepEqual(splitCalls(this.workspace), [
                ['updateSplit', { url: '/fleet-ops/scheduler/fleet-schedule' }],
                ['updateSplit', { title: 'Fleet Schedule' }],
            ]);
            assert.deepEqual(this.paneRouter.transitions, ['/fleet-ops/scheduler/fleet-schedule'], 'no second transition for its own move');

            this.workspace.calls = [];
            this.paneRouter.currentURL = 'about:blank';
            this.paneRouter.trigger('routeDidChange');
            await settled();
            assert.deepEqual(splitCalls(this.workspace), [], 'a URL that is not a path is not kept');
        });

        test('pointing the split elsewhere moves the pane', async function (assert) {
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);

            this.setSplit({ ...SPLIT, url: '/fleet-ops/operations/orders' });
            await settled();
            assert.deepEqual(this.paneRouter.transitions, ['/fleet-ops/operations/orders']);
            assert.strictEqual(this.booted.length, 1, 'the same instance');
        });

        test("the pane header is the pane page's window bar: its own controls land there", async function (assert) {
            this.setSplit({ ...SPLIT });
            this.show = true;
            await render(hbs`{{#if this.show}}<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />{{/if}}`);
            await waitForPane(this);

            const slot = find('[data-test-split-pane-header] [data-test-split-pane-controls]');
            assert.strictEqual(windowControlsSlot(this.paneInstance).element, slot, 'the pane instance fills the header');
            assert.strictEqual(windowControlsSlot(this.owner).element, null, 'not the main window bar');

            this.set('show', false);
            await settled();
            assert.strictEqual(windowControlsSlot(this.paneInstance).element, null, 'let go with the pane');
        });

        test('own tab and close; the instance goes with the pane', async function (assert) {
            this.setSplit({ ...SPLIT });
            this.show = true;
            await render(hbs`{{#if this.show}}<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />{{/if}}`);
            await waitForPane(this);

            assert.dom('[data-test-split-own-tab]').hasText('↗ Own tab').hasAttribute('aria-label', 'Open as its own tab');
            await click('[data-test-split-own-tab]');
            assert.deepEqual(splitCalls(this.workspace).slice(-1), [['openSplitAsTab']]);

            assert.dom('[data-test-split-close]').hasText('×').hasAttribute('aria-label', 'Close pane');
            const count = splitCalls(this.workspace).length;
            click('[data-test-split-close]');
            await waitUntil(() => shellState.splitClosing === 'split');
            assert.strictEqual(splitCalls(this.workspace).length, count, 'the pane slides out first, the main window growing into its place');
            await settled();
            assert.deepEqual(splitCalls(this.workspace).slice(-1), [['closeSplit']]);
            assert.strictEqual(shellState.splitClosing, null);

            const body = find('[data-test-split-pane-body]');
            this.set('show', false);
            await settled();
            assert.strictEqual(this.destroyed, 1, 'the pane instance is destroyed');
            assert.strictEqual(body.childElementCount, 1, 'its page is left for the instance to remove as it goes');
        });

        test('a record of the main window’s list fills the right window and docks back over it (D)', async function (assert) {
            const moved = [];
            this.owner.lookup('service:router').transitionTo = (url) => moved.push(url);
            this.workspace.tabs = this.workspace.tabs.map((tab) => (tab.id === 'orders-map' ? { ...tab, url: '/fleet-ops/manage/drivers' } : tab));
            this.setSplit({ ...SPLIT, url: '/fleet-ops/manage/drivers/d1', title: 'Mira Driver' });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);

            assert.dom('[data-test-split-pane]').hasClass('is-record');
            assert.dom('[data-test-split-dock]').hasText('↙ Dock back').hasAttribute('aria-label', 'Dock back: show it over the list');
            await click('[data-test-split-dock]');
            assert.deepEqual(splitCalls(this.workspace).slice(-1), [['closeSplit']]);
            assert.deepEqual(moved, ['/fleet-ops/manage/drivers/d1'], 'the main window goes to the record, its sheet over the list');
        });

        test('↗ on a record opens it in a window of its own, not as a page over its list', async function (assert) {
            this.workspace.tabs = this.workspace.tabs.map((tab) => (tab.id === 'orders-map' ? { ...tab, url: '/fleet-ops/manage/drivers' } : tab));
            this.setSplit({ ...SPLIT, url: '/fleet-ops/manage/drivers/d1', title: 'Mira Driver' });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);

            assert.dom('[data-test-split-own-tab]').hasText('↗ Own window').hasAttribute('aria-label', 'Open as its own window');
            await click('[data-test-split-own-tab]');
            const calls = this.workspace.calls.filter(([method]) => ['closeSplit', 'openRecordWindow', 'openSplitAsTab'].includes(method));
            assert.deepEqual(calls, [['closeSplit'], ['openRecordWindow', '/fleet-ops/manage/drivers/d1', { title: 'Scheduler' }]]);
        });

        test('a page that is no record of the main window’s has no dock back', async function (assert) {
            this.workspace.tabs = this.workspace.tabs.map((tab) => (tab.id === 'orders-map' ? { ...tab, url: '/fleet-ops/manage/drivers' } : tab));
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);

            assert.dom('[data-test-split-pane]').doesNotHaveClass('is-record');
            assert.dom('[data-test-split-dock]').doesNotExist();
        });

        test('a pane closed while it boots destroys the instance it gets', async function (assert) {
            let resolve;
            this.slowBoot = (...args) => new Promise((done) => (resolve = () => done(this.boot(...args))));
            this.setSplit({ ...SPLIT });
            this.show = true;
            await render(hbs`{{#if this.show}}<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.slowBoot}} />{{/if}}`);
            this.set('show', false);
            await settled();
            resolve();
            await settled();
            assert.strictEqual(this.destroyed, 1);
        });

        test('a page that cannot open says so', async function (assert) {
            this.boot = fakeBoot(this, { fail: true });
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);
            assert.dom('[data-test-split-pane-error]').hasText('This page could not open here: no such page');
            assert.dom('[data-test-pane-subtitle]').doesNotExist();
        });
        test('without a boot of its own it boots this application into the pane, and parks the instance when the pane goes', async function (assert) {
            this.setSplit({ ...SPLIT, url: '/components' });
            this.show = true;
            await render(hbs`{{#if this.show}}<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} />{{/if}}`);
            await waitUntil(() => !find('[data-test-pane-subtitle]'), { timeout: 10000 });
            await settled();

            const root = find('[data-test-split-pane-body] .fb-split-pane-root');
            assert.ok(root?.childElementCount > 0, 'the page rendered in the pane');
            assert.deepEqual(splitCalls(this.workspace)[0], ['updateSplit', { url: '/components' }], 'the split follows the pane');

            this.set('show', false);
            await settled();
            assert.false(document.body.contains(root), 'parked out of the document, for the next split');
            discardParkedSplitPane(this.owner);
            await settled();
        });

        test('a split saved before its page said where it opens here is moved there first', async function (assert) {
            this.workspace.splitUrlFor = (url) => `${url}/table`;
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);

            assert.deepEqual(splitCalls(this.workspace)[0], ['updateSplit', { url: '/fleet-ops/scheduler/table' }]);
            assert.strictEqual(this.booted[0].url, '/fleet-ops/scheduler/table');
        });

        test('while it loads, the pane draws the skeleton its page registered, and copes with a router that cannot say', async function (assert) {
            const undo = registerWindowSkeleton('console.fleet-ops.operations.scheduler', 'timeline');
            const router = this.owner.lookup('service:router');
            this.slowBoot = () => new Promise(() => {});
            this.setSplit({ ...SPLIT });
            router.recognize = () => ({ name: 'console.fleet-ops.operations.scheduler.index' });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.slowBoot}} />`);
            assert.dom('[data-test-split-pane-skeleton] > [role="status"]').hasAttribute('data-skeleton-view', 'window-timeline', 'its own shape');

            router.recognize = () => null;
            this.setSplit({ ...SPLIT, url: '/fleet-ops/a' });
            await settled();
            assert.dom('[data-test-split-pane-skeleton] > [role="status"]').hasAttribute('data-skeleton-view', 'window-table', 'an unknown page: a table');

            router.recognize = () => {
                throw new Error('no route');
            };
            this.setSplit({ ...SPLIT, url: '/fleet-ops/b' });
            await settled();
            assert.dom('[data-test-split-pane-skeleton] > [role="status"]').hasAttribute('data-skeleton-view', 'window-table', 'a URL the router rejects: a table');

            router.recognize = undefined;
            this.setSplit({ ...SPLIT, url: '/fleet-ops/c' });
            await settled();
            assert.dom('[data-test-split-pane-skeleton] > [role="status"]').hasAttribute('data-skeleton-view', 'window-table', 'a router that cannot recognize: a table');

            this.setSplit({ ratio: 0.5, focus: 'main' });
            await settled();
            assert.dom('[data-test-pane-title]').hasText('', 'no title, no URL: nothing to name it');
            assert.dom('[data-test-split-pane-skeleton] > [role="status"]').hasAttribute('data-skeleton-view', 'window-table');
            undo();
        });

        test('a boot that fails with something other than an Error says what it was', async function (assert) {
            const reason = { toString: () => 'offline' };
            this.boot = async () => {
                throw reason;
            };
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitUntil(() => find('[data-test-split-pane-error]'));
            assert.dom('[data-test-split-pane-error]').hasText('This page could not open here: offline');
        });

        test('the place in the main top row is lent to the pane as it comes and goes, booted or not', async function (assert) {
            let resolve;
            this.slowBoot = (...args) => new Promise((done) => (resolve = () => done(this.boot(...args))));
            this.centerSlot = document.createElement('div');
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.slowBoot}} @centerSlot={{this.centerSlot}} />`);
            assert.ok(this.centerSlot.querySelector('[data-test-split-pane-switch]'), 'drawn before the pane boots');
            this.set('centerSlot', null);
            await settled();

            resolve();
            await waitForPane(this);
            assert.strictEqual(paneCenterSlot(this.paneInstance), null, 'nothing to lend');

            const slot = document.createElement('div');
            this.set('centerSlot', slot);
            await settled();
            assert.strictEqual(paneCenterSlot(this.paneInstance), slot.querySelector('[data-test-split-pane-switch]'), 'lent to the booted pane');
            this.set('centerSlot', null);
            await settled();
            assert.strictEqual(paneCenterSlot(this.paneInstance), null, 'taken back');
        });

        test('a split gone from under the pane: its moves keep no title, and × does nothing', async function (assert) {
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);

            this.setSplit(null);
            await settled();
            this.workspace.calls = [];
            this.paneRouter.transitionTo('/fleet-ops/elsewhere');
            await settled();
            assert.deepEqual(splitCalls(this.workspace), [['updateSplit', { url: '/fleet-ops/elsewhere' }]], 'no title saved');

            await click('[data-test-split-close]');
            assert.strictEqual(shellState.splitClosing, null);
            assert.deepEqual(splitCalls(this.workspace), [['updateSplit', { url: '/fleet-ops/elsewhere' }]]);
        });

        test('× with reduced motion closes the pane at once; a second × while one closes does nothing', async function (assert) {
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);

            shellState.splitClosing = 'main';
            await click('[data-test-split-close]');
            assert.false(
                splitCalls(this.workspace).some(([method]) => method === 'closeSplit'),
                'the other window is closing'
            );
            shellState.splitClosing = null;

            const restore = preferReducedMotion();
            try {
                await click('[data-test-split-close]');
            } finally {
                restore();
            }
            assert.deepEqual(splitCalls(this.workspace).slice(-1), [['closeSplit']]);
            assert.strictEqual(shellState.splitClosing, null, 'no slide');
        });

        test('a pane whose tab is left while it slides out stays with that tab', async function (assert) {
            this.setSplit({ ...SPLIT });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);

            click('[data-test-split-close]');
            await waitUntil(() => shellState.splitClosing === 'split');
            shellState.splitClosing = null;
            this.workspace.activeTabId = 'order';
            await settled();

            assert.false(
                splitCalls(this.workspace).some(([method]) => method === 'closeSplit'),
                'the tab now in front has no split to close'
            );
            assert.strictEqual(shellState.splitClosing, null);
        });

        test('its divider steps from the middle when the split has no ratio, and drags only beside a stage', async function (assert) {
            this.setSplit({ url: '/fleet-ops/scheduler', title: 'Scheduler', focus: 'main' });
            await render(hbs`<Layout::Canvas::Split @split={{this.workspace.activeTab.split}} @workspace={{this.workspace}} @boot={{this.boot}} />`);
            await waitForPane(this);
            this.workspace.calls = [];

            await triggerKeyEvent('[data-test-split-separator]', 'keydown', 'ArrowRight');
            assert.deepEqual(splitCalls(this.workspace), [['updateSplit', { ratio: 0.5 + SPLIT_KEY_STEP }]]);

            await triggerEvent('[data-test-split-separator]', 'pointerdown', { pointerId: 1, clientX: 100 });
            assert.dom('[data-test-split-separator]').doesNotHaveClass('is-dragging', 'no main window to measure from');
        });
    });

    module('the divider', function (hooks) {
        hooks.beforeEach(async function () {
            this.setSplit({ ...SPLIT });
            await render(hbs`<div class="host"><Layout::Canvas @splitBoot={{this.boot}} /></div>`);
            await waitForPane(this);
            this.ratios = () =>
                splitCalls(this.workspace)
                    .filter(([, changes]) => changes && 'ratio' in changes)
                    .map(([, changes]) => changes.ratio);
        });

        test('it is a labelled, focusable separator', async function (assert) {
            assert
                .dom('[data-test-split-separator]')
                .hasAttribute('role', 'separator')
                .hasAttribute('aria-orientation', 'vertical')
                .hasAttribute('aria-label', 'Resize panes, 60 / 40')
                .hasAttribute('aria-valuenow', '60')
                .hasAttribute('aria-valuemin', '25')
                .hasAttribute('aria-valuemax', '75')
                .hasAttribute('tabindex', '0');
        });

        test('arrows move it by a step, Home and End to the limits', async function (assert) {
            assert.strictEqual(SPLIT_KEY_STEP, 0.05);
            assert.deepEqual(SPLIT_LIMITS, { min: 0.25, max: 0.75 });

            await triggerKeyEvent('[data-test-split-separator]', 'keydown', 'ArrowLeft');
            assert.dom('[data-test-split-separator]').hasAttribute('aria-label', 'Resize panes, 55 / 45');
            await triggerKeyEvent('[data-test-split-separator]', 'keydown', 'ArrowRight');
            await triggerKeyEvent('[data-test-split-separator]', 'keydown', 'Home');
            await triggerKeyEvent('[data-test-split-separator]', 'keydown', 'End');
            await triggerKeyEvent('[data-test-split-separator]', 'keydown', 'End');
            await triggerKeyEvent('[data-test-split-separator]', 'keydown', 'ArrowRight');
            await triggerKeyEvent('[data-test-split-separator]', 'keydown', 'Enter');

            const ratios = this.ratios().map((ratio) => Math.round(ratio * 100) / 100);
            assert.deepEqual(ratios, [0.55, 0.6, 0.25, 0.75, 0.75, 0.75], 'clamped at the limits; other keys do nothing');
        });

        test('dragging it sets the ratio from the pointer', async function (assert) {
            const host = find('.host');
            host.style.width = '1440px';
            host.style.height = '900px';
            await settled();

            const separator = find('[data-test-split-separator]');
            const stage = find('.fb-canvas-content').getBoundingClientRect();
            const pane = find('[data-test-split-pane]').getBoundingClientRect();
            const width = pane.right - stage.left - SPLIT_GAP;

            await triggerEvent(separator, 'pointermove', { clientX: 500, pointerId: 1 });
            assert.deepEqual(this.ratios(), [], 'no drag yet');

            await triggerEvent(separator, 'pointerdown', { clientX: separator.getBoundingClientRect().left + 5, pointerId: 1 });
            assert.dom(separator).hasClass('is-dragging');
            const x = stage.left + width / 2 + SPLIT_GAP / 2;
            await triggerEvent(separator, 'pointermove', { clientX: x, pointerId: 1 });
            assert.strictEqual(Math.round(this.ratios().pop() * 100), 50, 'the middle is 50 / 50');
            await triggerEvent(separator, 'pointermove', { clientX: 0, pointerId: 1 });
            assert.strictEqual(this.ratios().pop(), SPLIT_LIMITS.min, 'clamped');

            await triggerEvent(separator, 'pointerup', { pointerId: 1 });
            assert.dom(separator).doesNotHaveClass('is-dragging');
            const count = this.ratios().length;
            await triggerEvent(separator, 'pointermove', { clientX: x, pointerId: 1 });
            await triggerEvent(separator, 'pointerup', { pointerId: 1 });
            assert.strictEqual(this.ratios().length, count, 'nothing after the drag ends');
        });
    });
});
