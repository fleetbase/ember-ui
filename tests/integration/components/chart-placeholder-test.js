import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';

module('Integration | Component | chart-placeholder', function (hooks) {
    setupRenderingTest(hooks);

    test('it shows a ghost chart, a title, a message and an action', async function (assert) {
        let acted = 0;
        this.onAction = () => acted++;
        await render(
            hbs`<ChartPlaceholder @title="Revenue · last 7 days" @message="Shows once the first invoice is paid." @actionText="Create an invoice" @onAction={{this.onAction}} class="extra" />`
        );

        assert.dom('[data-test-chart-placeholder]').hasClass('extra');
        assert.dom('.fb-chart-placeholder-title').hasText('Revenue · last 7 days');
        assert.dom('.fb-chart-placeholder-bars span').exists({ count: 5 });
        assert.dom('[data-test-chart-placeholder-message]').hasText('Shows once the first invoice is paid. Create an invoice');

        await click('[data-test-chart-placeholder-action]');
        assert.strictEqual(acted, 1);
    });

    test('without a title or an action, only the ghost and the message', async function (assert) {
        await render(hbs`<ChartPlaceholder @message="No data yet." />`);

        assert.dom('.fb-chart-placeholder-title').doesNotExist();
        assert.dom('[data-test-chart-placeholder-action]').doesNotExist();
        assert.dom('[data-test-chart-placeholder-message]').hasText('No data yet.');
    });
});
