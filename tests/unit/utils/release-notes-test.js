import { module, test } from 'qunit';
import { parseRelease, plainText, splitHighlight, tagFor } from '@fleetbase/ember-ui/utils/release-notes';

const BODY = [
    '',
    ' > v0.9.3 ~ "An image installs its **private** extensions"',
    '',
    '---',
    '## Highlights',
    '> v0.9.2 ~ "A quote later on is not the tagline"',
    '',
    '- **The build can install private extensions.** It takes a `registry_token` now. See [the README](https://x.test).',
    '- **Images no longer lose their settings.** Before, they did.',
    '- Plain bullet with no bold lead',
    '### New',
    '- **Workspace tabs.** Keep things open.',
    '### Fixed',
    '- **Date picker format.** Dates use the org format.',
    '### Improved',
    '* **Sticky columns:** Pin columns.',
    '## Upgrade Steps',
    '- Run the migrations.',
].join('\n');

module('Unit | Utility | release-notes', function () {
    test('plainText keeps the text of inline markdown', function (assert) {
        assert.strictEqual(plainText('**Bold** and `code` and [a link](https://x.test)   spaced'), 'Bold and code and a link spaced');
        assert.strictEqual(plainText(), '');
    });

    test('tagFor reads a tag from the wording', function (assert) {
        assert.strictEqual(tagFor('Fixed the date picker'), 'Fixed');
        assert.strictEqual(tagFor('Images no longer lose settings'), 'Fixed');
        assert.strictEqual(tagFor('New workspace tabs'), 'New');
        assert.strictEqual(tagFor('Adds a dock'), 'New');
        assert.strictEqual(tagFor('The console now can load engines'), 'New');
        assert.strictEqual(tagFor('Faster tables'), 'Improved');
        assert.strictEqual(tagFor(), 'Improved');
    });

    test('splitHighlight takes the bold lead as the headline', function (assert) {
        assert.deepEqual(splitHighlight('- **Tabs.** Keep things open.'), { tag: 'Improved', tone: 'improved', headline: 'Tabs', detail: 'Keep things open.' });
        assert.deepEqual(splitHighlight('* Just text', 'Fixed'), { tag: 'Fixed', tone: 'fixed', headline: 'Just text', detail: '' });
    });

    test('parseRelease reads the tagline and the highlights', function (assert) {
        const release = parseRelease({ tag_name: 'v0.9.3', name: 'v0.9.3', published_at: '2026-12-04T10:42:24Z', html_url: 'https://gh.test/r', body: BODY });

        assert.strictEqual(release.version, 'v0.9.3');
        assert.strictEqual(release.date, '2026-12-04T10:42:24Z');
        assert.strictEqual(release.url, 'https://gh.test/r');
        assert.strictEqual(release.title, 'An image installs its private extensions');
        assert.deepEqual(
            release.items.map((item) => [item.tag, item.headline]),
            [
                ['Improved', 'The build can install private extensions'],
                ['Fixed', 'Images no longer lose their settings'],
                ['Improved', 'Plain bullet with no bold lead'],
                ['New', 'Workspace tabs'],
                ['Fixed', 'Date picker format'],
                ['Improved', 'Sticky columns'],
            ],
            'tagged by section where there is one, and nothing after the highlights'
        );
        assert.strictEqual(release.items[0].detail, 'It takes a registry_token now. See the README.');
    });

    test('parseRelease falls back for missing fields', function (assert) {
        assert.strictEqual(parseRelease(null), null);
        assert.deepEqual(parseRelease({ name: '**v1**', created_at: '2026-01-01', body: null }), { version: '**v1**', date: '2026-01-01', title: 'v1', url: null, items: [] });
        assert.deepEqual(parseRelease({}), { version: '', date: null, title: '', url: null, items: [] });
    });
});
