import { module, test } from 'qunit';
import loadEngineWithRetry from '@fleetbase/ember-ui/utils/load-engine-with-retry';

module('Unit | Utility | load-engine-with-retry', function () {
    test('an engine that loads at once is returned, with the usual retry delays never waited on', async function (assert) {
        const engine = { name: '@fleetbase/fleetops-engine' };
        const asked = [];
        const extensionManager = {
            ensureEngineLoaded(name) {
                asked.push(name);
                return Promise.resolve(engine);
            },
        };

        assert.strictEqual(await loadEngineWithRetry(extensionManager, '@fleetbase/fleetops-engine'), engine);
        assert.deepEqual(asked, ['@fleetbase/fleetops-engine']);
    });
});
