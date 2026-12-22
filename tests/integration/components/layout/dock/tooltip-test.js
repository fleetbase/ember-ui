import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, find } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import { TOOLTIP_GAP } from '@fleetbase/ember-ui/components/layout/dock/tooltip';

// Test-only geometry is applied from JS: templates may not carry inline styles.
function applyStyle(element, styles) {
    for (const [property, value] of Object.entries(styles)) {
        element.style.setProperty(property, value);
    }
    return element;
}

// A rect as getBoundingClientRect returns it.
function rect(left, top, width, height) {
    return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top };
}

module('Integration | Component | layout/dock/tooltip', function (hooks) {
    setupRenderingTest(hooks);

    hooks.beforeEach(async function () {
        this.entry = { title: 'Fleet-Ops', shortcut: '⌘1', status: { tone: 'warn', text: '2 stale GPS' } };
        await render(hbs`<div class="anchor"></div><Layout::Dock::Tooltip @entry={{this.entry}} @anchor={{this.anchor}} @side={{this.side}} />`);
        this.anchorElement = applyStyle(find('.anchor'), { width: '40px', height: '40px', 'margin-left': '200px' });
        this.tooltip = find('.fb-dock-tooltip');
    });

    test('without an anchor it is not placed', async function (assert) {
        assert.dom(this.tooltip).hasClass('is-right', 'the right side by default');
        assert.strictEqual(this.tooltip.style.top, '');
        assert.dom('.fb-dock-tooltip-status.is-warn').hasText('2 stale GPS');
        assert.dom('.fb-dock-tooltip-kbd').hasText('⌘1');
    });

    test('where it lands where it was put, it stays; off only vertically, it moves', async function (assert) {
        this.anchorElement.getBoundingClientRect = () => rect(100, 100, 40, 40);
        // Placed by its left edge at 150, its middle at 120: exactly there.
        this.tooltip.getBoundingClientRect = () => rect(150, 110, 80, 20);
        this.set('anchor', this.anchorElement);
        assert.strictEqual(this.tooltip.style.left, `${140 + TOOLTIP_GAP}px`);
        assert.strictEqual(this.tooltip.style.top, '120px');

        // Landed 4px low (scale 1: the anchor's rect matches its size).
        this.tooltip.getBoundingClientRect = () => rect(150, 114, 80, 20);
        this.set('side', 'left');
        this.set('side', 'right');
        assert.strictEqual(this.tooltip.style.top, '116px', 'moved up by the difference');
        assert.strictEqual(this.tooltip.style.left, `${140 + TOOLTIP_GAP}px`, 'not sideways');
    });

    test('an anchor with no size, or scaled to nothing, still places it', async function (assert) {
        applyStyle(this.anchorElement, { width: '0px', height: '0px' });
        this.anchorElement.getBoundingClientRect = () => rect(100, 100, 0, 0);
        // Meant for (110, 100); landed 10px right and 5px low.
        this.tooltip.getBoundingClientRect = () => rect(120, 95, 80, 20);
        this.set('anchor', this.anchorElement);
        assert.strictEqual(this.tooltip.style.left, `${100 + TOOLTIP_GAP - 10}px`, 'no size: moved at scale 1');
        assert.strictEqual(this.tooltip.style.top, '95px');

        // Laid out at 40×40 but drawn at nothing (an ancestor scaled to 0).
        applyStyle(this.anchorElement, { width: '40px', height: '40px' });
        this.set('side', 'left');
        assert.strictEqual(this.tooltip.style.top, '95px', 'a zero scale is read as 1');
        assert.strictEqual(this.tooltip.style.left, `${100 - TOOLTIP_GAP - 110}px`);
    });
});
