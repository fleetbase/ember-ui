import Service from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { debug } from '@ember/debug';

export default class LeafletService extends Service {
    @tracked instances = [];
    @tracked initialized = false;
    @tracked instance;

    /**
     * Resolves Leaflet and calls `onReady` with it.
     *
     * Leaflet ships in vendor.js, ahead of the app, so it is normally there at
     * once and `onReady` runs straight away (A-14: this used to poll every 100 ms
     * and call `onReady` only after two seconds). A host that loads Leaflet with a
     * script of its own is waited for until the page has loaded; `onReady` then
     * runs with whatever is there (`undefined` without Leaflet), so callers can
     * handle the failure.
     *
     * @param {Object} [options]
     * @param {Function} [options.onReady] called once with the Leaflet instance
     * @return {Promise<Object|undefined>} the Leaflet instance
     */
    load(options = {}) {
        const ready = () => {
            this.#resolve();
            if (typeof options.onReady === 'function') {
                options.onReady(this.instance);
            }
            return this.instance;
        };

        if (this.#leafletGlobal() || typeof document === 'undefined' || document.readyState === 'complete') {
            return Promise.resolve(ready());
        }

        return new Promise((resolve) => {
            window.addEventListener('load', () => resolve(ready()), { once: true });
        });
    }

    setInstance(instance) {
        this.instance = window.L = window.leaflet = instance;
    }

    getInstance() {
        return this.instance || window.L || window.leaflet;
    }

    #leafletGlobal() {
        const Leaflet = window.L || window.leaflet;
        return Leaflet && typeof Leaflet === 'object' ? Leaflet : null;
    }

    /**
     * Pins the first Leaflet seen as the instance (and on both globals); a
     * different global seen later is recorded as a re-initialization and the
     * pinned instance is restored.
     */
    #resolve() {
        const Leaflet = this.#leafletGlobal();
        if (!Leaflet) {
            return;
        }

        if (!this.initialized) {
            debug('Leaflet has been initialized.');
            if (this.instance === undefined) {
                this.setInstance(Leaflet);
            }
            this.initialized = true;
            return;
        }

        if (Leaflet !== this.instance && !this.instances.includes(Leaflet)) {
            debug('Leaflet has been re-initialized!');
            this.instances.push(Leaflet);
        }
        this.setInstance(this.instance);
    }
}
