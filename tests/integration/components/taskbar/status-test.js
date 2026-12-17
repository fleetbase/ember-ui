import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, find, click, settled, triggerKeyEvent } from '@ember/test-helpers';
import { run } from '@ember/runloop';
import { taskbarState, resetTaskbarState } from '@fleetbase/ember-ui/utils/taskbar';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellTheme, eachShellTheme, setShellTheme } from '@fleetbase/ember-ui/test-support';

module('Integration | Component | taskbar/status', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);
    hooks.afterEach(function () {
        resetTaskbarState();
    });

    test('with nothing to show it renders nothing', async function (assert) {
        await render(hbs`<Taskbar::Status @warnings={{(array)}} @jobs={{(array)}} />`);
        assert.dom('.fb-taskbar-status').doesNotExist();
        assert.dom('.fb-taskbar-divider').doesNotExist();
        await render(hbs`<Taskbar::Status @live={{null}} />`);
        assert.dom('.fb-taskbar-status').doesNotExist();
    });

    test('live, offline, warnings, jobs and env', async function (assert) {
        this.live = true;
        this.warnings = [
            { text: '2 stale', title: 'GPS not reported for 10 min' },
            { text: 'Sync failed', tone: 'error' },
            { text: 'Odd', tone: 'nonsense' },
        ];
        this.jobs = [
            { id: 'a', label: 'Installing…', progress: 61.6 },
            { id: 'b', label: 'Exporting' },
            { id: 'c', label: 'Over', progress: 140 },
            { id: 'd', label: 'Not a number', progress: NaN },
        ];
        await render(hbs`<Taskbar::Status @live={{this.live}} @warnings={{this.warnings}} @jobs={{this.jobs}} @env="Production" />`);

        assert.dom('.fb-taskbar-status').hasAttribute('role', 'status');
        assert.dom('.fb-taskbar-divider').exists();
        assert.dom('.fb-taskbar-live').hasClass('is-live').hasText('Live');
        const warnings = document.querySelectorAll('.fb-taskbar-warning');
        assert.dom(warnings[0]).hasClass('is-warn').hasText('▲ 2 stale').hasAttribute('title', 'GPS not reported for 10 min');
        assert.dom(warnings[1]).hasClass('is-error');
        assert.dom(warnings[2]).hasClass('is-info', 'an unknown tone falls back to info');

        const bars = document.querySelectorAll('.fb-taskbar-job-bar');
        assert.dom('.fb-taskbar-job').containsText('Installing…');
        assert.dom(document.querySelectorAll('.fb-taskbar-job-percent')[0]).hasText('62%');
        assert.dom(bars[0]).hasAttribute('role', 'progressbar').hasAttribute('aria-valuenow', '62').hasAttribute('aria-label', 'Installing…');
        assert.strictEqual(bars[0].style.getPropertyValue('--fb-job-progress'), '62%');
        assert.dom(bars[1]).hasClass('is-indeterminate').doesNotHaveAttribute('aria-valuenow');
        assert.dom(bars[2]).hasAttribute('aria-valuenow', '100');
        assert.dom(bars[3]).hasClass('is-indeterminate');
        assert.dom('.fb-taskbar-env').hasText('Production');

        this.set('live', false);
        assert.dom('.fb-taskbar-live').hasClass('is-offline').hasText('Offline');
    });

    test('grouped jobs share one chip that opens their panel', async function (assert) {
        this.jobs = [
            { id: 'a', label: 'Installing Samsara', progress: 33.6, group: 'Extension jobs', groupNote: 'You can keep working' },
            { id: 'x', label: 'Exporting' },
        ];
        await render(hbs`<Taskbar::Status @jobs={{this.jobs}} />`);

        assert.dom('.fb-taskbar-job:not(.is-group)').hasText('Exporting', 'a job without a group keeps its own chip');
        const chip = '[data-test-taskbar-jobs="Extension jobs"] [data-test-taskbar-jobs-chip]';
        assert.dom(chip).hasClass('is-info').hasAttribute('aria-expanded', 'false').hasAttribute('title', 'Installing Samsara');
        assert.dom(`${chip} .fb-taskbar-job-label`).hasText('Installing Samsara', 'one job: the chip is the job');
        assert.dom(`${chip} .fb-taskbar-job-percent`).hasText('34%');
        assert.strictEqual(find(`${chip} .fb-taskbar-job-bar`).style.getPropertyValue('--fb-job-progress'), '34%');
        assert.dom('[data-test-jobs-panel]').doesNotExist();

        await click(chip);
        assert.strictEqual(taskbarState.jobPanel, 'Extension jobs');
        assert.dom(chip).hasAttribute('aria-expanded', 'true');
        assert.dom('[data-test-jobs-panel] .fb-jobs-panel-title').hasText('Extension jobs');
        assert.dom('.fb-jobs-panel-note').hasText('You can keep working');

        await click(chip);
        assert.dom('[data-test-jobs-panel]').doesNotExist('the chip toggles it');

        await click(chip);
        await triggerKeyEvent('[data-test-jobs-panel]', 'keydown', 'Escape');
        assert.dom('[data-test-jobs-panel]').doesNotExist('Escape closes it');

        this.set('jobs', [
            { id: 'a', label: 'Installing Samsara', progress: 34, group: 'Extension jobs' },
            { id: 'b', label: 'Valhalla failed', status: 'failed', group: 'Extension jobs' },
            { id: 'c', label: 'Updating Ledger', group: 'Extension jobs' },
        ]);
        assert.dom(chip).hasClass('is-critical').hasAttribute('title', 'Extension jobs');
        assert.dom(`${chip} .fb-taskbar-job-label`).hasText('3 jobs');
        assert.dom(`${chip} [data-test-taskbar-jobs-failed]`).hasText('1');
        await click(chip);
        assert.dom('.fb-jobs-panel-note').doesNotExist('no job gave a note');
        assert.dom('[data-test-jobs-panel-count]').hasText('3');

        this.set('jobs', [
            { id: 'a', label: 'Ledger is ready', status: 'done', progress: 100, group: 'Extension jobs' },
            { id: 'b', label: 'Pallet is ready', status: 'done', group: 'Extension jobs' },
        ]);
        assert.dom(chip).hasClass('is-ok');
        assert.dom(`${chip} [data-test-taskbar-jobs-failed]`).doesNotExist();

        this.set('jobs', [{ id: 'b', label: 'Valhalla failed', status: 'failed', progress: 20, group: 'Extension jobs' }]);
        assert.dom(chip).hasClass('is-critical');
        assert.dom(`${chip} .fb-taskbar-job-percent`).doesNotExist('a failed job shows no percent');

        run(() => taskbarState.openJobPanel('Other'));
        await settled();
        assert.dom('[data-test-jobs-panel]').doesNotExist('the panel of another group is not this one');
    });

    test('the version shows on its own, with one leading v', async function (assert) {
        this.version = '0.8.3';
        await render(hbs`<Taskbar::Status @version={{this.version}} />`);
        assert.dom('.fb-taskbar-status').exists('a version alone is enough to show the readout');
        assert.dom('.fb-taskbar-version').hasText('v0.8.3');

        this.set('version', 'v1.0.0');
        assert.dom('.fb-taskbar-version').hasText('v1.0.0');

        await render(hbs`<Layout::Taskbar @version="0.8.3" />`);
        assert.dom('.fb-taskbar .fb-taskbar-version').hasText('v0.8.3', 'the taskbar passes it through');
    });

    eachShellTheme((theme) => {
        test(`colours come from the tokens (${theme})`, async function (assert) {
            setShellTheme(theme);
            await render(hbs`<Taskbar::Status @live={{true}} @warnings={{array (hash text="2 stale")}} @env="Production" />`);
            const dark = theme === 'dark';
            assert.strictEqual(getComputedStyle(find('.fb-taskbar-warning')).color, dark ? 'rgb(253, 230, 138)' : 'rgb(146, 64, 14)');
            assert.strictEqual(getComputedStyle(find('.fb-taskbar-env')).backgroundColor, dark ? 'rgb(5, 46, 22)' : 'rgb(220, 252, 231)');
            assert.strictEqual(getComputedStyle(find('.fb-taskbar-live-dot')).backgroundColor, 'rgb(34, 197, 94)');
        });
    });
});
