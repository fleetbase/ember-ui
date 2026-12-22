import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { find, settled } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { setupShellStubs, stubModulePages } from '../../../../helpers/shell-stubs';
import { setupShellTheme, renderShell, eachShellTheme, shellToken } from '@fleetbase/ember-ui/test-support';
import { registerSettingsScope } from '@fleetbase/ember-ui/utils/settings-page';

// Test-only geometry is applied from JS: templates may not carry inline styles.
function applyStyle(element, styles) {
    for (const [property, value] of Object.entries(styles)) {
        element.style.setProperty(property, value);
    }
    return element;
}

/** A settings page as the engines write them: section header, body, cards of input groups. */
const SETTINGS_PAGE = hbs`
    <Layout::Canvas>
        <:chrome><Layout::Dock /></:chrome>
        <:default>
            <section class="next-view-section">
                <div class="next-view-section-container">
                    <Layout::Section::Header @title="Routing">
                        <Button @type="primary" @size="sm" @text="Save Changes" />
                    </Layout::Section::Header>
                    <Layout::Section::Body>
                        <div class="container mx-auto">
                            <div class="max-w-3xl my-10 mx-auto space-y-6">
                                <ContentPanel @title="Defaults" @open={{true}} @wrapperClass="bordered-classic">
                                    <InputGroup @name="Max stops per route" @helpText="Larger routes are split automatically" />
                                    <InputGroup @name="Avoid tolls" @helpText="Prefer routes without ERP gantries">
                                        <Toggle @isToggled={{true}} />
                                    </InputGroup>
                                    <InputGroup @name="Notes">
                                        <Textarea class="form-input w-full" />
                                    </InputGroup>
                                    <InputGroup>
                                        <Toggle @isToggled={{false}} @label="Show traffic layer" />
                                    </InputGroup>
                                </ContentPanel>
                            </div>
                        </div>
                    </Layout::Section::Body>
                </div>
            </section>
        </:default>
    </Layout::Canvas>
`;

/** A rendered element's size and offset in CSS pixels, whatever the test container's zoom. */
function box(element, origin) {
    const rect = element.getBoundingClientRect();
    const scale = rect.width / element.offsetWidth || 1;
    const from = origin.getBoundingClientRect();
    return { left: Math.round((rect.left - from.left) / scale), top: Math.round((rect.top - from.top) / scale), width: element.offsetWidth, height: element.offsetHeight };
}

module('Integration | Component | layout/canvas settings pages (B1)', function (hooks) {
    setupRenderingTest(hooks);
    setupShellTheme(hooks);
    setupShellStubs(hooks, { dock: true });

    hooks.beforeEach(function () {
        stubModulePages(this.owner, {
            panels: {
                'fleet-ops': [
                    { title: 'Operations', items: [{ title: 'Orders', route: 'console.fleet-ops.operations.orders' }] },
                    {
                        title: 'Settings',
                        items: [
                            { title: 'Settings Hub', route: 'console.fleet-ops.settings.index' },
                            { title: 'Routing', route: 'console.fleet-ops.settings.routing' },
                        ],
                    },
                ],
            },
        });
        this.router.currentRouteName = 'console.fleet-ops.settings.routing';
    });

    test('off the settings the canvas has no settings layout', async function (assert) {
        this.router.currentRouteName = 'console.fleet-ops.operations.orders';
        await renderShell(SETTINGS_PAGE);

        assert.dom('.fb-canvas').doesNotHaveClass('is-settings-page');
        assert.dom('.fb-settings-rail').doesNotExist();
        assert.dom('[data-test-settings-bar]').doesNotExist();
    });

    test('a scope whose pages report their own drafts has the same bar, and only they bring it up', async function (assert) {
        const undo = registerSettingsScope('console.admin', { title: 'System admin', reportsDrafts: true, pages: [{ title: 'Users', route: 'console.admin.users' }] });
        this.router.currentRouteName = 'console.admin.users';
        await renderShell(SETTINGS_PAGE);

        assert.dom('.fb-canvas').hasClass('is-settings-page');
        assert.dom('[data-test-settings-bar]').exists().hasAttribute('hidden');
        undo();
    });

    eachShellTheme((theme) => {
        test(`a settings page in ${theme}: rail, a 760px column of cards, rows and switches as the mock`, async function (assert) {
            const canvas = await renderShell(SETTINGS_PAGE, { theme });
            applyStyle(canvas, { width: '1440px', height: '900px' });
            await settled();

            assert.dom(canvas).hasClass('is-settings-page');
            assert.dom('[data-test-settings-bar]').exists().hasAttribute('hidden');

            const rail = box(find('.fb-settings-rail'), canvas);
            assert.deepEqual([rail.left, rail.top, rail.width, rail.height], [72, 64, 272, 900 - 64 - 80], 'the rail: where the module menu is, as wide, down to the taskbar');
            assert.dom('.fb-settings-rail-page.is-current').hasText('Routing');

            const content = box(find('.fb-canvas-content'), canvas);
            assert.strictEqual(content.left, 72 + 272 + 12, 'the page starts 12px right of the rail');

            const header = find('.next-view-section-subheader');
            assert.strictEqual(header.offsetWidth, 760, 'the title row is the column');
            assert.strictEqual(Math.round(box(header, find('.fb-canvas-content')).left), Math.round((content.width - 760) / 2), 'centred');
            assert.strictEqual(getComputedStyle(find('.next-view-section-subheader-title')).fontSize, '22px');

            const card = find('.next-content-panel');
            assert.strictEqual(card.offsetWidth, 760, 'cards fill the column');
            assert.strictEqual(getComputedStyle(card).borderTopLeftRadius, '14px');
            assert.strictEqual(getComputedStyle(card).paddingTop, '18px');
            const surface = document.createElement('div');
            surface.style.backgroundColor = shellToken('surface', canvas);
            canvas.appendChild(surface);
            assert.strictEqual(getComputedStyle(card).backgroundColor, getComputedStyle(surface).backgroundColor, 'on the surface colour');
            surface.remove();
            const title = find('.next-content-panel-header .panel-title span');
            assert.strictEqual(getComputedStyle(title).textTransform, 'none');
            assert.strictEqual(getComputedStyle(title).fontSize, '15px');
            assert.strictEqual(getComputedStyle(find('.next-content-panel-header-right .icon-container')).display, 'none', 'no caret');

            const [stops, tolls, notes, traffic] = document.querySelectorAll('.next-content-panel-body .input-group');
            assert.strictEqual(getComputedStyle(stops).flexDirection, 'row', 'a one-line input sits right of its label');
            assert.strictEqual(stops.querySelector('input').offsetWidth, 240);
            assert.strictEqual(getComputedStyle(tolls).flexDirection, 'row', 'so does a switch');
            assert.strictEqual(getComputedStyle(notes).flexDirection, 'column', 'a text area keeps the full width under its label');
            assert.dom(stops.querySelector('.input-label-help')).isVisible().hasText('Larger routes are split automatically');
            assert.strictEqual(getComputedStyle(stops.querySelector('.ml-2')).display, 'none', 'no help icon');

            const toggle = tolls.querySelector('[role="checkbox"]');
            assert.deepEqual([toggle.offsetWidth, toggle.offsetHeight], [40, 24], 'a 40×24 switch');
            assert.strictEqual(getComputedStyle(toggle.lastElementChild).transform, 'matrix(1, 0, 0, 1, 16, 0)', 'on: the knob at the right');

            const labelled = traffic.firstElementChild;
            assert.strictEqual(getComputedStyle(labelled).flexDirection, 'row-reverse', 'a switch with its own label: the label left, the switch right');
            assert.strictEqual(labelled.offsetWidth, traffic.offsetWidth, 'across the row');
            const trafficSwitch = labelled.querySelector('[role="checkbox"]');
            assert.strictEqual(Math.round(trafficSwitch.getBoundingClientRect().right), Math.round(labelled.getBoundingClientRect().right), 'the switch at the right edge');
            assert.strictEqual(getComputedStyle(trafficSwitch.lastElementChild).transform, 'matrix(1, 0, 0, 1, 0, 0)', 'off: the knob at the left');
        });
    });
});
