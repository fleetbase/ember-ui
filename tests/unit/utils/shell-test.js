import { module, test } from 'qunit';
import {
    optionalService,
    hasMethod,
    routeTarget,
    activateItem,
    isRouteActive,
    isItemActive,
    modifierKeyLabel,
    hasCommandModifier,
    isTypingTarget,
    normalizeTone,
    dockEntry,
    modulePages,
    isVirtualRoute,
    isPermitted,
    filterGroups,
    moveFocus,
    initials,
    isShown,
    moduleForPage as pageModule,
    moduleMark,
} from '@fleetbase/ember-ui/utils/shell';

function routerStub(currentRouteName) {
    return {
        currentRouteName,
        transitions: [],
        transitionTo(...args) {
            this.transitions.push(args);
            return 'transitioned';
        },
    };
}

module('Unit | Utility | shell', function () {
    test('optionalService returns the service, or null when it is not registered', function (assert) {
        const owner = { lookup: (name) => (name === 'service:dock' ? 'dock' : undefined) };

        assert.strictEqual(optionalService(owner, 'dock'), 'dock');
        assert.strictEqual(optionalService(owner, 'context-bar'), null);
    });

    test('hasMethod', function (assert) {
        assert.true(hasMethod({ run() {} }, 'run'));
        assert.false(hasMethod({ run: 1 }, 'run'));
        assert.false(hasMethod(null, 'run'));
    });

    module('routeTarget', function () {
        test('the shell shape: route, models and query', function (assert) {
            assert.deepEqual(routeTarget({ route: 'console.fleet-ops.orders', models: [1], query: { page: 2 } }), {
                route: 'console.fleet-ops.orders',
                models: [1],
                queryParams: { page: 2 },
            });
        });

        test('ember-core menu items: routeParams and queryParams', function (assert) {
            assert.deepEqual(routeTarget({ route: 'a.b', routeParams: ['x'], queryParams: { q: 1 } }), { route: 'a.b', models: ['x'], queryParams: { q: 1 } });
        });

        test('virtual routes take the slug as their model, and the view as a query param', function (assert) {
            assert.deepEqual(routeTarget({ route: 'console.virtual', slug: 'drivers', view: 'map', routeParams: [] }), {
                route: 'console.virtual',
                models: ['drivers'],
                queryParams: { view: 'map' },
            });
        });

        test('a slug on an ordinary route is not a model', function (assert) {
            assert.deepEqual(routeTarget({ route: 'console.home', slug: 'home' }), { route: 'console.home', models: [], queryParams: {} });
        });

        test('a view on an ordinary route is not a query param (every ember-core menu item has one)', function (assert) {
            assert.deepEqual(routeTarget({ route: 'console.fleet-ops', slug: 'fleet-ops', view: 'fleet-ops', queryParams: {} }), {
                route: 'console.fleet-ops',
                models: [],
                queryParams: {},
            });
            assert.deepEqual(
                routeTarget({ route: 'virtual', slug: 'radar', view: 'map' }),
                { route: 'virtual', models: ['radar'], queryParams: { view: 'map' } },
                'an engine’s own virtual route'
            );
        });
    });

    test('isVirtualRoute', function (assert) {
        assert.true(isVirtualRoute('console.virtual'));
        assert.true(isVirtualRoute('virtual'));
        assert.false(isVirtualRoute('console.virtualization'));
        assert.false(isVirtualRoute('console.fleet-ops'));
        assert.false(isVirtualRoute(undefined));
    });

    test('isPermitted', function (assert) {
        const abilities = {
            can(permission) {
                if (permission === 'undefined ability') {
                    throw new Error('no such ability');
                }
                return permission === 'fleet-ops list driver';
            },
        };
        assert.true(isPermitted(abilities, { title: 'No permission' }));
        assert.true(isPermitted(null, { permission: 'anything' }), 'without abilities');
        assert.true(isPermitted(abilities, { permission: 'fleet-ops list driver' }));
        assert.false(isPermitted(abilities, { permission: 'fleet-ops list vehicle' }));
        assert.true(isPermitted(abilities, { permission: 'undefined ability' }), 'an undefined ability counts as allowed');
    });

    module('activateItem', function () {
        test('an action wins over everything else', function (assert) {
            const item = { action: (received) => received, onClick: () => 'click', route: 'x' };
            assert.strictEqual(activateItem(routerStub(), item), item);
        });

        test('then onClick', function (assert) {
            assert.strictEqual(activateItem(routerStub(), { onClick: () => 'click', route: 'x' }), 'click');
        });

        test('then a transition to the route', function (assert) {
            const router = routerStub();
            assert.strictEqual(activateItem(router, { route: 'a.b', models: [1, 2], query: { z: 1 } }), 'transitioned');
            assert.deepEqual(router.transitions, [['a.b', 1, 2, { queryParams: { z: 1 } }]]);
        });

        test('an item with none does nothing', function (assert) {
            const router = routerStub();
            assert.strictEqual(activateItem(router, { label: 'Plain' }), undefined);
            assert.deepEqual(router.transitions, []);
        });
    });

    test('isItemActive tells apart the items of a virtual route by slug and view', function (assert) {
        const router = (name, slug, view) => ({ currentRouteName: name, currentRoute: name ? { params: { slug }, queryParams: view ? { view } : {} } : null });
        const billing = { route: 'console.settings.virtual', slug: 'billing' };
        const portal = { route: 'console.settings.virtual', slug: 'portal', view: 'admin' };

        assert.true(isItemActive(router('console.settings.virtual', 'billing'), billing));
        assert.false(isItemActive(router('console.settings.virtual', 'portal', 'admin'), billing));
        assert.true(isItemActive(router('console.settings.virtual', 'portal', 'admin'), portal));
        assert.false(isItemActive(router('console.settings.virtual', 'portal', 'other'), portal), 'its view too');
        assert.false(isItemActive(router('console.settings.index'), billing), 'on another route');
        assert.false(isItemActive({ currentRouteName: 'console.settings.virtual', currentRoute: null }, billing), 'no route info yet');
        assert.true(isItemActive(router('console.settings.index.two'), { route: 'console.settings.index' }), 'other items: their route or beneath');
        assert.false(isItemActive(router('console.settings.index'), null));
        assert.false(isItemActive({ currentRouteName: 'console.settings.virtual', currentRoute: { queryParams: {} } }, billing), 'route info without params names no page');
    });

    test('isRouteActive matches the route and its children', function (assert) {
        assert.true(isRouteActive(routerStub('console.fleet-ops.orders'), 'console.fleet-ops'));
        assert.false(isRouteActive(routerStub('console.ledger'), 'console.fleet-ops'));
        assert.false(isRouteActive(routerStub('console.ledger.settings.accounting-sync'), 'console.ledger.settings.accounting'), 'a sibling sharing a prefix is not active');
        assert.true(isRouteActive(routerStub('console.ledger.settings.accounting'), 'console.ledger.settings.accounting'));
        assert.false(isRouteActive(routerStub('console.fleet-ops'), undefined), 'no route is never active');
        assert.false(isRouteActive(routerStub(null), 'console'), 'a router that has not routed yet');
    });

    test('modifierKeyLabel', function (assert) {
        assert.strictEqual(modifierKeyLabel('MacIntel'), '⌘');
        assert.strictEqual(modifierKeyLabel('iPhone'), '⌘');
        assert.strictEqual(modifierKeyLabel('Win32'), 'Ctrl ');
        assert.strictEqual(modifierKeyLabel(), modifierKeyLabel(window.navigator.platform), 'defaults to the browser platform');
    });

    test('hasCommandModifier', function (assert) {
        assert.true(hasCommandModifier({ metaKey: true, ctrlKey: false }));
        assert.true(hasCommandModifier({ metaKey: false, ctrlKey: true }));
        assert.false(hasCommandModifier({ metaKey: false, ctrlKey: false }));
    });

    test('isTypingTarget', function (assert) {
        assert.true(isTypingTarget(document.createElement('input')));
        assert.true(isTypingTarget(document.createElement('textarea')));
        assert.true(isTypingTarget({ tagName: 'DIV', isContentEditable: true }));
        assert.false(isTypingTarget(document.createElement('button')));
        assert.false(isTypingTarget(null));
        assert.false(isTypingTarget({}));
    });

    test('normalizeTone keeps known tones and maps anything else to info', function (assert) {
        assert.deepEqual(['info', 'warn', 'ok', 'error', 'menu'].map(normalizeTone), ['info', 'warn', 'ok', 'error', 'menu']);
        assert.strictEqual(normalizeTone('loud'), 'info');
        assert.strictEqual(normalizeTone(undefined), 'info');
    });

    module('dockEntry', function () {
        test('an item with every dock field', function (assert) {
            const item = {
                id: 'fleet-ops',
                title: 'Fleet-Ops',
                icon: 'route',
                iconPrefix: 'fas',
                color: '#3b82f6',
                status: { tone: 'warn', text: '2 stale GPS' },
                badge: 2,
                shortcut: '⌘F',
                group: 'Operations',
                route: 'console.fleet-ops',
            };
            const entry = dockEntry(item, 0, { lockedIds: ['fleet-ops'], modifierKey: '⌘' });

            assert.strictEqual(entry.item, item);
            assert.deepEqual(
                { ...entry, item: undefined },
                {
                    item: undefined,
                    id: 'fleet-ops',
                    title: 'Fleet-Ops',
                    icon: 'route',
                    iconPrefix: 'fas',
                    iconComponent: undefined,
                    iconComponentOptions: undefined,
                    color: '#3b82f6',
                    status: { tone: 'warn', text: '2 stale GPS' },
                    badge: '2',
                    shortcut: '⌘F',
                    keyShortcuts: 'Meta+1 Control+1',
                    group: 'Operations',
                    route: 'console.fleet-ops',
                    locked: true,
                    label: 'Fleet-Ops, 2 stale GPS',
                }
            );
        });

        test('an item registered before the dock fields existed', function (assert) {
            const entry = dockEntry({ id: 'iam', title: 'IAM', route: 'console.iam' }, 2, { modifierKey: 'Ctrl ' });

            assert.strictEqual(entry.icon, 'circle-dot');
            assert.strictEqual(entry.color, 'var(--fb-mod-iam)', 'a first-party module without a colour gets its theme token');
            assert.strictEqual(entry.status, null);
            assert.strictEqual(entry.badge, null);
            assert.strictEqual(entry.group, null);
            assert.strictEqual(entry.shortcut, 'Ctrl 3', 'the shortcut follows dock order');
            assert.false(entry.locked);
            assert.strictEqual(entry.label, 'IAM');
        });

        test('the registry module maps to the extensions colour, an unknown module to none', function (assert) {
            assert.strictEqual(dockEntry({ id: 'registry-bridge', title: 'Extensions' }, 0).color, 'var(--fb-mod-extensions)');
            assert.strictEqual(dockEntry({ id: 'acme-crm', title: 'CRM' }, 0).color, null, 'an unknown module keeps the accent');
        });

        test('an unknown status tone becomes info and a null badge stays empty', function (assert) {
            const entry = dockEntry({ id: 'x', title: 'X', status: { tone: 'shouty', text: 'Hi' }, badge: null }, 0);
            assert.deepEqual(entry.status, { tone: 'info', text: 'Hi' });
            assert.strictEqual(entry.badge, null);
            assert.strictEqual(entry.shortcut, `${modifierKeyLabel()}1`, 'the modifier defaults to the platform');
        });

        test('only the first nine modules get a shortcut', function (assert) {
            assert.strictEqual(dockEntry({ id: 'x', title: 'X' }, 8, { modifierKey: '⌘' }).shortcut, '⌘9');
            assert.strictEqual(dockEntry({ id: 'x', title: 'X' }, 9, { modifierKey: '⌘' }).shortcut, null);
            assert.strictEqual(dockEntry({ id: 'x', title: 'X' }, 8).keyShortcuts, 'Meta+9 Control+9');
            assert.strictEqual(dockEntry({ id: 'x', title: 'X' }, 9).keyShortcuts, null);
        });
    });

    module('modulePages', function () {
        test('menu panels become titled groups, loose items an untitled one; a panel left with no pages is dropped', function (assert) {
            const universe = {
                menuService: {
                    getMenuPanels(registry) {
                        assert.strictEqual(registry, 'engine:fleet-ops');
                        return [{ title: 'Operations', items: [{ title: 'Orders' }] }, { items: undefined }];
                    },
                    getMenuItems() {
                        return [{ title: 'Orders', _isPanelItem: true }, { title: 'Settings' }];
                    },
                },
            };

            assert.deepEqual(modulePages(universe, 'fleet-ops'), [
                { title: 'Operations', items: [{ title: 'Orders' }] },
                { title: null, items: [{ title: 'Settings' }] },
            ]);
        });

        test('an extension’s item goes in the section it names, and opens as a page of the module', function (assert) {
            const universe = {
                headerMenuItems: [{ id: 'fleet-ops', route: 'console.fleet-ops' }],
                menuService: {
                    getMenuPanels: () => [
                        { title: 'Resources', slug: 'fleet-ops-resources', items: [{ title: 'Drivers' }] },
                        { title: 'Settings', slug: 'fleet-ops-settings', items: [{ title: 'Dispatch' }] },
                    ],
                    getMenuItems: () => [
                        { title: 'LocoNav', slug: 'loconav', view: 'loco-nav', section: 'settings', component: {}, onClick: null },
                        { title: 'Contracts', slug: 'contracts', section: 'management', component: {} },
                        { title: 'Elsewhere', slug: 'elsewhere', section: 'unknown', route: 'console.elsewhere' },
                    ],
                },
            };
            const groups = modulePages(universe, 'fleet-ops');
            assert.deepEqual(
                groups.map((group) => [group.title, group.items.map((item) => item.title)]),
                [
                    ['Resources', ['Drivers', 'Contracts']],
                    ['Settings', ['Dispatch', 'LocoNav']],
                    [null, ['Elsewhere']],
                ]
            );
            const loconav = groups[1].items[1];
            assert.deepEqual(routeTarget(loconav), { route: 'console.fleet-ops.virtual', models: ['settings', 'loconav'], queryParams: { view: 'loco-nav' } });
            const at = (section) => ({ currentRouteName: 'console.fleet-ops.virtual', currentRoute: { params: { section, slug: 'loconav' }, queryParams: { view: 'loco-nav' } } });
            assert.true(isItemActive(at('settings'), loconav));
            assert.false(isItemActive(at('analytics'), loconav), 'the same slug in another section');
        });

        test('a module with nothing registered, or no menu service at all', function (assert) {
            const empty = { menuService: { getMenuPanels: () => null, getMenuItems: () => null } };
            assert.deepEqual(modulePages(empty, 'x'), []);
            assert.deepEqual(modulePages({ menuService: { getMenuItems: () => [] } }, 'x'), []);
            assert.deepEqual(modulePages({}, 'x'), []);
        });

        test('before the engine registers anything, its header shortcuts are the pages', function (assert) {
            const abilities = { can: (permission) => permission !== 'fleet-ops list vehicle' };
            const universe = {
                menuService: { getMenuPanels: () => [], getMenuItems: () => [] },
                headerMenuItems: [
                    { id: 'fleet-ops', title: 'Fleet-Ops' },
                    { id: 'fleet-ops-sc-orders', title: 'Orders', _isShortcut: true, _parentId: 'fleet-ops' },
                    { id: 'fleet-ops-sc-vehicles', title: 'Vehicles', _isShortcut: true, _parentId: 'fleet-ops', permission: 'fleet-ops list vehicle' },
                    { id: 'storefront-sc-products', title: 'Products', _isShortcut: true, _parentId: 'storefront' },
                ],
            };
            assert.deepEqual(
                modulePages(universe, 'fleet-ops', abilities).map((group) => [group.title, group.items.map((item) => item.title)]),
                [[null, ['Orders']]],
                'only this module’s shortcuts the user may open'
            );
            assert.strictEqual(modulePages(universe, 'fleet-ops')[0].items.length, 2, 'without abilities every shortcut shows');
            assert.deepEqual(modulePages(universe, 'iam'), [], 'a module without shortcuts has no pages');

            universe.menuService.getMenuItems = () => [{ title: 'Registered' }];
            assert.deepEqual(modulePages(universe, 'fleet-ops'), [{ title: null, items: [{ title: 'Registered' }] }], 'registered pages replace the shortcuts');
        });
    });

    test('filterGroups', function (assert) {
        const groups = [
            { title: 'A', items: [{ title: 'Orders' }, { title: 'Drivers' }] },
            { title: 'B', items: [{ title: 'Vehicles' }] },
        ];

        assert.strictEqual(filterGroups(groups, ''), groups, 'an empty query changes nothing');
        assert.strictEqual(filterGroups(groups, undefined), groups);
        assert.deepEqual(filterGroups(groups, ' ORD '), [{ title: 'A', items: [{ title: 'Orders' }] }], 'case-insensitive, trimmed, empty groups dropped');
    });

    module('moveFocus', function (hooks) {
        hooks.beforeEach(function () {
            this.root = document.createElement('div');
            this.root.innerHTML = '<button>a</button><button>b</button><button>c</button>';
            document.getElementById('ember-testing').appendChild(this.root);
            this.buttons = this.root.querySelectorAll('button');
        });

        hooks.afterEach(function () {
            this.root.remove();
        });

        test('from nothing focused it starts at the first or the last', function (assert) {
            assert.strictEqual(moveFocus(this.buttons, 1).textContent, 'a');
            document.activeElement.blur();
            assert.strictEqual(moveFocus(this.buttons, -1).textContent, 'c');
        });

        test('it steps and wraps', function (assert) {
            this.buttons[2].focus();
            assert.strictEqual(moveFocus(this.buttons, 1).textContent, 'a');
            assert.strictEqual(moveFocus(this.buttons, -1).textContent, 'c');
            assert.strictEqual(moveFocus(this.buttons, -1).textContent, 'b');
        });

        test('Infinity jumps to the ends', function (assert) {
            assert.strictEqual(moveFocus(this.buttons, Infinity).textContent, 'c');
            assert.strictEqual(moveFocus(this.buttons, -Infinity).textContent, 'a');
        });

        test('an element that is not shown is passed over', function (assert) {
            this.buttons[1].style.display = 'none';
            this.buttons[0].focus();
            assert.strictEqual(moveFocus(this.buttons, 1).textContent, 'c');
        });

        test('nothing to focus', function (assert) {
            assert.strictEqual(moveFocus([], 1), null);
        });
    });

    test('initials', function (assert) {
        assert.strictEqual(initials('Ronald  Richardson Jr'), 'RR');
        assert.strictEqual(initials('fleetbase'), 'F');
        assert.strictEqual(initials(''), '');
        assert.strictEqual(initials(undefined), '');
    });

    module('the module a page belongs to', function () {
        const universe = {
            headerMenuItems: [
                null,
                { id: 'fleet-ops', title: 'Fleet-Ops', route: 'console.fleet-ops', icon: 'route', color: '#3b82f6' },
                { id: 'fleet-ops-reports', title: 'Reports', route: 'console.fleet-ops.reports' },
                { id: 'fleet-ops-sc', title: 'Orders', route: 'console.fleet-ops.orders', _isShortcut: true },
                { id: 'broken', title: 'Broken', route: 'console.broken' },
                { id: 'no-route', title: 'Nothing' },
            ],
        };
        const router = {
            urlFor(route) {
                if (route === 'console.broken') {
                    throw new Error('no such route');
                }
                return `/${route
                    .replace(/^console\./, '')
                    .split('.')
                    .join('/')}`;
            },
        };

        test('moduleForPage: by route, the longest module route wins; by URL when there is no route', function (assert) {
            assert.strictEqual(pageModule(universe, router, { route: 'console.fleet-ops.orders.index' }).id, 'fleet-ops', 'a shortcut never owns a page');
            assert.strictEqual(pageModule(universe, router, { route: 'console.fleet-ops.reports.index' }).id, 'fleet-ops-reports', 'the nested module');
            assert.strictEqual(pageModule(universe, router, { route: 'console.fleet-ops' }).id, 'fleet-ops');
            assert.strictEqual(pageModule(universe, router, { url: '/fleet-ops/reports/1?x=1#y' }).id, 'fleet-ops-reports');
            assert.strictEqual(pageModule(universe, router, { url: '/fleet-ops' }).id, 'fleet-ops');
            assert.strictEqual(pageModule(universe, router, { url: '/fleet-opsx' }), null, 'a prefix must end at a path segment');
            assert.strictEqual(pageModule(universe, router, { route: 'console.home' }), null);
            assert.strictEqual(pageModule(universe, router), null, 'no page');
            assert.strictEqual(pageModule(universe, {}, { url: '/fleet-ops' }), null, 'a router that cannot make URLs');
            assert.strictEqual(pageModule(null, router, { route: 'console.fleet-ops' }), null, 'no universe');
        });

        test('moduleMark: the dock icon tinted with the module colour', function (assert) {
            assert.strictEqual(moduleMark(null), null);
            assert.deepEqual(moduleMark(universe.headerMenuItems[1]), {
                title: 'Fleet-Ops',
                icon: 'route',
                iconPrefix: undefined,
                iconComponent: undefined,
                iconComponentOptions: undefined,
                color: '#3b82f6',
            });
            assert.strictEqual(moduleMark({ title: 'Plain' }).icon, 'circle-dot', 'the default icon');
        });

        test('isShown: a flag, a function read each time, and a function that throws shows', function (assert) {
            assert.true(isShown(null));
            assert.true(isShown({}));
            assert.false(isShown({ visible: false }));
            assert.true(isShown({ visible: () => true }));
            assert.false(isShown({ visible: (entry) => entry.on === true }));
            assert.true(
                isShown({
                    visible: () => {
                        throw new Error('boom');
                    },
                })
            );
        });

        test('a section is also found by a panel page that names it, and a page of an unknown module opens under the console', function (assert) {
            const universe = {
                menuService: {
                    getMenuPanels: () => [{ title: 'Tools', slug: 'tools', items: [{ title: 'Inspect', _isPanelItem: true, section: 'diagnostics' }] }],
                    getMenuItems: () => [
                        { title: 'Logs', slug: 'logs', section: 'diagnostics', component: {} },
                        { title: 'Loose', slug: 'loose', component: {} },
                    ],
                },
            };
            const groups = modulePages(universe, 'mystery');
            assert.deepEqual(
                groups.map((group) => [group.title, group.items.map((item) => item.title)]),
                [
                    ['Tools', ['Inspect', 'Logs']],
                    [null, ['Loose']],
                ]
            );
            assert.deepEqual(groups[0].items[1].routeParams, ['diagnostics', 'logs']);
            assert.strictEqual(groups[1].items[0].route, 'console.mystery.virtual', 'no header item to take a route from');
            assert.deepEqual(groups[1].items[0].routeParams, ['loose'], 'without a section, only its slug');
        });

        test('modulePages leaves out a hidden panel, and an untitled panel has no title', function (assert) {
            const menu = {
                menuService: {
                    getMenuPanels: () => [{ title: 'Hidden', visible: false, items: [{ title: 'Secret' }] }, { items: [{ title: 'Orders' }, { title: 'Off', visible: () => false }] }],
                    getMenuItems: () => [],
                },
            };
            assert.deepEqual(modulePages(menu, 'fleet-ops'), [{ title: null, items: [{ title: 'Orders' }] }]);
        });
    });
});
