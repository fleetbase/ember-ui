import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, clearRender, click, settled, waitUntil, find } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellTheme, renderShell, eachShellTheme } from '@fleetbase/ember-ui/test-support';
import LayoutCanvasComponent from '@fleetbase/ember-ui/components/layout/canvas';
import { shellState } from '@fleetbase/ember-ui/services/shell';
import { withoutService } from '../../../helpers/shell-stubs';
import { WorkspaceStub } from '../../../helpers/workspace-stub';

const CANVAS_BG = { light: 'rgb(238, 241, 245)', dark: 'rgb(11, 18, 32)' };
const TEXT = { light: 'rgb(15, 23, 42)', dark: 'rgb(231, 236, 244)' };

// Test-only geometry is applied from JS: templates may not carry inline styles.
function applyStyle(element, styles) {
    for (const [property, value] of Object.entries(styles)) {
        element.style.setProperty(property, value);
    }
    return element;
}

module('Integration | Component | layout/canvas', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);

    test('by default it renders the dot-grid backdrop and the content layer, and no chrome layer', async function (assert) {
        await render(hbs`<Layout::Canvas><p class="page">Orders</p></Layout::Canvas>`);

        assert.dom('.fb-canvas').exists();
        assert.dom('.fb-canvas [data-canvas-layer]').exists({ count: 3 }, 'only backdrop, centre slot and content render without a chrome block');
        assert.dom('.fb-canvas > .fb-canvas-stage > [data-canvas-layer]').exists({ count: 2 }, 'the stage holds the backdrop and the content');
        assert.dom('.fb-canvas-center-slot').exists('the centred top-row slot is always there for pages to fill');
        assert.dom('.fb-canvas-backdrop .fb-canvas-dot-grid').exists('the backdrop falls back to the dot grid');
        assert.dom('main.fb-canvas-content').exists('the content layer is the main landmark');
        assert.dom('main.fb-canvas-content .page').hasText('Orders');
        assert.dom('.fb-canvas-chrome').doesNotExist();
    });

    test('a backdrop block replaces the dot grid', async function (assert) {
        await render(hbs`
            <Layout::Canvas>
                <:backdrop><div class="live-map">map</div></:backdrop>
                <:default><p class="page">Orders</p></:default>
            </Layout::Canvas>
        `);

        assert.dom('.fb-canvas-backdrop .live-map').hasText('map');
        assert.dom('.fb-canvas-dot-grid').doesNotExist();
        assert.dom('.fb-canvas-content .page').hasText('Orders');
    });

    test('a chrome block renders the chrome layer above the content', async function (assert) {
        await render(hbs`
            <Layout::Canvas>
                <:chrome><nav class="dock" aria-label="Modules">dock</nav></:chrome>
            </Layout::Canvas>
        `);

        const layers = [...this.element.querySelectorAll('.fb-canvas [data-canvas-layer]')];
        assert.deepEqual(
            layers.map((layer) => layer.dataset.canvasLayer),
            ['center', 'backdrop', 'content', 'chrome'],
            'the centre slot renders first, so pages can portal into it'
        );
        assert.strictEqual(getComputedStyle(find('.fb-canvas-stage')).zIndex, 'auto', 'outside a split the stage adds no stacking context');
        assert.deepEqual(
            layers.map((layer) => getComputedStyle(layer).zIndex),
            ['3', '0', '1', '2'],
            'and stack backdrop < content < chrome < the centred slot (level with the bars, above sheets)'
        );
        assert.dom('.fb-canvas-chrome nav.dock').hasText('dock');
    });

    test('the chrome layer passes the pointer through except on its children', async function (assert) {
        this.contentClicks = 0;
        this.onContentClick = () => this.contentClicks++;

        await render(hbs`
            <Layout::Canvas>
                <:default><button type="button" class="under" {{on "click" this.onContentClick}}>content</button></:default>
                <:chrome><div class="tray">tray</div></:chrome>
            </Layout::Canvas>
        `);
        applyStyle(this.element.querySelector('.fb-canvas'), { width: '600px', height: '400px' });
        applyStyle(this.element.querySelector('.under'), { width: '100%', height: '100%' });
        applyStyle(this.element.querySelector('.tray'), { position: 'absolute', right: '0', top: '0', width: '40px', height: '40px' });

        assert.strictEqual(getComputedStyle(this.element.querySelector('.fb-canvas-chrome')).pointerEvents, 'none');
        assert.strictEqual(getComputedStyle(this.element.querySelector('.fb-canvas-chrome .tray')).pointerEvents, 'auto');

        const under = this.element.querySelector('.under').getBoundingClientRect();
        const hit = document.elementFromPoint(under.left + 20, under.top + 20);
        assert.true(hit.classList.contains('under'), 'a point covered only by the chrome layer reaches the content');

        await click('.under');
        assert.strictEqual(this.contentClicks, 1);
    });

    // offset* rather than getBoundingClientRect: the test container is scaled, offsets are not.
    test('the content layer sits inside the canvas insets', async function (assert) {
        await render(hbs`<Layout::Canvas />`);

        const canvas = applyStyle(this.element.querySelector('.fb-canvas'), { width: '1000px', height: '600px' });
        const content = this.element.querySelector('.fb-canvas-content');

        const stage = this.element.querySelector('.fb-canvas-stage');
        assert.strictEqual(content.offsetParent, stage, 'content is positioned against the stage');
        assert.strictEqual(stage.offsetParent, canvas, 'which fills the canvas');
        assert.deepEqual([stage.offsetLeft, stage.offsetTop, stage.offsetWidth, stage.offsetHeight], [0, 0, 1000, 600]);
        assert.strictEqual(content.offsetLeft, 72, 'left inset');
        assert.strictEqual(content.offsetTop, 64, 'top inset');
        assert.strictEqual(canvas.clientHeight - content.offsetTop - content.offsetHeight, 80, 'bottom inset');
        assert.strictEqual(canvas.clientWidth - content.offsetLeft - content.offsetWidth, 12, 'right inset');
    });

    test('the insets can be overridden with the token variables', async function (assert) {
        await render(hbs`<Layout::Canvas />`);
        // The content eases to a new inset (a pinned menu opening); the test reads where it lands.
        const content = applyStyle(this.element.querySelector('.fb-canvas-content'), { transition: 'none' });
        applyStyle(this.element.querySelector('.fb-canvas'), { width: '1000px', height: '600px', '--fb-inset-left': '0px', '--fb-inset-top': '0px' });

        assert.strictEqual(content.offsetLeft, 0);
        assert.strictEqual(content.offsetTop, 0);
    });

    module('the top row', function (hooks) {
        const WITH_CENTER = hbs`
            <Layout::Canvas>
                <Layout::Canvas::CenterSlot><div class="test-center" {{did-insert this.sizeCenter}}>Map · Table · Board</div></Layout::Canvas::CenterSlot>
            </Layout::Canvas>
        `;

        hooks.beforeEach(function () {
            this.sizeCenter = (element) => applyStyle(element, { width: '300px', height: '44px' });
        });

        test('it publishes the centred item’s width so the side bars stop short of it', async function (assert) {
            await render(WITH_CENTER);
            const canvas = applyStyle(find('.fb-canvas'), { width: '1200px', height: '700px' });

            await waitUntil(() => canvas.style.getPropertyValue('--fb-center-slot-width') === '300px');
            assert.strictEqual(canvas.style.getPropertyValue('--fb-center-slot-width'), '300px');
            assert.dom('.fb-canvas').doesNotHaveClass('has-stacked-center', 'all three fit in one row');
            assert.strictEqual(find('.fb-canvas-center-slot').offsetTop, 12, 'it shares the top row');
        });

        test('too narrow for one row, the centred item gets a row of its own and the content moves down', async function (assert) {
            await render(WITH_CENTER);
            const canvas = applyStyle(find('.fb-canvas'), { width: '1200px', height: '700px' });
            await waitUntil(() => canvas.style.getPropertyValue('--fb-center-slot-width') === '300px');

            applyStyle(canvas, { width: '800px' });
            await waitUntil(() => canvas.classList.contains('has-stacked-center'));
            assert.strictEqual(find('.fb-canvas-center-slot').offsetTop, 64, 'under the bars');
            assert.strictEqual(find('.fb-canvas-content').offsetTop, 116, 'the content clears both rows');

            applyStyle(canvas, { width: '1200px' });
            await waitUntil(() => !canvas.classList.contains('has-stacked-center'));
            assert.dom('.fb-canvas').doesNotHaveClass('has-stacked-center', 'widening puts it back');
        });

        test('short of room, a centred item with a narrower compact form takes it and keeps the top row', async function (assert) {
            // The centred item's compact form (a dashboard bar's buttons folded to icons) is narrower.
            const style = document.createElement('style');
            style.textContent = '.fb-canvas.has-compact-center .test-center { width: 120px !important; }';
            document.head.appendChild(style);
            try {
                await render(WITH_CENTER);
                const canvas = applyStyle(find('.fb-canvas'), { width: '1200px', height: '700px' });
                await waitUntil(() => canvas.style.getPropertyValue('--fb-center-slot-width') === '300px');

                applyStyle(canvas, { width: '800px' });
                await waitUntil(() => canvas.style.getPropertyValue('--fb-center-slot-width') === '120px');
                await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                await settled();
                assert.dom('.fb-canvas').hasClass('has-compact-center', 'the compact form fits beside the crumbs');
                assert.dom('.fb-canvas').doesNotHaveClass('has-stacked-center', 'so it keeps the top row');
                assert.strictEqual(find('.fb-canvas-center-slot').offsetTop, 12);

                applyStyle(canvas, { width: '1200px' });
                await waitUntil(() => !canvas.classList.contains('has-compact-center'));
                assert.dom('.fb-canvas').doesNotHaveClass('has-stacked-center', 'widening restores the full form');
            } finally {
                style.remove();
            }
        });

        test('with nothing centred there is no width and no second row', async function (assert) {
            await render(hbs`<Layout::Canvas />`);
            const canvas = applyStyle(find('.fb-canvas'), { width: '600px', height: '700px' });
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            await settled();

            assert.strictEqual(canvas.style.getPropertyValue('--fb-center-slot-width'), '');
            assert.dom('.fb-canvas').doesNotHaveClass('has-stacked-center');
        });
    });

    test('while mounted it puts the shell in the canvas layout', async function (assert) {
        const shell = this.owner.lookup('service:shell');
        this.show = true;

        await render(hbs`{{#if this.show}}<Layout::Canvas />{{/if}}`);
        assert.strictEqual(shell.layout, 'canvas');

        this.set('show', false);
        await settled();
        assert.strictEqual(shell.layout, 'classic');
    });

    test('it forwards splattributes and leaves data-theme to the page without @theme', async function (assert) {
        await render(hbs`<Layout::Canvas class="console-shell" data-test-canvas="yes" />`);

        assert.dom('.fb-canvas').hasClass('console-shell');
        assert.dom('.fb-canvas').hasAttribute('data-test-canvas', 'yes');
        assert.dom('.fb-canvas').doesNotHaveAttribute('data-theme');
    });

    eachShellTheme((theme) => {
        test(`it renders with the ${theme} tokens from the page theme`, async function (assert) {
            const canvas = await renderShell(hbs`<Layout::Canvas />`, { theme });

            assert.strictEqual(getComputedStyle(canvas).backgroundColor, CANVAS_BG[theme]);
            assert.strictEqual(getComputedStyle(canvas).color, TEXT[theme]);
        });

        test(`@theme="${theme}" scopes the ${theme} tokens to the canvas whatever the page theme`, async function (assert) {
            this.theme = theme;
            const other = theme === 'dark' ? 'light' : 'dark';

            const canvas = await renderShell(hbs`<Layout::Canvas @theme={{this.theme}} />`, { theme: other });

            assert.dom(canvas).hasAttribute('data-theme', theme);
            assert.strictEqual(getComputedStyle(canvas).backgroundColor, CANVAS_BG[theme]);
            assert.strictEqual(getComputedStyle(canvas.querySelector('.fb-canvas-dot-grid')).backgroundColor, CANVAS_BG[theme], 'the backdrop follows the canvas theme');
        });
    });

    test('without a workspace it renders the page and no split', async function (assert) {
        withoutService(this.owner, 'workspace');
        await render(hbs`<Layout::Canvas><p class="page">Orders</p></Layout::Canvas>`);

        assert.dom('.fb-canvas').doesNotHaveClass('is-split');
        assert.dom('main.fb-canvas-content .page').hasText('Orders');
    });

    test('its swap and maximize actions act on the active tab’s split, and do nothing without a workspace', async function (assert) {
        // Not in its template: rendered as a subclass, so the instance can be reached.
        let canvas;
        this.owner.register(
            'component:canvas-probe',
            class extends LayoutCanvasComponent {
                constructor() {
                    super(...arguments);
                    canvas = this;
                }
            }
        );
        this.owner.register('service:workspace', WorkspaceStub);
        const workspace = this.owner.lookup('service:workspace');
        workspace.setSplit({ url: '/iam', title: 'IAM', ratio: 0.5, focus: 'main' });
        await render(hbs`<CanvasProbe />`);

        canvas.swapSplit();
        assert.deepEqual(workspace.calls.pop(), ['swapSplit']);
        canvas.toggleMaximized();
        assert.strictEqual(shellState.splitMaximizedTabId, 'orders-map');
        canvas.toggleMaximized();
        assert.strictEqual(shellState.splitMaximizedTabId, null);
        await clearRender();

        withoutService(this.owner, 'workspace');
        await render(hbs`<CanvasProbe />`);
        canvas.swapSplit();
        canvas.toggleMaximized();
        assert.strictEqual(shellState.splitMaximizedTabId, null, 'no tab to maximize');
    });
});
