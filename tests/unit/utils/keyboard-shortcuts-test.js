import { module, test } from 'qunit';
import { shortcutGroups, filterShortcutGroups } from '@fleetbase/ember-ui/utils/keyboard-shortcuts';

module('Unit | Utility | keyboard-shortcuts', function () {
    test('the groups use the command key, and list ⌘J only with an assistant', function (assert) {
        const groups = shortcutGroups({ modifier: '⌘' });
        assert.deepEqual(
            groups.map((group) => group.id),
            ['everywhere', 'tabs', 'search', 'settings']
        );
        assert.deepEqual(groups[0].shortcuts[0], { label: 'Search and commands', keys: ['⌘', 'K'] });
        assert.notOk(
            groups[0].shortcuts.some((shortcut) => shortcut.label === 'Chat and AI'),
            'no assistant, no ⌘J'
        );

        const withAssistant = shortcutGroups({ modifier: 'Ctrl ', assistant: true });
        assert.deepEqual(withAssistant[0].shortcuts[1], { label: 'Chat and AI', keys: ['Ctrl', 'J'] }, 'the modifier is trimmed');
        assert.ok(shortcutGroups()[0].shortcuts[0].keys[0], 'defaults to the platform modifier');
    });

    test('filtering keeps matching shortcuts and drops empty groups', function (assert) {
        const groups = shortcutGroups({ modifier: '⌘' });
        assert.strictEqual(filterShortcutGroups(groups, ''), groups);
        assert.strictEqual(filterShortcutGroups(groups, undefined), groups);

        const tabs = filterShortcutGroups(groups, '  TAB ');
        assert.deepEqual(
            tabs.map((group) => group.id),
            ['tabs']
        );
        assert.deepEqual(filterShortcutGroups(groups, 'nothing like this'), []);
    });
});
