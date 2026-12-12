import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, find, findAll, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { htmlSafe } from '@ember/template';
import { labelOf } from '@fleetbase/ember-ui/components/layout/resource/overflow-actions';

/** Three frames: the resize observer reports after a frame's callbacks, then the measure it schedules runs. */
async function measured() {
    for (let frame = 0; frame < 3; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await settled();
}

/** The folded controls, in header order. */
const folded = () => findAll('[data-folded]').map((element) => labelOf(element));
const menuLabels = () => findAll('[data-test-overflow-action]').map((item) => item.textContent.trim());

// A header row as the canvas window draws it: the title side, then the controls,
// which shrink and clip rather than wrap.
const TEMPLATE = hbs`
    <style>
        .test-controls > span.btn-wrapper > .btn { width: 70px; padding: 0; }
        .test-controls > .fb-density-toggle { width: 30px; flex: none; }
        .test-controls > .fb-overflow-actions .btn { width: 30px; padding: 0; }
    </style>
    <div class="test-row" style={{this.rowStyle}}>
        <div style="flex: 0 0 80px;"></div>
        <div class="test-controls" style="display: flex; flex: 1 1 auto; min-width: 0; overflow: hidden; gap: 4px;">
            <input type="text" style="width: 200px; flex: 0 1 auto; min-width: 0;" aria-label="Search" />
            <button type="button" class="fb-density-toggle" aria-label="Row density: comfortable"></button>
            <Button @icon="refresh" @helpText="Refresh" @onClick={{fn this.ran "refresh"}} />
            <Button @type="primary" @text="New" @onClick={{fn this.ran "new"}} />
            <Button @text="Import" @onClick={{fn this.ran "import"}} />
            <Button @text="Export" @onClick={{fn this.ran "export"}} />
            <Layout::Resource::OverflowActions />
        </div>
    </div>
`;

module('Integration | Component | layout/resource/overflow-actions', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(function () {
        this.clicks = [];
        this.ran = (name) => this.clicks.push(name);
        this.setWidth = (width) => this.set('rowStyle', htmlSafe(`display: flex; width: ${width}px; overflow: hidden;`));
    });

    test('while the controls fit nothing folds and the ⋯ menu is hidden', async function (assert) {
        this.setWidth(1200);
        await render(TEMPLATE);
        await measured();

        assert.deepEqual(folded(), []);
        assert.dom('[data-test-overflow-actions]').hasClass('is-empty');
    });

    test('a narrow window folds secondary buttons into ⋯, the last first; search and the primary button stay', async function (assert) {
        this.setWidth(460);
        await render(TEMPLATE);
        await measured();

        const names = folded();
        assert.ok(
            names.length > 0,
            `something folds (row ${find('.test-row').offsetWidth}px, search ${find('input').offsetWidth}px, controls ${find('.test-controls').scrollWidth}/${find('.test-controls').clientWidth})`
        );
        // Listed in header order: the last one folded first, those before it only after it.
        assert.strictEqual(names[names.length - 1], 'Export', 'the last button folds first');
        assert.deepEqual(names, ['Import', 'Export'], 'only as many as needed fold');
        assert.notOk(names.includes('New'), 'the primary button stays');
        assert.dom('[data-test-overflow-actions]').doesNotHaveClass('is-empty');
        assert.ok(find('input').offsetWidth >= 140, 'the search box keeps room to type');

        await click('[data-test-overflow-actions] button');
        assert.deepEqual(menuLabels(), names, 'the menu lists them in header order');

        await click('[data-test-overflow-action="Export"]');
        assert.deepEqual(this.clicks, ['export'], 'choosing one clicks the folded button');
    });

    test('widening the window brings folded buttons back', async function (assert) {
        this.setWidth(380);
        await render(TEMPLATE);
        await measured();
        const narrow = folded().length;
        assert.ok(narrow >= 3, `several fold when very narrow (${folded().join(', ')}; search ${find('input').offsetWidth}px)`);
        assert.ok(folded().includes('Refresh'), 'an icon button is named by its help text');

        this.setWidth(1200);
        await measured();
        assert.deepEqual(folded(), [], 'all come back');
        assert.dom('[data-test-overflow-actions]').hasClass('is-empty');
    });

    test('labelOf names a control by its text, its label, its title or its icon', function (assert) {
        const make = (html) => {
            const div = document.createElement('div');
            div.innerHTML = html;
            document.body.appendChild(div);
            const element = div.firstElementChild;
            const label = labelOf(element);
            div.remove();
            return label;
        };

        assert.strictEqual(make('<span><button>Export</button></span>'), 'Export');
        assert.strictEqual(make('<button aria-label="Row density"></button>'), 'Row density');
        assert.strictEqual(make('<span><button title="Sync"></button></span>'), 'Sync');
        assert.strictEqual(make('<span><button><svg data-icon="arrows-rotate"></svg></button></span>'), 'Arrows rotate');
        assert.strictEqual(make('<span></span>'), null);
    });
});
