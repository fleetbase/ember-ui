import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, triggerEvent, triggerKeyEvent, find, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | taskbar/jobs-panel', function (hooks) {
    setupRenderingTest(hooks);

    test('each job with its icon, progress, steps and actions', async function (assert) {
        const calls = [];
        this.jobs = [
            {
                id: 'a',
                label: 'Installing Samsara · 34%',
                title: 'Installing Samsara Telematics',
                detail: 'Downloading the release…',
                progress: 33.6,
                icon: { letter: 'S', color: '#dc2626' },
                steps: [
                    { label: 'Getting ready', state: 'done' },
                    { label: 'Downloading', state: 'current' },
                    { label: 'Installing', state: 'failed' },
                    { label: 'Finishing up', state: 'whatever' },
                ],
                onSelect: (job) => calls.push(['select', job.id]),
            },
            { id: 'b', label: 'Over', progress: 140, icon: { url: '/icon.png' } },
            { id: 'c', label: 'No number', progress: NaN, icon: { letter: 'N' } },
            {
                id: 'd',
                label: 'Valhalla failed',
                status: 'failed',
                progress: 50,
                actions: [
                    { label: 'Try again', onClick: (job) => calls.push(['retry', job.id]) },
                    { label: 'Details', kind: 'ghost', icon: 'chevron-right', onClick: () => calls.push(['details']) },
                    { label: 'Dismiss', kind: 'ghost', align: 'end', onClick: () => calls.push(['dismiss']) },
                ],
            },
            { id: 'e', label: 'Ledger is ready', status: 'done', actions: [{ label: 'Reload now', kind: 'primary', onClick: () => calls.push(['reload']) }] },
        ];
        await render(hbs`<Taskbar::JobsPanel @title="Extension jobs" @note="You can keep working" @jobs={{this.jobs}} />`);

        assert.dom('[data-test-jobs-panel]').hasAttribute('role', 'dialog').hasAttribute('aria-label', 'Extension jobs');
        assert.dom('.fb-jobs-panel-title').hasText('Extension jobs');
        assert.dom('[data-test-jobs-panel-count]').hasText('5');
        assert.dom('.fb-jobs-panel-note').hasText('You can keep working');

        const a = '[data-test-jobs-panel-job="a"]';
        assert.dom(a).hasClass('is-running');
        assert.dom(`${a} .fb-jobs-panel-job-title`).hasText('Installing Samsara Telematics');
        assert.dom(`${a} .fb-jobs-panel-detail`).hasText('Downloading the release…');
        assert.dom(`${a} .fb-jobs-panel-percent`).hasText('34%');
        assert.dom(`${a} .fb-jobs-panel-icon`).hasText('S');
        assert.strictEqual(find(`${a} .fb-jobs-panel-icon`).style.backgroundColor, 'rgb(220, 38, 38)');
        assert.dom(`${a} .fb-jobs-panel-bar`).hasAttribute('aria-valuenow', '34');
        assert.strictEqual(find(`${a} .fb-jobs-panel-fill`).style.width, '34%');
        const steps = findAll(`${a} .fb-jobs-panel-step`);
        assert.deepEqual(
            steps.map((step) => step.className.replace('fb-jobs-panel-step ', '')),
            ['is-done', 'is-current', 'is-failed', 'is-todo']
        );
        assert.dom(steps[1]).hasAttribute('aria-current', 'step');
        assert.dom(steps[3].querySelector('.fb-jobs-panel-dot')).hasText('4');
        assert.dom(`${a} .fb-jobs-panel-actions`).doesNotExist();

        assert.dom('[data-test-jobs-panel-job="b"] img.fb-jobs-panel-icon').hasAttribute('src', '/icon.png');
        assert.dom('[data-test-jobs-panel-job="b"] .fb-jobs-panel-percent').hasText('100%');
        assert.dom('[data-test-jobs-panel-job="b"] .fb-jobs-panel-detail').doesNotExist();
        assert.dom('[data-test-jobs-panel-job="b"] .fb-jobs-panel-steps').doesNotExist();
        assert.dom('[data-test-jobs-panel-job="b"] [data-test-jobs-panel-open]').doesNotExist();
        assert.dom('[data-test-jobs-panel-job="c"] .fb-jobs-panel-percent').doesNotExist('no number, no percent');
        assert.notOk(find('[data-test-jobs-panel-job="c"] .fb-jobs-panel-icon').getAttribute('style'), 'a letter without a colour keeps the accent');
        assert.dom('[data-test-jobs-panel-job="c"] .fb-jobs-panel-job-title').hasText('No number', 'the title falls back to the label');

        const d = '[data-test-jobs-panel-job="d"]';
        assert.dom(d).hasClass('is-failed');
        assert.dom(`${d} .fb-jobs-panel-percent`).doesNotExist('a failed job shows no progress');
        assert.dom(`${d} .fb-jobs-panel-icon`).doesNotExist();
        assert.dom(`${d} [data-test-jobs-panel-action="Try again"]`).hasClass('is-default');
        assert.dom(`${d} [data-test-jobs-panel-action="Details"]`).hasClass('is-ghost');
        assert.dom(`${d} [data-test-jobs-panel-action="Details"] svg`).exists();
        assert.dom(`${d} [data-test-jobs-panel-action="Dismiss"]`).hasClass('is-end');
        assert.dom('[data-test-jobs-panel-job="e"]').hasClass('is-done');
        assert.dom('[data-test-jobs-panel-job="e"] [data-test-jobs-panel-action="Reload now"]').hasClass('is-primary');

        await click(`${a} [data-test-jobs-panel-open]`);
        await click(`${d} [data-test-jobs-panel-action="Try again"]`);
        await click(`${d} [data-test-jobs-panel-action="Details"]`);
        await click(`${d} [data-test-jobs-panel-action="Dismiss"]`);
        await click('[data-test-jobs-panel-job="e"] [data-test-jobs-panel-action="Reload now"]');
        assert.deepEqual(calls, [['select', 'a'], ['retry', 'd'], ['details'], ['dismiss'], ['reload']]);
    });

    test('without a title or jobs it is a plain "Jobs" card', async function (assert) {
        await render(hbs`<Taskbar::JobsPanel />`);
        assert.dom('.fb-jobs-panel-title').hasText('Jobs');
        assert.dom('[data-test-jobs-panel]').hasAttribute('aria-label', 'Jobs');
        assert.dom('[data-test-jobs-panel-count]').hasText('0');
        assert.dom('.fb-jobs-panel-note').doesNotExist();
    });

    test('Escape and a press outside close it; a press inside, on its holder or another key does not', async function (assert) {
        let closed = 0;
        this.onClose = () => closed++;
        this.jobs = [{ id: 'a', label: 'A' }];
        this.shown = true;
        await render(hbs`
            <button type="button" id="outside">Outside</button>
            <span id="holder"><button type="button" id="chip">Chip</button>
                {{#if this.shown}}<Taskbar::JobsPanel @jobs={{this.jobs}} @onClose={{this.onClose}} />{{/if}}
            </span>
        `);
        await triggerKeyEvent('[data-test-jobs-panel]', 'keydown', 'Enter');
        assert.strictEqual(closed, 0);
        await triggerKeyEvent('[data-test-jobs-panel]', 'keydown', 'Escape');
        assert.strictEqual(closed, 1);

        await triggerEvent('.fb-jobs-panel-title', 'pointerdown');
        await triggerEvent('#chip', 'pointerdown');
        assert.strictEqual(closed, 1, 'inside the panel or on its chip leaves it open');
        await triggerEvent('#outside', 'pointerdown');
        assert.strictEqual(closed, 2);

        this.set('shown', false);
        await triggerEvent('#outside', 'pointerdown');
        assert.strictEqual(closed, 2, 'once gone it stops listening');
    });

    test('without @onClose, Escape and a press outside do nothing', async function (assert) {
        await render(hbs`<button type="button" id="outside">Outside</button><span><Taskbar::JobsPanel /></span>`);
        await triggerKeyEvent('[data-test-jobs-panel]', 'keydown', 'Escape');
        await triggerEvent('#outside', 'pointerdown');
        assert.dom('[data-test-jobs-panel]').exists();
    });
});
