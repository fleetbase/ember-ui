import { module, test } from 'qunit';
import { MAP_THEMES, FALLBACK_DARK_PALETTE, consoleTheme, resolveMapTheme, onConsoleThemeChange, parseColor, darkMapPalette, toHex } from '@fleetbase/ember-ui/utils/map-theme';

const nextMutation = () => new Promise((resolve) => setTimeout(resolve, 0));

module('Unit | Utility | map-theme', function (hooks) {
    hooks.beforeEach(function () {
        this.theme = document.body.dataset.theme;
    });

    hooks.afterEach(function () {
        if (this.theme === undefined) {
            delete document.body.dataset.theme;
        } else {
            document.body.dataset.theme = this.theme;
        }
        this.style?.remove();
    });

    test('the theme settings follow the console, or keep one look', function (assert) {
        assert.deepEqual(MAP_THEMES, ['auto', 'light', 'dark']);
    });

    test('the console theme is read from body[data-theme]', function (assert) {
        document.body.dataset.theme = 'dark';
        assert.strictEqual(consoleTheme(), 'dark');

        document.body.dataset.theme = 'light';
        assert.strictEqual(consoleTheme(), 'light');

        delete document.body.dataset.theme;
        assert.strictEqual(consoleTheme(), 'light', 'no theme reads as light');
    });

    test('a fixed setting wins; auto and anything else follow the console', function (assert) {
        document.body.dataset.theme = 'dark';

        assert.strictEqual(resolveMapTheme('light'), 'light');
        assert.strictEqual(resolveMapTheme('dark'), 'dark');
        assert.strictEqual(resolveMapTheme('auto'), 'dark');
        assert.strictEqual(resolveMapTheme('bogus'), 'dark');
        assert.strictEqual(resolveMapTheme(), 'dark', 'no setting means auto');
    });

    test('subscribers hear each flip once, and stop hearing once stopped', async function (assert) {
        document.body.dataset.theme = 'light';
        const first = [];
        const second = [];
        const stopFirst = onConsoleThemeChange((theme) => first.push(theme));
        const stopSecond = onConsoleThemeChange((theme) => second.push(theme));

        document.body.dataset.theme = 'dark';
        await nextMutation();
        document.body.dataset.theme = 'dark';
        document.body.setAttribute('data-theme', 'dark');
        await nextMutation();

        assert.deepEqual(first, ['dark'], 'a write that keeps the theme is not a flip');

        stopFirst();
        document.body.dataset.theme = 'light';
        await nextMutation();

        assert.deepEqual(first, ['dark'], 'a stopped subscriber hears nothing');
        assert.deepEqual(second, ['dark', 'light'], 'the other one still does');

        stopSecond();
        stopSecond();
        document.body.dataset.theme = 'dark';
        await nextMutation();
        assert.deepEqual(second, ['dark', 'light'], 'with no subscribers left the observer is gone');

        const third = [];
        const stopThird = onConsoleThemeChange((theme) => third.push(theme));
        document.body.dataset.theme = 'light';
        await nextMutation();
        stopThird();
        assert.deepEqual(third, ['light'], 'a new subscriber starts a new observer');
    });

    test('colours parse from hex and rgb', function (assert) {
        assert.deepEqual(parseColor('#1b2333'), [27, 35, 51]);
        assert.deepEqual(parseColor(' #abc '), [170, 187, 204]);
        assert.deepEqual(parseColor('rgb(1, 2, 3)'), [1, 2, 3]);
        assert.deepEqual(parseColor('rgba(4 5 6 / 50%)'), [4, 5, 6]);
        assert.strictEqual(parseColor('blue'), null);
        assert.strictEqual(parseColor(''), null);
        assert.strictEqual(parseColor(null), null);
        assert.strictEqual(parseColor(undefined), null);
    });

    test('the dark palette reads the dark tokens, and falls back where one is missing', function (assert) {
        this.style = document.createElement('style');
        this.style.textContent = "[data-theme='dark'] { --fb-map-land: #010203; --fb-map-water: initial; }";
        document.head.appendChild(this.style);
        document.body.dataset.theme = 'light';

        const palette = darkMapPalette();

        assert.deepEqual(palette.land, [1, 2, 3], 'a token is read under the dark theme, whatever the console theme');
        assert.deepEqual(palette.water, parseColor(FALLBACK_DARK_PALETTE.water), 'an empty token falls back');
        assert.deepEqual(palette.park, parseColor(FALLBACK_DARK_PALETTE.park), 'park has no token and uses the fallback');
        assert.notOk(document.querySelector('body > div[data-theme="dark"]'), 'the probe element is removed');
    });

    test('a palette entry prints as hex', function (assert) {
        assert.strictEqual(toHex([27, 35, 51]), '#1b2333');
        assert.strictEqual(toHex([0, 5, 255]), '#0005ff');
    });
});
