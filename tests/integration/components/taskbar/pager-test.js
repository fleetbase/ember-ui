import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { taskbarState } from '@fleetbase/ember-ui/utils/taskbar';

module('Integration | Component | taskbar/pager', function (hooks) {
    setupRenderingTest(hooks);

    test('it renders nothing without a source, and counts itself as a host while mounted', async function (assert) {
        this.show = true;
        await render(hbs`{{#if this.show}}<Taskbar::Pager />{{/if}}`);
        assert.dom('.fb-taskbar-pager').doesNotExist();
        assert.true(taskbarState.hasPagerHost);

        this.set('show', false);
        await settled();
        assert.false(taskbarState.hasPagerHost);
    });

    test('@meta and @onPageChange: range, previous and next, disabled at the ends', async function (assert) {
        this.meta = { current_page: 1, last_page: 3, from: 1, to: 14, total: 40 };
        this.pages = [];
        this.onPageChange = (page) => this.pages.push(page);
        await render(hbs`<Taskbar::Pager @meta={{this.meta}} @onPageChange={{this.onPageChange}} />`);

        assert.dom('.fb-taskbar-pager').hasAttribute('aria-label', 'Pagination');
        assert.dom('.fb-taskbar-pager-range').hasText('1–14 of 40');
        assert.dom('[aria-label="Previous page"]').isDisabled();
        assert.dom('[aria-label="Next page"]').isNotDisabled();
        await click('[aria-label="Next page"]');

        this.set('meta', { current_page: 3, last_page: 3, from: 29, to: 40, total: 40 });
        assert.dom('[aria-label="Next page"]').isDisabled();
        await click('[aria-label="Previous page"]');
        assert.deepEqual(this.pages, [2, 2]);
    });

    test('partial meta and no handler', async function (assert) {
        this.meta = { total: 0 };
        await render(hbs`<Taskbar::Pager @meta={{this.meta}} />`);
        assert.dom('.fb-taskbar-pager-range').hasText('0 results');
        assert.dom('[aria-label="Previous page"]').isDisabled();
        assert.dom('[aria-label="Next page"]').isDisabled();

        this.set('meta', { total: 9, last_page: 2 });
        assert.dom('.fb-taskbar-pager-range').hasText('1–9 of 9');
        await click('[aria-label="Next page"]');
        assert.dom('.fb-taskbar-pager').exists();
    });

    test('Taskbar::PagerSource hands a table’s pagination over while mounted', async function (assert) {
        this.meta = { current_page: 1, last_page: 2, from: 1, to: 10, total: 12 };
        this.pages = [];
        this.onPageChange = (page) => this.pages.push(page);
        this.show = true;
        await render(hbs`<Taskbar::Pager />{{#if this.show}}<Taskbar::PagerSource @meta={{this.meta}} @onPageChange={{this.onPageChange}} />{{/if}}`);

        assert.dom('.fb-taskbar-pager-range').hasText('1–10 of 12');
        await click('[aria-label="Next page"]');
        assert.deepEqual(this.pages, [2]);

        this.set('meta', { current_page: 2, last_page: 2, from: 11, to: 12, total: 12 });
        assert.dom('.fb-taskbar-pager-range').hasText('11–12 of 12', 'follows the arguments live');

        this.set('show', false);
        await settled();
        assert.dom('.fb-taskbar-pager').doesNotExist();
    });

    test('a source without meta or a handler', async function (assert) {
        this.meta = undefined;
        await render(hbs`<Taskbar::Pager /><Taskbar::PagerSource @meta={{this.meta}} />`);
        assert.dom('.fb-taskbar-pager').doesNotExist();
        this.set('meta', { current_page: 1, last_page: 2, total: 2 });
        await click('[aria-label="Next page"]');
        assert.strictEqual(taskbarState.pager.meta.total, 2);
    });
});
