import { module, test } from 'qunit';
import { setupTest } from 'dummy/tests/helpers';
import { setOwner } from '@ember/application';
import { modalDestination } from '@fleetbase/ember-ui/components/modal';
import { SPLIT_PANE } from '@fleetbase/ember-ui/utils/split-pane';

module('Unit | Component | modal destination', function (hooks) {
    setupTest(hooks);

    const component = (owner) => {
        const context = {};
        setOwner(context, owner);
        return context;
    };

    test('a wormhole, when the page has one', function (assert) {
        const wormhole = document.createElement('div');
        assert.strictEqual(
            modalDestination(component(this.owner), () => wormhole),
            wormhole
        );
    });

    test('without one, the main window renders in place and a split pane renders on the body', function (assert) {
        const none = () => null;
        assert.strictEqual(modalDestination(component(this.owner), none), null, 'in place in the main window');

        this.owner.register(SPLIT_PANE, { url: '/fleet-ops' }, { instantiate: false });
        assert.strictEqual(modalDestination(component(this.owner), none), document.body, "out of the pane's transform");
    });
});
