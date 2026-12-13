import templateOnly from '@ember/component/template-only';

/**
 * `Settings::Page` — the body of a settings page: a 680px column (`@wide` lets it
 * span the window, for a page with a preview beside it) of `Settings::Section`s,
 * 24px under the window bar and 28px apart. `@title` heads it where no window bar
 * names it (the classic layout); `<:actions>` sits beside that title. While
 * `@isLoading` it draws `Skeleton::WindowSettings` in the same geometry.
 */
export default templateOnly();
