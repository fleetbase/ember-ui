import Component from '@glimmer/component';
import { inject as service } from '@ember/service';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { assert } from '@ember/debug';
import { task, timeout } from 'ember-concurrency';
import { ExtensionComponent } from '@fleetbase/ember-core/contracts';

/**
 * LazyEngineComponent
 *
 * A wrapper component that handles lazy loading of components from engines.
 * This component takes an ExtensionComponent definition and:
 * 1. Triggers lazy loading of the engine if not already loaded
 * 2. Looks up the component from the loaded engine
 * 3. Renders the component with all passed arguments
 *
 * This enables cross-engine component usage while preserving lazy loading.
 *
 * An engine whose files fail to download (a dropped request, or a live reload
 * replacing them mid-load) is tried again after each of `retryDelays`, and then
 * shows a Retry button rather than leaving its place blank until the page reloads.
 *
 * @class LazyEngineComponent
 * @extends Component
 *
 * @example
 * <LazyEngineComponent
 *   @componentDef={{this.menuItem.component}}
 *   @model={{@model}}
 *   @onChange={{@onChange}}
 * />
 */
export default class LazyEngineComponent extends Component {
    /** Milliseconds to wait before each automatic retry of an engine that failed to download. */
    static retryDelays = [1000, 3000];

    @service('universe/extension-manager') extensionManager;
    @tracked resolvedComponent = null;
    @tracked component = this.args.component;
    @tracked params = this.args.params ?? {};
    /* istanbul ignore next -- @tracked initializer: the value is assigned before it is ever
       read, so this lazy initializer is never invoked. */
    @tracked error = null;
    /** The engine's files failed to download, even after the automatic retries: show Retry. */
    @tracked loadFailed = false;

    constructor() {
        super(...arguments);
        this.loadComponent.perform();
    }

    @action handleChange(el, [component, params = {}]) {
        this.component = component;
        this.params = params;
        this.loadComponent.perform();
    }

    @action retry() {
        this.loadComponent.perform();
    }

    /**
     * Loads an engine, trying again when its files fail to download. ember-asset-loader keeps a
     * failed file cached, so each retry goes through the error's own `retryLoad`, which evicts it.
     *
     * @method loadEngine
     * @private
     */
    *loadEngine(engineName) {
        const delays = this.constructor.retryDelays;
        for (let attempt = 0; ; attempt++) {
            try {
                return yield this.extensionManager.ensureEngineLoaded(engineName);
            } catch (error) {
                if (attempt >= delays.length) {
                    throw error;
                }
                yield timeout(delays[attempt]);
                if (typeof error?.retryLoad === 'function') {
                    try {
                        yield error.retryLoad();
                    } catch {
                        // Still failing: the next attempt reports it.
                    }
                }
            }
        }
    }

    /**
     * Load the component from the engine
     *
     * @method loadComponent
     * @private
     */
    @task({ restartable: true }) *loadComponent() {
        let componentDef = this.component;
        this.error = null;
        this.loadFailed = false;

        // Handle string form component definition
        if (typeof componentDef === 'string' && componentDef.startsWith('#extension-component')) {
            /* eslint-disable no-unused-vars */
            const [_, engineName, componentPathOrName] = componentDef.split(':');
            componentDef = new ExtensionComponent(engineName, componentPathOrName);
        }

        // Handle backward compatibility: if componentDef is already a class or string, use it directly
        if (typeof componentDef === 'function' || typeof componentDef === 'string') {
            this.resolvedComponent = componentDef;
            return;
        }

        // Handle ExtensionComponent definitions
        if (componentDef && componentDef.engine) {
            try {
                const { engine: engineName, path: componentPath, class: componentClass, isClass } = componentDef;

                assert(`LazyEngineComponent requires an engine name in componentDef`, engineName);

                // Ensure engine is loaded
                let engineInstance;
                try {
                    engineInstance = yield* this.loadEngine(engineName);
                } catch (e) {
                    this.loadFailed = true;
                    throw e;
                }
                if (!engineInstance) {
                    throw new Error(`Failed to load engine '${engineName}'`);
                }

                // Handle component class (immediate)
                if (isClass && componentClass) {
                    // Register component class to engine if not already registered
                    const dasherized = componentClass.name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
                    const componentKey = `component:${dasherized}`;

                    if (!engineInstance.hasRegistration(componentKey)) {
                        engineInstance.register(componentKey, componentClass);
                        // Also register with original name
                        engineInstance.register(`component:${componentClass.name}`, componentClass);
                    }

                    this.resolvedComponent = componentClass;
                    return;
                }

                // Handle component path (lazy)
                if (componentPath) {
                    // Clean the path and lookup the component
                    const cleanPath = componentPath.replace(/^components\//, '');

                    // First, check if the component is registered in the engine
                    const componentKey = `component:${cleanPath}`;
                    if (!engineInstance.hasRegistration(componentKey)) {
                        throw new Error(`Component '${cleanPath}' is not registered in engine '${engineName}'. ` + `Make sure the component exists and is properly exported.`);
                    }

                    // Lookup the component factory (not the instance)
                    const componentFactory = engineInstance.factoryFor(componentKey);
                    if (!componentFactory) {
                        throw new Error(`Component factory for '${cleanPath}' not found in engine '${engineName}'. ` + `The component may be registered but not properly defined.`);
                    }

                    // Get the component class from the factory
                    const resolvedClass = componentFactory.class;
                    if (!resolvedClass) {
                        throw new Error(`Component class for '${cleanPath}' is undefined in engine '${engineName}'.`);
                    }

                    this.resolvedComponent = resolvedClass;
                    return;
                }

                throw new Error('ExtensionComponent requires either a path or class');
            } catch (e) {
                console.error('LazyEngineComponent: Error loading component:', e);
                this.error = e.message;
            }
        } else {
            // Invalid component definition
            this.error = 'Invalid component definition. Expected an ExtensionComponent with engine and path/class properties.';
        }
    }
}
