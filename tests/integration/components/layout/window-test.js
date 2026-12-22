import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, clearRender, click, doubleClick, find, findAll, settled, triggerEvent, triggerKeyEvent, focus, waitFor } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { shellState } from '@fleetbase/ember-ui/services/shell';
import { SPLIT_PANE } from '@fleetbase/ember-ui/utils/split-pane';
import LayoutWindowComponent, { MAXIMIZED, SNAP_EDGE, SNAP_ZONES, zoneAt } from '@fleetbase/ember-ui/components/layout/window';
import { registerPageSizedWindow, resetPageSizedWindows } from '@fleetbase/ember-ui/utils/window-sizing';
import { RouterStub, setupShellStubs, stubHeaderMenuItems } from '../../../helpers/shell-stubs';
import { WorkspaceStub } from '../../../helpers/workspace-stub';
import { registerWindowDocs, resetWindowDocs } from '@fleetbase/ember-ui/utils/window-docs';

/**
 * Stands in for ResizeObserver, so a test says when the bar has resized: a
 * page out of sight (a test runner in the background) runs no observers.
 */
function stubResizeObserver(hooks) {
    let real;
    hooks.beforeEach(function () {
        real = window.ResizeObserver;
        const observers = (this.resizeObservers = []);
        window.ResizeObserver = class {
            constructor(callback) {
                this.callback = callback;
                observers.push(this);
            }
            observe() {}
            disconnect() {
                observers.splice(observers.indexOf(this), 1);
            }
        };
        this.resized = async () => {
            await settled();
            observers.forEach((observer) => observer.callback([]));
            await settled();
        };
    });
    hooks.afterEach(function () {
        window.ResizeObserver = real;
    });
}

/** A page that claims the frame, as a table layout does. */
const PAGE = hbs`
    <div class="area" style="position: relative; width: 1000px; height: 600px">
        <Layout::Window>
            <div class="page" {{window-claim this.claims}}>Page</div>
        </Layout::Window>
    </div>
`;

/** A router whose transitions announce themselves, as Ember's do. */
class EventedRouter extends RouterStub {
    listeners = { routeWillChange: new Set(), routeDidChange: new Set() };
    on(name, fn) {
        this.listeners[name]?.add(fn);
    }
    /** Refuses a listener that was never added, as Ember's router does in development. */
    off(name, fn) {
        if (this.listeners[name] && !this.listeners[name].delete(fn)) {
            throw new Error(`attempted to remove a ${name} listener which did not exist`);
        }
    }
    transitionTo(...args) {
        this.listeners.routeWillChange.forEach((fn) => fn());
        return super.transitionTo(...args);
    }
    /** Announces a transition from one route to another; it settles with `settle()`. */
    leave(from, to, { queryParamsOnly = false } = {}) {
        let done;
        const transition = { from: { name: from }, to: { name: to }, queryParamsOnly, finally: (fn) => (done = fn) };
        this.listeners.routeWillChange.forEach((fn) => fn(transition));
        return { transition, settle: () => done?.() };
    }
    arrive(transition) {
        [...this.listeners.routeDidChange].forEach((fn) => fn(transition));
    }
}

function useEventedRouter(context) {
    context.owner.unregister('service:router');
    context.owner.register('service:router', EventedRouter);
    context.router = context.owner.lookup('service:router');
    context.router.currentRouteName = 'console.fleet-ops.management.drivers.index';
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

/** The window page, in a block that `show` takes away. */
const SHOWN_PAGE = hbs`
    {{#if this.show}}
        <div class="area" style="position: relative; width: {{this.width}}px; height: 600px">
            <Layout::Window>
                <div class="page" {{window-claim true}}>
                    <Layout::Window::Controls>
                        <span class="fb-window-label" style="width: 400px">May 4 – 10</span>
                    </Layout::Window::Controls>
                </div>
            </Layout::Window>
        </div>
    {{/if}}
`;

async function renderPage(context) {
    context.set('claims', true);
    await render(PAGE);
}

/** Drags the title bar from its middle to `(x, y)` relative to the window's area, then drops it unless `drop` is false. */
async function dragBar(x, y, { drop = true } = {}) {
    const bar = find('[data-test-window-bar]');
    const area = find('.fb-window').parentElement.getBoundingClientRect();
    const start = bar.getBoundingClientRect();
    const origin = { clientX: start.left + start.width / 2, clientY: start.top + start.height / 2 };
    await triggerEvent(bar, 'pointerdown', { button: 0, pointerId: 1, ...origin });
    await triggerEvent(bar, 'pointermove', { pointerId: 1, clientX: area.left + x, clientY: area.top + y });
    if (drop) {
        await triggerEvent(bar, 'pointerup', { pointerId: 1, clientX: area.left + x, clientY: area.top + y });
    }
}

module('Integration | Component | layout/window (D)', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);
    stubResizeObserver(hooks);

    hooks.beforeEach(function () {
        shellState.reset();
        shellState.explicitLayout = 'canvas';
        this.owner.register('service:workspace', WorkspaceStub);
        this.workspace = this.owner.lookup('service:workspace');
        this.router.currentRouteName = 'console.fleet-ops.management.drivers.index';
        stubHeaderMenuItems(this.owner, [
            { title: 'Fleet-Ops', route: 'console.fleet-ops' },
            { title: 'Shortcut', route: 'console.fleet-ops.management', _isShortcut: true },
            { title: 'Ledger', route: 'console.ledger' },
        ]);
    });

    hooks.afterEach(function () {
        shellState.reset();
    });

    test('zoneAt snaps the edges: halves at the sides, quarters at their ends, the top fills', function (assert) {
        const rect = { left: 0, top: 0, right: 1000, bottom: 600 };
        assert.strictEqual(SNAP_EDGE, 48);
        assert.strictEqual(zoneAt(10, 300, rect), 'left-half');
        assert.strictEqual(zoneAt(990, 300, rect), 'right-half');
        assert.strictEqual(zoneAt(10, 20, rect), 'top-left');
        assert.strictEqual(zoneAt(990, 20, rect), 'top-right');
        assert.strictEqual(zoneAt(10, 590, rect), 'bottom-left');
        assert.strictEqual(zoneAt(990, 590, rect), 'bottom-right');
        assert.strictEqual(zoneAt(500, 20, rect), MAXIMIZED);
        assert.strictEqual(zoneAt(500, 590, rect), 'bottom-half');
        assert.strictEqual(zoneAt(500, 300, rect), null);
        assert.strictEqual(zoneAt(100, 300, rect, 120), 'left-half', 'the edge is configurable');
        assert.strictEqual(zoneAt(100, 300, rect), null);
        assert.strictEqual(SNAP_ZONES.length, 14);
    });

    test('a page that claims nothing is bare: no bar, no zone, the page in the body', async function (assert) {
        await render(hbs`<Layout::Window><div class="page">Map page</div></Layout::Window>`);

        assert.dom('.fb-window').doesNotHaveClass('is-framed').doesNotHaveAttribute('data-zone').hasClass('fb-canvas-passthrough');
        assert.dom('[data-test-window-bar]').doesNotExist();
        assert.dom('.fb-window-body .page').hasText('Map page');
        assert.false(shellState.hasWindow);
    });

    test("a page's own controls go into its window's bar, before the system controls, and leave with it", async function (assert) {
        this.set('claims', true);
        this.set('show', true);
        await render(hbs`
            <div class="area" style="position: relative; width: 1000px; height: 600px">
                <Layout::Window>
                    <div class="page" {{window-claim this.claims}}>
                        {{#if this.show}}
                            <Layout::Window::Controls @label="Schedule">
                                <button type="button" class="fb-window-tool" data-test-today>Today</button>
                            </Layout::Window::Controls>
                        {{/if}}
                        Page
                    </div>
                </Layout::Window>
            </div>
        `);

        assert.dom('[data-test-window-bar] [data-test-window-controls] [data-test-window-controls-group]').hasAttribute('aria-label', 'Schedule');
        assert.dom('[data-test-window-controls] [data-test-today]').hasText('Today');
        assert.dom('.fb-window-body [data-test-today]').doesNotExist('not in the page');
        const bar = [...find('[data-test-window-bar]').children];
        assert.true(bar.indexOf(find('[data-test-window-overflow]')) > bar.indexOf(find('[data-test-window-title]')), 'after the title');
        assert.true(bar.indexOf(find('[data-test-window-overflow]')) < bar.indexOf(find('.fb-window-spacer')), 'before the system controls');
        assert.dom('[data-test-window-controls]').isVisible('the bar holds them');
        assert.dom('[data-test-window-overflow-toggle]').doesNotExist('so there is no ⋯');

        this.set('show', false);
        await settled();
        assert.dom('[data-test-window-controls]').hasNoText().exists({ count: 1 });
        assert.dom('[data-test-today]').doesNotExist();
    });

    test('controls with @align="end" sit at the right of the bar, just before Split, with the rule between them', async function (assert) {
        this.set('claims', true);
        await render(hbs`
            <div class="area" style="position: relative; width: 1000px; height: 600px">
                <Layout::Window>
                    <div class="page" {{window-claim this.claims}}>
                        <Layout::Window::Controls @label="Store" @align="end">
                            <button type="button" class="fb-window-tool" data-test-switch>Library</button>
                        </Layout::Window::Controls>
                    </div>
                </Layout::Window>
            </div>
        `);

        assert.dom('[data-test-window-controls-group]').hasClass('is-end');
        const bar = find('[data-test-window-bar]');
        const title = find('[data-test-window-title]').getBoundingClientRect();
        const group = find('[data-test-window-controls-group]').getBoundingClientRect();
        assert.strictEqual(getComputedStyle(bar.querySelector('.fb-window-spacer')).display, 'none', "the auto margin takes the spacer's place");
        assert.true(group.left - title.right > 300, 'far from the title');
        const actions = [...bar.querySelectorAll('.fb-window-action, .fb-window-control')].filter((el) => el.getBoundingClientRect().width > 0);
        assert.true(actions.length > 0, 'the bar has window actions');
        assert.true(
            actions.every((el) => el.getBoundingClientRect().left >= group.right),
            'before every window action'
        );
        assert.true(actions[0].getBoundingClientRect().left - group.right < 30, 'right beside the first of them');
        assert.strictEqual(getComputedStyle(find('[data-test-window-controls]'), '::before').order, '1', 'the rule follows them');
    });

    test('controls without @align stay after the title', async function (assert) {
        this.set('claims', true);
        await render(hbs`
            <div class="area" style="position: relative; width: 1000px; height: 600px">
                <Layout::Window>
                    <div class="page" {{window-claim this.claims}}>
                        <Layout::Window::Controls><button type="button" class="fb-window-tool">Today</button></Layout::Window::Controls>
                    </div>
                </Layout::Window>
            </div>
        `);

        assert.dom('[data-test-window-controls-group]').doesNotHaveClass('is-end');
        assert.notStrictEqual(getComputedStyle(find('[data-test-window-bar] .fb-window-spacer')).display, 'none', 'the spacer still pushes the window actions right');
    });

    test('in place, @align="end" still marks the group', async function (assert) {
        await render(hbs`<Layout::Window::Controls @inPlace={{true}} @align="end"><span>Switch</span></Layout::Window::Controls>`);

        assert.dom('[data-test-window-controls-group]').hasClass('is-in-place').hasClass('is-end');
    });

    test('where they do not fit beside the title they fold into ⋯, which opens them as a menu and closes on Escape or when the focus leaves', async function (assert) {
        this.set('claims', true);
        this.set('width', 420);
        await render(hbs`
            <div class="area" style="position: relative; width: {{this.width}}px; height: 600px">
                <Layout::Window>
                    <div class="page" {{window-claim this.claims}}>
                        <Layout::Window::Controls>
                            <button type="button" class="fb-window-tool" data-test-today>Today</button>
                            <span class="fb-window-label" style="width: 400px" data-test-range>May 4 – 10</span>
                        </Layout::Window::Controls>
                        <button type="button" data-test-outside>Outside</button>
                    </div>
                </Layout::Window>
            </div>
        `);
        await waitFor('[data-test-window-overflow-toggle]');

        assert.dom('[data-test-window-controls]').isNotVisible('too narrow to hold them');
        assert.dom('[data-test-window-overflow-toggle]').isVisible().hasAttribute('aria-expanded', 'false');

        await click('[data-test-window-overflow-toggle]');
        assert.dom('[data-test-window-overflow-toggle]').hasAttribute('aria-expanded', 'true');
        assert.dom('[data-test-window-overflow]').hasClass('is-open');
        assert.dom('[data-test-today]').isVisible('open under ⋯');

        const bar = find('[data-test-window-bar]');
        const rect = find('[data-test-range]').getBoundingClientRect();
        await triggerEvent('[data-test-range]', 'pointerdown', { button: 0, pointerId: 1, clientX: rect.left + 2, clientY: rect.top + 2 });
        await triggerEvent(bar, 'pointermove', { pointerId: 1, clientX: rect.left + 5, clientY: rect.top + 200 });
        assert.dom('.fb-window').doesNotHaveClass('is-dragging', 'a press in the controls does not drag the window');
        await triggerEvent(bar, 'pointerup', { pointerId: 1 });

        await triggerKeyEvent('[data-test-today]', 'keydown', 'Enter');
        assert.dom('[data-test-window-overflow]').hasClass('is-open', 'only Escape closes it from the keyboard');
        await triggerKeyEvent('[data-test-today]', 'keydown', 'Escape');
        assert.dom('[data-test-window-overflow]').doesNotHaveClass('is-open');
        assert.dom('[data-test-window-overflow-toggle]').isFocused('focus goes back to ⋯');
        await triggerKeyEvent('[data-test-window-overflow-toggle]', 'keydown', 'Escape');
        assert.dom('[data-test-window-overflow]').doesNotHaveClass('is-open', 'Escape when closed does nothing');

        await click('[data-test-window-overflow-toggle]');
        await focus('[data-test-today]');
        assert.dom('[data-test-window-overflow]').hasClass('is-open', 'the focus moving inside keeps it open');
        await focus('[data-test-outside]');
        assert.dom('[data-test-window-overflow]').doesNotHaveClass('is-open', 'the focus leaving closes it');
        assert.dom('[data-test-window-controls]').isNotVisible();

        await focus('[data-test-window-overflow-toggle]');
        await focus('[data-test-outside]');
        assert.dom('[data-test-window-overflow]').doesNotHaveClass('is-open', 'closed stays closed');

        await click('[data-test-window-overflow-toggle]');
        this.set('width', 1000);
        await this.resized();
        assert.dom('[data-test-window-controls]').isVisible('room again: back in the bar');
        assert.dom('[data-test-window-overflow]').doesNotHaveClass('is-open', 'and the menu is gone');

        this.set('width', 420);
        await this.resized();
        assert.dom('[data-test-window-overflow-toggle]').exists('folded again');
        this.set('width', 440);
        await this.resized();
        assert.dom('[data-test-window-overflow-toggle]').exists('still short of the room they need');
    });

    test('a long title gives way to the controls until it would no longer read', async function (assert) {
        this.set('claims', true);
        this.workspace.tabs[0].title = 'A rather long page title that will not fit beside its controls in this window';
        // 640px: room for the bar's own controls (📖, minimize, snap, close) and the page's 200px one.
        await render(hbs`
            <div class="area" style="position: relative; width: 640px; height: 600px">
                <Layout::Window>
                    <div class="page" {{window-claim this.claims}}>
                        <Layout::Window::Controls><span class="fb-window-label" style="width: 200px" data-test-range>Range</span></Layout::Window::Controls>
                    </div>
                </Layout::Window>
            </div>
        `);
        await this.resized();
        assert.dom('[data-test-window-overflow-toggle]').doesNotExist('the title truncates, the controls stay');
        assert.dom('[data-test-range]').isVisible();
        assert.true(find('[data-test-window-title]').clientWidth >= 96, 'and the title still reads');
    });

    test('a narrow window with no page controls shows no ⋯', async function (assert) {
        this.set('claims', true);
        await render(hbs`
            <div class="area" style="position: relative; width: 420px; height: 600px">
                <Layout::Window><div class="page" {{window-claim this.claims}}>Page</div></Layout::Window>
            </div>
        `);
        await this.resized();
        assert.dom('[data-test-window-overflow-toggle]').doesNotExist();
    });

    test('without a window bar the controls render nowhere, or in place with @inPlace', async function (assert) {
        await render(hbs`
            <Layout::Window>
                <Layout::Window::Controls><button type="button" data-test-hidden>A</button></Layout::Window::Controls>
                <Layout::Window::Controls @inPlace={{true}}><button type="button" data-test-in-place>B</button></Layout::Window::Controls>
            </Layout::Window>
        `);

        assert.dom('[data-test-window-bar]').doesNotExist();
        assert.dom('[data-test-hidden]').doesNotExist();
        assert.dom('.fb-window-body .is-in-place [data-test-in-place]').exists();
    });

    test('📖 opens the page’s guide beside the window, titled for the window, and closes it', async function (assert) {
        const docs = this.owner.lookup('service:docs-panel');
        registerWindowDocs('console.fleet-ops.management', 'fleet-ops/resources/drivers/overview');

        try {
            await renderPage(this);
            assert.dom('[data-test-window-docs]').hasAttribute('aria-pressed', 'false').hasAttribute('aria-label', "Guide: open this page's docs beside it").doesNotHaveClass('is-active');

            await click('[data-test-window-docs]');
            assert.true(docs.isOpen);
            assert.true(docs.url.startsWith('https://www.fleetbase.io/docs/fleet-ops/resources/drivers/overview?'), 'the route’s registered guide');
            assert.strictEqual(docs.title, 'Orders · Map guide');
            assert.strictEqual(docs.source, 'window-bar');
            assert.dom('[data-test-window-docs]').hasAttribute('aria-pressed', 'true').hasAttribute('aria-label', 'Close the guide').hasClass('is-active');

            await click('[data-test-window-docs]');
            assert.false(docs.isOpen, 'pressed again, it closes');
            assert.dom('[data-test-window-docs]').hasAttribute('aria-pressed', 'false');

            resetWindowDocs();
            await click('[data-test-window-docs]');
            assert.true(docs.url.startsWith('https://www.fleetbase.io/docs/?'), 'a page without a guide opens the docs home');
        } finally {
            resetWindowDocs();
        }
    });

    test('a claiming page is framed: the bar names the tab and its module, filling the area', async function (assert) {
        await renderPage(this);

        assert.true(shellState.hasWindow);
        assert.dom('.fb-window').hasClass('is-framed').hasAttribute('data-zone', 'max');
        assert.dom('[data-test-window-title]').hasText('Orders · Map');
        assert.dom('[data-test-window-module]').hasText('fleet-ops');
        assert.strictEqual(find('.fb-window').style.getPropertyValue('--fb-module-color'), '#3b82f6');
        assert.dom('[data-test-window-minimize]').hasAttribute('aria-label', 'Minimize');
        assert.dom('[data-test-window-snap]').hasAttribute('aria-expanded', 'false');
        assert.dom('[data-test-window-close]').hasAttribute('aria-label', 'Close');
        assert.dom('.fb-window-body .page').exists();

        assert.dom('.page').hasAttribute('data-window-claim');
        this.set('claims', false);
        await settled();
        assert.false(shellState.hasWindow, 'releasing the claim unframes the page');
        assert.dom('.page').doesNotHaveAttribute('data-window-claim');
        assert.dom('.fb-window').doesNotHaveClass('is-framed');
        assert.dom('.fb-window-body .page').exists('the page stays where it was');
    });

    test('the claim only counts inside a window body and on the canvas', async function (assert) {
        await render(hbs`<div {{window-claim}}>Sheet</div>`);

        assert.false(shellState.hasWindow, 'outside a window');
        assert.dom('[data-window-claim]').hasText('Sheet', 'but marked, for a split window to read');

        shellState.explicitLayout = 'classic';
        await renderPage(this);
        assert.true(shellState.hasWindow);
        assert.dom('.fb-window').doesNotHaveClass('is-framed', 'the classic shell has no windows');
    });

    test('a split pane does not frame its page', async function (assert) {
        this.owner.register(SPLIT_PANE, { url: '/iam' }, { instantiate: false });
        await renderPage(this);
        assert.dom('.fb-window').doesNotHaveClass('is-framed');
    });

    test('a settings page no module owns names no module, even when its tab came from one', async function (assert) {
        stubHeaderMenuItems(this.owner, [{ title: 'System admin', route: 'console.admin' }]);
        Object.assign(this.workspace.tabs[0], { title: 'Billing', route: 'console.settings.virtual', module: 'System admin' });
        await renderPage(this);

        assert.dom('[data-test-window-title]').hasText('Billing');
        assert.dom('[data-test-window-module]').doesNotExist('Settings › Billing is not part of System admin');

        const [first, ...rest] = this.workspace.tabs;
        this.workspace.tabs = [{ ...first, title: 'Plans', route: 'console.admin.virtual' }, ...rest];
        await settled();
        assert.dom('[data-test-window-module]').hasText('System admin', 'a page of the module keeps its name');
    });

    test('while the next tab loads the bar names it at once and says it is loading', async function (assert) {
        this.workspace.shownTab = this.workspace.tabs.find((tab) => tab.id === 'scheduler');
        this.workspace.isSwitching = true;
        await renderPage(this);

        assert.dom('[data-test-window-title]').hasText(this.workspace.activeTab.title, 'the tab just clicked, not the page still on screen');
        assert.dom('[data-test-window-bar]').hasClass('is-loading').hasAttribute('aria-busy', 'true');
    });

    test('the home tab has no ×, unless × closes a split', async function (assert) {
        this.workspace.activeTab.isHome = true;
        await renderPage(this);
        assert.dom('[data-test-window-close]').doesNotExist();
        assert.dom('[data-test-window-bar]').doesNotHaveClass('is-loading').doesNotHaveAttribute('aria-busy');
    });

    test('without a tab the bar has no controls and the title is empty', async function (assert) {
        this.workspace.activeTabId = null;
        await renderPage(this);

        assert.dom('[data-test-window-title]').hasText('');
        assert.dom('[data-test-window-module]').doesNotExist();
        assert.dom('[data-test-window-minimize]').doesNotExist();
        assert.dom('[data-test-window-close]').doesNotExist();
    });

    test('a record window shows its record alone and docks back (D)', async function (assert) {
        await renderPage(this);
        assert.dom('[data-test-window-dock]').doesNotExist('a plain window has no dock back');

        this.workspace.makeRecordWindow();
        await settled();
        assert.dom('.fb-window').hasClass('is-record');
        assert.dom('[data-test-window-split]').doesNotExist('a record window does not split');
        assert.dom('[data-test-window-dock]').hasText('↙ Dock back').hasAttribute('aria-label', 'Dock back: show it over its list');
        await click('[data-test-window-dock]');
        assert.deepEqual(this.workspace.calls.slice(-1), [['dockRecordWindow', 'orders-map']]);
    });

    test('– minimizes the window to the taskbar: hidden, the page kept', async function (assert) {
        await renderPage(this);
        await click('[data-test-window-minimize]');

        assert.deepEqual(this.workspace.calls, [['minimizeTab', 'orders-map']]);
        assert.dom('.fb-window').hasClass('is-minimized').hasAttribute('aria-hidden', 'true');
        assert.dom('.fb-window-body .page').exists();
    });

    test('▢ opens the snap menu; a zone snaps the window, the current one is pressed', async function (assert) {
        await renderPage(this);
        await click('[data-test-window-snap]');

        assert.dom('[data-test-window-snap]').hasAttribute('aria-expanded', 'true');
        assert.dom('[data-test-window-snap-menu]').hasAttribute('role', 'dialog').hasAttribute('aria-label', 'Snap this window');
        assert.deepEqual(
            findAll('[data-test-window-zone]').map((button) => button.getAttribute('aria-label')),
            SNAP_ZONES.map((entry) => entry.label)
        );
        assert.dom(`[data-test-window-zone="${MAXIMIZED}"]`).hasAttribute('aria-pressed', 'true');
        assert.dom('[data-test-window-zone="left-third"] .fb-window-snap-cell').hasAttribute('data-zone', 'left-third');

        await click('[data-test-window-zone="left-third"]');
        assert.deepEqual(this.workspace.calls, [['snapTab', 'orders-map', 'left-third']]);
        assert.dom('.fb-window').hasAttribute('data-zone', 'left-third');
        assert.dom('[data-test-window-snap-menu]').doesNotExist('choosing closes the menu');

        await click('[data-test-window-snap]');
        assert.dom('[data-test-window-zone="left-third"]').hasAttribute('aria-pressed', 'true');
        await click(`[data-test-window-zone="${MAXIMIZED}"]`);
        assert.deepEqual(this.workspace.calls.pop(), ['snapTab', 'orders-map', null], 'filling the area stores no zone');
    });

    test('the snap menu closes on Escape (focus back on ▢), on a second click and when the focus leaves', async function (assert) {
        await renderPage(this);
        await click('[data-test-window-snap]');
        await triggerKeyEvent('[data-test-window-snap-menu]', 'keydown', 'Escape');
        assert.dom('[data-test-window-snap-menu]').doesNotExist();
        assert.dom('[data-test-window-snap]').isFocused();

        await click('[data-test-window-snap]');
        await click('[data-test-window-snap]');
        assert.dom('[data-test-window-snap-menu]').doesNotExist('the button toggles');

        await click('[data-test-window-snap]');
        await focus('[data-test-window-zone="right-half"]');
        assert.dom('[data-test-window-snap-menu]').exists('focus inside keeps it open');
        await focus('[data-test-window-close]');
        assert.dom('[data-test-window-snap-menu]').doesNotExist();
    });

    test('double-clicking the bar fills the area, then goes back to the zone', async function (assert) {
        await renderPage(this);
        await doubleClick('[data-test-window-bar]');
        assert.deepEqual(this.workspace.calls.pop(), ['snapTab', 'orders-map', null], 'nothing to go back to yet');

        await click('[data-test-window-snap]');
        await click('[data-test-window-zone="right-half"]');
        await doubleClick('[data-test-window-bar]');
        assert.deepEqual(this.workspace.calls.pop(), ['snapTab', 'orders-map', null]);
        await doubleClick('[data-test-window-bar]');
        assert.deepEqual(this.workspace.calls.pop(), ['snapTab', 'orders-map', 'right-half']);

        this.workspace.calls = [];
        await doubleClick('[data-test-window-minimize]');
        assert.false(
            this.workspace.calls.some((call) => call[0] === 'snapTab'),
            'a double-click on a button does not snap'
        );
    });

    test('dragging the bar to an edge previews the zone and snaps there on drop', async function (assert) {
        await renderPage(this);
        await dragBar(10, 200, { drop: false });

        assert.dom('.fb-window').hasClass('is-dragging');
        assert.ok(find('.fb-window').style.getPropertyValue('--fb-window-drag').startsWith('translate('));
        assert.dom('[data-test-window-preview]').hasAttribute('data-zone', 'left-half').hasText('Drop to fill the left half');

        await triggerEvent('[data-test-window-bar]', 'pointerup', { pointerId: 1 });
        assert.deepEqual(this.workspace.calls, [['snapTab', 'orders-map', 'left-half']]);
        assert.dom('[data-test-window-preview]').doesNotExist();
        assert.dom('.fb-window').doesNotHaveClass('is-dragging');
    });

    test('dragging to the top previews filling the screen; dropping away from an edge changes nothing', async function (assert) {
        await renderPage(this);
        const area = find('.fb-window').parentElement.getBoundingClientRect();
        await dragBar(area.width / 2, 2, { drop: false });
        assert.dom('[data-test-window-preview]').hasText('Drop to fill the screen');
        await triggerEvent('[data-test-window-bar]', 'pointercancel', { pointerId: 1 });
        assert.deepEqual(this.workspace.calls, [], 'a cancelled drag snaps nowhere');
        assert.dom('[data-test-window-preview]').doesNotExist();

        await dragBar(area.width / 2, area.height / 2);
        assert.deepEqual(this.workspace.calls, []);
    });

    test('a short press, another button or a press on a control does not drag', async function (assert) {
        await renderPage(this);
        const bar = find('[data-test-window-bar]');
        const rect = bar.getBoundingClientRect();

        await triggerEvent(bar, 'pointerdown', { button: 0, pointerId: 1, clientX: rect.left + 50, clientY: rect.top + 10 });
        await triggerEvent(bar, 'pointermove', { pointerId: 1, clientX: rect.left + 52, clientY: rect.top + 10 });
        assert.dom('.fb-window').doesNotHaveClass('is-dragging', 'under 4px');
        await triggerEvent(bar, 'pointerup', { pointerId: 1 });

        await triggerEvent(bar, 'pointerdown', { button: 2, pointerId: 1, clientX: rect.left + 50, clientY: rect.top + 10 });
        await triggerEvent(bar, 'pointermove', { pointerId: 1, clientX: rect.left + 5, clientY: rect.top + 200 });
        assert.dom('.fb-window').doesNotHaveClass('is-dragging', 'not the main button');

        await triggerEvent('[data-test-window-close]', 'pointerdown', { button: 0, pointerId: 1 });
        await triggerEvent(bar, 'pointermove', { pointerId: 1, clientX: rect.left + 5, clientY: rect.top + 200 });
        assert.dom('.fb-window').doesNotHaveClass('is-dragging', 'on a control');
        assert.deepEqual(this.workspace.calls, []);
    });

    test('× closes the window, focusing its neighbour', async function (assert) {
        await renderPage(this);
        await click('[data-test-window-close]');

        assert.deepEqual(this.workspace.calls, [['closeTab', 'orders-map']]);
        assert.deepEqual(this.router.transitions, [], 'another window takes its place');
        assert.dom('[data-test-window-title]').hasText('FLE9883231951SG');
    });

    test('× fades the window out, then closes its tab; a second × meanwhile does nothing', async function (assert) {
        await renderPage(this);
        click('[data-test-window-close]');
        await waitFor('.fb-window.is-closing');
        find('[data-test-window-close]').click();
        assert.deepEqual(this.workspace.calls, [], 'still fading');
        await settled();

        assert.deepEqual(this.workspace.calls, [['closeTab', 'orders-map']], 'closed once');
        assert.dom('.fb-window').doesNotHaveClass('is-closing', 'the next page shows');
    });

    test('a closed window stays out of sight until the page it leads to has arrived', async function (assert) {
        useEventedRouter(this);
        this.workspace.tabs = [this.workspace.tabs[0]];
        await renderPage(this);
        const listening = this.router.listeners.routeDidChange.size;

        click('[data-test-window-close]');
        await waitFor('.fb-window.is-closing');
        await new Promise((resolve) => setTimeout(resolve, 200));
        assert.deepEqual(this.router.transitions, [['console.fleet-ops']], 'the tab closed and the module is on its way');
        assert.dom('.fb-window').hasClass('is-closing', 'the window waits, out of sight');

        this.router.arrive();
        await settled();
        assert.dom('.fb-window').doesNotHaveClass('is-closing', 'the next page shows');
        assert.strictEqual(this.router.listeners.routeDidChange.size, listening, 'nothing left listening but the window itself');
    });

    test('× on the first window of a split closes it alone: the second window grows into its place and stays until the page has moved', async function (assert) {
        useEventedRouter(this);
        this.workspace.setSplit({ url: '/iam', title: 'IAM', ratio: 0.6, focus: 'main' });
        await renderPage(this);
        click('[data-test-window-close]');
        await waitFor('.fb-window.is-closing');

        assert.strictEqual(shellState.splitClosing, 'main', 'the split pane widens');
        assert.deepEqual(this.router.transitions, []);
        await new Promise((resolve) => setTimeout(resolve, 260));
        assert.deepEqual(this.router.transitions, [['/iam']], "the window goes to the pane's page, out of sight");
        assert.false(
            this.workspace.calls.some(([name]) => name === 'closeSplit'),
            'the pane stays meanwhile'
        );

        this.router.arrive();
        await settled();
        assert.deepEqual(this.workspace.calls.slice(-1), [['closeSplit']]);
        assert.strictEqual(shellState.splitClosing, null);
        assert.dom('.fb-window').doesNotHaveClass('is-closing').hasClass('is-handed-over', 'back at once, without a fade');
        assert.false(
            this.workspace.calls.some(([name]) => name === 'closeTab' || name === 'swapSplit'),
            'the tab stays, and the pane never loads the page that closed'
        );

        await click('[data-test-window-minimize]');
        assert.dom('.fb-window').doesNotHaveClass('is-handed-over', 'fades work again');
    });

    test('a page on its way shows its skeleton over the window, framed, until it arrives', async function (assert) {
        useEventedRouter(this);
        this.set('claims', false);
        await render(PAGE);
        assert.dom('.fb-window').doesNotHaveClass('is-framed', 'a map page');

        this.router.leave('console.fleet-ops.operations.orders.index', 'console.fleet-ops.management.drivers.index.index');
        await settled();
        assert.dom('.fb-window').hasClass('is-framed', 'framed at once, for the page on its way');
        assert.dom('[data-test-window-skeleton="table"] [data-skeleton-view="window-table"]').exists();
        assert.dom('[data-test-window-bar]').hasClass('is-loading');

        this.router.arrive();
        await settled();
        assert.dom('[data-test-window-skeleton]').doesNotExist();
        assert.dom('.fb-window').doesNotHaveClass('is-framed', 'the page claimed nothing');

        const { settle } = this.router.leave('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.settings.routing');
        await settled();
        assert.dom('[data-test-window-skeleton="settings"]').exists('a settings page has the settings shape');
        settle();
        await settled();
        assert.dom('[data-test-window-skeleton]').doesNotExist('an aborted transition clears it');
    });

    test('a sheet over the same list, a query change, or the home page shows no skeleton', async function (assert) {
        useEventedRouter(this);
        this.workspace.isHomeRoute = (name) => name.startsWith('console.fleet-ops.operations.orders');
        await renderPage(this);

        this.router.leave('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.management.drivers.index.details');
        this.router.leave('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.management.vehicles.index.index', { queryParamsOnly: true });
        this.router.leave('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.operations.orders.index');
        await settled();
        assert.dom('[data-test-window-skeleton]').doesNotExist();
    });

    test('closing the last window goes to the module, the map', async function (assert) {
        this.workspace.tabs = [this.workspace.tabs[0]];
        await renderPage(this);
        await click('[data-test-window-close]');

        assert.deepEqual(this.router.transitions, [['console.fleet-ops']]);
    });

    test('closing the last window outside any module stays put', async function (assert) {
        this.workspace.tabs = [this.workspace.tabs[0]];
        this.router.currentRouteName = 'console.home';
        await renderPage(this);
        await click('[data-test-window-close]');

        assert.deepEqual(this.router.transitions, []);
    });

    test('a workspace without the window methods leaves the buttons inert', async function (assert) {
        this.workspace.minimizeTab = undefined;
        this.workspace.snapTab = undefined;
        this.workspace.closeTab = undefined;
        await renderPage(this);

        await click('[data-test-window-minimize]');
        await click('[data-test-window-snap]');
        await click('[data-test-window-zone="left-half"]');
        await click('[data-test-window-close]');
        assert.deepEqual(this.workspace.calls, []);
        assert.dom('.fb-window').hasAttribute('data-zone', 'max');
    });

    test('⧉ Split opens the palette to pick a page beside this window', async function (assert) {
        const palette = this.owner.lookup('service:command-palette');
        let opened = 0;
        palette.openInSplit = () => opened++;
        await renderPage(this);

        assert.dom('[data-test-window-split]').hasText('⧉ Split');
        assert.dom('[data-test-window-swap]').doesNotExist();
        await click('[data-test-window-split]');
        assert.strictEqual(opened, 1);
    });

    test('a workspace that cannot split offers no ⧉ Split', async function (assert) {
        this.workspace.openSplit = undefined;
        await renderPage(this);
        assert.dom('[data-test-window-minimize]').exists();
        assert.dom('[data-test-window-split]').doesNotExist();
    });

    test('while split, the window does not snap: it offers ⇄ Swap and maximize', async function (assert) {
        this.workspace.setSplit({ url: '/iam', title: 'IAM', ratio: 0.6, focus: 'main' });
        await renderPage(this);

        assert.dom('[data-test-window-split]').doesNotExist();
        assert.dom('[data-test-window-snap]').doesNotExist();
        assert.dom('[data-test-window-minimize]').exists();
        await click('[data-test-window-swap]');
        assert.deepEqual(this.workspace.calls.pop(), ['swapSplit']);

        assert.dom('[data-test-window-split-maximize]').hasAttribute('aria-label', 'Maximize').hasAttribute('aria-pressed', 'false').hasText('⤢');
        await click('[data-test-window-split-maximize]');
        assert.strictEqual(shellState.splitMaximizedTabId, 'orders-map');
        assert.dom('[data-test-window-split-maximize]').hasAttribute('aria-label', 'Restore split').hasAttribute('aria-pressed', 'true').hasText('⤡');
        await click('[data-test-window-split-maximize]');
        assert.strictEqual(shellState.splitMaximizedTabId, null);

        this.workspace.calls = [];
        await doubleClick('[data-test-window-bar]');
        await dragBar(10, 300);
        assert.deepEqual(this.workspace.calls, [], 'no snapping by double-click or drag');
    });

    test('a router that cannot stop listening is left as it is when the window goes', async function (assert) {
        this.router.off = undefined;
        await renderPage(this);
        await clearRender();
        assert.dom('.fb-window').doesNotExist();
    });

    test('outside the canvas a page on its way shows no skeleton', async function (assert) {
        useEventedRouter(this);
        await renderPage(this);
        shellState.explicitLayout = 'classic';
        this.router.leave('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.settings.routing');
        await settled();
        assert.dom('[data-test-window-skeleton]').doesNotExist();
    });

    test('an earlier transition settling does not end the skeleton of a later one', async function (assert) {
        useEventedRouter(this);
        await renderPage(this);
        const first = this.router.leave('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.management.vehicles.index.index');
        const second = this.router.leave('console.fleet-ops.management.drivers.index.index', 'console.fleet-ops.settings.routing');
        first.settle();
        await settled();
        assert.dom('[data-test-window-skeleton="settings"]').exists();
        second.settle();
        await settled();
        assert.dom('[data-test-window-skeleton]').doesNotExist();
    });

    test('a page that sized its own window gives its tab back the usual size when the next page does not', async function (assert) {
        const orchestrator = 'console.fleet-ops.operations.orchestrator.index';
        const drivers = 'console.fleet-ops.management.drivers.index.index';
        const zoned = () => (this.workspace.tabs = this.workspace.tabs.map((tab) => (tab.id === 'orders-map' ? { ...tab, window: { zone: 'left-third', minimized: false } } : tab)));
        const snaps = () => this.workspace.calls.filter(([method]) => method === 'snapTab');
        const move = (from, to) => this.router.arrive(this.router.leave(from, to).transition);
        registerPageSizedWindow('console.fleet-ops.operations.orchestrator');
        try {
            useEventedRouter(this);
            zoned();
            await renderPage(this);

            move(orchestrator, `${orchestrator}.step`);
            move(drivers, orchestrator);
            await settled();
            assert.deepEqual(snaps(), [], 'from one sized page to another, or into one: the zone stays');

            move(orchestrator, drivers);
            await settled();
            assert.deepEqual(snaps(), [['snapTab', 'orders-map', null]], 'the next page fills the area');

            zoned();
            this.workspace.snapTab = undefined;
            move(orchestrator, drivers);
            await settled();
            assert.deepEqual(snaps(), [['snapTab', 'orders-map', null]], 'a workspace that cannot snap keeps it');
        } finally {
            resetPageSizedWindows();
        }
    });

    test('with reduced motion × closes the tab at once', async function (assert) {
        await renderPage(this);
        const restore = preferReducedMotion();
        try {
            await click('[data-test-window-close]');
        } finally {
            restore();
        }
        assert.deepEqual(this.workspace.calls, [['closeTab', 'orders-map']]);
    });

    test('a window gone before the page it leads to arrives is left alone', async function (assert) {
        useEventedRouter(this);
        this.workspace.tabs = [this.workspace.tabs[0]];
        await renderPage(this);
        click('[data-test-window-close]');
        await waitFor('.fb-window.is-closing');
        await new Promise((resolve) => setTimeout(resolve, 200));
        assert.deepEqual(this.router.transitions, [['console.fleet-ops']]);

        await clearRender();
        this.router.arrive();
        await settled();
        assert.dom('.fb-window').doesNotExist();
    });

    test('with a router that announces nothing, a closed window comes back after this render', async function (assert) {
        this.router.on = undefined;
        this.workspace.tabs = [this.workspace.tabs[0]];
        await renderPage(this);
        await click('[data-test-window-close]');

        assert.deepEqual(this.router.transitions, [['console.fleet-ops']]);
        assert.dom('.fb-window').doesNotHaveClass('is-closing');
    });

    test('a closed window that leads to no other page comes back', async function (assert) {
        useEventedRouter(this);
        this.router.currentRouteName = 'console.account.organizations';
        this.workspace.tabs = [this.workspace.tabs[0]];
        await renderPage(this);
        await click('[data-test-window-close]');

        assert.deepEqual(this.router.transitions, [], 'nowhere to go');
        assert.dom('.fb-window').doesNotHaveClass('is-closing');
    });

    test('closing the first window of a split already at the pane’s page closes the split, with a router that announces itself', async function (assert) {
        useEventedRouter(this);
        this.workspace.setSplit({ url: '/iam', title: null, ratio: 0.6, focus: 'main' });
        this.router.currentURL = '/iam';
        await renderPage(this);
        await click('[data-test-window-close]');

        assert.deepEqual(this.workspace.calls.slice(-1), [['closeSplit']]);
        assert.strictEqual(shellState.splitClosing, null);
        assert.dom('.fb-window').doesNotHaveClass('is-closing');
    });

    test('closing the first window of a split without motion hands over at once: the tab takes the pane’s title and page', async function (assert) {
        useEventedRouter(this);
        this.workspace.updateTab = (id, changes) => this.workspace.calls.push(['updateTab', id, changes]);
        this.workspace.setSplit({ url: '/iam', title: 'IAM', ratio: 0.6, focus: 'main' });
        await renderPage(this);

        const restore = preferReducedMotion();
        try {
            click('[data-test-window-close]');
            await new Promise((resolve) => setTimeout(resolve, 50));
        } finally {
            restore();
        }
        assert.strictEqual(shellState.splitClosing, null, 'nothing slides');
        assert.deepEqual(this.workspace.calls, [['updateTab', 'orders-map', { title: 'IAM' }]]);
        assert.deepEqual(this.router.transitions, [['/iam']]);

        this.router.arrive();
        await settled();
        assert.deepEqual(this.workspace.calls.slice(-1), [['closeSplit']]);
        assert.dom('.fb-window').doesNotHaveClass('is-handed-over', 'it never left');
    });

    test('closing the first window of a split already at the pane’s page, or whose move fails, just closes the split', async function (assert) {
        this.workspace.setSplit({ url: '/iam', title: null, ratio: 0.6, focus: 'main' });
        this.router.currentURL = '/iam';
        await renderPage(this);
        const restore = preferReducedMotion();
        try {
            await click('[data-test-window-close]');
            assert.deepEqual(this.workspace.calls, [['closeSplit']], 'no title to take, no move');
            assert.deepEqual(this.router.transitions, []);

            this.workspace.calls = [];
            this.workspace.setSplit({ url: '/iam/users', title: null, ratio: 0.6, focus: 'main' });
            this.router.transitionTo = () => {
                throw new Error('no such page');
            };
            await settled();
            await click('[data-test-window-close]');
            assert.deepEqual(this.workspace.calls, [['closeSplit']], 'the move failed: the split closes anyway');
        } finally {
            restore();
        }
    });

    test('with a router that cannot say when the page arrives, the split closes after a while anyway', async function (assert) {
        this.workspace.setSplit({ url: '/iam', title: null, ratio: 0.6, focus: 'main' });
        await renderPage(this);
        this.router.on = undefined;
        const restore = preferReducedMotion();
        try {
            await click('[data-test-window-close]');
        } finally {
            restore();
        }
        assert.deepEqual(this.router.transitions, [['/iam']]);
        assert.deepEqual(this.workspace.calls, [['closeSplit']], 'closed once the wait for the page ran out');
    });

    test('× does nothing while a window of the split is already closing', async function (assert) {
        this.workspace.setSplit({ url: '/iam', title: 'IAM', ratio: 0.6, focus: 'main' });
        await renderPage(this);
        shellState.splitClosing = 'split';
        await click('[data-test-window-close]');
        assert.dom('.fb-window').doesNotHaveClass('is-closing');
        assert.deepEqual(this.workspace.calls, []);
    });

    test('a split whose tab is left while its first window fades keeps its pane', async function (assert) {
        this.workspace.setSplit({ url: '/iam', title: 'IAM', ratio: 0.6, focus: 'main' });
        await renderPage(this);
        click('[data-test-window-close]');
        await waitFor('.fb-window.is-closing');
        this.workspace.activeTabId = 'order';
        await settled();

        assert.false(
            this.workspace.calls.some(([name]) => name === 'closeSplit'),
            'the tab in front has no split'
        );
        assert.strictEqual(shellState.splitClosing, null);
        assert.deepEqual(this.router.transitions, []);
    });

    test('closing the last window goes to the deepest module route the page is under', async function (assert) {
        stubHeaderMenuItems(this.owner, [null, { title: 'Fleet-Ops', route: 'console.fleet-ops' }, { title: 'Management', route: 'console.fleet-ops.management' }]);
        this.workspace.tabs = [this.workspace.tabs[0]];
        await renderPage(this);
        await click('[data-test-window-close]');
        assert.deepEqual(this.router.transitions, [['console.fleet-ops.management']]);
    });

    test('closing the last window with no menu, or no route, stays put', async function (assert) {
        const [first] = this.workspace.tabs;
        stubHeaderMenuItems(this.owner, undefined);
        this.workspace.tabs = [first];
        await renderPage(this);
        await click('[data-test-window-close]');
        assert.deepEqual(this.router.transitions, [], 'no menu');

        await clearRender();
        stubHeaderMenuItems(this.owner, [{ title: 'Fleet-Ops', route: 'console.fleet-ops' }]);
        this.workspace.tabs = [first];
        this.workspace.activeTabId = first.id;
        this.router.currentRouteName = '';
        await renderPage(this);
        await click('[data-test-window-close]');
        assert.deepEqual(this.router.transitions, [], 'no route');
    });

    test('closeSnapMenu closes the snap menu', async function (assert) {
        // Not in its template: rendered as a subclass, so the instance can be reached.
        let component;
        this.owner.register(
            'component:window-probe',
            class extends LayoutWindowComponent {
                constructor() {
                    super(...arguments);
                    component = this;
                }
            }
        );
        this.set('claims', true);
        await render(hbs`<div class="area"><WindowProbe><div class="page" {{window-claim this.claims}}>Page</div></WindowProbe></div>`);
        await click('[data-test-window-snap]');
        assert.dom('[data-test-window-snap-menu]').exists();
        component.closeSnapMenu();
        await settled();
        assert.dom('[data-test-window-snap-menu]').doesNotExist();
    });

    test('keys other than Escape leave the snap menu open; a window gone before its focusout settles is left alone', async function (assert) {
        this.show = true;
        this.width = 1000;
        await render(SHOWN_PAGE);
        await click('[data-test-window-snap]');
        await triggerKeyEvent('[data-test-window-zone="left-half"]', 'keydown', 'ArrowRight');
        assert.dom('[data-test-window-snap-menu]').exists();

        find('.fb-window-snap').dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
        this.set('show', false);
        await settled();
        assert.dom('.fb-window').doesNotExist();
    });

    test('folded controls gone before their focusout or a resize settles are left alone', async function (assert) {
        this.show = true;
        this.width = 420;
        await render(SHOWN_PAGE);
        await waitFor('[data-test-window-overflow-toggle]');
        await click('[data-test-window-overflow-toggle]');
        const observers = [...this.resizeObservers];

        find('[data-test-window-overflow]').dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body }));
        this.set('show', false);
        await settled();
        observers.forEach((observer) => observer.callback([]));
        await settled();
        assert.dom('.fb-window').doesNotExist();
    });

    test('a window out of the document does not drag', async function (assert) {
        await renderPage(this);
        const win = find('.fb-window');
        const bar = find('[data-test-window-bar]');
        const parent = win.parentElement;
        const next = win.nextSibling;
        win.remove();
        try {
            bar.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, clientX: 500, clientY: 20 }));
            bar.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: 10, clientY: 300 }));
        } finally {
            parent.insertBefore(win, next);
        }
        await settled();
        assert.dom('.fb-window').doesNotHaveClass('is-dragging');
    });

    test('a drop lets go of the pointer it captured', async function (assert) {
        await renderPage(this);
        const bar = find('[data-test-window-bar]');
        const released = [];
        bar.hasPointerCapture = () => true;
        bar.releasePointerCapture = (id) => released.push(id);
        await dragBar(10, 300);
        assert.deepEqual(released, [1]);
    });
});
