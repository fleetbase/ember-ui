import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { setupShellTheme, setShellTheme, eachShellTheme } from '@fleetbase/ember-ui/test-support';

class LanguageStub extends Service {
    @tracked currentLocale = 'en-us';
    languages = [{ locale: 'en-us', language: 'English' }];
    changeLocale() {}
}

const STEPS = [
    { id: 'account', title: 'Your account', description: 'Ronald Richardson', state: 'done' },
    { id: 'organization', title: 'Organization', state: 'done' },
    { id: 'operation', title: 'Your operation', description: 'Modules and workspace', state: 'current' },
    { id: 'team', title: 'Invite your team', state: 'todo' },
    { id: 'connect', title: 'Connect', state: 'something-else' },
];

module('Integration | Component | layout/onboard-shell', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);

    hooks.beforeEach(function () {
        this.owner.register('service:language', LanguageStub);
        this.brand = { icon_url: '/images/icon.png' };
        this.steps = STEPS;
    });

    test('it lays out the pills, the steps rail and the step card', async function (assert) {
        await render(hbs`<Layout::OnboardShell @brand={{this.brand}} @steps={{this.steps}}><p data-test-yielded>Step</p></Layout::OnboardShell>`);

        assert.dom('[data-test-onboard-brand]').hasText('Set up Fleetbase');
        assert.dom('[data-test-auth-locale]').exists('the language menu is on the right pill');
        assert.dom('[data-test-onboard-exit]').doesNotExist('no exit without @onExit');
        assert.dom('[data-test-onboard-shell]').hasClass('has-rail').doesNotHaveClass('has-aside');
        assert.dom('nav[data-test-onboard-rail]').hasAttribute('aria-label', 'Setup steps');
        assert.dom('[data-test-onboard-progress]').hasText('Step 3 of 5');
        assert.dom('[data-test-onboard-main] [data-test-yielded]').hasText('Step');
        assert.dom('[data-test-onboard-aside]').doesNotExist();

        const steps = findAll('.fb-onboard-step');
        assert.deepEqual(
            steps.map((step) => step.querySelector('.fb-onboard-step-badge').textContent.trim()),
            ['✓', '✓', '3', '4', '5']
        );
        assert.dom(steps[0]).hasClass('is-done').hasTagName('div', 'done steps are not links without @onStep');
        assert.dom(steps[2]).hasClass('is-current').hasAttribute('aria-current', 'step');
        assert.dom(steps[3]).hasClass('is-todo').doesNotHaveAttribute('aria-current');
        assert.dom(steps[4]).hasClass('is-todo', 'an unknown state reads as to do');
        assert.dom(steps[0].querySelector('.fb-onboard-step-text span')).hasText('Ronald Richardson');
        assert.dom(steps[1].querySelector('.fb-onboard-step-text span')).doesNotExist('no description, no line');
    });

    test('done steps link back when @onStep is given, and the exit button calls @onExit', async function (assert) {
        const visited = [];
        let exits = 0;
        this.onStep = (step) => visited.push(step.id);
        this.onExit = () => exits++;
        await render(hbs`<Layout::OnboardShell @brand={{this.brand}} @steps={{this.steps}} @onStep={{this.onStep}} @onExit={{this.onExit}} @exitLabel="Leave" @title="Welcome" />`);

        assert.dom('[data-test-onboard-brand]').hasText('Welcome');
        assert.dom('button.fb-onboard-step').exists({ count: 2 });
        await click('button[data-onboard-step="organization"]');
        assert.deepEqual(visited, ['organization']);

        assert.dom('[data-test-onboard-exit]').hasText('Leave');
        await click('[data-test-onboard-exit]');
        assert.strictEqual(exits, 1);
    });

    test('the progress falls back to the first step not done, then the last', async function (assert) {
        this.set('steps', [
            { id: 'a', title: 'A', state: 'done' },
            { id: 'b', title: 'B' },
        ]);
        await render(hbs`<Layout::OnboardShell @brand={{this.brand}} @steps={{this.steps}} @onExit={{this.noop}} />`);
        assert.dom('[data-test-onboard-progress]').hasText('Step 2 of 2');
        assert.dom('[data-test-onboard-exit]').doesNotExist();

        this.set('steps', [
            { id: 'a', title: 'A', state: 'done' },
            { id: 'b', title: 'B', state: 'done' },
        ]);
        assert.dom('[data-test-onboard-progress]').hasText('Step 2 of 2');
    });

    test('without steps there is no rail; an aside block adds the preview card', async function (assert) {
        await render(hbs`
            <Layout::OnboardShell @brand={{this.brand}}>
                <:default>Main</:default>
                <:aside><strong data-test-preview>Your console will start with</strong></:aside>
            </Layout::OnboardShell>
        `);

        assert.dom('[data-test-onboard-rail]').doesNotExist();
        assert.dom('[data-test-onboard-shell]').hasClass('has-aside').doesNotHaveClass('has-rail');
        assert.dom('[data-test-onboard-aside] [data-test-preview]').exists();
        assert.dom('[data-test-onboard-exit]').doesNotExist('the exit label default is unused without @onExit');
    });

    test('the exit label defaults to "Save & exit"', async function (assert) {
        this.onExit = () => {};
        await render(hbs`<Layout::OnboardShell @brand={{this.brand}} @onExit={{this.onExit}} />`);

        assert.dom('[data-test-onboard-exit]').hasText('Save & exit');
    });

    eachShellTheme((theme) => {
        test(`it matches the B6 board in the ${theme} theme`, async function (assert) {
            setShellTheme(theme);
            await render(hbs`
                <Layout::OnboardShell @brand={{this.brand}} @steps={{this.steps}}>
                    <:default>
                        <div class="fb-onboard-head"><h1 class="fb-onboard-title">What does your operation run?</h1><p class="fb-onboard-lede">Pick everything that applies.</p></div>
                        <div class="fb-onboard-actions"><button type="button" class="fb-onboard-back">Back</button><span class="fb-onboard-note">Later</span><button type="button" class="fb-onboard-continue">Continue</button></div>
                    </:default>
                    <:aside>Preview</:aside>
                </Layout::OnboardShell>
            `);

            const shell = getComputedStyle(find('.fb-onboard-shell'));
            assert.strictEqual(shell.paddingTop, '96px');
            assert.strictEqual(shell.columnGap, '30px');

            const rail = getComputedStyle(find('.fb-onboard-rail'));
            assert.strictEqual(rail.width, '260px');
            assert.strictEqual(rail.paddingTop, '18px');
            assert.strictEqual(rail.borderTopLeftRadius, '20px');

            const main = getComputedStyle(find('.fb-onboard-main'));
            assert.strictEqual(main.paddingTop, '32px');
            assert.strictEqual(main.paddingLeft, '36px');
            assert.strictEqual(main.rowGap, '22px');
            assert.strictEqual(main.backgroundColor, theme === 'dark' ? 'rgb(15, 23, 38)' : 'rgb(255, 255, 255)');

            assert.strictEqual(getComputedStyle(find('.fb-onboard-title')).fontSize, '26px');
            assert.strictEqual(getComputedStyle(find('.fb-onboard-lede')).fontSize, '14px');
            assert.strictEqual(getComputedStyle(find('.fb-onboard-progress')).fontSize, '11px');

            const badge = getComputedStyle(find('.fb-onboard-step.is-current .fb-onboard-step-badge'));
            assert.strictEqual(badge.width, '28px');
            assert.strictEqual(badge.backgroundColor, 'rgb(37, 99, 235)');
            assert.strictEqual(getComputedStyle(find('.fb-onboard-step.is-done .fb-onboard-step-badge')).backgroundColor, 'rgb(22, 163, 74)');

            const back = getComputedStyle(find('.fb-onboard-back'));
            const next = getComputedStyle(find('.fb-onboard-continue'));
            assert.strictEqual(back.height, '42px');
            assert.strictEqual(next.height, '42px');
            assert.strictEqual(next.borderTopLeftRadius, '11px');
            assert.strictEqual(next.backgroundColor, 'rgb(37, 99, 235)');
        });
    });
});
