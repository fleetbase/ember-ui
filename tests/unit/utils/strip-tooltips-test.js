import { module, test } from 'qunit';
import stripTooltips from '@fleetbase/ember-ui/utils/strip-tooltips';

const TOOLTIP = '[data-test-strip-tooltip]';

/** An icon at `left`, 40px square, in a menu placed in the test container. */
function icon(container, left, data) {
    const element = document.createElement('button');
    element.style.cssText = `position: fixed; top: 100px; left: ${left}px; width: 40px; height: 40px;`;
    Object.assign(element.dataset, data);
    container.append(element);
    return element;
}

const over = (target) => target.dispatchEvent(new Event('pointerover', { bubbles: true }));
const focusIn = (target) => target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

module('Unit | Utility | strip-tooltips', function (hooks) {
    hooks.beforeEach(function () {
        this.menu = document.createElement('nav');
        document.body.append(this.menu);
        this.stop = stripTooltips(this.menu);
    });

    hooks.afterEach(function () {
        this.stop();
        this.menu.remove();
    });

    test('a hovered icon shows its name beside it, away from the edge it is on', function (assert) {
        const left = icon(this.menu, 10, { tip: 'Orders', tipNote: '3 new' });
        const right = icon(this.menu, window.innerWidth - 60, { tip: 'Settings' });

        over(left);
        assert.dom(TOOLTIP, document.body).exists({ count: 1 }).hasClass('is-right').hasAttribute('aria-hidden', 'true');
        assert.dom(`${TOOLTIP} .fb-dock-tooltip-name`, document.body).hasText('Orders');
        assert.dom(`${TOOLTIP} .fb-dock-tooltip-status`, document.body).hasText('3 new');
        assert.strictEqual(document.querySelector(TOOLTIP).style.left, '60px', 'the icon’s right edge and the gap');
        const first = document.querySelector(TOOLTIP);

        over(left);
        assert.strictEqual(document.querySelector(TOOLTIP), first, 'the same icon keeps the same tooltip');

        over(right);
        assert.dom(TOOLTIP, document.body).exists({ count: 1 }).hasClass('is-left');
        assert.dom(`${TOOLTIP} .fb-dock-tooltip-status`, document.body).doesNotExist('no note, no second line');

        over(this.menu);
        assert.dom(TOOLTIP, document.body).doesNotExist('between icons there is none');
    });

    test('text has no tooltip of its own, and leaving hides it', function (assert) {
        const element = icon(this.menu, 10, { tip: 'Orders' });
        over(element);
        const text = document.createTextNode('Orders');
        this.menu.append(text);

        over(text);
        assert.dom(TOOLTIP, document.body).doesNotExist();

        over(element);
        this.menu.dispatchEvent(new Event('pointerleave'));
        assert.dom(TOOLTIP, document.body).doesNotExist();
    });

    test('keyboard focus shows it; the focus a click leaves does not', function (assert) {
        const element = icon(this.menu, 10, { tip: 'Orders' });
        let isVisible = false;
        element.matches = (selector) => (selector === ':focus-visible' ? isVisible : Element.prototype.matches.call(element, selector));

        focusIn(element);
        assert.dom(TOOLTIP, document.body).doesNotExist('a click');

        focusIn(this.menu);
        assert.dom(TOOLTIP, document.body).doesNotExist('no icon');

        isVisible = true;
        focusIn(element);
        assert.dom(TOOLTIP, document.body).hasText('Orders');

        this.menu.dispatchEvent(new FocusEvent('focusout'));
        assert.dom(TOOLTIP, document.body).doesNotExist();
    });

    test('once stopped it shows nothing more', function (assert) {
        const element = icon(this.menu, 10, { tip: 'Orders' });
        over(element);
        this.stop();
        assert.dom(TOOLTIP, document.body).doesNotExist('the open one goes');

        over(element);
        assert.dom(TOOLTIP, document.body).doesNotExist();
        this.stop = () => {};
    });
});
