'use strict';

module.exports = {
    excludes: [
        '*/mirage/**/*',

        // A pnpm workspace link (e.g. `@fleetbase/ember-core` symlinked for local development)
        // is compiled by this package's build, so istanbul instruments it too. That has two bad
        // consequences: a sibling package's files are held to this package's coverage threshold,
        // and the HTML reporter writes one page per file at `coverage/../ember-core/...`, which
        // resolves OUTSIDE the gitignored coverage folder and into the package root.
        '../**/*',
        '*/ember-core/**/*',

        // Installed packages, e.g. ember-core under node_modules/.pnpm/…: they are compiled by
        // this build too, but they are tested (and gated) in their own repositories.
        // `.pnpm` starts with a dot, which `**` does not match, so it is named.
        'node_modules/.pnpm/**/*',
        'node_modules/**/*',
        '**/node_modules/**/*',
    ],
};
