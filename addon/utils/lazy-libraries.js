import LazyLibrary, { importModules } from './lazy-library';

/**
 * The libraries ember-ui's components download when they first appear. Keep a package out of
 * every static `import` in the console and its engines, or it is part of the first download
 * again. A prebuilt extension that imports one still gets it: see "Modules the host loads on
 * use" in @fleetbase/ember-core's docs/runtime-engines.md.
 */

export const chartLibrary = new LazyLibrary('The chart', async () => {
    const [chart] = await importModules({ 'chart.js/auto': () => import('chart.js/auto') });
    return chart;
});

export const fullCalendarLibrary = new LazyLibrary('The calendar', async () => {
    const [core, dayGrid, interaction] = await importModules({
        '@fullcalendar/core': () => import('@fullcalendar/core'),
        '@fullcalendar/daygrid': () => import('@fullcalendar/daygrid'),
        '@fullcalendar/interaction': () => import('@fullcalendar/interaction'),
    });
    return { Calendar: core.Calendar, Draggable: interaction.Draggable, plugins: [dayGrid.default, interaction.default] };
});

export const eventCalendarLibrary = new LazyLibrary('The calendar', async () => {
    const [calendar] = await importModules({ '@event-calendar/core': () => import('@event-calendar/core') });
    return calendar;
});

export const interactLibrary = new LazyLibrary('Moving and resizing', async () => {
    const [interact] = await importModules({ interactjs: () => import('interactjs') });
    return interact.default;
});

export const editorLibrary = new LazyLibrary('The text editor', async () => {
    const [core, ...extensions] = await importModules({
        '@tiptap/core': () => import('@tiptap/core'),
        '@tiptap/starter-kit': () => import('@tiptap/starter-kit'),
        '@tiptap/extension-placeholder': () => import('@tiptap/extension-placeholder'),
        '@tiptap/extension-text-align': () => import('@tiptap/extension-text-align'),
        '@tiptap/extension-table': () => import('@tiptap/extension-table'),
        '@tiptap/extension-table-row': () => import('@tiptap/extension-table-row'),
        '@tiptap/extension-table-header': () => import('@tiptap/extension-table-header'),
        '@tiptap/extension-table-cell': () => import('@tiptap/extension-table-cell'),
        '@tiptap/extension-text-style': () => import('@tiptap/extension-text-style'),
        '@tiptap/extension-font-family': () => import('@tiptap/extension-font-family'),
        '@tiptap/extension-color': () => import('@tiptap/extension-color'),
        '@tiptap/extension-underline': () => import('@tiptap/extension-underline'),
        '@tiptap/extension-superscript': () => import('@tiptap/extension-superscript'),
        '@tiptap/extension-subscript': () => import('@tiptap/extension-subscript'),
        '@tiptap/extension-image': () => import('@tiptap/extension-image'),
        '@tiptap/extension-youtube': () => import('@tiptap/extension-youtube'),
    });
    const [StarterKit, Placeholder, TextAlign, Table, TableRow, TableHeader, TableCell, TextStyle, FontFamily, Color, Underline, Superscript, Subscript, Image, Youtube] = extensions.map(
        (extension) => extension.default
    );

    return {
        Editor: core.Editor,
        StarterKit,
        Placeholder,
        TextAlign,
        Table,
        TableRow,
        TableHeader,
        TableCell,
        TextStyle,
        FontFamily,
        Color,
        Underline,
        Superscript,
        Subscript,
        Image,
        Youtube,
    };
});
