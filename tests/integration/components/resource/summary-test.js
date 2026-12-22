import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, findAll, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import ObjectProxy from '@ember/object/proxy';
import Service from '@ember/service';
import { registerResourceDescriptor, setResourceOpener } from '@fleetbase/ember-ui/utils/resource-registry';

function factLabels() {
    return findAll('[data-test-resource-summary-fact]').map((node) => node.textContent.replace(/\s+/g, ' ').trim());
}

module('Integration | Component | resource/summary', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.owner.register('template:components/widget/pill', hbs`<span data-test-widget-pill>{{@resource.name}}</span>`);
        this.set('record', { resourceType: 'widget', name: 'Widget One', serial: 'W-1' });
    });

    function registerWidget(owner, overrides = {}) {
        return registerResourceDescriptor(owner, {
            key: 'widget',
            icon: 'cube',
            modelNames: ['widget'],
            title: (record) => record.name,
            identifier: (record) => record.serial,
            ...overrides,
        });
    }

    module('the header', function () {
        test('it shows the title and identifier', async function (assert) {
            registerWidget(this.owner);

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);

            assert.dom('[data-test-resource-summary-title]').hasText('Widget One');
            assert.dom('[data-test-resource-summary-identifier]').hasText('W-1');
        });

        test('with no record it shows the fallback title and no identifier', async function (assert) {
            await render(hbs`<Resource::Summary @titleFallback="Nothing" />`);

            assert.dom('[data-test-resource-summary-title]').hasText('Nothing');
            assert.dom('[data-test-resource-summary-identifier]').doesNotExist();
        });

        test('a record with an image url shows a photo, otherwise an icon', async function (assert) {
            registerWidget(this.owner, { image: () => ({ url: '/img/a.png', shape: 'square' }) });
            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            assert.dom('[data-test-resource-summary-image]').hasAttribute('src', '/img/a.png');
            assert.dom('[data-test-resource-summary-image]').hasAttribute('data-shape', 'square');

            registerWidget(this.owner, { image: () => ({}) });
            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            assert.dom('[data-test-resource-summary-icon]').exists('with nothing to show it falls back to the descriptor icon');
        });

        test('the online dot is shown only when the descriptor knows', async function (assert) {
            registerWidget(this.owner, { online: (record) => record.connected });

            this.set('record', { resourceType: 'widget', name: 'Widget One', connected: true });
            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            assert.dom('[data-test-resource-summary-online]').hasAttribute('data-online', 'true');

            this.set('record', { resourceType: 'widget', name: 'Widget One', connected: false });
            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            assert.dom('[data-test-resource-summary-online]').hasAttribute('data-online', 'false');

            registerWidget(this.owner);
            this.set('record', { resourceType: 'widget', name: 'Widget One' });
            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            assert.dom('[data-test-resource-summary-online]').doesNotExist('nothing known means no dot');
        });

        test('a status is shown as a badge, and a blank one is not', async function (assert) {
            registerWidget(this.owner, { status: (record) => record.state });

            this.set('record', { resourceType: 'widget', name: 'Widget One', state: 'active' });
            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            assert.dom('[data-test-resource-summary-status]').exists();

            this.set('record', { resourceType: 'widget', name: 'Widget One', state: '' });
            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            assert.dom('[data-test-resource-summary-status]').doesNotExist('an empty status is no status');
        });
    });

    module('the facts', function () {
        test('it lists the descriptor facts', async function (assert) {
            registerWidget(this.owner, {
                facts: (record) => [
                    { label: 'Serial', value: record.serial },
                    { label: 'Location', value: 'Depot 4' },
                ],
            });

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);

            assert.ok(
                factLabels().some((text) => text.includes('Depot 4')),
                'a fact is listed'
            );
        });

        test('a fact that only repeats the title, identifier or status is dropped', async function (assert) {
            registerWidget(this.owner, {
                status: () => 'active',
                facts: (record) => [
                    { label: 'Name', value: record.name },
                    { label: 'Serial', value: record.serial },
                    { label: 'State', value: 'active' },
                    { label: 'Location', value: 'Depot 4' },
                ],
            });

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);

            const text = factLabels().join(' | ');
            assert.notOk(/Widget One/.test(text), 'the title is not repeated');
            assert.notOk(/W-1/.test(text), 'the identifier is not repeated');
            assert.ok(/Depot 4/.test(text), 'a fact that adds something is kept');
        });

        test('a related fact is kept even when it repeats, because it renders as a pill', async function (assert) {
            registerWidget(this.owner, {
                facts: (record) => [{ label: 'Itself', related: record, relatedType: 'widget', value: record.name }],
            });

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);

            assert.dom('[data-test-widget-pill]').exists('the related record renders as its pill');
        });
    });

    module('hydration', function () {
        test('a descriptor hydrate replaces the record it shows', async function (assert) {
            registerWidget(this.owner, {
                hydrate: () => Promise.resolve({ resourceType: 'widget', name: 'Hydrated widget', serial: 'W-9' }),
            });

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);

            assert.dom('[data-test-resource-summary-title]').hasText('Hydrated widget');
            assert.dom('[data-test-resource-summary-identifier]').hasText('W-9');
        });

        test('a record may load itself when the descriptor does not', async function (assert) {
            registerWidget(this.owner);
            this.set('record', {
                resourceType: 'widget',
                name: 'Stub',
                serial: 'W-1',
                loadResource: () => Promise.resolve({ resourceType: 'widget', name: 'Loaded widget', serial: 'W-2' }),
            });

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);

            assert.dom('[data-test-resource-summary-title]').hasText('Loaded widget');
        });

        test('a hydrate that returns nothing usable leaves the record alone', async function (assert) {
            registerWidget(this.owner, { hydrate: () => Promise.resolve(null) });

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);

            assert.dom('[data-test-resource-summary-title]').hasText('Widget One');
        });

        test('a hydrate that fails falls back to what the record already carries', async function (assert) {
            registerWidget(this.owner, { hydrate: () => Promise.reject(new Error('offline')) });

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);

            assert.dom('[data-test-resource-summary-title]').hasText('Widget One', 'the card still shows what it had');
            assert.dom('[data-test-resource-summary-skeleton]').doesNotExist('and it is no longer loading');
            assert.dom('[data-test-resource-summary-failed]').exists('and says the rest is missing');
        });

        test('with no record there is nothing to hydrate', async function (assert) {
            registerWidget(this.owner);

            await render(hbs`<Resource::Summary @resourceType="widget" />`);

            assert.dom('[data-test-resource-summary]').exists('the card renders without throwing');
        });

        test('a hydrated proxy is unwrapped', async function (assert) {
            registerWidget(this.owner, {
                hydrate: () => Promise.resolve(ObjectProxy.create({ content: { resourceType: 'widget', name: 'Unwrapped', serial: 'W-3' } })),
            });

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);

            assert.dom('[data-test-resource-summary-title]').hasText('Unwrapped');
        });
    });

    module('the view action', function () {
        test('it is withheld when there is nothing to view', async function (assert) {
            registerWidget(this.owner);

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);

            assert.dom('[data-test-resource-summary-view]').doesNotExist();
        });

        test('an opener offers the view button and opens the record', async function (assert) {
            registerWidget(this.owner);
            const opened = [];
            setResourceOpener(this.owner, 'widget', (record) => {
                opened.push(record);
                return true;
            });

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            await click('[data-test-resource-summary-view]');

            assert.deepEqual(opened, [this.record]);
        });

        test('@onView wins over the opener and is given the record', async function (assert) {
            registerWidget(this.owner);
            const viewed = [];
            const opened = [];
            setResourceOpener(this.owner, 'widget', (record) => {
                opened.push(record);
                return true;
            });
            this.set('onView', (record) => viewed.push(record));

            await render(hbs`<Resource::Summary @resource={{this.record}} @onView={{this.onView}} />`);
            await click('[data-test-resource-summary-view]');

            assert.deepEqual(viewed, [this.record]);
            assert.deepEqual(opened, [], 'the opener is not also run');
        });

        test('@showView={{false}} withholds the button even when it could view', async function (assert) {
            registerWidget(this.owner);
            this.set('onView', () => {});

            await render(hbs`<Resource::Summary @resource={{this.record}} @onView={{this.onView}} @showView={{false}} />`);

            assert.dom('[data-test-resource-summary-view]').doesNotExist();
        });

        test('viewing closes the card when it is hosted in one', async function (assert) {
            registerWidget(this.owner);
            const closes = [];
            this.set('onView', () => {});
            this.set('onClose', () => closes.push('closed'));

            await render(hbs`<Resource::Summary @resource={{this.record}} @onView={{this.onView}} @onClose={{this.onClose}} />`);
            await click('[data-test-resource-summary-view]');

            assert.deepEqual(closes, ['closed']);
        });

        test('@viewLabel names the button', async function (assert) {
            registerWidget(this.owner);
            this.set('onView', () => {});

            await render(hbs`<Resource::Summary @resource={{this.record}} @onView={{this.onView}} @viewLabel="Open widget" />`);

            assert.dom('[data-test-resource-summary-view]').hasText('Open widget');
        });

        test('it falls back to "Open" when intl has no label for it', async function (assert) {
            registerWidget(this.owner);
            this.owner.unregister('service:intl');
            this.owner.register(
                'service:intl',
                class extends Service {
                    exists() {
                        return false;
                    }

                    t(key) {
                        return key;
                    }
                }
            );
            this.set('onView', () => {});

            await render(hbs`<Resource::Summary @resource={{this.record}} @onView={{this.onView}} />`);

            assert.dom('[data-test-resource-summary-view]').hasText('Open', 'the built-in English label is the last resort');
        });
    });

    module('quick actions and the menu', function (hooks) {
        hooks.beforeEach(function () {
            this.ran = [];
            this.set('onClose', () => this.ran.push('closed'));
            registerWidget(this.owner, {
                actions: () => [
                    { key: 'find', label: 'Find', icon: 'map', fn: (record) => this.ran.push(`find ${record.serial}`) },
                    { key: 'call', label: 'Call', icon: 'phone', href: 'tel:+6512345' },
                    { key: 'nameless', icon: 'phone' },
                ],
                menu: () => [{ separator: true }, { text: 'Edit', fn: () => this.ran.push('edit') }, { separator: true }, { text: 'Remove', class: 'text-red-500' }, { separator: true }],
            });
        });

        test('a quick action gets the record and closes the card', async function (assert) {
            await render(hbs`<Resource::Summary @resource={{this.record}} @onClose={{this.onClose}} />`);

            assert.dom('[data-test-resource-summary-action]').exists({ count: 2 }, 'one without a name is left out');
            assert.dom('[data-test-resource-summary-action="call"]').hasAttribute('href', 'tel:+6512345');

            await click('[data-test-resource-summary-action="find"]');
            assert.deepEqual(this.ran, ['find W-1', 'closed']);
        });

        test('the menu drops separators at its ends, marks what is dangerous and runs items', async function (assert) {
            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            await click('[data-test-resource-summary-more]');

            assert.dom('[data-test-resource-summary-menu] [role="menuitem"]').exists({ count: 2 });
            assert.dom('[data-test-resource-summary-menu] [role="separator"]').exists({ count: 1 });
            assert.dom('[data-test-resource-summary-menu] .is-danger').hasText('Remove');

            await click('[data-test-resource-summary-menu] [role="menuitem"]');
            assert.deepEqual(this.ran, ['edit']);
            assert.dom('[data-test-resource-summary-menu]').doesNotExist();
        });

        test('Esc closes the menu first, then the card', async function (assert) {
            await render(hbs`<Resource::Summary @resource={{this.record}} @onClose={{this.onClose}} />`);
            await click('[data-test-resource-summary-more]');

            await triggerKeyEvent('[data-test-resource-summary]', 'keydown', 'Escape');
            assert.dom('[data-test-resource-summary-menu]').doesNotExist();
            assert.deepEqual(this.ran, []);

            await triggerKeyEvent('[data-test-resource-summary]', 'keydown', 'Escape');
            assert.deepEqual(this.ran, ['closed']);
        });
    });

    test('live readings show above the facts, and a notice takes the place of the online state', async function (assert) {
        registerWidget(this.owner, { online: () => true });
        this.set('live', [{ label: 'Speed', value: '42 km/h' }]);

        await render(hbs`<Resource::Summary @resource={{this.record}} @live={{this.live}} @notice={{this.notice}} />`);
        assert.dom('[data-test-resource-summary-live] dd').hasText('42 km/h');
        // The label comes through intl; the dummy app's intl echoes the key.
        assert.dom('[data-test-resource-summary-online]').hasAttribute('data-online', 'true').hasText('resource-summary.online');

        this.set('notice', 'Reconnecting');
        assert.dom('[data-test-resource-summary-notice]').hasText('Reconnecting');
        assert.dom('[data-test-resource-summary-online]').doesNotExist();
        assert.dom('[data-test-resource-summary-live]').hasClass('is-stale');
    });
    module('labels, permissions and the keyboard', function (hooks) {
        hooks.beforeEach(function () {
            this.ran = [];
            this.set('onClose', () => this.ran.push('closed'));
        });

        function withoutLabels(owner) {
            owner.unregister('service:intl');
            owner.register(
                'service:intl',
                class extends Service {
                    exists() {
                        return false;
                    }

                    t(key) {
                        return key;
                    }
                }
            );
        }

        test('without intl labels the card speaks plain English', async function (assert) {
            withoutLabels(this.owner);
            registerWidget(this.owner, {
                online: (record) => record.connected,
                hydrate: async () => {
                    throw new Error('offline');
                },
                menu: () => [{ text: 'Edit', fn: () => {} }],
            });
            this.set('record', { resourceType: 'widget', name: 'Widget One', connected: true });
            this.set('dismiss', () => this.ran.push('dismissed'));

            await render(hbs`<Resource::Summary @resource={{this.record}} @onDismiss={{this.dismiss}} />`);
            assert.dom('[data-test-resource-summary-online]').hasText('Online');
            assert.dom('[data-test-resource-summary-dismiss]').hasAttribute('aria-label', 'Close');
            assert.dom('[data-test-resource-summary-more]').hasAttribute('aria-label', 'More actions');
            assert.dom('[data-test-resource-summary-failed]').hasText('Could not load the rest');

            await click('[data-test-resource-summary-dismiss]');
            assert.deepEqual(this.ran, ['dismissed']);

            this.set('record', { resourceType: 'widget', name: 'Widget One', connected: false });
            await render(hbs`<Resource::Summary @resource={{this.record}} @hydrate={{false}} />`);
            assert.dom('[data-test-resource-summary-online]').hasText('Offline');
            assert.dom('[data-test-resource-summary-failed]').doesNotExist('with @hydrate={{false}} nothing is loaded, so nothing fails');
        });

        test('an item needs its permission, and may name its label by key', async function (assert) {
            this.owner.register(
                'service:abilities',
                class extends Service {
                    can(permission) {
                        return permission === 'fleet-ops view widget';
                    }
                },
                { instantiate: true }
            );
            registerWidget(this.owner, {
                actions: () => [
                    { key: 'allowed', label: 'Track', permission: 'fleet-ops view widget' },
                    { key: 'denied', label: 'Delete', permission: 'fleet-ops delete widget' },
                    { key: 'keyed', labelKey: 'resource-summary.track' },
                ],
            });

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            assert.deepEqual(
                findAll('[data-test-resource-summary-action]').map((node) => node.dataset.testResourceSummaryAction),
                ['allowed', 'keyed']
            );
            assert.dom('[data-test-resource-summary-action="keyed"]').hasText('resource-summary.track', 'through intl, which echoes the key here');
        });

        test('following a link among the facts lets the card go, after the link has its turn', async function (assert) {
            registerWidget(this.owner, {
                facts: () => [
                    { label: 'Depot', value: 'Depot 4' },
                    { label: 'Driver', value: 'Ana Lim', open: () => this.ran.push('opened driver') },
                ],
            });

            await render(hbs`<Resource::Summary @resource={{this.record}} @onClose={{this.onClose}} />`);
            await click('.resource-summary-fact span[title="Depot 4"]');
            assert.deepEqual(this.ran, [], 'plain text is not a link');

            await click('.resource-summary-link');
            assert.deepEqual(this.ran, ['opened driver', 'closed']);

            await render(hbs`<Resource::Summary @resource={{this.record}} />`);
            await click('.resource-summary-link');
            assert.deepEqual(this.ran, ['opened driver', 'closed', 'opened driver'], 'with nothing to close, it only follows');
        });

        test('the menu opens upwards near the bottom, toggles shut, and the arrows move through it', async function (assert) {
            registerWidget(this.owner, {
                menu: () => [
                    { text: 'Edit', fn: () => {} },
                    { text: 'Copy', fn: () => {} },
                    { text: 'Remove', fn: () => {} },
                ],
            });

            await render(hbs`<div style="padding-top: 4000px"><Resource::Summary @resource={{this.record}} /></div>`);
            await click('[data-test-resource-summary-more]');
            assert.dom('[data-test-resource-summary-menu]').hasClass('is-above', 'no room below');

            const items = findAll('[data-test-resource-summary-menu] [role="menuitem"]');
            assert.dom(items[0]).isFocused('the first item takes focus');
            await triggerKeyEvent('[data-test-resource-summary]', 'keydown', 'ArrowDown');
            assert.dom(items[1]).isFocused();
            await triggerKeyEvent('[data-test-resource-summary]', 'keydown', 'ArrowUp');
            await triggerKeyEvent('[data-test-resource-summary]', 'keydown', 'ArrowUp');
            assert.dom(items[2]).isFocused('up from the first is the last');
            await triggerKeyEvent('[data-test-resource-summary]', 'keydown', 'Tab');
            assert.dom(items[2]).isFocused('other keys are left alone');

            await click('[data-test-resource-summary-more]');
            assert.dom('[data-test-resource-summary-menu]').doesNotExist('a second click shuts it');

            await triggerKeyEvent('[data-test-resource-summary]', 'keydown', 'ArrowDown');
            assert.dom('[data-test-resource-summary-menu]').doesNotExist('arrows do nothing with it shut');
        });

        test('Esc with neither a menu nor a card to close is left to the page', async function (assert) {
            registerWidget(this.owner);
            this.set('outer', () => this.ran.push('page heard Escape'));
            await render(hbs`
                {{! template-lint-disable no-invalid-interactive }}
                <div {{on "keydown" this.outer}}><Resource::Summary @resource={{this.record}} /></div>
            `);
            await triggerKeyEvent('[data-test-resource-summary]', 'keydown', 'Escape');
            assert.deepEqual(this.ran, ['page heard Escape']);
        });
    });
});
