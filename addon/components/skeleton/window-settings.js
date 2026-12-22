import Component from '@glimmer/component';

/** Three sections, as a settings page usually opens: selects, switches with values under them, one switch. */
const SECTIONS = [
    {
        title: '8.5rem',
        rows: [
            { label: '7rem', sub: '12rem', control: 'field' },
            { label: '9.5rem', control: 'field' },
            { label: '6.5rem', control: 'number' },
        ],
    },
    {
        title: '10rem',
        rows: [
            { label: '7.5rem', sub: '14rem', control: 'switch' },
            { label: '5.5rem', control: 'number' },
            { label: '8rem', sub: '12.5rem', control: 'switch' },
            { label: '5rem', control: 'number' },
        ],
    },
    { title: '9rem', rows: [{ label: '9rem', control: 'switch' }] },
];

/**
 * `Skeleton::WindowSettings` — a settings page as its window draws it: the 680px
 * column, each section a 12px title bar over a card of 52px rows (a label, a
 * sub-line on some, and a field, number or switch block on the right). Windows
 * draw it on settings routes; `Settings::Page` draws it `@embedded` (no fill of
 * its own) while its page loads.
 */
export default class SkeletonWindowSettingsComponent extends Component {
    sections = SECTIONS;
}
