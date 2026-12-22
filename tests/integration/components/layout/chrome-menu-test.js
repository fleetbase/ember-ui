import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, triggerKeyEvent, triggerEvent, focus } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellStubs } from '../../../helpers/shell-stubs';

const TRIGGER = '.fb-chrome-menu-trigger';

module('Integration | Component | layout/chrome-menu', function (hooks) {
    setupRenderingTest(hooks);
    setupShellStubs(hooks);

    hooks.beforeEach(function () {
        this.items = [
            { label: 'Orders', route: 'console.fleet-ops.orders', description: 'All orders' },
            { separator: true },
            { label: 'Drivers', route: 'console.fleet-ops.drivers', checked: true },
            { label: 'Archived', disabled: true, checked: false },
        ];
    });

    test('closed, it renders only the trigger with its label and caret', async function (assert) {
        await render(hbs`<Layout::ChromeMenu @label="Fleet-Ops" @items={{this.items}} @triggerClass="crumb" class="extra" />`);

        assert.dom('.fb-chrome-menu').hasClass('extra').hasClass('is-align-left');
        assert.dom(TRIGGER).hasClass('crumb').hasAttribute('aria-haspopup', 'menu').hasAttribute('aria-expanded', 'false').containsText('Fleet-Ops');
        assert.dom('.fb-chrome-menu-caret').exists();
        assert.dom('[role="menu"]').doesNotExist();
    });

    test('opening lists the items, focuses the first and marks checked items as radios', async function (assert) {
        await render(hbs`<Layout::ChromeMenu @label="Fleet-Ops" @items={{this.items}} @align="right" />`);
        await click(TRIGGER);

        assert.dom('.fb-chrome-menu').hasClass('is-open').hasClass('is-align-right');
        assert.dom(TRIGGER).hasAttribute('aria-expanded', 'true');
        assert.dom('[role="menu"]').hasAttribute('aria-label', 'Fleet-Ops');
        assert.dom('[role="separator"]').exists({ count: 1 });
        assert.dom('[role="menuitem"]').exists({ count: 1 });
        assert.dom('[role="menuitemradio"]').exists({ count: 2 });
        assert.dom('[role="menuitemradio"][aria-checked="true"]').containsText('Drivers');
        assert.dom('[role="menuitemradio"][aria-checked="false"]').isDisabled();
        assert.dom('.fb-chrome-menu-item-description').hasText('All orders');
        assert.dom('[role="menuitem"]').isFocused('focus moves into the menu');
    });

    test('choosing an item closes the menu and navigates to it', async function (assert) {
        await render(hbs`<Layout::ChromeMenu @label="Fleet-Ops" @items={{this.items}} />`);
        await click(TRIGGER);
        await click('[role="menuitem"]');

        assert.dom('[role="menu"]').doesNotExist();
        assert.deepEqual(this.router.transitions, [['console.fleet-ops.orders', { queryParams: {} }]]);
    });

    test('@onSelect replaces the default handling', async function (assert) {
        const chosen = [];
        this.onSelect = (item) => chosen.push(item.label);
        await render(hbs`<Layout::ChromeMenu @label="Fleet-Ops" @items={{this.items}} @onSelect={{this.onSelect}} />`);
        await click(TRIGGER);
        await click('[role="menuitemradio"][aria-checked="true"]');

        assert.deepEqual(chosen, ['Drivers']);
        assert.deepEqual(this.router.transitions, []);
    });

    test('clicking the trigger again closes it, and so does a click outside', async function (assert) {
        await render(hbs`<button type="button" class="outside">x</button><Layout::ChromeMenu @label="Fleet-Ops" @items={{this.items}} />`);

        await click(TRIGGER);
        await click(TRIGGER);
        assert.dom('[role="menu"]').doesNotExist('toggled closed');

        await click(TRIGGER);
        await triggerEvent('[role="menu"]', 'mousedown');
        assert.dom('[role="menu"]').exists('a press inside keeps it open');

        await triggerEvent('.outside', 'mousedown');
        assert.dom('[role="menu"]').doesNotExist('a press outside closes it');
    });

    test('arrow keys, Home and End move between items; Escape closes and returns focus', async function (assert) {
        await render(hbs`<Layout::ChromeMenu @label="Fleet-Ops" @items={{this.items}} />`);
        await click(TRIGGER);

        await triggerKeyEvent('[role="menu"]', 'keydown', 'ArrowDown');
        assert.dom('[role="menuitemradio"][aria-checked="true"]').isFocused();
        await triggerKeyEvent('[role="menu"]', 'keydown', 'ArrowUp');
        assert.dom('[role="menuitem"]').isFocused();
        await triggerKeyEvent('[role="menu"]', 'keydown', 'End');
        assert.dom('[role="menuitemradio"][aria-checked="false"]').exists('the last item is disabled and cannot take focus');
        await triggerKeyEvent('[role="menu"]', 'keydown', 'Home');
        assert.dom('[role="menuitem"]').isFocused();

        await triggerKeyEvent('[role="menu"]', 'keydown', 'Tab');
        assert.dom('[role="menu"]').exists('other keys are left alone');

        await triggerKeyEvent('[role="menu"]', 'keydown', 'Escape');
        assert.dom('[role="menu"]').doesNotExist();
        assert.dom(TRIGGER).isFocused();
    });

    test('ArrowDown on the closed trigger opens it; other keys and Escape while closed do nothing', async function (assert) {
        await render(hbs`<Layout::ChromeMenu @label="Fleet-Ops" @items={{this.items}} />`);
        await focus(TRIGGER);

        await triggerKeyEvent(TRIGGER, 'keydown', 'Escape');
        await triggerKeyEvent(TRIGGER, 'keydown', 'ArrowUp');
        assert.dom('[role="menu"]').doesNotExist();

        await triggerKeyEvent(TRIGGER, 'keydown', 'ArrowDown');
        assert.dom('[role="menu"]').exists();
    });

    test('a menu without items renders an empty list', async function (assert) {
        await render(hbs`<Layout::ChromeMenu @label="Empty" />`);
        await click(TRIGGER);

        assert.dom('[role="menu"] li').doesNotExist();
    });

    test('custom trigger and panel blocks', async function (assert) {
        await render(hbs`
            <Layout::ChromeMenu @ariaLabel="Account" @title="Ron">
                <:trigger><span class="initials">RR</span></:trigger>
                <:panel as |menu|>
                    <input type="text" class="field" />
                    <div role="group">
                        <button type="button" class="pick" role="menuitem" {{on "click" (fn menu.select (hash label="Pick" action=this.pick))}}>Pick</button>
                        <button type="button" class="done" role="menuitem" {{on "click" menu.close}}>Done</button>
                    </div>
                </:panel>
            </Layout::ChromeMenu>
        `);

        assert.dom(TRIGGER).hasAttribute('aria-haspopup', 'dialog').hasAttribute('aria-label', 'Account').hasAttribute('title', 'Ron');
        assert.dom('.initials').hasText('RR');
        assert.dom('.fb-chrome-menu-caret').doesNotExist();

        await click(TRIGGER);
        assert.dom('[role="dialog"]').hasAttribute('aria-label', 'Account');
        assert.dom('.field').isFocused('the first focusable control takes focus');

        await triggerKeyEvent('.field', 'keydown', 'ArrowDown');
        assert.dom('.field').isFocused('arrow keys stay with a text field');

        await focus('.pick');
        await triggerKeyEvent('.pick', 'keydown', 'ArrowDown');
        assert.dom('.done').isFocused('arrow keys move between menu items in a panel');

        await click('.done');
        assert.dom('[role="dialog"]').doesNotExist();
    });

    test('menu.select runs an item action from a panel', async function (assert) {
        const picked = [];
        this.pick = (item) => picked.push(item.label);
        await render(hbs`
            <Layout::ChromeMenu @ariaLabel="Account">
                <:panel as |menu|>
                    <button type="button" class="pick" {{on "click" (fn menu.select (hash label="Pick" action=this.pick))}}>Pick</button>
                </:panel>
            </Layout::ChromeMenu>
        `);
        await click(TRIGGER);
        await click('.pick');

        assert.deepEqual(picked, ['Pick']);
        assert.dom('[role="dialog"]').doesNotExist();
    });

    test('it stops listening for outside presses when destroyed while open', async function (assert) {
        this.set('show', true);
        await render(hbs`{{#if this.show}}<Layout::ChromeMenu @label="Fleet-Ops" @items={{this.items}} />{{/if}}`);
        await click(TRIGGER);
        this.set('show', false);

        await triggerEvent(document.body, 'mousedown');
        assert.dom('.fb-chrome-menu').doesNotExist('no error from a destroyed menu');
    });

    module('detached', function () {
        // The detached panel is on <body>, outside the test container.
        const panel = () => document.querySelector('.fb-chrome-menu-panel.is-detached');

        // Puts the trigger's top at `top` viewport pixels. The test container may be scaled, so
        // the box is placed at the origin first and moved by the scaled difference.
        function place(top, left) {
            const host = document.querySelector('.menu-host');
            const set = (styles) => Object.entries(styles).forEach(([property, value]) => host.style.setProperty(property, value));
            set({ position: 'absolute', top: '0px', left: `${left}px`, width: '120px' });
            const trigger = document.querySelector(TRIGGER);
            const rect = trigger.getBoundingClientRect();
            const scale = trigger.offsetHeight ? rect.height / trigger.offsetHeight : 1;
            set({ top: `${(top - rect.top) / scale}px` });
        }

        test('it opens on <body> under its trigger, left-aligned, and over it when there is no room below', async function (assert) {
            await render(hbs`<div class="menu-host"><Layout::ChromeMenu @label="More" @items={{this.items}} @detached={{true}} /></div>`);
            place(40, 100);
            await click(TRIGGER);

            assert.ok(panel(), 'on the body');
            assert.notOk(this.element.querySelector('.fb-chrome-menu-panel'), 'not inside the menu');
            const trigger = this.element.querySelector(TRIGGER).getBoundingClientRect();
            assert.strictEqual(Math.round(parseFloat(panel().style.left)), Math.round(Math.max(8, trigger.left)), 'at the trigger’s left edge');
            assert.true(parseFloat(panel().style.top) >= trigger.bottom, 'below the trigger');

            await click(TRIGGER);
            place(window.innerHeight - 40, 100);
            await click(TRIGGER);
            const low = this.element.querySelector(TRIGGER).getBoundingClientRect();
            assert.true(parseFloat(panel().style.top) + panel().getBoundingClientRect().height <= low.top, 'above the trigger');
        });

        test('a scroll outside the panel or a resize closes it; a scroll inside it does not', async function (assert) {
            await render(hbs`<div class="menu-host"><Layout::ChromeMenu @label="More" @items={{this.items}} @detached={{true}} @align="right" /></div>`);
            place(40, 300);
            await click(TRIGGER);

            panel().dispatchEvent(new Event('scroll'));
            await new Promise((resolve) => setTimeout(resolve, 0));
            assert.ok(panel(), 'scrolling the panel itself keeps it');

            await triggerEvent(document, 'scroll');
            assert.notOk(panel(), 'a page scroll closes it');

            await click(TRIGGER);
            await triggerEvent(window, 'resize');
            assert.notOk(panel(), 'a resize closes it');
        });
    });
});
