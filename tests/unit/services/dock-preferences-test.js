import { module, test } from 'qunit';
import { setupTest } from 'dummy/tests/helpers';
import Service from '@ember/service';
import { DOCK_PREFERENCES_KEY, DOCK_PREFERENCE_DEFAULTS } from '@fleetbase/ember-ui/services/dock-preferences';

function currentUserWith(saved) {
    return class CurrentUserStub extends Service {
        options = { [DOCK_PREFERENCES_KEY]: saved };
        writes = [];

        getOption(key, defaultValue) {
            return key in this.options ? this.options[key] : defaultValue;
        }

        setOption(key, value) {
            this.writes.push([key, value]);
            this.options[key] = value;
        }
    };
}

module('Unit | Service | dock-preferences', function (hooks) {
    setupTest(hooks);

    function setup(owner, saved) {
        owner.unregister('service:current-user');
        owner.register('service:current-user', currentUserWith(saved));
        return { service: owner.lookup('service:dock-preferences'), currentUser: owner.lookup('service:current-user') };
    }

    test('with nothing saved it uses the defaults', function (assert) {
        const { service } = setup(this.owner, null);
        assert.deepEqual(service.toJSON(), { ...DOCK_PREFERENCE_DEFAULTS });
    });

    test('it reads valid saved values and ignores the rest', function (assert) {
        const { service } = setup(this.owner, {
            showBadges: false,
            openOnHover: 'yes',
            pinRail: true,
            position: 'top',
            autoHide: true,
            size: 'compact',
            settingsRail: 'collapsed',
            extra: true,
        });

        assert.deepEqual(service.toJSON(), {
            showBadges: false,
            openOnHover: false,
            pinRail: true,
            railOpen: true,
            position: 'left',
            autoHide: true,
            size: 'compact',
            settingsRail: 'collapsed',
        });
    });

    test('a saved rail state that is not a boolean is ignored', function (assert) {
        const { service } = setup(this.owner, { pinRail: true, railOpen: 'yes' });
        assert.strictEqual(service.railOpen, DOCK_PREFERENCE_DEFAULTS.railOpen);
        assert.true(service.pinRail);
    });

    test('a browser without matchMedia is never wide', function (assert) {
        const matchMedia = window.matchMedia;
        window.matchMedia = undefined;
        try {
            const { service } = setup(this.owner, null);
            assert.false(service.isWide);
            assert.strictEqual(service.wideMedia, null);
            service.destroy();
        } finally {
            window.matchMedia = matchMedia;
        }
    });

    test('an invalid settings rail choice is ignored', function (assert) {
        const { service } = setup(this.owner, { settingsRail: 'half' });
        assert.strictEqual(service.settingsRail, 'open');
    });

    test('a saved "auto-hide" position, from when auto-hide was a position, reads as the left edge with auto-hide on', function (assert) {
        const { service } = setup(this.owner, { position: 'auto-hide', size: 'compact' });

        assert.strictEqual(service.position, 'left');
        assert.true(service.autoHide);
        assert.strictEqual(service.size, 'compact', 'the other saved values are kept');
    });

    test('update sets and saves, and ignores unknown keys and invalid values', function (assert) {
        const { service, currentUser } = setup(this.owner, undefined);

        service.update('position', 'right');
        service.update('position', 'diagonal');
        service.update('size', 'huge');
        service.update('flair', true);
        service.update('pinRail', 'on');

        assert.strictEqual(service.position, 'right');
        assert.strictEqual(currentUser.writes.length, 1, 'only the valid update is saved');
        assert.deepEqual(currentUser.writes[0], [DOCK_PREFERENCES_KEY, { ...DOCK_PREFERENCE_DEFAULTS, position: 'right' }]);
    });

    test('toggle flips a boolean', function (assert) {
        const { service } = setup(this.owner, {});
        service.toggle('openOnHover');
        assert.true(service.openOnHover);
        service.toggle('openOnHover');
        assert.false(service.openOnHover);
    });

    test('reset restores the defaults and saves them', function (assert) {
        const { service, currentUser } = setup(this.owner, { pinRail: true, size: 'compact' });
        service.reset();

        assert.deepEqual(service.toJSON(), { ...DOCK_PREFERENCE_DEFAULTS });
        assert.deepEqual(currentUser.writes, [[DOCK_PREFERENCES_KEY, { ...DOCK_PREFERENCE_DEFAULTS }]]);
    });

    test('undecided, menus are pinned on a wide window only; a choice holds on any', function (assert) {
        const { service } = setup(this.owner, { pinRail: false, size: 'compact' });
        assert.strictEqual(service.pinRail, null, 'saved before pinning by default: the old default, not a choice');

        service.isWide = false;
        assert.false(service.isRailPinned);
        service.isWide = true;
        assert.true(service.isRailPinned);
        assert.false(service.railOpen, 'pinned, but not open until the user opens it');

        service.toggle('pinRail');
        assert.false(service.pinRail, 'toggling turns off what is in effect');
        assert.false(service.isRailPinned);

        service.update('pinRail', true);
        service.isWide = false;
        assert.true(service.isRailPinned);
        assert.true(service.railOpen, 'pinning opens it');
    });

    test('a saved choice not to pin is kept', function (assert) {
        const { service } = setup(this.owner, { pinRail: false, railOpen: false });
        service.isWide = true;
        assert.false(service.isRailPinned);
    });
});
