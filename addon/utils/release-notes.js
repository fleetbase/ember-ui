/**
 * Reads a GitHub release of fleetbase/fleetbase into what the "What's new"
 * dialog (K7) shows: a version, a date, the release's tagline and its
 * highlights, each tagged New, Improved or Fixed.
 *
 * Releases are written as:
 *
 *     > v0.9.3 ~ "The tagline"
 *     ## Highlights
 *     - **A headline.** What changed, in a sentence or two.
 *     ### Fixed
 *     - **Another headline.** ...
 *     ## Upgrade Steps
 *
 * Bullets under `### New`, `### Improved` or `### Fixed` take that tag; other
 * bullets in the highlights are tagged from their wording.
 */

const TAGS = ['New', 'Improved', 'Fixed'];
const SECTION_TAG = /^#{2,4}\s+(new|improved|fixed)\b/i;
const HIGHLIGHTS = /^#{2,4}\s+highlights\b/i;
const HEADING = /^#{1,4}\s+/;
const BULLET = /^\s*[-*]\s+/;
const TAGLINE = /^\s*>\s*(\S+)\s*~\s*["“]?(.+?)["”]?\s*$/;

/** Strips the inline markdown the release notes use, keeping the text. */
export function plainText(text = '') {
    return text
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\*\*|__|`/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

/** New, Improved or Fixed, from what a highlight says. */
export function tagFor(text = '') {
    if (/\b(fix(es|ed)?|no longer|bug)\b/i.test(text)) return 'Fixed';
    if (/^(new|adds?|added|introduc)/i.test(text) || /\b(new|now (can|has|supports))\b/i.test(text)) return 'New';
    return 'Improved';
}

/** A highlight's bold lead as its headline, and the rest as its detail. */
export function splitHighlight(line, tag = null) {
    const text = line.replace(BULLET, '');
    const bold = text.match(/^\*\*(.+?)\*\*\s*(.*)$/);
    const headline = plainText(bold ? bold[1] : text).replace(/[.:]$/, '');
    const detail = bold ? plainText(bold[2]) : '';

    const resolved = tag ?? tagFor(headline);
    return { tag: resolved, tone: resolved.toLowerCase(), headline, detail };
}

/** The release as the dialog shows it, or null without one. */
export function parseRelease(release) {
    if (!release) return null;

    const lines = (release.body ?? '').split(/\r?\n/);
    const items = [];
    let title = null;
    let inHighlights = false;
    let sectionTag = null;

    for (const line of lines) {
        const tagline = line.match(TAGLINE);
        if (tagline && !title) {
            title = plainText(tagline[2]);
            continue;
        }

        const section = line.match(SECTION_TAG);
        if (section) {
            inHighlights = true;
            sectionTag = TAGS.find((tag) => tag.toLowerCase() === section[1].toLowerCase());
            continue;
        }

        if (HIGHLIGHTS.test(line)) {
            inHighlights = true;
            sectionTag = null;
            continue;
        }

        if (HEADING.test(line)) {
            inHighlights = false;
            continue;
        }

        if (inHighlights && BULLET.test(line)) {
            items.push(splitHighlight(line, sectionTag));
        }
    }

    return {
        version: release.tag_name ?? release.name ?? '',
        date: release.published_at ?? release.created_at ?? null,
        title: title ?? plainText(release.name ?? ''),
        url: release.html_url ?? null,
        items,
    };
}
