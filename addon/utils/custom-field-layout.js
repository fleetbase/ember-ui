/**
 * How a custom field sits in its group's form: the icon and the stand-in control the manager
 * shows for its type, and how many of the group's columns it spans.
 */

/** A field type (dasherized, as stored) → the icon shown beside it. */
const TYPE_ICONS = {
    input: 'font',
    'phone-input': 'phone',
    'money-input': 'money-bill',
    'date-time-input': 'clock',
    'date-picker': 'calendar',
    'radio-button': 'circle-dot',
    select: 'list',
    'file-upload': 'file-arrow-up',
    'signature-pad': 'signature',
};

/** A field type → the kind of stand-in drawn in the form preview. */
const PREVIEW_KINDS = {
    'date-time-input': 'date',
    'date-picker': 'date',
    'radio-button': 'choice',
    select: 'select',
    'file-upload': 'file',
    'signature-pad': 'signature',
};

export function fieldTypeIcon(type) {
    return TYPE_ICONS[type] ?? 'square';
}

export function fieldPreviewKind(type) {
    return PREVIEW_KINDS[type] ?? 'text';
}

/** A group's column count: 1, 2 or 3. */
export function groupColumns(group) {
    const size = Number(group?.meta?.grid_size);
    return size >= 1 && size <= 3 ? Math.floor(size) : 1;
}

/** How many of `columns` a field spans: its stored colSpan, at least 1 and at most the row. */
export function fieldSpan(field, columns) {
    const span = Number(field?.meta?.colSpan);
    if (!Number.isFinite(span) || span < 1) {
        return 1;
    }
    return Math.min(Math.floor(span), columns);
}

/** The width after `span` in a group of `columns`, going round: 1 → 2 → … → full row → 1. */
export function nextFieldSpan(span, columns) {
    return span >= columns ? 1 : span + 1;
}
