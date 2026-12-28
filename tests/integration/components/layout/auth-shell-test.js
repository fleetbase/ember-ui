import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find, findAll, settled, triggerKeyEvent } from '@ember/test-helpers';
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

    test('a new @step starts at the top of the card', async function (assert) {
        this.step = 'account';
        await render(
            hbs`<div style="height: 200px;"><Layout::AuthShell @brand={{this.brand}} @step={{this.step}} style="height: 200px;"><div style="height: 900px;"></div></Layout::AuthShell></div>`
        );
        const shell = find('[data-test-auth-shell]');
        shell.scrollTop = 300;
        assert.true(shell.scrollTop > 0, 'the shell scrolls itself');

        this.set('step', 'questions');
        await settled();
        assert.strictEqual(shell.scrollTop, 0);
    });

    test('it lays out the logo, the card, the language menu and the footer', async function (assert) {
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} @label="Sign in"><p data-test-yielded>Card</p></Layout::AuthShell>`);

        assert.dom('[data-test-auth-shell] .fb-auth-backdrop').doesNotExist('no map behind the card');
        assert.dom('[data-test-auth-brand]').hasText('', 'the logo has no name beside it');
        assert.dom('[data-test-auth-brand] img').exists('the brand logo shows');
        assert.dom('main[data-test-auth-card]').hasAttribute('aria-label', 'Sign in');
        assert.dom('[data-test-auth-card] [data-test-yielded]').hasText('Card');
        assert.dom('.fb-auth-tools [data-test-auth-locale]').exists();
        assert.dom('[data-test-auth-status]').doesNotExist('no status without @status');
        assert.dom('.fb-auth-column').doesNotHaveClass('is-wide');
        assert.dom('[data-test-auth-footer] .fleetbase-attribution-notice').exists('the attribution stays');
        assert.dom(`[data-test-auth-footer] a[href="${PRIVACY_URL}"]`).hasText('Privacy');
        assert.dom(`[data-test-auth-footer] a[href="${TERMS_URL}"]`).hasText('Terms');
    });

    test('the footer links can be set', async function (assert) {
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} @privacyUrl="/privacy" @termsUrl="/terms" />`);

        assert.dom('[data-test-auth-footer] a[href="/privacy"]').exists();
        assert.dom('[data-test-auth-footer] a[href="/terms"]').exists();
    });

    test('@wide makes the card wider', async function (assert) {
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} @wide={{true}} />`);

        assert.dom('.fb-auth-column').hasClass('is-wide');
        assert.strictEqual(getComputedStyle(find('.fb-auth-card')).width, '460px');
    });

    test('the step dots fill up to the current one, and say so to a screen reader', async function (assert) {
        this.current = 1;
        await render(hbs`<Layout::AuthShell::Steps @current={{this.current}} @total={{2}} />`);

        const done = () => findAll('[data-test-auth-steps] i').map((dot) => dot.classList.contains('is-done'));
        assert.dom('[data-test-auth-steps]').hasText('Step 1 of 2');
        assert.deepEqual(done(), [true, false]);
        assert.dom('[data-test-auth-steps] i[aria-hidden="true"]').exists({ count: 2 });

        this.set('current', 2);
        assert.dom('[data-test-auth-steps]').hasText('Step 2 of 2');
        assert.deepEqual(done(), [true, true]);
    });

    test('without a total there are no dots', async function (assert) {
        await render(hbs`<Layout::AuthShell::Steps />`);

        assert.dom('[data-test-auth-steps] i').doesNotExist();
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

        assert.dom(TRIGGER).hasText('American English');
        assert.dom(`${TRIGGER} svg`).exists({ count: 2 }, 'a globe and an arrow');

        await click(TRIGGER);
        const options = findAll('.fb-auth-locale .fb-account-picker-option');
        assert.strictEqual(options.length, 2);
        assert.dom(options[0]).hasAttribute('aria-checked', 'true');
        assert.dom(options[0].querySelector('.fb-account-picker-hint')).doesNotExist('no English name beside English');
        assert.dom(options[1].querySelector('.fb-account-picker-hint')).hasText('French (France)');

        await click(options[1]);
        assert.deepEqual(this.language.changes, ['fr-fr']);
        assert.dom('.fb-auth-locale .fb-account-picker').doesNotExist('the menu closes');
        assert.dom(TRIGGER).hasText('français (France)');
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

        assert.dom(TRIGGER).hasText('Deutsch (Deutschland)');

        this.language.languages = undefined;
        this.language.currentLocale = undefined;
        await click(TRIGGER);
        assert.dom(TRIGGER).hasText('Language');
        assert.dom('.fb-auth-locale .fb-account-picker-option').doesNotExist();
    });

    test('a language the browser cannot name falls back to its listed name', async function (assert) {
        this.language.languages = [{ locale: 'xx-zz', language: 'Made-up' }];
        this.language.currentLocale = 'xx-zz';
        await render(hbs`<Layout::AuthShell @brand={{this.brand}} />`);

        assert.dom(TRIGGER).hasText('Made-up');
    });

    eachShellTheme((theme) => {
        test(`it has the measures of the design in the ${theme} theme`, async function (assert) {
            setShellTheme(theme);
            await render(
                hbs`<Layout::AuthShell @brand={{this.brand}}><div class="fb-auth-head"><h1 class="fb-auth-title">Sign in</h1></div><button type="button" class="fb-auth-submit">Continue</button><Layout::AuthShell::Steps @current={{1}} @total={{2}} /></Layout::AuthShell>`
            );

            const card = getComputedStyle(find('.fb-auth-card'));
            assert.strictEqual(card.width, '400px');
            assert.strictEqual(card.paddingTop, '26px');
            assert.strictEqual(card.borderTopLeftRadius, '18px');
            assert.strictEqual(card.rowGap, '16px');
            assert.strictEqual(card.backgroundColor, theme === 'dark' ? 'rgb(15, 23, 38)' : 'rgb(255, 255, 255)');

            assert.strictEqual(getComputedStyle(find('.fb-auth-title')).fontSize, '23px');

            const submit = getComputedStyle(find('.fb-auth-submit'));
            assert.strictEqual(submit.height, '44px');
            assert.strictEqual(submit.borderTopLeftRadius, '11px');
            assert.strictEqual(submit.backgroundColor, 'rgb(37, 99, 235)');

            const logo = getComputedStyle(find('.fb-auth-brand img'));
            assert.strictEqual(logo.height, '44px');
            assert.strictEqual(logo.borderTopLeftRadius, '11px');

            const tools = getComputedStyle(find('.fb-auth-tools'));
            assert.strictEqual(tools.height, '40px');
            assert.strictEqual(tools.backgroundColor, card.backgroundColor, 'the language menu is one solid colour');

            const dot = getComputedStyle(find('.fb-auth-steps > i'));
            assert.strictEqual(dot.width, '22px');
            assert.strictEqual(dot.height, '4px');
            assert.true(getComputedStyle(find('.fb-auth-shell')).backgroundImage.startsWith('radial-gradient('), 'the dot canvas');
        });
    });
});
