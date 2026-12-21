import MetadataEditorComponent from './metadata-editor';
import { action } from '@ember/object';

/**
 * `MetadataTable`: a record's metadata as a table filled in where it is, a key, value and type to
 * a row. Values are read and written as `MetadataEditor` does.
 *
 * - `@value`, `@onChange(metadata)`, `@allowBoolean`
 * - `@disabled`: only shows it
 */
export default class MetadataTableComponent extends MetadataEditorComponent {
    /** What it last gave to `@onChange`, which comes back as `@value`. */
    sent = null;

    /** A row just added is empty, which is not a mistake yet. */
    get lines() {
        return this.rows.map((row) => ({ row, error: row.key || row.value !== '' ? row.error : null }));
    }

    /** A key the record already had is kept as it is, however it is written: only a typed one has rules. */
    validateAllRows() {
        super.validateAllRows();
        const known = this.args.value ?? {};
        this.rows.forEach((row) => {
            const isTwice = this.rows.some((other) => other !== row && other.key === row.key);
            if (row.error && row.key && !isTwice && Object.hasOwn(known, row.key)) {
                row.setError(null);
            }
        });
    }

    emitChange() {
        this.sent = super.emitChange();
        return this.sent;
    }

    /** Starts again when the metadata was changed by something else. */
    @action refresh() {
        if (this.args.value !== this.sent) {
            this.initializeFromValue();
        }
    }

    @action setBoolean(row, { target }) {
        row.updateValue(target.value === 'true');
        this.emitChange();
    }
}
