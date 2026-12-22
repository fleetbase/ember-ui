> v0.5.0 ~ "The window UI"

---
## New

**The window UI (Layout::Canvas).** The console's pages float in windows over one shared live map:
- **Dock and module menus.** A dock of modules with an "All apps" launcher for the rest, Customize dock beside it, and module menus that fold their sections, show record counts (one request to a module's `countsUrl`), pin beside the page on wide screens and collapse to an icon rail. A module left out of the dock keeps its menu.
- **Windows.** Lists open in windows that minimize to the taskbar and snap to halves and quarters by menu or by dragging; a page can size its own window (`registerPageSizedWindow`) and put controls in its bar (`Layout::Window::Controls`); records pop out into windows beside their list and dock back.
- **Taskbar and workspaces.** Tabs show their module's icon and colour, grouped jobs share one chip with a jobs panel, and the console version shows in the status readout.
- **Split view.** Two windows over one map; any page opens beside the current one from the context bar, the palette or a menu.
- **Sheets.** Record panels become sheets that stack inside their window, with a section rail, `SheetFlyout` beside a sheet, and `Layout::OverlaySheet` for a page's own form (a sheet on the canvas, the classic overlay elsewhere).
- **Context bar** with crumbs named from the menu and the record on screen.
- **Skeletons.** A page shows its shape at once while it loads: `Skeleton::WindowTable`, forms, timelines, and `registerWindowSkeleton` for a page's own.
- **Focus mode** (⇧⌘F), a keyboard shortcuts sheet, and What's new from the release notes.
- **Phone and tablet layouts** with a tab bar, Go to and a tab switcher.

**Tables.** `Layout::Resource::Tabular` claims a window, yields `afterTitle` for controls beside its title, folds secondary buttons into ⋯ when narrow, has sticky headers, filters, a selection bar (open as tabs, bulk actions) and empty states that offer a way to start.

**Settings.** One settings layout for every settings page: a rail per module (or `registerSettingsScope` for settings outside one) that collapses to icons, `Settings::Page`, `Section`, `Row`, `Tip`, `Unit` and `Choice`, and one settings bar with Save and Discard (`Settings::Draft` lets a part that saves itself report its edits). `ownSaveBar` and `@legacy` cover pages that keep their own.

**Shell.** A new top bar with notification, chat and account cards (language and time zone pickers, a Test mode switch, System admin for administrators), an impersonation banner, offline and error states, empty / no-access / chart-placeholder states, and an assistant slot in the chat card.

**Dashboards** as a grid of card-framed widgets with Today / Week / Month, Customize and + Widget; module services can follow the period.

**Sign-in and set-up.** Signed-out screens are one card on the dot canvas with step dots and boxed one-time codes; organizations are added, joined and switched from one dialog with invitations in the organization menu.

**Records.** A hover card (image, name, badges, up to five facts with linked records), an activity feed of changes and comments, comments in sheets with the whole thread beside them, and a themed map tile layer that follows the console theme.

**Fields.** Placeholders for money, currency and date fields; `ModelSelect` can create what is not in its list; dates and times in the user's chosen zone (`utils/zoned-time`); FullCalendar options (`initialView`, `editable`, `headerToolbar`, `height`, `firstDay`, `onDatesSet`).

---
## Faster

- Charts, both calendars, the text editor, interact.js and date-fns locales download when first used.
- Engines no longer carry their own copy of the phone number library.
- The chat badge asks only what is unread; conversations load when the inbox opens.
- Module record counts come from one shared, cached request; Leaflet resolves at once instead of polling.
- An engine whose files fail to download is retried, then offers Retry, instead of breaking the page.

---
## Fixed

- **MoneyInput** no longer writes its formatted text (e.g. "$30.00") into the bound value: the amount leaves only through `@onChange`, as an integer in minor units.
- Marking a notification read marks only the signed-in user's own (`notifications/mark-as-read`).
- **MetadataTable** no longer crashes on a key that isn't snake_case, and keeps its rows when the caller re-renders with the value it just sent.
- **MoneyInput** shows no "0.00" placeholder for currencies without decimals (XOF, TZS, UGX).
- A dashboard widget that draws its own card no longer shows a second frame inside the grid's card, nor a light border in dark mode.
- Toggles show their on colour; sideways scrollbars are thin; pagination of an empty result reads "No results".
- Custom fields: Add option shows the new option, column counts update at once, and edit buttons take the permission they ask for (`@permission`).
- A menu item or settings page is active only on its own route and the routes under it.
- Many layout fixes to menus, selects, date pickers, sheets and the split view on the canvas.

---
## Upgrading

- Requires `@fleetbase/ember-core` **^0.5.0**, which provides the workspace, dock, context-bar, backdrop, console-lock and sandbox services.
- **MoneyInput:** read the amount from `@onChange` (an integer in minor units). Two-way binding through `@value` is gone; a value set from outside is still shown.
- **Dashboard widgets:** the grid item is the widget's card. A widget should not draw its own outer card; a widget that must, marks its root `fb-widget-bare`.
- The `auth-bg` and `auth-card` design tokens were removed with the old sign-in screens.
- Pages keep working in the classic layout; on the canvas, a page built on `Layout::Resource::Tabular` gets its window, toolbar and skeleton without changes.

---
## Need help?
- [GitHub Discussions](https://github.com/fleetbase/fleetbase/discussions)
- [Discord](https://discord.gg/HnTqQ6zAVn)
---
