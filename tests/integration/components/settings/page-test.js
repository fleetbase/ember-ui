import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, settled } from '@ember/test-helpers';
import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { hbs } from 'ember-cli-htmlbars';
import { withoutService } from '../../../helpers/shell-stubs';

module('Integration | Component | settings/page', function (hooks) {
    setupRenderingTest(hooks);

    test('it is the column of sections, with no head when no title is given', async function (assert) {
        await render(hbs`<Settings::Page data-test-page><p data-test-body>Body</p></Settings::Page>`);

        assert.dom('[data-test-page]').hasClass('fb-settings-page').doesNotHaveClass('is-wide').doesNotHaveClass('is-legacy').hasAttribute('data-settings-page');
        assert.dom('.fb-settings-page-head').doesNotExist();
        assert.dom('.fb-settings-page-column [data-test-body]').hasText('Body');
        assert.dom('[data-skeleton-view="window-settings"]').doesNotExist();
    });

    test('a title heads it, with its actions beside it; @wide and @class style it', async function (assert) {
        await render(hbs`
            <Settings::Page @title="Routing" @wide={{true}} @class="extra">
                <:actions><button type="button" data-test-action>Reset</button></:actions>
                <:default><p data-test-body>Body</p></:default>
            </Settings::Page>
        `);

        assert.dom('.fb-settings-page').hasClass('is-wide').hasClass('extra');
        assert.dom('.fb-settings-page-title').hasText('Routing');
        assert.dom('.fb-settings-page-actions [data-test-action]').exists();
        assert.dom('[data-test-body]').exists();
    });

    test('@legacy marks a page that hosts content not built from sections', async function (assert) {
        await render(hbs`<Settings::Page @legacy={{true}} />`);

        assert.dom('.fb-settings-page').hasClass('is-legacy');
    });

    test('a title without actions has no actions slot', async function (assert) {
        await render(hbs`<Settings::Page @title="Routing" />`);

        assert.dom('.fb-settings-page-title').hasText('Routing');
        assert.dom('.fb-settings-page-actions').doesNotExist();
    });

    test('while loading it draws the settings skeleton, embedded, in place of its body', async function (assert) {
        await render(hbs`<Settings::Page @title="Routing" @isLoading={{true}} @loadingLabel="Loading routing"><p data-test-body>Body</p></Settings::Page>`);

        assert.dom('.fb-settings-page-title').hasText('Routing', 'the title stays');
        assert.dom('[data-skeleton-view="window-settings"]').hasClass('is-embedded');
        assert.dom('.ui-skeleton-sr-only').hasText('Loading routing');
        assert.dom('[data-test-body]').doesNotExist();
        assert.dom('.fb-settings-page-column').doesNotExist();
    });

    module('in a window', function (hooks) {
        let contextBar;

        hooks.beforeEach(function () {
            class ContextBarStub extends Service {
                @tracked defaultCrumbs = [];
                @tracked custom = null;
                get crumbs() {
                    return this.custom ?? this.defaultCrumbs;
                }
                get hasCustomCrumbs() {
                    return this.custom !== null;
                }
                setCrumbs(crumbs) {
                    this.custom = crumbs ? [...crumbs] : null;
                }
            }
            class RouterStub extends Service {
                currentRouteName = 'console.settings.two-fa';
            }
            this.owner.register('service:context-bar', ContextBarStub);
            this.owner.register('service:router', RouterStub);
            contextBar = this.owner.lookup('service:context-bar');
        });

        const WINDOW = hbs`<div class="fb-window-body"><Settings::Page @title={{this.title}} /></div>`;

        test('its title names the window: the last crumb takes it', async function (assert) {
            contextBar.defaultCrumbs = [
                { label: 'Settings', route: 'console.settings' },
                { label: 'Two Fa', route: 'console.settings.two-fa' },
            ];
            this.set('title', 'Two Factor');
            await render(WINDOW);

            assert.deepEqual(
                contextBar.crumbs.map((crumb) => crumb.label),
                ['Settings', 'Two Factor']
            );

            this.set('title', 'Two-Factor');
            await settled();
            assert.strictEqual(contextBar.crumbs[1].label, 'Two-Factor', 'a new title replaces the one it set');
        });

        test('an index page adds its title after its parent’s crumb', async function (assert) {
            this.owner.lookup('service:router').currentRouteName = 'console.settings.index';
            contextBar.defaultCrumbs = [{ label: 'Settings', route: 'console.settings' }];
            this.set('title', 'Organization');
            await render(WINDOW);

            assert.deepEqual(
                contextBar.crumbs.map((crumb) => crumb.label),
                ['Settings', 'Organization']
            );
        });

        test('crumbs already right, or set by the route itself, stay', async function (assert) {
            contextBar.defaultCrumbs = [{ label: 'Two Factor', route: 'console.settings.two-fa' }];
            this.set('title', 'Two Factor');
            await render(WINDOW);
            assert.false(contextBar.hasCustomCrumbs, 'a matching crumb is left as it is');

            contextBar.custom = [{ label: 'Own', route: 'console.settings.two-fa' }];
            this.set('title', 'Other');
            await settled();
            assert.strictEqual(contextBar.crumbs[0].label, 'Own', 'the route’s own crumbs win');
        });

        test('outside a window, or in a sheet, it leaves the crumbs alone', async function (assert) {
            contextBar.defaultCrumbs = [{ label: 'Two Fa', route: 'console.settings.two-fa' }];
            this.set('title', 'Two Factor');
            await render(hbs`<Settings::Page @title={{this.title}} /><div class="fb-window-body"><div class="fb-sheet"><Settings::Page @title={{this.title}} /></div></div>`);

            assert.false(contextBar.hasCustomCrumbs);
        });

        test('with no default crumbs and no route name it is the only crumb', async function (assert) {
            contextBar.defaultCrumbs = undefined;
            withoutService(this.owner, 'router');
            this.set('title', 'Two Factor');
            await render(WINDOW);

            assert.deepEqual(contextBar.crumbs, [{ label: 'Two Factor', route: '' }]);
        });

        test('custom crumbs that are not a list are replaced', async function (assert) {
            let set = null;
            this.owner.unregister('service:context-bar');
            this.owner.register(
                'service:context-bar',
                class extends Service {
                    defaultCrumbs = [{ label: 'Settings', route: 'console.settings' }];
                    hasCustomCrumbs = true;
                    crumbs = undefined;
                    setCrumbs(crumbs) {
                        set = crumbs;
                    }
                }
            );
            this.set('title', 'Two Factor');
            await render(WINDOW);

            assert.deepEqual(set, [{ label: 'Two Factor', route: 'console.settings' }], 'the last default crumb takes the title');
        });

        test('without a context bar service it sets no crumbs', async function (assert) {
            withoutService(this.owner, 'context-bar');
            this.set('title', 'Two Factor');
            await render(WINDOW);

            assert.dom('.fb-settings-page').exists();
            assert.false(contextBar.hasCustomCrumbs, 'the stub is never asked');
        });
    });
});
