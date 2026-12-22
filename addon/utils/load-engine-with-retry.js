import { later } from '@ember/runloop';

/** Milliseconds to wait before each automatic retry of an engine whose files failed to download. */
export const RETRY_DELAYS = [1000, 3000];

const wait = (ms) => new Promise((resolve) => later(resolve, ms));

/**
 * Loads an engine through the extension manager, trying again after each of `delays` when it
 * fails (a dropped request, or a live reload replacing its files mid-load). ember-asset-loader
 * keeps a failed file cached, so each retry first calls the error's own `retryLoad`, which evicts
 * it. The last failure is thrown.
 *
 * @param {Service} extensionManager The `universe/extension-manager` service
 * @param {String} engineName
 * @param {Array<Number>} [delays]
 * @return {Promise<EngineInstance>}
 */
export default async function loadEngineWithRetry(extensionManager, engineName, delays = RETRY_DELAYS) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await extensionManager.ensureEngineLoaded(engineName);
        } catch (error) {
            if (attempt >= delays.length) {
                throw error;
            }
            await wait(delays[attempt]);
            if (typeof error?.retryLoad === 'function') {
                try {
                    await error.retryLoad();
                } catch {
                    // Still failing: the next attempt reports it.
                }
            }
        }
    }
}
