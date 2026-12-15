import templateOnly from '@ember/component/template-only';

/**
 * `Settings::Page` — the body of a settings page: a 680px column (`@wide` lets it
 * span the window, for a page with a preview beside it) of `Settings::Section`s,
 * 24px under the window bar and 28px apart. `@title` heads it where no window bar
 * names it (the classic layout); `<:actions>` sits beside that title. While
 * `@isLoading` it draws `Skeleton::WindowSettings` in the same geometry.
 *
 * `@legacy` hosts content not yet built from sections (ContentPanels and
 * InputGroups, an extension's settings): on the canvas it takes the look a
 * settings route gives such content (settings.css), on any route.
 */
export default templateOnly();
