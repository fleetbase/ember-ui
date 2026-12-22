import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | taskbar/parked-chip', function (hooks) {
    setupRenderingTest(hooks);

    test('it shows the panel and restores it on click', async function (assert) {
        this.restored = 0;
        this.restore = () => this.restored++;
        await render(hbs`<Taskbar::ParkedChip @label="CEN-01" @color="#0284c7" @onRestore={{this.restore}} />`);

        assert.dom('.fb-taskbar-parked-chip').hasAttribute('aria-label', 'Restore panel CEN-01').hasText('CEN-01');
        assert.strictEqual(getComputedStyle(document.querySelector('.fb-taskbar-parked-chip')).borderStyle, 'dashed');
        assert.strictEqual(getComputedStyle(document.querySelector('.fb-taskbar-parked-dot')).backgroundColor, 'rgb(2, 132, 199)');
        await click('.fb-taskbar-parked-chip');
        assert.strictEqual(this.restored, 1);
    });

    test('without @onRestore or @color', async function (assert) {
        await render(hbs`<Taskbar::ParkedChip @label="CEN-01" />`);
        await click('.fb-taskbar-parked-chip');
        assert.strictEqual(getComputedStyle(document.querySelector('.fb-taskbar-parked-dot')).backgroundColor, 'rgb(37, 99, 235)', 'the accent');
    });
});
