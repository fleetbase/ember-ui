import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find, findAll, triggerKeyEvent } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { setupShellTheme, setShellTheme, eachShellTheme } from '@fleetbase/ember-ui/test-support';
import { PRIVACY_URL, TERMS_URL } from '@fleetbase/ember-ui/components/layout/auth-shell';

class LanguageStub extends Service {
    @tracked currentLocale = 'en-us';
    @tracked languages = [
        { locale: 'en-us', language: 'English' },
        { locale: 'fr-fr', language: 'Français' },
    ];
    changes = [];

    changeLocale(locale) {
        this.changes.push(locale);
        this.currentLocale = locale;
    }
}

const TRIGGER = '.fb-auth-locale-trigger';

module('Integration | Component | layout/auth-shell', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);

    hooks.beforeEach(function () {
        this.owner.register('service:language', LanguageStub);
        this.language = this.owner.lookup('service:language');
        this.brand = { icon_url: '/images/icon.png' };
    });

    test('it lays out the map, the pills, the card and the footer', async function (assert) {
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} @label="Sign in"><p data-test-yielded>Card</p></Layout::AuthShell>`);

        assert.dom('[data-test-auth-shell] .fb-auth-backdrop svg.fb-map-art').exists('an illustrated map fills the backdrop');
        assert.dom('.fb-auth-backdrop').hasAttribute('aria-hidden', 'true');
        assert.dom('.fb-map-art-route').exists('the map carries a route');
        assert.dom('.fb-auth-veil').exists();
        assert.dom('[data-test-auth-brand]').hasText('Fleetbase');
        assert.dom('[data-test-auth-brand] img').exists('the brand logo shows');
        assert.dom('main[data-test-auth-card]').hasAttribute('aria-label', 'Sign in');
        assert.dom('[data-test-auth-card] [data-test-yielded]').hasText('Card');
        assert.dom('[data-test-auth-status]').doesNotExist('no status without @status');
        assert.dom('[data-test-auth-footer] .fleetbase-attribution-notice').exists('the attribution stays');
        assert.dom(`[data-test-auth-footer] a[href="${PRIVACY_URL}"]`).hasText('Privacy');
        assert.dom(`[data-test-auth-footer] a[href="${TERMS_URL}"]`).hasText('Terms');
    });

    test('the brand name and footer links can be set', async function (assert) {
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} @brandName="CityOps" @privacyUrl="/privacy" @termsUrl="/terms" />`);

        assert.dom('[data-test-auth-brand]').hasText('CityOps');
        assert.dom('[data-test-auth-footer] a[href="/privacy"]').exists();
        assert.dom('[data-test-auth-footer] a[href="/terms"]').exists();
    });

    test('a status chip shows in its tone', async function (assert) {
        this.status = { text: 'All systems normal' };
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} @status={{this.status}} />`);

        assert.dom('[data-test-auth-status]').hasClass('is-ok').includesText('All systems normal');

        for (const [tone, expected] of [
            ['warn', 'is-warn'],
            ['critical', 'is-critical'],
            ['purple', 'is-ok'],
        ]) {
            this.set('status', { text: 'Degraded', tone });
            assert.dom('[data-test-auth-status]').hasClass(expected, tone);
        }
    });

    test('the language menu names the current language and switches it', async function (assert) {
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} />`);

        assert.dom(TRIGGER).hasText('American English ▾');

        await click(TRIGGER);
        const options = findAll('.fb-auth-locale .fb-account-picker-option');
        assert.strictEqual(options.length, 2);
        assert.dom(options[0]).hasAttribute('aria-checked', 'true');
        assert.dom(options[0].querySelector('.fb-account-picker-hint')).doesNotExist('no English name beside English');
        assert.dom(options[1].querySelector('.fb-account-picker-hint')).hasText('French (France)');

        await click(options[1]);
        assert.deepEqual(this.language.changes, ['fr-fr']);
        assert.dom('.fb-auth-locale .fb-account-picker').doesNotExist('the menu closes');
        assert.dom(TRIGGER).hasText('français (France) ▾');
    });

    test('Escape in the language search closes the menu', async function (assert) {
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} />`);
        await click(TRIGGER);
        assert.dom('.fb-auth-locale .fb-account-picker').exists();

        await triggerKeyEvent('.fb-auth-locale .fb-account-picker', 'keydown', 'Escape');
        assert.dom('.fb-auth-locale .fb-account-picker').doesNotExist();
    });

    test('a language outside the list is named by the browser, else "Language"', async function (assert) {
        this.language.languages = [];
        this.language.currentLocale = 'de-de';
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} />`);

        assert.dom(TRIGGER).hasText('Deutsch (Deutschland) ▾');

        this.language.languages = undefined;
        this.language.currentLocale = undefined;
        await click(TRIGGER);
        assert.dom(TRIGGER).hasText('Language ▾');
        assert.dom('.fb-auth-locale .fb-account-picker-option').doesNotExist();
    });

    test('a language the browser cannot name falls back to its listed name', async function (assert) {
        this.language.languages = [{ locale: 'xx-zz', language: 'Made-up' }];
        this.language.currentLocale = 'xx-zz';
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} />`);

        assert.dom(TRIGGER).hasText('Made-up ▾');
    });

    eachShellTheme((theme) => {
        test(`it matches the B5 board in the ${theme} theme`, async function (assert) {
            setShellTheme(theme);
            await render(
                hbs`<Layout::AuthShell @brand={{this.brand}}><div class="fb-auth-head"><span class="fb-auth-eyebrow">Step 1 · Sign in</span><h1 class="fb-auth-title">Welcome back</h1></div><button type="button" class="fb-auth-submit">Sign in</button></Layout::AuthShell>`
            );

            const card = getComputedStyle(find('.fb-auth-card'));
            assert.strictEqual(card.width, '440px');
            assert.strictEqual(card.paddingTop, '32px');
            assert.strictEqual(card.borderTopLeftRadius, '20px');
            assert.strictEqual(card.rowGap, '16px');
            assert.strictEqual(card.backgroundColor, theme === 'dark' ? 'rgba(15, 23, 38, 0.96)' : 'rgba(255, 255, 255, 0.96)');

            const eyebrow = getComputedStyle(find('.fb-auth-eyebrow'));
            assert.strictEqual(eyebrow.fontSize, '12px');
            assert.strictEqual(eyebrow.fontWeight, '700');
            assert.strictEqual(eyebrow.textTransform, 'uppercase');
            assert.strictEqual(getComputedStyle(find('.fb-auth-title')).fontSize, '24px');

            const submit = getComputedStyle(find('.fb-auth-submit'));
            assert.strictEqual(submit.height, '46px');
            assert.strictEqual(submit.borderTopLeftRadius, '12px');
            assert.strictEqual(submit.backgroundColor, 'rgb(37, 99, 235)');

            const pill = getComputedStyle(find('.fb-auth-brand'));
            assert.strictEqual(pill.height, '44px');
            assert.strictEqual(pill.borderTopLeftRadius, '14px');
            assert.strictEqual(getComputedStyle(find('.fb-auth-backdrop')).opacity, '0.55');
        });
    });
});
