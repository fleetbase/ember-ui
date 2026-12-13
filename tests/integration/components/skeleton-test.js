import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | skeleton', function (hooks) {
    setupRenderingTest(hooks);

    test('it draws one hidden block in the requested shape and falls back to text', async function (assert) {
        await render(hbs`<Skeleton @variant="circle" @width="24px" @height="24px" data-test-block />`);

        assert.dom('[data-test-block]').hasClass('ui-skeleton');
        assert.dom('[data-test-block]').hasClass('ui-skeleton-circle');
        assert.dom('[data-test-block]').hasAttribute('aria-hidden', 'true');
        assert.dom('[data-test-block]').hasStyle({ width: '24px', height: '24px' });

        await render(hbs`<Skeleton @variant="nonsense" data-test-block />`);
        assert.dom('[data-test-block]').hasClass('ui-skeleton-text', 'an unknown variant renders as a text line');
    });

    test('text renders the requested number of lines with a short last line', async function (assert) {
        await render(hbs`<Skeleton::Text @lines={{4}} />`);

        assert.dom('.ui-skeleton-text .ui-skeleton').exists({ count: 4 });
        assert.dom('.ui-skeleton-text .ui-skeleton:last-child').hasAttribute('style', /width:\s*60%/);
    });

    test('table renders rows and columns with a heading row, a selection column and an identity first cell', async function (assert) {
        await render(hbs`<Skeleton::Table @rows={{3}} @columns={{4}} @checkbox={{true}} />`);

        assert.dom('.ui-skeleton-table thead th').exists({ count: 5 }, 'four columns plus the checkbox column');
        assert.dom('.ui-skeleton-table tbody tr').exists({ count: 3 });
        assert.dom('.ui-skeleton-table tbody tr:first-child td').exists({ count: 5 });
        assert.dom('.ui-skeleton-table tbody tr:first-child .ui-skeleton-identity').exists({ count: 1 });

        await render(hbs`<Skeleton::Table @header={{false}} @identityColumn={{false}} @rows={{2}} @columns={{2}} />`);
        assert.dom('.ui-skeleton-table thead').doesNotExist();
        assert.dom('.ui-skeleton-identity').doesNotExist();
    });

    test("a window's table: its controls and filter rows and a full-bleed table, at the window's heights", async function (assert) {
        await render(hbs`<Skeleton::WindowTable @label="Loading vehicles" />`);

        assert.dom('[role="status"]').hasAttribute('data-skeleton-view', 'window-table').hasAttribute('aria-busy', 'true');
        assert.dom('.ui-skeleton-sr-only').hasText('Loading vehicles');
        assert.dom('.ui-skeleton-window-table-controls .is-primary').exists({ count: 1 }, 'the new button, in the accent');
        assert.dom('.ui-skeleton-window-table-filters .is-dashed').exists({ count: 1 }, 'the filter chip');
        assert.dom('.ui-skeleton-window-table tbody tr').exists({ count: 16 });
        assert.dom('.ui-skeleton-window-table thead .ui-skeleton-table-check').exists('a selection column');

        await render(hbs`<Skeleton::WindowTable @rows={{3}} @columns={{2}} />`);
        assert.dom('.ui-skeleton-window-table tbody tr').exists({ count: 3 });
        assert.dom('.ui-skeleton-window-table thead th').exists({ count: 3 }, 'two columns and the selection column');
        assert.dom('.ui-skeleton-sr-only').hasAnyText('a default label');
    });

    test("a scheduler's timeline: the list still to plan, then lanes on an hourly track with events", async function (assert) {
        await render(hbs`<Skeleton::WindowTimeline @label="Loading scheduler" />`);

        assert.dom('[role="status"]').hasAttribute('data-skeleton-view', 'window-timeline').hasAttribute('aria-busy', 'true');
        assert.dom('.ui-skeleton-sr-only').hasText('Loading scheduler');
        assert.dom('.ui-skeleton-window-timeline-list .ui-skeleton-window-timeline-card').exists({ count: 7 });
        assert.dom('.ui-skeleton-window-timeline-hours > span').exists({ count: 6 }, 'six hours across');
        assert.dom('.ui-skeleton-window-timeline-lane').exists({ count: 6 });
        assert.dom('.ui-skeleton-window-timeline-track .is-event').exists({ count: 3 }, 'events on some lanes');
        assert.dom('.ui-skeleton-window-timeline-track .is-event').hasAttribute('style', /left: 18%; width: 22%;/);
    });

    test('a week of lanes: seven days, a row per lane with shifts on some days, and a totals row', async function (assert) {
        await render(hbs`<Skeleton::WindowWeek />`);

        assert.dom('[role="status"]').hasAttribute('data-skeleton-view', 'window-week');
        assert.dom('.ui-skeleton-sr-only').hasAnyText('a default label');
        assert.dom('.ui-skeleton-window-week-row.is-head > span').exists({ count: 8 }, 'the lane column and seven days');
        assert.dom('.ui-skeleton-window-week-row:not(.is-head):not(.is-foot)').exists({ count: 6 });
        assert.dom('.ui-skeleton-window-week-row .is-shift').exists({ count: 9 });
        assert.dom('.ui-skeleton-window-week-row.is-foot > span').exists({ count: 8 });
    });

    test('a settings page: sections of titled cards with label, sub-line and control blocks', async function (assert) {
        await render(hbs`<Skeleton::WindowSettings />`);

        assert.dom('[role="status"]').hasAttribute('data-skeleton-view', 'window-settings').hasAttribute('aria-busy', 'true').doesNotHaveClass('is-embedded');
        assert.dom('.ui-skeleton-sr-only').hasAnyText('a default label');
        assert.dom('.ui-skeleton-window-settings-section').exists({ count: 3 });
        assert.dom('.ui-skeleton-window-settings-row').exists({ count: 8 });
        assert.dom('.ui-skeleton-window-settings-label .ui-skeleton').exists({ count: 11 }, 'a label on every row, a sub-line on three');
        assert.dom('.ui-skeleton-window-settings-control.is-switch').exists({ count: 3 });
        assert.dom('.ui-skeleton-window-settings-control.is-number').exists({ count: 3 });
        assert.dom('.ui-skeleton-window-settings-control.is-field').exists({ count: 2 });

        await render(hbs`<Skeleton::WindowSettings @embedded={{true}} @label="Loading routing" @class="extra" />`);
        assert.dom('[role="status"]').hasClass('is-embedded').hasClass('extra');
        assert.dom('.ui-skeleton-sr-only').hasText('Loading routing');
    });

    test('a window draws the skeleton its view names, the table by default', async function (assert) {
        this.set('view', 'timeline');
        await render(hbs`<Skeleton::Window @view={{this.view}} @label="Loading" />`);
        assert.dom('[data-skeleton-view="window-timeline"]').exists();

        this.set('view', 'week');
        assert.dom('[data-skeleton-view="window-week"]').exists();

        this.set('view', 'settings');
        assert.dom('[data-skeleton-view="window-settings"]').exists();
        assert.dom('.ui-skeleton-sr-only').hasText('Loading');

        this.set('view', 'table');
        assert.dom('[data-skeleton-view="window-table"]').exists();

        this.set('view', null);
        assert.dom('[data-skeleton-view="window-table"]').exists('no view is the table');

        this.set('view', 'form');
        assert.dom('[data-skeleton-view="window-table"]').doesNotExist();
        assert.dom('.ui-skeleton-sr-only').hasText('Loading', 'a page view');
    });

    test('table defaults and caps its counts', async function (assert) {
        await render(hbs`<Skeleton::Table />`);
        assert.dom('.ui-skeleton-table tbody tr').exists({ count: 8 });
        assert.dom('.ui-skeleton-table thead th').exists({ count: 5 });

        await render(hbs`<Skeleton::Table @rows={{5000}} @columns={{1}} />`);
        assert.dom('.ui-skeleton-table tbody tr').exists({ count: 100 }, 'rows are capped');
    });

    test('cards grid renders count cards in the card anatomy', async function (assert) {
        await render(hbs`<Skeleton::CardsGrid @count={{6}} @columns={{3}} @mediaHeight={{120}} />`);

        assert.dom('.ui-skeleton-cards-grid').hasClass('ui-skeleton-cards-grid-cols-3');
        assert.dom('.ui-skeleton-card').exists({ count: 6 });
        assert.dom('.ui-skeleton-card:first-child .ui-skeleton-card-header').exists();
        assert.dom('.ui-skeleton-card:first-child .ui-skeleton-card-media').hasStyle({ height: '120px' });
        assert.dom('.ui-skeleton-card:first-child .ui-skeleton-card-footer .ui-skeleton-badge').exists();

        await render(hbs`<Skeleton::CardsGrid @count={{2}} @hideMedia={{true}} />`);
        assert.dom('.ui-skeleton-card-media').doesNotExist();
    });

    test('panel renders the identity strip, tabs and sections of fields', async function (assert) {
        await render(hbs`<Skeleton::Panel @tabs={{4}} @sections={{2}} @fieldsPerSection={{3}} />`);

        assert.dom('.ui-skeleton-panel-identity .ui-skeleton-avatar').exists();
        assert.dom('.ui-skeleton-panel-tabs .ui-skeleton').exists({ count: 4 });
        assert.dom('.ui-skeleton-panel-section').exists({ count: 2 });
        assert.dom('[data-skeleton-section="0"] .ui-skeleton-field').exists({ count: 3 });
    });

    test('form and stat tiles render their counts', async function (assert) {
        await render(hbs`<Skeleton::Form @fields={{5}} @columns={{2}} /><Skeleton::StatTiles @count={{3}} />`);

        assert.dom('.ui-skeleton-form').hasClass('ui-skeleton-form-cols-2');
        assert.dom('.ui-skeleton-form-field').exists({ count: 5 });
        assert.dom('.ui-skeleton-form-field .ui-skeleton-input').exists({ count: 5 });
        assert.dom('.ui-skeleton-stat-tile').exists({ count: 3 });
    });

    test('page announces itself once and draws the header and the view', async function (assert) {
        await render(hbs`<Skeleton::Page @label="Loading orders" @columns={{6}} @rows={{4}} />`);

        assert.dom('.ui-skeleton-page').hasAttribute('role', 'status');
        assert.dom('.ui-skeleton-page').hasAttribute('aria-busy', 'true');
        assert.dom('.ui-skeleton-page').hasAttribute('data-skeleton-view', 'table');
        assert.dom('.ui-skeleton-page .ui-skeleton-sr-only').hasText('Loading orders');
        assert.dom('.ui-skeleton-page-header').exists({ count: 1 });
        assert.dom('.ui-skeleton-page-header .ui-skeleton-page-header-search').exists();
        assert.dom('.ui-skeleton-page-header .ui-skeleton-button').exists({ count: 2 });
        assert.dom('.ui-skeleton-table-card .ui-skeleton-table-card-toolbar').exists();
        assert.dom('.ui-skeleton-table-card .ui-skeleton-table tbody tr').exists({ count: 4 });
        assert.dom('.ui-skeleton-table-card .ui-skeleton-table thead th').exists({ count: 7 }, 'six columns plus the checkbox column');
        assert.dom('.ui-skeleton-table-card .ui-skeleton-table-card-footer').exists();
        assert.dom('.ui-skeleton-page [aria-hidden="true"]').exists('the boxes themselves are hidden from assistive tech');
    });

    test('page switches body by view and takes a block', async function (assert) {
        await render(hbs`<Skeleton::Page @label="Loading" @view="cards" @count={{4}} @hideSearch={{true}} @hideAvatar={{true}} @actions={{1}} />`);
        assert.dom('.ui-skeleton-page').hasAttribute('data-skeleton-view', 'cards');
        assert.dom('.ui-skeleton-card').exists({ count: 4 });
        assert.dom('.ui-skeleton-page-header-search').doesNotExist();
        assert.dom('.ui-skeleton-page-header .ui-skeleton-avatar').doesNotExist();
        assert.dom('.ui-skeleton-page-header .ui-skeleton-button').exists({ count: 1 });

        await render(hbs`<Skeleton::Page @label="Loading" @view="dashboard" @tiles={{4}} />`);
        assert.dom('.ui-skeleton-stat-tile').exists({ count: 4 });
        assert.dom('.ui-skeleton-table').exists();

        await render(hbs`<Skeleton::Page @label="Loading" @view="form" @count={{3}} />`);
        assert.dom('.ui-skeleton-form-field').exists({ count: 3 });

        await render(hbs`<Skeleton::Page @label="Loading" @view="panel" @hideHeader={{true}} />`);
        assert.dom('.ui-skeleton-page-header').doesNotExist();
        assert.dom('.ui-skeleton-panel').exists();

        await render(hbs`<Skeleton::Page @label="Loading" @view="bogus"><div data-test-custom>custom</div></Skeleton::Page>`);
        assert.dom('.ui-skeleton-page').hasAttribute('data-skeleton-view', 'table', 'an unknown view falls back to the table');
        assert.dom('.ui-skeleton-page-body [data-test-custom]').exists('a block replaces the body');
        assert.dom('.ui-skeleton-table').doesNotExist();
    });

    test('page shapes its table card to the page: tabs, toolbar, checkbox, footer and identity column', async function (assert) {
        await render(hbs`<Skeleton::Page @label="Loading" @tabs={{6}} @columns={{3}} @rows={{2}} @identityColumn={{1}} @borderlessHeader={{true}} />`);
        assert.dom('.ui-skeleton-table-card-toolbar [data-skeleton-tab]').exists({ count: 6 });
        assert.dom('.ui-skeleton-table tbody tr:first-child td:nth-child(3) .ui-skeleton-identity').exists('the second column (after the checkbox) holds the identity');
        assert.dom('.ui-skeleton-table tbody tr:first-child td:nth-child(2) .ui-skeleton-identity').doesNotExist();
        assert.dom('.ui-skeleton-page-header').hasClass('ui-skeleton-page-header-borderless');

        await render(hbs`<Skeleton::Page @label="Loading" @toolbar={{false}} @checkbox={{false}} @footer={{false}} @columns={{4}} @identityColumn={{false}} />`);
        assert.dom('.ui-skeleton-table-card-toolbar').doesNotExist();
        assert.dom('.ui-skeleton-table-card-footer').doesNotExist();
        assert.dom('.ui-skeleton-table thead th').exists({ count: 4 }, 'no checkbox column');
        assert.dom('.ui-skeleton-identity').doesNotExist();
    });

    test('tabs draw an underlined strip with optional count pills', async function (assert) {
        await render(hbs`<Skeleton::Tabs @count={{3}} />`);
        assert.dom('.ui-skeleton-tabs').hasAttribute('aria-hidden', 'true');
        assert.dom('.ui-skeleton-tabs-item').exists({ count: 3 });
        assert.dom('.ui-skeleton-tabs-item .ui-skeleton-badge').doesNotExist();

        await render(hbs`<Skeleton::Tabs @count={{2}} @counts={{true}} />`);
        assert.dom('.ui-skeleton-tabs-item .ui-skeleton-badge').exists({ count: 2 });
    });

    test('card follows the card it stands in for', async function (assert) {
        await render(hbs`<Skeleton::Card @mediaFirst={{true}} @hideHeader={{true}} @lines={{4}} @footerActions={{2}} @mediaHeight={{144}} />`);
        assert.dom('.ui-skeleton-card > :first-child').hasClass('ui-skeleton-card-media', 'the image leads the card');
        assert.dom('.ui-skeleton-card-header').doesNotExist();
        assert.dom('.ui-skeleton-card-body [data-skeleton-line]').exists({ count: 4 });
        assert.dom('.ui-skeleton-card-footer [data-skeleton-card-action]').exists({ count: 2 });

        await render(hbs`<Skeleton::Card @avatar={{true}} @status="badge" @hideMedia={{true}} @footerActions={{1}} @footerBadge={{true}} />`);
        assert.dom('.ui-skeleton-card-header .ui-skeleton-card-identity .ui-skeleton-avatar').exists();
        assert.dom('.ui-skeleton-card-header > .ui-skeleton-badge').exists();
        assert.dom('.ui-skeleton-card-media').doesNotExist();
        assert.dom('.ui-skeleton-card-footer-row > .ui-skeleton-badge').exists('the footer leads with a badge');

        await render(hbs`<Skeleton::Card @subtitle={{true}} @footerActions={{2}} @footerLines={{3}} />`);
        assert.dom('.ui-skeleton-card-header .ui-skeleton-card-identity-text .ui-skeleton').exists({ count: 2 }, 'a title and its subtitle');
        assert.dom('.ui-skeleton-card-footer').hasClass('ui-skeleton-card-footer-stacked');
        assert.dom('.ui-skeleton-card-footer [data-skeleton-footer-line]').exists({ count: 3 });

        await render(hbs`<Skeleton::Card @lines={{0}} />`);
        assert.dom('.ui-skeleton-card-body').doesNotExist('no empty body without lines');

        await render(hbs`<Skeleton::Card @status={{false}} />`);
        assert.dom('.ui-skeleton-card-header .ui-skeleton-circle').doesNotExist();
        assert.dom('.ui-skeleton-card-media').exists('media after the header by default');
    });
});
