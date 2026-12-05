import { modifierKeyLabel } from './shell';

/**
 * The console's keyboard shortcuts, grouped for the shortcut sheet (K7).
 *
 * Only shortcuts the shell actually handles are listed: the command palette,
 * the dock, the taskbar, the settings bar, overlays and, when an assistant is
 * installed, the chat card's ⌘J.
 *
 * @param {Object} [options]
 * @param {String} [options.modifier] the command key's label (⌘ or Ctrl)
 * @param {Boolean} [options.assistant] whether a chat assistant is installed
 * @return {Array<{ id: String, label: String, shortcuts: Array<{ label: String, keys: String[] }> }>}
 */
export function shortcutGroups({ modifier = modifierKeyLabel(), assistant = false } = {}) {
    const mod = modifier.trim();
    const everywhere = [
        { label: 'Search and commands', keys: [mod, 'K'] },
        assistant && { label: 'Chat and AI', keys: [mod, 'J'] },
        { label: 'Switch module', keys: [mod, '1–9'] },
        { label: 'Customize the dock', keys: [mod, '0'] },
        { label: 'Focus mode', keys: ['⇧', mod, 'F'] },
        { label: 'Show shortcuts', keys: ['?'] },
        { label: 'Close a panel or dialog', keys: ['Esc'] },
    ].filter(Boolean);

    return [
        { id: 'everywhere', label: 'Everywhere', shortcuts: everywhere },
        {
            id: 'tabs',
            label: 'Tabs',
            shortcuts: [
                { label: 'Next tab', keys: ['⌃', 'Tab'] },
                { label: 'Previous tab', keys: ['⌃', '⇧', 'Tab'] },
                { label: 'Open beside the current page', keys: [mod, '\\'] },
            ],
        },
        {
            id: 'search',
            label: 'Search',
            shortcuts: [
                { label: 'Move between results', keys: ['↑', '↓'] },
                { label: 'Open a result', keys: ['⏎'] },
            ],
        },
        {
            id: 'settings',
            label: 'Settings',
            shortcuts: [{ label: 'Save changes', keys: [mod, 'S'] }],
        },
    ];
}

/**
 * The groups with only the shortcuts whose label contains `query`; groups left
 * empty are dropped.
 */
export function filterShortcutGroups(groups, query) {
    const needle = String(query ?? '')
        .trim()
        .toLowerCase();

    if (!needle) {
        return groups;
    }

    return groups
        .map((group) => ({ ...group, shortcuts: group.shortcuts.filter((shortcut) => shortcut.label.toLowerCase().includes(needle)) }))
        .filter((group) => group.shortcuts.length > 0);
}
