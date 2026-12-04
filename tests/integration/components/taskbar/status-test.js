import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, find } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellTheme, eachShellTheme, setShellTheme } from '@fleetbase/ember-ui/test-support';

module('Integration | Component | taskbar/status', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);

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
