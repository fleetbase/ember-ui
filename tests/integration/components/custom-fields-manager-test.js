import { tracked } from '@glimmer/tracking';
import { module, test } from 'qunit';
import { setupRenderingTest } from 'dummy/tests/helpers';
import { render, click, settled, find, findAll } from '@ember/test-helpers';
import { hbs } from 'ember-cli-htmlbars';
import Service from '@ember/service';

const COMPANY = { id: 'cmp_1' };

function subjectFixture(model, overrides = {}) {
    return { model, type: `${model}-type`, label: model, ...overrides };
}

// A stand-in for an Ember Data record: enough of set/save/destroyRecord for the manager.
// A record's attributes are tracked, so a change re-renders what reads it.
class RecordFixture {
    @tracked meta;

    set(key, value) {
        this[key] = value;
    }

    save() {
        this.saved = (this.saved ?? 0) + 1;
        return Promise.resolve(this);
    }

    destroyRecord() {
        this.destroyed = true;
        return Promise.resolve(this);
    }
}

function recordFixture(attrs = {}) {
    return Object.assign(new RecordFixture(), attrs);
}

const RECORD = (model) => `[data-test-cf-record="${model}"]`;
const GROUP = (name) => `[data-test-cf-group="${name}"]`;
const FIELD = (label) => `[data-test-cf-field="${label}"]`;
const CELL = (label) => `[data-test-cf-preview-cell="${label}"]`;

function recordNames() {
    return findAll('[data-test-cf-record]').map((button) => button.querySelector('.fb-cf-record-name').textContent.trim());
}

function columnsOption(groupName, size) {
    return findAll(`${GROUP(groupName)} .fb-settings-section-actions [role="radio"]`).find((option) => option.textContent.trim() === String(size));
}

const MODAL = { startLoading() {}, done() {}, stopLoading() {} };

module('Integration | Component | custom-fields-manager', function (hooks) {
    setupRenderingTest(hooks);

    let store;
    let modals;
    let registry;
    let notifications;
    let loadedGroups;
    let loadShouldFail;

    hooks.beforeEach(function () {
        loadedGroups = [];
        loadShouldFail = false;

        store = { created: [] };
        modals = { shown: [], confirmed: [] };
        registry = { edited: [], loads: [], cacheLookups: [] };
        notifications = { serverErrors: [] };

        this.owner.unregister('service:store');
        this.owner.register(
            'service:store',
            class extends Service {
                createRecord(modelName, attrs) {
                    const record = recordFixture({ ...attrs, modelName });
                    store.created.push({ modelName, attrs, record });
                    return record;
                }
            }
        );

        this.owner.unregister('service:currentUser');
        this.owner.register(
            'service:currentUser',
            class extends Service {
                companyId = COMPANY.id;
                loadCompany() {
                    return Promise.resolve(COMPANY);
                }
            }
        );

        this.owner.unregister('service:notifications');
        this.owner.register(
            'service:notifications',
            class extends Service {
                serverError(error) {
                    notifications.serverErrors.push(error);
                }
            }
        );

        this.owner.unregister('service:modalsManager');
        this.owner.register(
            'service:modalsManager',
            class extends Service {
                show(name, options) {
                    modals.shown.push({ name, options });
                }
                confirm(options) {
                    modals.confirmed.push(options);
                }
            }
        );

        this.owner.unregister('service:customFieldsRegistry');
        this.owner.register(
            'service:customFieldsRegistry',
            class extends Service {
                panel = {
                    edit: (customField) => registry.edited.push(customField),
                };
                loadSubjectCustomFields = {
                    perform: (company, options) => {
                        registry.loads.push({ company, options });
                        if (loadShouldFail) {
                            return Promise.reject(new Error('load failed'));
                        }
                        return Promise.resolve({ customFieldGroups: loadedGroups });
                    },
                };
                // The real service never returns nothing: on a cache miss it builds an empty
                // manager. Whether anything was cached is decided by the groups it carries.
                forSubject(company, options) {
                    registry.cacheLookups.push({ company, options });
                    return { customFieldGroups: [] };
                }
            }
        );

        this.owner.unregister('service:abilities');
        this.owner.register(
            'service:abilities',
            class extends Service {
                cannot() {
                    return false;
                }
                can() {
                    return true;
                }
            }
        );

        this.set('subjects', [subjectFixture('order'), subjectFixture('driver')]);
    });

    const TEMPLATE = hbs`<CustomFieldsManager @subjects={{this.subjects}} @title={{this.title}} />`;

    module('rendering', function () {
        test('it lists the record types under a default title, the first one current', async function (assert) {
            await render(TEMPLATE);

            assert.dom('nav.fb-cf-records').hasAttribute('aria-label', 'Records');
            assert.dom('.fb-cf-records .fb-cf-pane-title').hasText('Records');
            assert.deepEqual(recordNames(), ['order', 'driver'], 'one button per subject');
            assert.dom(RECORD('order')).hasClass('is-active').hasAttribute('aria-current', 'true');
            assert.dom(RECORD('driver')).doesNotHaveClass('is-active').doesNotHaveAttribute('aria-current');
            assert.dom('.fb-cf-record-count').doesNotExist('no count before any fields are loaded');
            assert.dom('[data-test-cf-add-group]').exists();
            assert.dom('.fb-cf-preview-for').hasText('New order');
        });

        test('the title can be overridden', async function (assert) {
            this.set('title', 'Order metadata');

            await render(TEMPLATE);

            assert.dom('nav.fb-cf-records').hasAttribute('aria-label', 'Order metadata');
            assert.dom('.fb-cf-records .fb-cf-pane-title').hasText('Order metadata');
        });

        test('with no subjects it renders nothing to manage', async function (assert) {
            this.set('subjects', []);

            await render(TEMPLATE);

            assert.dom('[data-test-cf-record]').doesNotExist();
            assert.dom('[data-test-cf-add-group]').doesNotExist();
            assert.dom('.fb-settings-hero').doesNotExist();
            assert.dom('.fb-cf-preview-for').doesNotExist();
            assert.dom('.fb-cf-preview-body').hasText('The form shows here as you add fields.');
            assert.deepEqual(registry.loads, [], 'nothing is loaded');
        });

        test('a subject with no groups explains what to do', async function (assert) {
            await render(TEMPLATE);

            assert.dom('.fb-settings-hero').containsText('No custom field groups');
            assert.dom('.fb-settings-hero').containsText('Add your first field group to start adding custom fields for orders', 'the subject label is pluralised');
            assert.dom('.fb-cf-preview-body').hasText('The form shows here as you add fields.');
        });

        test('a subject without a label previews an unnamed form', async function (assert) {
            this.set('subjects', [{ model: 'order', type: 'order-type' }]);

            await render(TEMPLATE);

            assert.dom('.fb-cf-preview-for').hasText('New');
        });

        test('the first subject is loaded as soon as the manager renders', async function (assert) {
            await render(TEMPLATE);

            assert.strictEqual(registry.loads.length, 1, 'only the first subject is loaded');
            assert.strictEqual(registry.loads[0].company, COMPANY);
            assert.deepEqual(registry.loads[0].options.loadOptions, {
                groupedFor: 'order_custom_field_group',
                fieldFor: 'order-type',
            });
        });

        test('a multi-word model name is underscored for the group lookup', async function (assert) {
            this.set('subjects', [subjectFixture('fuelReport')]);

            await render(TEMPLATE);

            assert.strictEqual(registry.loads[0].options.loadOptions.groupedFor, 'fuel_report_custom_field_group');
        });

        test('a failed load is reported', async function (assert) {
            loadShouldFail = true;

            await render(TEMPLATE);

            assert.strictEqual(notifications.serverErrors.length, 1, 'the failure is surfaced to the user');
        });
    });

    module('with loaded groups', function (hooks) {
        hooks.beforeEach(function () {
            loadedGroups = [
                recordFixture({
                    id: 'grp_1',
                    name: 'Delivery details',
                    meta: { grid_size: 2 },
                    customFields: [
                        recordFixture({ id: 'cf_1', label: 'Gate code', type: 'input', required: true, meta: { colSpan: 2 } }),
                        recordFixture({ id: 'cf_2', label: 'Fragile', type: 'radio-button', meta: null }),
                    ],
                }),
            ];
        });

        test('each group is a section with its fields as rows, and the record counts them', async function (assert) {
            await render(TEMPLATE);

            assert.dom(GROUP('Delivery details')).hasClass('fb-settings-section');
            assert.dom(`${GROUP('Delivery details')} .fb-settings-section-title`).hasText('Delivery details');
            assert.dom(`${GROUP('Delivery details')} .fb-settings-section-count`).hasText('2');
            assert.deepEqual(
                findAll('.custom-field-custom-field-type-pill').map((node) => node.textContent.trim()),
                ['input', 'radio-button']
            );
            assert.dom(`${FIELD('Gate code')} .fb-cf-field-label`).containsText('Gate code');
            assert.dom(`${FIELD('Gate code')} .fb-cf-required`).hasText('*');
            assert.dom(`${FIELD('Fragile')} .fb-cf-required`).doesNotExist();
            assert.dom(`${FIELD('Gate code')} .fb-cf-field-icon [data-icon="font"]`).exists('the type’s icon');
            assert.dom(`${FIELD('Fragile')} .fb-cf-field-icon [data-icon="circle-dot"]`).exists();
            assert.dom(FIELD('Gate code')).doesNotHaveClass('is-pending');
            assert.dom(`${RECORD('order')} .fb-cf-record-count`).hasText('2');
            assert.dom('.fb-settings-hero').doesNotExist();
        });

        test('the width chip shows each field’s span, a full row by name', async function (assert) {
            await render(TEMPLATE);

            assert.dom(`${FIELD('Gate code')} [data-test-cf-width]`).hasText('Full row', 'two of two columns');
            assert.dom(`${FIELD('Fragile')} [data-test-cf-width]`).hasText('1 col');
        });

        test('the columns choice reflects the stored size', async function (assert) {
            await render(TEMPLATE);

            assert.dom(`${GROUP('Delivery details')} [role="radiogroup"]`).hasAttribute('aria-label', 'Columns');
            assert.dom(columnsOption('Delivery details', 2)).hasAttribute('aria-checked', 'true');
            assert.dom(columnsOption('Delivery details', 1)).hasAttribute('aria-checked', 'false');
        });

        test('a group with no stored grid size defaults to one column', async function (assert) {
            loadedGroups = [recordFixture({ id: 'grp_1', name: 'Delivery details', customFields: [] })];

            await render(TEMPLATE);

            assert.dom(columnsOption('Delivery details', 1)).hasAttribute('aria-checked', 'true');
            assert.dom(`${GROUP('Delivery details')} .fb-settings-section-count`).hasText('0');
            assert.dom(`${GROUP('Delivery details')} .fb-settings-empty`).hasText('No fields in this group yet.');
            assert.dom('.fb-cf-preview-group').doesNotExist('a group with no fields is left out of the preview');
        });

        test('choosing a column count stores it on the group and saves', async function (assert) {
            await render(TEMPLATE);
            await click(columnsOption('Delivery details', 3));

            const group = loadedGroups[0];
            assert.strictEqual(group.meta.grid_size, 3);
            assert.strictEqual(group.saved, 1, 'the change is persisted');
            assert.dom(columnsOption('Delivery details', 3)).hasAttribute('aria-checked', 'true', 'the choice and the layout follow at once');
        });

        test('a group with no meta object gets one before the size is stored', async function (assert) {
            loadedGroups = [recordFixture({ id: 'grp_1', name: 'Delivery details', customFields: [], meta: null })];

            await render(TEMPLATE);
            await click(columnsOption('Delivery details', 2));

            assert.deepEqual(loadedGroups[0].meta, { grid_size: 2 });
        });

        test('a failed column count save is reported', async function (assert) {
            loadedGroups[0].save = () => Promise.reject(new Error('save failed'));

            await render(TEMPLATE);
            await click(columnsOption('Delivery details', 1));

            assert.strictEqual(notifications.serverErrors.length, 1);
        });

        test('the width chip widens a field by a column, back to one from a full row, and saves', async function (assert) {
            loadedGroups[0].meta.grid_size = 3;
            const [gateCode, fragile] = loadedGroups[0].customFields;

            await render(TEMPLATE);
            assert.dom(`${FIELD('Gate code')} [data-test-cf-width]`).hasText('2 col');

            await click(`${FIELD('Gate code')} [data-test-cf-width]`);
            assert.deepEqual(gateCode.meta, { colSpan: 3 });
            assert.strictEqual(gateCode.saved, 1);
            assert.dom(`${FIELD('Gate code')} [data-test-cf-width]`).hasText('Full row');
            assert.dom(FIELD('Gate code')).hasClass('is-selected', 'the field is outlined');
            assert.dom(CELL('Gate code')).hasClass('is-selected');

            await click(`${FIELD('Gate code')} [data-test-cf-width]`);
            assert.deepEqual(gateCode.meta, { colSpan: 1 }, 'round to one column');

            await click(`${FIELD('Fragile')} [data-test-cf-width]`);
            assert.deepEqual(fragile.meta, { colSpan: 2 }, 'a field with no meta object gets one');
            assert.dom(FIELD('Fragile')).hasClass('is-selected');
            assert.dom(FIELD('Gate code')).doesNotHaveClass('is-selected');
        });

        test('the width chip keeps the field’s other meta', async function (assert) {
            const [gateCode] = loadedGroups[0].customFields;
            gateCode.meta = { colSpan: 1, modelName: 'driver' };

            await render(TEMPLATE);
            await click(`${FIELD('Gate code')} [data-test-cf-width]`);

            assert.deepEqual(gateCode.meta, { colSpan: 2, modelName: 'driver' });
        });

        test('a failed width save is reported', async function (assert) {
            loadedGroups[0].customFields[0].save = () => Promise.reject(new Error('save failed'));

            await render(TEMPLATE);
            await click(`${FIELD('Gate code')} [data-test-cf-width]`);

            assert.strictEqual(notifications.serverErrors.length, 1);
        });

        test('clicking a field outlines it in the list and the preview', async function (assert) {
            await render(TEMPLATE);
            assert.dom('.is-selected.fb-cf-field').doesNotExist();

            assert.dom(`${FIELD('Fragile')} [data-test-cf-select-field]`).hasAttribute('aria-pressed', 'false');

            await click(`${FIELD('Fragile')} [data-test-cf-select-field]`);

            assert.dom(FIELD('Fragile')).hasClass('is-selected');
            assert.dom(`${FIELD('Fragile')} [data-test-cf-select-field]`).hasAttribute('aria-pressed', 'true');
            assert.dom(CELL('Fragile')).hasClass('is-selected');
            assert.dom(CELL('Gate code')).doesNotHaveClass('is-selected');
        });

        test('the preview draws each group’s form: its columns, each field’s span and a stand-in control', async function (assert) {
            loadedGroups[0].meta.grid_size = 3;
            loadedGroups[0].customFields.push(
                recordFixture({ id: 'cf_3', label: 'Due', type: 'date-picker' }),
                recordFixture({ id: 'cf_4', label: 'Size', type: 'select' }),
                recordFixture({ id: 'cf_5', label: 'Photo', type: 'file-upload' }),
                recordFixture({ id: 'cf_6', label: 'Signed', type: 'signature-pad' })
            );

            await render(TEMPLATE);

            assert.dom('.fb-cf-preview-group').hasText('Delivery details');
            assert.strictEqual(find('.fb-cf-preview-grid').style.getPropertyValue('--fb-cf-columns'), '3');
            assert.strictEqual(find(CELL('Gate code')).style.getPropertyValue('--fb-cf-span'), '2');
            assert.strictEqual(find(CELL('Fragile')).style.getPropertyValue('--fb-cf-span'), '1');
            assert.dom(`${CELL('Gate code')} .fb-cf-preview-label`).hasText('Gate code *');
            assert.dom(`${CELL('Fragile')} .fb-cf-preview-label`).hasText('Fragile');
            assert
                .dom(`${CELL('Gate code')} .fb-cf-preview-control`)
                .hasClass('is-text')
                .hasText('');
            assert.dom(`${CELL('Fragile')} .fb-cf-preview-control.is-choice .fb-cf-preview-radio`).exists({ count: 2 });
            assert.dom(`${CELL('Due')} .fb-cf-preview-control.is-date`).hasText('dd/mm/yyyy');
            assert.dom(`${CELL('Size')} .fb-cf-preview-control.is-select`).hasText('Choose');
            assert.dom(`${CELL('Photo')} .fb-cf-preview-control.is-file`).hasText('Upload');
            assert.dom(`${CELL('Signed')} .fb-cf-preview-control.is-signature`).hasText('');
        });

        test('editing a custom field opens it in the registry panel', async function (assert) {
            await render(TEMPLATE);
            await click(`${FIELD('Gate code')} [data-test-cf-edit-field]`);

            assert.deepEqual(registry.edited, [loadedGroups[0].customFields[0]]);
        });

        test('creating a custom field adds it to the group, pending, and opens it', async function (assert) {
            await render(TEMPLATE);
            await click(`${GROUP('Delivery details')} [data-test-cf-add-field]`);

            const created = store.created.find((entry) => entry.modelName === 'custom-field');
            assert.ok(created, 'a custom-field record is created');
            assert.strictEqual(created.attrs.label, 'Untitled Field');
            assert.strictEqual(created.attrs.category_uuid, 'grp_1');
            assert.strictEqual(created.attrs.for, 'order-type');
            assert.strictEqual(created.attrs.subject_uuid, COMPANY.id);

            assert.strictEqual(loadedGroups[0].customFields.length, 3, 'it joins the group');
            assert.deepEqual(registry.edited, [created.record], 'and is opened for editing');
            assert.dom(FIELD('Untitled Field')).hasClass('is-pending', 'unsaved, it has no id');
            assert.dom(`${FIELD('Untitled Field')} .fb-cf-field-icon [data-icon="square"]`).exists('no type yet');
        });

        test('a group with no field list still accepts a new field', async function (assert) {
            loadedGroups = [recordFixture({ id: 'grp_1', name: 'Delivery details', customFields: undefined })];

            await render(TEMPLATE);
            assert.dom(`${GROUP('Delivery details')} .fb-settings-section-count`).hasText('0');
            await click(`${GROUP('Delivery details')} [data-test-cf-add-field]`);

            assert.strictEqual(loadedGroups[0].customFields.length, 1);
        });
    });

    module('creating a group', function () {
        test('it opens a form modal seeded with a new category record', async function (assert) {
            await render(TEMPLATE);
            await click('[data-test-cf-add-group]');

            assert.strictEqual(modals.shown.length, 1);
            const { name, options } = modals.shown[0];
            assert.strictEqual(name, 'modals/custom-field-group-form');
            assert.strictEqual(options.title, 'New custom field group');

            const created = store.created.find((entry) => entry.modelName === 'category');
            assert.strictEqual(created.attrs.owner_uuid, COMPANY.id);
            assert.strictEqual(created.attrs.owner_type, 'company');
            assert.strictEqual(created.attrs.for, 'order_custom_field_group');
            assert.strictEqual(options.customFieldGroup, created.record);
        });

        test('it creates the group for the record type chosen', async function (assert) {
            await render(TEMPLATE);
            await click(RECORD('driver'));
            await click('[data-test-cf-add-group]');

            const created = store.created.find((entry) => entry.modelName === 'category');
            assert.strictEqual(created.attrs.for, 'driver_custom_field_group');
        });

        test('confirming with a name saves the group and shows it', async function (assert) {
            await render(TEMPLATE);
            await click('[data-test-cf-add-group]');

            const { options } = modals.shown[0];
            options.customFieldGroup.name = 'Delivery details';

            const modal = {
                started: 0,
                finished: 0,
                stopped: 0,
                startLoading() {
                    this.started++;
                },
                done() {
                    this.finished++;
                },
                stopLoading() {
                    this.stopped++;
                },
            };
            await options.confirm(modal);
            await settled();

            assert.strictEqual(options.customFieldGroup.saved, 1, 'the group is saved');
            assert.strictEqual(modal.started, 1, 'the modal shows progress while saving');
            assert.strictEqual(modal.finished, 1, 'and closes on success');
            assert.dom(GROUP('Delivery details')).exists('and appears in the list');
        });

        test('confirming without a name does nothing', async function (assert) {
            await render(TEMPLATE);
            await click('[data-test-cf-add-group]');

            const { options } = modals.shown[0];
            let started = 0;
            await options.confirm({ startLoading: () => started++, done() {}, stopLoading() {} });

            assert.strictEqual(started, 0, 'the modal never even starts loading');
            assert.strictEqual(options.customFieldGroup.saved, undefined, 'nothing is saved');
        });

        test('a failed save is reported and the modal is released', async function (assert) {
            await render(TEMPLATE);
            await click('[data-test-cf-add-group]');

            const { options } = modals.shown[0];
            options.customFieldGroup.name = 'Delivery details';
            options.customFieldGroup.save = () => Promise.reject(new Error('save failed'));

            let stopped = 0;
            await options.confirm({ startLoading() {}, done() {}, stopLoading: () => stopped++ });

            assert.strictEqual(notifications.serverErrors.length, 1);
            assert.strictEqual(stopped, 1, 'the modal stops loading so the user can retry');
        });
    });

    module('deleting', function (hooks) {
        hooks.beforeEach(function () {
            loadedGroups = [recordFixture({ id: 'grp_1', name: 'Delivery details', customFields: [recordFixture({ id: 'cf_1', label: 'Gate code', type: 'input' })] })];
        });

        test('deleting a group asks for confirmation first', async function (assert) {
            await render(TEMPLATE);
            await click(`${GROUP('Delivery details')} [data-test-cf-delete-group]`);

            assert.strictEqual(modals.confirmed.length, 1);
            assert.strictEqual(modals.confirmed[0].title, 'Delete this field group?');
            assert.strictEqual(modals.confirmed[0].acceptButtonType, 'danger');
        });

        test('confirming a group deletion destroys it and reloads', async function (assert) {
            await render(TEMPLATE);
            await click(`${GROUP('Delivery details')} [data-test-cf-delete-group]`);

            const loadsBefore = registry.loads.length;
            await modals.confirmed[0].confirm(MODAL);

            assert.true(loadedGroups[0].destroyed);
            assert.true(registry.loads.length > loadsBefore, 'the subject is reloaded');
        });

        test('a failed group deletion is reported', async function (assert) {
            loadedGroups[0].destroyRecord = () => Promise.reject(new Error('nope'));

            await render(TEMPLATE);
            await click(`${GROUP('Delivery details')} [data-test-cf-delete-group]`);

            let stopped = 0;
            await modals.confirmed[0].confirm({ startLoading() {}, done() {}, stopLoading: () => stopped++ });

            assert.strictEqual(notifications.serverErrors.length, 1);
            assert.strictEqual(stopped, 1);
        });

        test('deleting a custom field asks for confirmation and then destroys it', async function (assert) {
            const customField = loadedGroups[0].customFields[0];

            await render(TEMPLATE);
            await click(`${FIELD('Gate code')} [data-test-cf-delete-field]`);

            assert.strictEqual(modals.confirmed.length, 1);
            assert.strictEqual(modals.confirmed[0].title, 'Delete this custom field?');

            await modals.confirmed[0].confirm(MODAL);

            assert.true(customField.destroyed);
        });

        test('a failed custom field deletion is reported', async function (assert) {
            loadedGroups[0].customFields[0].destroyRecord = () => Promise.reject(new Error('nope'));

            await render(TEMPLATE);
            await click(`${FIELD('Gate code')} [data-test-cf-delete-field]`);

            let stopped = 0;
            await modals.confirmed[0].confirm({ startLoading() {}, done() {}, stopLoading: () => stopped++ });

            assert.strictEqual(notifications.serverErrors.length, 1);
            assert.strictEqual(stopped, 1);
        });
    });

    test('choosing another record type shows and loads it, clearing the outlined field', async function (assert) {
        loadedGroups = [recordFixture({ id: 'grp_1', name: 'Delivery details', customFields: [recordFixture({ id: 'cf_1', label: 'Gate code', type: 'input' })] })];

        await render(TEMPLATE);
        await click(`${FIELD('Gate code')} [data-test-cf-select-field]`);
        assert.strictEqual(registry.loads.length, 1, 'only the first subject is loaded initially');

        loadedGroups = [];
        await click(RECORD('driver'));

        assert.strictEqual(registry.loads.length, 2, 'the newly selected subject is loaded');
        assert.strictEqual(registry.loads[1].options.loadOptions.groupedFor, 'driver_custom_field_group');
        assert.dom(RECORD('driver')).hasClass('is-active').hasAttribute('aria-current', 'true');
        assert.dom(RECORD('order')).doesNotHaveClass('is-active');
        assert.dom('.fb-cf-preview-for').hasText('New driver');
        assert.dom('.fb-settings-hero').containsText('drivers');

        await click(RECORD('order'));
        assert.dom(FIELD('Gate code')).doesNotHaveClass('is-selected', 'the outline was cleared');
    });

    // Only the first subject is fetched on insert; the rest are re-attached from whatever the
    // registry already holds, so navigating away and back does not refetch them.
    module('restoring the other records from the registry cache', function () {
        function cacheReturning(context, value) {
            const service = context.owner.lookup('service:customFieldsRegistry');
            const asked = [];
            service.forSubject = (company, options) => {
                asked.push({ company, options });

                return typeof value === 'function' ? value() : value;
            };

            return asked;
        }

        test('a cached subject is restored without a second fetch', async function (assert) {
            const asked = cacheReturning(this, {
                customFieldGroups: [recordFixture({ id: 'grp_cached', name: 'Cached driver details', customFields: [{ id: 'cf_9', label: 'Licence', type: 'input' }] })],
            });

            await render(TEMPLATE);

            assert.strictEqual(asked.length, 1, 'only the subjects after the first are asked about');
            assert.strictEqual(asked[0].options.loadOptions.groupedFor, 'driver_custom_field_group');
            assert.strictEqual(registry.loads.length, 1, 'the cached subject is not fetched again');
            assert.dom(`${RECORD('driver')} .fb-cf-record-count`).hasText('1', 'the cached fields are counted');

            await click(RECORD('driver'));
            assert.strictEqual(registry.loads.length, 1, 'selecting it fetches nothing');
            assert.dom(GROUP('Cached driver details')).exists('the cached groups are attached to the subject');
        });

        test('a cache entry holding no groups leaves the subject alone', async function (assert) {
            cacheReturning(this, { customFieldGroups: [] });

            await render(TEMPLATE);

            assert.strictEqual(registry.loads.length, 1, 'nothing else is fetched');
            assert.dom(`${RECORD('driver')} .fb-cf-record-count`).doesNotExist('and nothing is attached');
        });

        test('a company that will not load stops the restore before any lookup', async function (assert) {
            // Every lookup needs the company, so failing to load it once is worth reporting once
            // rather than per subject.
            this.owner.lookup('service:currentUser').loadCompany = () => Promise.reject(new Error('no company'));
            const asked = cacheReturning(this, { customFieldGroups: [] });

            await render(TEMPLATE);

            assert.deepEqual(asked, [], 'no subject is asked about');
            assert.deepEqual(recordNames(), ['order', 'driver'], 'and the manager still renders');
        });

        test('a cache lookup that throws does not stop the manager rendering', async function (assert) {
            cacheReturning(this, () => {
                throw new Error('cache is corrupt');
            });

            await render(TEMPLATE);

            assert.deepEqual(recordNames(), ['order', 'driver'], 'the failure is swallowed per subject');
        });
    });

    // The guard used to read `subject.groups.length`, which cannot tell "never fetched" apart
    // from "fetched, and this subject has no field groups" — so an empty subject was refetched on
    // every single selection.
    module('a subject with no field groups', function () {
        test('it is fetched once, however often it is chosen', async function (assert) {
            loadedGroups = [];

            await render(TEMPLATE);
            assert.strictEqual(registry.loads.length, 1, 'the first subject is loaded on insert');

            await click(RECORD('driver'));
            assert.strictEqual(registry.loads.length, 2, 'the second subject is fetched the first time');

            await click(RECORD('order'));
            await click(RECORD('driver'));
            await click(RECORD('order'));
            await click(RECORD('driver'));

            assert.strictEqual(registry.loads.length, 2, 'and never again, despite having no groups to show for it');
        });

        test('a failed fetch is retried the next time it is chosen', async function (assert) {
            await render(TEMPLATE);

            loadShouldFail = true;
            await click(RECORD('driver'));
            assert.strictEqual(registry.loads.length, 2, 'the fetch was attempted');
            assert.strictEqual(notifications.serverErrors.length, 1, 'and reported');

            loadShouldFail = false;
            await click(RECORD('order'));
            await click(RECORD('driver'));

            assert.strictEqual(registry.loads.length, 3, 'a subject that failed to load is not treated as loaded');
        });
    });

    test('it renders without a subjects argument at all', async function (assert) {
        await render(hbs`<CustomFieldsManager />`);

        assert.dom('nav.fb-cf-records .fb-cf-pane-title').hasText('Records');
        assert.dom('[data-test-cf-record]').doesNotExist();
        assert.deepEqual(registry.loads, []);
    });

    // Argument shapes and group shapes the happy-path fixtures never produce.
    module('unusual inputs', function () {
        test('an explicitly null @subjects is treated as none', async function (assert) {
            // The destructured default only covers `undefined`; an explicit null reaches the `?? []`.
            this.set('subjects', null);

            await render(hbs`<CustomFieldsManager @subjects={{this.subjects}} />`);

            assert.dom('nav.fb-cf-records').exists('it renders rather than throwing');
            assert.deepEqual(registry.loads, [], 'and loads nothing');
        });

        test('a group can be created before the subject has finished loading', async function (assert) {
            // Until the load resolves the subject has no `groups` key at all, so the spread falls
            // back to an empty list rather than spreading undefined.
            let releaseLoad;
            const registryService = this.owner.lookup('service:customFieldsRegistry');
            registryService.loadSubjectCustomFields = {
                perform: () =>
                    new Promise((resolve) => {
                        releaseLoad = () => resolve({ customFieldGroups: [] });
                    }),
            };

            await render(TEMPLATE);
            await click('[data-test-cf-add-group]');

            assert.strictEqual(store.created.length, 1, 'the group record is created');

            // The group is only attached to the subject once the modal is confirmed and saved.
            const { customFieldGroup, confirm } = modals.shown.at(-1).options;
            customFieldGroup.name = 'Logistics';
            await confirm(MODAL);
            await settled();

            assert.dom(GROUP('Logistics')).exists('the new group is attached despite no groups having loaded');

            releaseLoad();
            await settled();
        });

        test('a group that is a plain object is updated by assignment, not set()', async function (assert) {
            // Restored groups need not be Ember Data records; `#addCustomFieldToGroup` falls back to
            // a plain assignment when the group has no `set`.
            loadedGroups = [{ id: 'grp_plain', name: 'Plain group', customFields: [] }];

            await render(TEMPLATE);
            await click(`${GROUP('Plain group')} [data-test-cf-add-field]`);

            const group = loadedGroups[0];
            assert.strictEqual(group.customFields.length, 1, 'the field was appended by assignment');
        });
    });
});
