import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, triggerEvent, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | taskbar/tab', function (hooks) {
    setupRenderingTest(hooks);

    test('it renders a tab with its module colour, title, badge and close button', async function (assert) {
        this.tab = { id: 'orders', title: 'Orders · Table', color: '#2563eb', badge: 57 };
        await render(hbs`<div role="tablist"><Taskbar::Tab @tab={{this.tab}} @isActive={{true}} @isFocusable={{true}} /></div>`);

        assert.dom('.fb-taskbar-tab').hasClass('is-active').hasAttribute('data-tab-id', 'orders').hasAttribute('draggable', 'true');
        assert.strictEqual(document.querySelector('.fb-taskbar-tab').style.getPropertyValue('--fb-module-color'), '#2563eb');
        assert.dom('[role="tab"]').hasAttribute('aria-selected', 'true').hasAttribute('tabindex', '0').hasAttribute('title', 'Orders · Table');
        assert.dom('.fb-taskbar-tab-title').hasText('Orders · Table');
        assert.dom('.fb-taskbar-tab-badge').hasText('57');
        assert.dom('.fb-taskbar-tab-close').hasAttribute('aria-label', 'Close Orders · Table').hasAttribute('tabindex', '-1');
    });

    test('the home tab: a house for its dot, pinned, no close button', async function (assert) {
        this.tab = { id: 'home', title: 'Orders · Map', pinned: true, isHome: true };
        await render(hbs`<Taskbar::Tab @tab={{this.tab}} />`);
        assert.dom('.fb-taskbar-tab').hasClass('is-home').hasClass('is-pinned');
        assert.dom('.fb-taskbar-tab-home').exists();
        assert.dom('.fb-taskbar-tab-main > .fb-taskbar-tab-dot').doesNotExist();
        assert.dom('[role="tab"]').includesText('Home:');
        assert.dom('.fb-taskbar-tab-close').doesNotExist();
    });

    test('a tab whose page is on its way says so', async function (assert) {
        this.tab = { id: 'x', title: 'X', isLoading: true };
        await render(hbs`<Taskbar::Tab @tab={{this.tab}} />`);
        assert.dom('.fb-taskbar-tab').hasClass('is-loading');
        assert.dom('[role="tab"]').hasAttribute('aria-busy', 'true');
    });

    test('an untitled tab, empty badges and drag styles', async function (assert) {
        this.tab = { id: 'x', badge: '' };
        await render(hbs`<Taskbar::Tab @tab={{this.tab}} @isDragging={{true}} @dropSide="before" />`);
        assert.dom('.fb-taskbar-tab-title').hasText('Untitled');
        assert.dom('.fb-taskbar-tab-badge').doesNotExist();
        assert.dom('.fb-taskbar-tab').hasClass('is-dragging').hasClass('is-drop-before');
        assert.dom('[role="tab"]').hasAttribute('aria-selected', 'false').hasAttribute('tabindex', '-1');
        assert.strictEqual(document.querySelector('.fb-taskbar-tab').style.getPropertyValue('--fb-module-color'), '');

        this.set('tab', { id: 'x', badge: 0, status: 'warn' });
        assert.dom('.fb-taskbar-tab-badge').hasText('0', 'zero is a badge');
        this.set('tab', { id: 'x', status: 'warn' });
        assert.dom('.fb-taskbar-tab-badge').hasText('▲', 'a warn tab without a badge shows a marker');
    });

    test('without handlers every interaction is a no-op', async function (assert) {
        this.tab = { id: 'x', title: 'X' };
        await render(hbs`<Taskbar::Tab @tab={{this.tab}} />`);

        await click('[role="tab"]');
        await click('.fb-taskbar-tab-close');
        await triggerEvent('.fb-taskbar-tab', 'auxclick', { button: 1 });
        await triggerKeyEvent('[role="tab"]', 'keydown', 'Enter');
        await triggerEvent('.fb-taskbar-tab', 'dragstart');
        await triggerEvent('.fb-taskbar-tab', 'dragover');
        await triggerEvent('.fb-taskbar-tab', 'drop');
        await triggerEvent('.fb-taskbar-tab', 'dragend');
        assert.dom('.fb-taskbar-tab').exists();
    });

    test('it reports to its handlers', async function (assert) {
        this.tab = { id: 'x', title: 'X' };
        this.calls = [];
        this.record =
            (name) =>
            (...args) =>
                this.calls.push([name, ...args.map((arg) => (arg instanceof Event ? arg.type : arg.id))]);
        await render(hbs`<Taskbar::Tab
            @tab={{this.tab}}
            @onActivate={{this.record "activate"}}
            @onClose={{this.record "close"}}
            @onKeydown={{this.record "keydown"}}
            @onDragStart={{this.record "dragstart"}}
            @onDragOver={{this.record "dragover"}}
            @onDrop={{this.record "drop"}}
            @onDragEnd={{this.record "dragend"}}
        />`);

        await click('[role="tab"]');
        await click('.fb-taskbar-tab-close');
        await triggerEvent('.fb-taskbar-tab', 'auxclick', { button: 1 });
        await triggerKeyEvent('[role="tab"]', 'keydown', 'ArrowRight');
        await triggerEvent('.fb-taskbar-tab', 'dragstart');
        await triggerEvent('.fb-taskbar-tab', 'dragover');
        await triggerEvent('.fb-taskbar-tab', 'drop');
        await triggerEvent('.fb-taskbar-tab', 'dragend');

        assert.deepEqual(this.calls, [
            ['activate', 'x'],
            ['close', 'x'],
            ['close', 'x'],
            ['keydown', 'x', 'keydown'],
            ['dragstart', 'x', 'dragstart'],
            ['dragover', 'x', 'dragover'],
            ['drop', 'x', 'drop'],
            ['dragend'],
        ]);
    });

    test('a middle-button press does not start autoscroll; other buttons are left alone', async function (assert) {
        this.tab = { id: 'x', title: 'X' };
        await render(hbs`<Taskbar::Tab @tab={{this.tab}} />`);
        const middle = new MouseEvent('mousedown', { button: 1, bubbles: true, cancelable: true });
        document.querySelector('.fb-taskbar-tab').dispatchEvent(middle);
        assert.true(middle.defaultPrevented);
        const left = new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true });
        document.querySelector('.fb-taskbar-tab').dispatchEvent(left);
        assert.false(left.defaultPrevented);
    });

    test('a split tab names both pages', async function (assert) {
        this.tab = { id: 'orders', title: 'Orders · Map', color: '#2563eb', split: { url: '/fleet-ops/scheduler', title: 'Scheduler', ratio: 0.6 } };
        await render(hbs`<div role="tablist"><Taskbar::Tab @tab={{this.tab}} @isActive={{true}} /></div>`);

        assert.dom('[role="tab"]').hasAttribute('title', 'Orders · Map ⧉ Scheduler');
        assert.dom('.fb-taskbar-tab-split').hasText('⧉').hasAttribute('aria-hidden', 'true');
        assert.dom('.fb-taskbar-tab-dot').exists({ count: 2 });
        assert.dom('[data-test-taskbar-tab-split]').hasText('Scheduler');
        assert.dom('[role="tab"] .fb-sr-only').hasText(', split with Scheduler');
        assert.dom('.fb-taskbar-tab-close').hasAttribute('aria-label', 'Close Orders · Map', 'the close button names the tab');

        this.set('tab', { ...this.tab, split: { url: '/fleet-ops/scheduler', title: null } });
        assert.dom('[data-test-taskbar-tab-split]').hasText('/fleet-ops/scheduler', 'an untitled split shows its URL');

        this.set('tab', { ...this.tab, split: null });
        assert.dom('.fb-taskbar-tab-split').doesNotExist();
        assert.dom('[role="tab"]').hasAttribute('title', 'Orders · Map');
    });
});
