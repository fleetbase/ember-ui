import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, focus, settled, triggerEvent, triggerKeyEvent, find, findAll, waitUntil } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { run } from '@ember/runloop';
import { setupShellTheme, eachShellTheme, setShellTheme } from '@fleetbase/ember-ui/test-support';
import { taskbarState } from '@fleetbase/ember-ui/utils/taskbar';
import { setupShellStubs, withoutService } from '../../../helpers/shell-stubs';
import { WorkspaceStub } from '../../../helpers/workspace-stub';

const TAB = '.fb-taskbar-tab';

function tabTitles() {
    return findAll(`${TAB} .fb-taskbar-tab-title`).map((title) => title.textContent.trim());
}

function tabMain(id) {
    return find(`${TAB}[data-tab-id="${id}"] [role="tab"]`);
}

function tabWrapper(id) {
    return find(`${TAB}[data-tab-id="${id}"]`);
}

/** A DataTransfer the drag events can carry (the test helpers build plain Events). */
function dataTransfer() {
    const data = {};
    return {
        data,
        effectAllowed: null,
        dropEffect: null,
        setData(type, value) {
            data[type] = value;
        },
    };
}

/**
 * Waits until the overflow count stops changing: the overflow button appearing
 * narrows the strip, which the taskbar re-measures on the next animation frame.
 */
async function overflowSettled() {
    let previous = null;
    let stableFrames = 0;
    for (let frame = 0; frame < 120 && stableFrames < 3; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        await settled();
        const count = find('.fb-taskbar-overflow-count')?.textContent ?? null;
        stableFrames = count === previous ? stableFrames + 1 : 0;
        previous = count;
    }
}

/** Pointer position over the left or right half of a tab. */
function over(id, side) {
    const rect = tabWrapper(id).getBoundingClientRect();
    return { clientX: side === 'before' ? rect.left + 2 : rect.right - 2, clientY: rect.top + 4 };
}

module('Integration | Component | layout/taskbar', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);
    setupShellTheme(hooks);

    module('with the workspace service', function (hooks) {
        hooks.beforeEach(function () {
            this.owner.register('service:workspace', WorkspaceStub);
            this.workspace = this.owner.lookup('service:workspace');
            this.palette = this.owner.lookup('service:command-palette');
            this.rcp = this.owner.lookup('service:resource-context-panel');
        });

        test('it renders the switcher, the tabs in order, + and the status', async function (assert) {
            await render(hbs`<Layout::Taskbar @live={{true}} @env="Production" />`);

            assert.dom('.fb-taskbar').hasAttribute('role', 'region').hasAttribute('aria-label', 'Taskbar').hasClass('fb-chrome-surface');
            assert.dom('.fb-taskbar-workspace-trigger').hasAttribute('aria-label', 'Workspace: Morning dispatch').containsText('Morning dispatch');
            assert.dom('[role="tablist"]').hasAttribute('aria-label', 'Workspace tabs');
            assert.deepEqual(tabTitles(), ['Orders · Map', 'FLE9883231951SG', 'Scheduler', 'Ledger · Invoices']);
            assert.dom('.fb-taskbar-new-tab').hasAttribute('aria-label', 'New tab');
            assert.dom('.fb-taskbar-status').containsText('Live').containsText('Production');
            assert.dom('.fb-taskbar-parked').doesNotExist();
            assert.dom('.fb-taskbar-pager').doesNotExist();
            assert.dom('.fb-taskbar-overflow').doesNotExist();
        });

        test('@label names the bar, and a block adds to it', async function (assert) {
            await render(hbs`<Layout::Taskbar @label="Dispatch taskbar"><span class="extra">Extra</span></Layout::Taskbar>`);
            assert.dom('.fb-taskbar').hasAttribute('aria-label', 'Dispatch taskbar');
            assert.dom('.fb-taskbar .extra').exists();
        });

        test('the active tab is selected and takes Tab focus; the others do not', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);

            assert.dom(tabMain('orders-map')).hasAttribute('aria-selected', 'true').hasAttribute('tabindex', '0');
            assert.dom(tabWrapper('orders-map')).hasClass('is-active');
            assert.dom(tabMain('order')).hasAttribute('aria-selected', 'false').hasAttribute('tabindex', '-1');
            assert.dom(tabWrapper('order')).doesNotHaveClass('is-active');
        });

        test('with no active tab the first one takes Tab focus; with no tabs the strip is empty', async function (assert) {
            this.workspace.activeTabId = 'gone';
            await render(hbs`<Layout::Taskbar />`);
            assert.dom(tabMain('orders-map')).hasAttribute('tabindex', '0').hasAttribute('aria-selected', 'false');

            this.workspace.tabs = [];
            await settled();
            assert.dom(TAB).doesNotExist();
            assert.dom('[role="tablist"]').exists();
        });

        eachShellTheme((theme) => {
            test(`the active tab has the module tint and outline, no white fill (${theme})`, async function (assert) {
                setShellTheme(theme);
                await render(hbs`<Layout::Taskbar />`);

                const active = getComputedStyle(tabWrapper('orders-map'));
                const tint = theme === 'dark' ? '0.18' : '0.09';
                const outline = theme === 'dark' ? '0.5' : '0.4';
                assert.true(active.backgroundColor.includes(tint), `tinted fill ${active.backgroundColor}`);
                assert.notStrictEqual(active.backgroundColor, 'rgb(255, 255, 255)', 'no white fill');
                assert.true(active.boxShadow.includes('inset'), `module outline ${active.boxShadow}`);
                assert.true(active.boxShadow.includes(outline), `module outline strength ${active.boxShadow}`);
                assert.strictEqual(active.borderBottomStyle, 'none', 'no bottom border');

                const idle = getComputedStyle(tabWrapper('order'));
                assert.strictEqual(idle.backgroundColor, 'rgba(0, 0, 0, 0)');
                assert.strictEqual(idle.boxShadow, 'none');

                const dot = getComputedStyle(find(`${TAB}[data-tab-id="invoices"] .fb-taskbar-tab-dot`));
                assert.strictEqual(dot.backgroundColor, 'rgb(22, 163, 74)', 'the module colour dot');
            });
        });

        test('keyboard focus rings the whole tab in 2px focus blue', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);
            await focus(tabMain('orders-map'));
            await triggerKeyEvent(tabMain('orders-map'), 'keydown', 'ArrowRight');
            assert.strictEqual(document.activeElement, tabMain('order'));

            // :focus-visible depends on how the browser window itself has focus, so read the rule
            // that draws the ring instead of the element's live state.
            const rules = [...document.styleSheets].flatMap((sheet) => {
                try {
                    return [...sheet.cssRules];
                } catch {
                    return [];
                }
            });
            const ring = rules.find((rule) => rule.selectorText === '.fb-taskbar-tab:has(.fb-taskbar-tab-main:focus-visible)');
            assert.ok(ring, 'the ring is drawn on the whole tab');
            assert.strictEqual(ring.style.outline, '2px solid var(--fb-focus)');
            assert.strictEqual(ring.style.outlineOffset, '2px');
            assert.strictEqual(getComputedStyle(find('.fb-taskbar')).getPropertyValue('--fb-focus').trim(), '#2563eb', 'focus blue');
            const inner = rules.find((rule) => rule.selectorText === '.fb-taskbar-tab-main:focus');
            assert.strictEqual(inner.style.outlineStyle, 'none', 'no second ring on the inner tab element');
        });

        test('badges, live and warn status', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);

            assert.dom(`${TAB}[data-tab-id="orders-map"] .fb-taskbar-tab-badge`).hasText('14');
            assert.dom(`${TAB}[data-tab-id="order"] .fb-taskbar-tab-live`).exists();
            assert.dom(`${TAB}[data-tab-id="order"] .fb-taskbar-tab-badge`).doesNotExist();
            assert.dom(tabMain('order')).hasAttribute('aria-describedby');
            assert.dom(`#${tabMain('order').getAttribute('aria-describedby')}`).hasText('Live');
            assert.dom(tabWrapper('invoices')).hasClass('is-warn');
            assert.dom(`${TAB}[data-tab-id="invoices"] .fb-taskbar-tab-badge`).hasText('2 overdue');
            assert.dom(`#${tabMain('invoices').getAttribute('aria-describedby')}`).hasText('Needs attention');
            assert.dom(tabMain('scheduler')).doesNotHaveAttribute('aria-describedby');
        });

        test('clicking a tab focuses it in the workspace; clicking the active one does nothing', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);

            await click(tabMain('orders-map'));
            assert.deepEqual(this.workspace.calls, []);

            await click(tabMain('scheduler'));
            assert.deepEqual(this.workspace.calls, [['focusTab', 'scheduler']]);
            assert.dom(tabWrapper('scheduler')).hasClass('is-active');
        });

        test('a minimized window has a dashed tab; clicking it, even the active one, restores it', async function (assert) {
            this.workspace.tabs = this.workspace.tabs.map((tab) => (['orders-map', 'scheduler'].includes(tab.id) ? { ...tab, window: { zone: null, minimized: true } } : tab));
            await render(hbs`<Layout::Taskbar />`);

            assert.dom(tabWrapper('orders-map')).hasClass('is-minimized').hasClass('is-active');
            assert.dom(tabMain('orders-map')).containsText(', minimized');
            assert.dom(tabWrapper('order')).doesNotHaveClass('is-minimized');

            await click(tabMain('orders-map'));
            assert.deepEqual(this.workspace.calls, [['focusTab', 'orders-map']]);
            assert.dom(tabWrapper('orders-map')).doesNotHaveClass('is-minimized');

            await click(tabMain('orders-map'));
            assert.strictEqual(this.workspace.calls.length, 1, 'a restored active tab does nothing again');
        });

        test('the × and a middle click close a tab; other mouse buttons do not', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);

            await click(`${TAB}[data-tab-id="scheduler"] .fb-taskbar-tab-close`);
            assert.deepEqual(this.workspace.calls, [['closeTab', 'scheduler']], 'the × does not also focus the tab');
            assert.deepEqual(tabTitles(), ['Orders · Map', 'FLE9883231951SG', 'Ledger · Invoices']);

            await triggerEvent(tabWrapper('order'), 'mousedown', { button: 1 });
            await triggerEvent(tabWrapper('order'), 'auxclick', { button: 2 });
            assert.strictEqual(this.workspace.calls.length, 1, 'a right click does not close');
            await triggerEvent(tabWrapper('order'), 'mousedown', { button: 0 });
            await triggerEvent(tabWrapper('order'), 'auxclick', { button: 1 });
            assert.deepEqual(this.workspace.calls[1], ['closeTab', 'order']);
            assert.deepEqual(tabTitles(), ['Orders · Map', 'Ledger · Invoices']);
        });

        test('a pinned tab has no close button, ignores middle click and Delete, and cannot be dragged', async function (assert) {
            this.workspace.tabs = this.workspace.tabs.map((tab) => (tab.id === 'order' ? { ...tab, pinned: true } : tab));
            await render(hbs`<Layout::Taskbar />`);

            assert.dom(tabWrapper('order')).hasClass('is-pinned').hasAttribute('draggable', 'false');
            assert.dom(`${TAB}[data-tab-id="order"] .fb-taskbar-tab-close`).doesNotExist();
            assert.dom(tabWrapper('orders-map')).hasAttribute('draggable', 'true');

            await triggerEvent(tabWrapper('order'), 'auxclick', { button: 1 });
            await triggerKeyEvent(tabMain('order'), 'keydown', 'Delete');
            const transfer = dataTransfer();
            await triggerEvent(tabWrapper('order'), 'dragstart', { dataTransfer: transfer });
            assert.dom(tabWrapper('order')).doesNotHaveClass('is-dragging');
            assert.deepEqual(transfer.data, {});
            assert.deepEqual(this.workspace.calls, []);
        });

        test('←/→/Home/End move focus along the strip and wrap; Enter and Space focus the tab', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);
            await focus(tabMain('orders-map'));

            await triggerKeyEvent(tabMain('orders-map'), 'keydown', 'ArrowLeft');
            assert.strictEqual(document.activeElement, tabMain('invoices'), 'wraps to the end');
            await triggerKeyEvent(tabMain('invoices'), 'keydown', 'ArrowRight');
            assert.strictEqual(document.activeElement, tabMain('orders-map'));
            await triggerKeyEvent(tabMain('orders-map'), 'keydown', 'End');
            assert.strictEqual(document.activeElement, tabMain('invoices'));
            await triggerKeyEvent(tabMain('invoices'), 'keydown', 'Home');
            assert.strictEqual(document.activeElement, tabMain('orders-map'));
            assert.deepEqual(this.workspace.calls, [], 'moving focus does not switch tabs');

            await triggerKeyEvent(tabMain('orders-map'), 'keydown', 'ArrowRight');
            await triggerKeyEvent(tabMain('order'), 'keydown', 'Enter');
            await triggerKeyEvent(tabMain('scheduler'), 'keydown', ' ');
            await triggerKeyEvent(tabMain('scheduler'), 'keydown', 'A');
            assert.deepEqual(this.workspace.calls, [
                ['focusTab', 'order'],
                ['focusTab', 'scheduler'],
            ]);
        });

        test('Delete and Backspace close the focused tab and keep focus in the strip', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);

            await focus(tabMain('order'));
            await triggerKeyEvent(tabMain('order'), 'keydown', 'Delete');
            assert.deepEqual(this.workspace.calls, [['closeTab', 'order']]);
            assert.strictEqual(document.activeElement, tabMain('scheduler'), 'the next tab takes focus');

            await focus(tabMain('invoices'));
            await triggerKeyEvent(tabMain('invoices'), 'keydown', 'Backspace');
            assert.strictEqual(document.activeElement, tabMain('scheduler'), 'the last tab hands focus back');

            await triggerKeyEvent(tabMain('scheduler'), 'keydown', 'Delete');
            await triggerKeyEvent(tabMain('orders-map'), 'keydown', 'Delete');
            assert.dom(TAB).doesNotExist();
            assert.deepEqual(this.workspace.calls.length, 4);
        });

        test('closing a tab from its × keeps focus in the strip; a middle click elsewhere leaves focus alone', async function (assert) {
            await render(hbs`<Layout::Taskbar /><button type="button" class="outside">Outside</button>`);
            await click(`${TAB}[data-tab-id="order"] .fb-taskbar-tab-close`);
            assert.strictEqual(document.activeElement, tabMain('scheduler'));

            await focus('.outside');
            await triggerEvent(tabWrapper('scheduler'), 'auxclick', { button: 1 });
            assert.dom('.outside').isFocused();
            assert.deepEqual(this.workspace.calls, [
                ['closeTab', 'order'],
                ['closeTab', 'scheduler'],
            ]);
        });

        test('⌃Tab and ⌃⇧Tab cycle the active tab, keeping keyboard focus on it', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);

            await triggerKeyEvent(document, 'keydown', 'Tab', { ctrlKey: true });
            assert.deepEqual(this.workspace.calls, [['focusNext']]);
            assert.dom(tabWrapper('order')).hasClass('is-active');
            assert.notStrictEqual(document.activeElement, tabMain('order'), 'focus stays where it was when outside the bar');

            await focus(tabMain('order'));
            await triggerKeyEvent(document.activeElement, 'keydown', 'Tab', { ctrlKey: true, shiftKey: true });
            assert.deepEqual(this.workspace.calls[1], ['focusPrev']);
            assert.dom(tabWrapper('orders-map')).hasClass('is-active');
            assert.strictEqual(document.activeElement, tabMain('orders-map'), 'focus follows inside the bar');
        });

        test('⌃Tab is left alone for other keys and modifiers, in text fields, and with fewer than two tabs', async function (assert) {
            await render(hbs`<Layout::Taskbar /><input class="field" />`);

            await triggerKeyEvent(document, 'keydown', 'A', { ctrlKey: true });
            await triggerKeyEvent(document, 'keydown', 'Tab');
            await triggerKeyEvent(document, 'keydown', 'Tab', { ctrlKey: true, metaKey: true });
            await triggerKeyEvent(document, 'keydown', 'Tab', { ctrlKey: true, altKey: true });
            await triggerKeyEvent('.field', 'keydown', 'Tab', { ctrlKey: true });
            assert.deepEqual(this.workspace.calls, []);

            this.workspace.tabs = this.workspace.tabs.slice(0, 1);
            await settled();
            await triggerKeyEvent(document, 'keydown', 'Tab', { ctrlKey: true });
            assert.deepEqual(this.workspace.calls, []);
        });

        test('⌃Tab that takes the taskbar away does not touch the destroyed bar', async function (assert) {
            this.show = true;
            const context = this;
            this.workspace.focusNext = function () {
                this.calls.push(['focusNext']);
                context.set('show', false);
            };
            await render(hbs`{{#if this.show}}<Layout::Taskbar />{{/if}}`);
            await triggerKeyEvent(document, 'keydown', 'Tab', { ctrlKey: true });
            assert.dom('.fb-taskbar').doesNotExist();
            assert.deepEqual(this.workspace.calls, [['focusNext']]);
        });

        test('dragging a tab onto another reorders by the side it is dropped on', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);

            const transfer = dataTransfer();
            await triggerEvent(tabWrapper('orders-map'), 'dragstart', { dataTransfer: transfer });
            assert.strictEqual(transfer.effectAllowed, 'move');
            assert.deepEqual(transfer.data, { 'text/plain': 'orders-map' });
            assert.dom(tabWrapper('orders-map')).hasClass('is-dragging');

            await triggerEvent(tabWrapper('scheduler'), 'dragover', { dataTransfer: transfer, ...over('scheduler', 'after') });
            assert.strictEqual(transfer.dropEffect, 'move');
            assert.dom(tabWrapper('scheduler')).hasClass('is-drop-after');
            await triggerEvent(tabWrapper('scheduler'), 'dragover', { dataTransfer: transfer, ...over('scheduler', 'after') });
            await triggerEvent(tabWrapper('orders-map'), 'dragover', { dataTransfer: transfer, ...over('orders-map', 'after') });
            assert.dom(tabWrapper('orders-map')).doesNotHaveClass('is-drop-after', 'no marker on the dragged tab');
            await triggerEvent(tabWrapper('scheduler'), 'dragover', { dataTransfer: transfer, ...over('scheduler', 'before') });
            assert.dom(tabWrapper('scheduler')).hasClass('is-drop-before').doesNotHaveClass('is-drop-after');
            await triggerEvent(tabWrapper('scheduler'), 'dragover', { dataTransfer: transfer, ...over('scheduler', 'after') });
            await triggerEvent(tabWrapper('scheduler'), 'drop', { dataTransfer: transfer });

            assert.deepEqual(this.workspace.calls, [['moveTab', 'orders-map', 2]]);
            assert.deepEqual(tabTitles(), ['FLE9883231951SG', 'Scheduler', 'Orders · Map', 'Ledger · Invoices']);
            assert.dom('.is-dragging').doesNotExist();
            assert.dom('.is-drop-before, .is-drop-after').doesNotExist();
        });

        test('dropping before a tab, or without a dragover, inserts before it', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);

            await triggerEvent(tabWrapper('invoices'), 'dragstart');
            await triggerEvent(tabWrapper('order'), 'dragover', over('order', 'before'));
            await triggerEvent(tabWrapper('order'), 'drop');
            assert.deepEqual(this.workspace.calls, [['moveTab', 'invoices', 1]]);

            await triggerEvent(tabWrapper('scheduler'), 'dragstart');
            await triggerEvent(tabWrapper('orders-map'), 'drop');
            assert.deepEqual(this.workspace.calls[1], ['moveTab', 'scheduler', 0]);
            assert.deepEqual(tabTitles(), ['Scheduler', 'Orders · Map', 'Ledger · Invoices', 'FLE9883231951SG']);
        });

        test('drags that are not tab drags, drops on the dragged tab and cancelled drags do nothing', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);

            await triggerEvent(tabWrapper('order'), 'dragover', over('order', 'after'));
            assert.dom('.is-drop-after').doesNotExist('a file dragged in from outside is ignored');
            await triggerEvent(tabWrapper('order'), 'drop');

            await triggerEvent(tabWrapper('order'), 'dragstart');
            await triggerEvent(tabWrapper('order'), 'drop');

            await triggerEvent(tabWrapper('order'), 'dragstart');
            await triggerEvent(tabWrapper('scheduler'), 'dragover', over('scheduler', 'after'));
            await triggerEvent(tabWrapper('order'), 'dragend');
            assert.dom('.is-dragging, .is-drop-after').doesNotExist();
            await triggerEvent(tabWrapper('scheduler'), 'drop');

            assert.deepEqual(this.workspace.calls, []);
        });

        test('+ opens ⌘K in new-tab mode, or calls @onNewTab', async function (assert) {
            await render(hbs`<Layout::Taskbar />`);
            await click('.fb-taskbar-new-tab');
            assert.true(this.palette.isOpen);
            assert.true(this.palette.isNewTabMode);
            this.palette.close();

            this.newTabs = 0;
            this.onNewTab = () => this.newTabs++;
            await render(hbs`<Layout::Taskbar @onNewTab={{this.onNewTab}} />`);
            await click('.fb-taskbar-new-tab');
            assert.strictEqual(this.newTabs, 1);
            assert.false(this.palette.isOpen);
        });

        test('tabs that do not fit scroll sideways and are listed in the overflow menu', async function (assert) {
            const extra = Array.from({ length: 8 }, (_, index) => ({ id: `extra-${index}`, title: `Driver DRV-00${index} long name`, color: '#7c3aed', parked: [] }));
            // The last tab has no title yet: the menu names it Untitled.
            extra[7].title = '';
            this.workspace.tabs = [...this.workspace.tabs, ...extra];
            this.workspace.activeTabId = 'orders-map';
            await render(hbs`<div class="host"><Layout::Taskbar /></div>`);
            const host = find('.host');
            host.style.setProperty('position', 'relative');
            host.style.setProperty('width', '760px');
            host.style.setProperty('height', '120px');

            await waitUntil(() => find('.fb-taskbar-overflow'), { timeout: 2000 });
            await overflowSettled();
            const scroller = find('.fb-taskbar-tabs');
            assert.strictEqual(getComputedStyle(scroller).overflowX, 'auto');
            assert.true(scroller.scrollWidth > scroller.clientWidth, 'the strip scrolls');
            assert.true(find('.fb-taskbar').getBoundingClientRect().width <= 760, 'the bar stays inside the canvas');

            const trigger = find('.fb-taskbar-overflow .fb-chrome-menu-trigger');
            const hiddenCount = Number(find('.fb-taskbar-overflow-count').textContent);
            assert.true(hiddenCount > 0);
            assert.strictEqual(trigger.getAttribute('aria-label'), `${hiddenCount} more tabs`);

            await click(trigger);
            const items = findAll('.fb-taskbar-overflow [role^="menuitem"]');
            assert.strictEqual(items.length, hiddenCount);
            assert.strictEqual(items[items.length - 1].textContent.trim(), 'Untitled', 'a tab without a title');
            const popover = find('.fb-taskbar-overflow .fb-chrome-popover').getBoundingClientRect();
            assert.true(popover.bottom <= trigger.getBoundingClientRect().top, 'the menu opens upwards');

            await click(items[items.length - 1]);
            assert.deepEqual(this.workspace.calls, [['focusTab', 'extra-7']]);
            await waitUntil(() => document.activeElement === tabMain('extra-7'));
            const strip = scroller.getBoundingClientRect();
            const chosen = tabWrapper('extra-7').getBoundingClientRect();
            assert.true(chosen.right <= strip.right + 1, 'the chosen tab is scrolled into view');
            assert.true(chosen.left >= strip.left - 1, 'all of it');

            scroller.scrollLeft = 0;
            await triggerEvent(scroller, 'scroll');
            await waitUntil(() => !findAll('.fb-taskbar-overflow-count').length || Number(find('.fb-taskbar-overflow-count').textContent) > 0);
            assert.dom('.fb-taskbar-overflow').exists('scrolling back re-measures');

            host.style.setProperty('width', '3000px');
            await waitUntil(() => !find('.fb-taskbar-overflow'), { timeout: 2000 });
            assert.dom('.fb-taskbar-overflow').doesNotExist('everything fits again');
        });

        test('a newly opened tab is scrolled into view', async function (assert) {
            const extra = Array.from({ length: 10 }, (_, index) => ({ id: `extra-${index}`, title: `Order ORD-${index} with a long title`, parked: [] }));
            this.workspace.tabs = [...this.workspace.tabs, ...extra];
            await render(hbs`<div class="host"><Layout::Taskbar /></div>`);
            find('.host').style.setProperty('width', '700px');
            find('.host').style.setProperty('position', 'relative');

            run(() => this.workspace.openTab({ title: 'Brand new' }));
            await settled();
            const strip = find('.fb-taskbar-tabs').getBoundingClientRect();
            const opened = find(`${TAB}:last-child`).getBoundingClientRect();
            assert.true(opened.right <= strip.right + 1, 'the new tab is visible');
        });

        module('workspace switcher', function () {
            test('it lists workspaces and switches', async function (assert) {
                await render(hbs`<Layout::Taskbar />`);
                await click('.fb-taskbar-workspace-trigger');

                const options = findAll('[role="menuitemradio"]');
                assert.deepEqual(
                    options.map((option) => option.textContent.trim()),
                    ['Morning dispatch', 'Night shift']
                );
                assert.dom(options[0]).hasAttribute('aria-checked', 'true');
                assert.dom(options[1]).hasAttribute('aria-checked', 'false');

                await click(options[1]);
                assert.deepEqual(this.workspace.calls, [['switchWorkspace', 'night']]);
                assert.dom('.fb-taskbar-workspace-trigger').containsText('Night shift');
                assert.dom('[role="menuitemradio"]').doesNotExist('choosing closes the menu');
            });
        });

        module('parked panels', function () {
            test('panels parked on workspace tabs and parked record panels show as chips that restore them', async function (assert) {
                this.workspace.tabs = this.workspace.tabs.map((tab) => {
                    if (tab.id === 'scheduler') {
                        return {
                            ...tab,
                            parked: [
                                { id: 'w1', title: 'Route plan R-12' },
                                { id: 'w2', resource: { type: 'driver', id: 'driver_8f2k' } },
                            ],
                        };
                    }
                    if (tab.id === 'invoices') {
                        // A tab without a colour of its own: its chips take none.
                        return {
                            ...tab,
                            color: undefined,
                            parked: [{ id: 'w3', url: '/fleet-ops/order_x1?tab=a' }, { id: 'w4', url: '/' }, { id: 'w5' }, { id: 'p9', title: 'Auto-parked on leaving', auto: true }],
                        };
                    }
                    return tab;
                });
                // A tab from before tabs had parked panels (last: the stub's unparkPanel reads every tab before it).
                this.workspace.tabs = [...this.workspace.tabs, { id: 'legacy', title: 'Legacy' }];
                this.rcp.parked = [
                    { id: 'p1', title: 'CEN-01', color: '#0284c7' },
                    { id: 'p2', resource: { public_id: 'driver_8f2k' } },
                    { id: 'p3', model: { name: 'Kenji Tan' } },
                    { id: 'p4' },
                    { id: 'w1', title: 'Route plan R-12' },
                    { id: 'p9', title: 'Auto-parked on leaving' },
                ];
                await render(hbs`<Layout::Taskbar />`);

                assert.deepEqual(tabTitles(), ['Orders · Map', 'FLE9883231951SG', 'Scheduler', 'Ledger · Invoices', 'Legacy'], 'every workspace tab stays in the strip');
                assert.dom('.fb-taskbar-parked').hasAttribute('role', 'group').hasAttribute('aria-label', 'Parked panels');
                assert.dom('.fb-taskbar-parked-label').hasText('Parked');
                assert.deepEqual(
                    findAll('.fb-taskbar-parked-chip').map((chip) => chip.getAttribute('aria-label')),
                    [
                        'Restore panel Route plan R-12',
                        'Restore panel driver_8f2k',
                        'Restore panel order_x1',
                        'Restore panel Panel',
                        'Restore panel Panel',
                        'Restore panel CEN-01',
                        'Restore panel driver_8f2k',
                        'Restore panel Kenji Tan',
                        'Restore panel Panel',
                    ],
                    'the workspace’s panels first (one with nothing to name it by is a Panel), auto-parked ones and repeats from the stack left out'
                );

                await click('[aria-label="Restore panel Route plan R-12"]');
                assert.deepEqual(this.workspace.calls, [['unparkPanel', 'w1']]);
                assert.dom(tabWrapper('scheduler')).hasClass('is-active', 'the panel’s tab is focused');

                await click('[aria-label="Restore panel CEN-01"]');
                assert.deepEqual(
                    this.rcp.parked.map((overlay) => overlay.id),
                    ['p2', 'p3', 'p4', 'w1', 'p9']
                );
                assert.true(
                    this.rcp.overlays.some((overlay) => overlay.id === 'p1'),
                    'the panel is back on the stack'
                );
            });

            test('mounting turns on the panel stack’s park button; unmounting turns it off', async function (assert) {
                this.show = true;
                assert.false(this.rcp.parkingEnabled);
                await render(hbs`{{#if this.show}}<Layout::Taskbar />{{/if}}`);
                assert.true(this.rcp.parkingEnabled);
                this.set('show', false);
                assert.false(this.rcp.parkingEnabled);
            });
        });

        module('status and pager', function () {
            test('status falls back to what engines report to taskbarState', async function (assert) {
                await render(hbs`<Layout::Taskbar />`);
                assert.dom('.fb-taskbar-status').doesNotExist();

                run(() => {
                    taskbarState.setLive(false);
                    taskbarState.setEnv('Staging');
                    taskbarState.setWarning('gps', { text: '2 stale' });
                    taskbarState.startJob('install', { label: 'Installing…', progress: 62 });
                });
                await settled();
                assert.dom('.fb-taskbar-live').hasClass('is-offline').hasText('Offline');
                assert.dom('.fb-taskbar-env').hasText('Staging');
                assert.dom('.fb-taskbar-warning').containsText('2 stale');
                assert.dom('.fb-taskbar-job').containsText('Installing…').containsText('62%');
            });

            test('arguments override taskbarState', async function (assert) {
                run(() => {
                    taskbarState.setLive(false);
                    taskbarState.setEnv('Staging');
                    taskbarState.setWarning('gps', { text: '2 stale' });
                    taskbarState.startJob('install', { label: 'Installing…' });
                });
                this.warnings = [{ text: 'Sync failed', tone: 'error' }];
                this.jobs = [];
                await render(hbs`<Layout::Taskbar @live={{true}} @env="Production" @warnings={{this.warnings}} @jobs={{this.jobs}} />`);
                assert.dom('.fb-taskbar-live').hasClass('is-live');
                assert.dom('.fb-taskbar-env').hasText('Production');
                assert.dom('.fb-taskbar-warning').hasClass('is-error').containsText('Sync failed');
                assert.dom('.fb-taskbar-job').doesNotExist();
            });

            test('the pager shows when a table hands over its pagination', async function (assert) {
                this.meta = { current_page: 2, last_page: 5, from: 15, to: 28, total: 57 };
                this.pages = [];
                this.onPageChange = (page) => this.pages.push(page);
                this.showTable = false;
                await render(hbs`<Layout::Taskbar />{{#if this.showTable}}<Taskbar::PagerSource @meta={{this.meta}} @onPageChange={{this.onPageChange}} />{{/if}}`);
                assert.dom('.fb-taskbar-pager').doesNotExist();

                this.set('showTable', true);
                await settled();
                assert.dom('.fb-taskbar-pager-range').hasText('15–28 of 57');
                await click('[aria-label="Next page"]');
                assert.deepEqual(this.pages, [3]);

                this.set('showTable', false);
                await settled();
                assert.dom('.fb-taskbar-pager').doesNotExist();
            });
        });
    });

    module('degrading', function () {
        test('without the workspace service it keeps parked panels, status and the pager', async function (assert) {
            withoutService(this.owner, 'workspace');
            this.owner.lookup('service:resource-context-panel').parked = [{ id: 'p1', title: 'CEN-01' }];
            run(() => taskbarState.addPagerSource({ meta: { current_page: 1, last_page: 1, from: 1, to: 3, total: 3 } }));
            await render(hbs`<Layout::Taskbar @env="Production" />`);

            assert.dom('.fb-taskbar').exists();
            assert.dom('.fb-taskbar-workspaces').doesNotExist();
            assert.dom('[role="tablist"]').doesNotExist();
            assert.dom('.fb-taskbar-new-tab').doesNotExist();
            assert.dom('.fb-taskbar-parked-chip').hasAttribute('aria-label', 'Restore panel CEN-01');
            assert.dom('.fb-taskbar-env').hasText('Production');
            assert.dom('.fb-taskbar-pager-range').hasText('1–3 of 3');

            const first = find('.fb-taskbar').firstElementChild;
            assert.strictEqual(getComputedStyle(first).display, 'none', 'no leading divider');

            await triggerKeyEvent(document, 'keydown', 'Tab', { ctrlKey: true });
            assert.dom('.fb-taskbar').exists('⌃Tab does nothing without workspaces');
        });

        test('a workspace service without the methods renders tabs but changes nothing', async function (assert) {
            class ReadOnlyWorkspace extends WorkspaceStub {}
            for (const method of ['focusTab', 'closeTab', 'moveTab', 'focusNext', 'focusPrev', 'unparkPanel', 'switchWorkspace', 'createWorkspace', 'renameWorkspace', 'deleteWorkspace']) {
                ReadOnlyWorkspace.prototype[method] = undefined;
            }
            this.owner.register('service:workspace', ReadOnlyWorkspace);
            const workspace = this.owner.lookup('service:workspace');
            workspace.tabs = workspace.tabs.map((tab) => (tab.id === 'scheduler' ? { ...tab, parked: [{ id: 'w1', title: 'Route plan R-12' }] } : tab));
            await render(hbs`<Layout::Taskbar />`);

            await click(tabMain('order'));
            await click(`${TAB}[data-tab-id="order"] .fb-taskbar-tab-close`);
            await triggerEvent(tabWrapper('order'), 'dragstart');
            await triggerEvent(tabWrapper('orders-map'), 'drop');
            await triggerKeyEvent(document, 'keydown', 'Tab', { ctrlKey: true });
            await click('[aria-label="Restore panel Route plan R-12"]');
            assert.deepEqual(tabTitles(), ['Orders · Map', 'FLE9883231951SG', 'Scheduler', 'Ledger · Invoices']);
            assert.dom('[aria-label="Restore panel Route plan R-12"]').exists('nothing unparks it');
            assert.dom(tabWrapper('orders-map')).hasClass('is-active');

            await click('.fb-taskbar-workspace-trigger');
            assert.dom('[data-action]').doesNotExist('no create, rename or delete');
            await click('[role="menuitemradio"][data-workspace-id="night"]');
            assert.dom('.fb-taskbar-workspace-trigger').containsText('Morning dispatch');
            assert.deepEqual(workspace.calls, []);
        });

        test('a workspace service with nothing in it', async function (assert) {
            class EmptyWorkspace extends WorkspaceStub {
                workspaces = undefined;
                tabs = undefined;
                get activeWorkspace() {
                    return undefined;
                }
                get activeTab() {
                    return undefined;
                }
            }
            this.owner.register('service:workspace', EmptyWorkspace);
            await render(hbs`<Layout::Taskbar />`);
            assert.dom('.fb-taskbar-workspace-trigger').containsText('Workspace');
            assert.dom(TAB).doesNotExist();
        });
    });
});
