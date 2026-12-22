import templateOnly from '@ember/component/template-only';

/**
 * `Settings::Row` — one setting in a section's card: its `@label` (with an ⓘ
 * from `@tip`) and at most one short muted line (`@sub`) on the left, the
 * control it yields on the right. `@indent` marks a setting that only matters
 * while the one above it is on; `@stacked` puts a wide control under its label.
 */
export default templateOnly();
