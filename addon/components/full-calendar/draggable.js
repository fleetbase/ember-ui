import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action } from '@ember/object';
import { fullCalendarLibrary } from '../../utils/lazy-libraries';

export default class DraggableFullcalendarEventComponent extends Component {
    @tracked draggable;
    /* istanbul ignore next -- @tracked initializer: the value is assigned before it is ever
       read, so this lazy initializer is never invoked. */
    @tracked eventData = {};
    /* istanbul ignore next -- @tracked initializer: the value is assigned before it is ever
       read, so this lazy initializer is never invoked. */
    @tracked disabled = false;

    constructor(owner, { eventData = {}, disabled = false }) {
        super(...arguments);
        this.eventData = eventData;
        this.disabled = disabled;
    }

    @action makeDraggable(element) {
        this.destroyDraggable();
        this.ready(element);
        if (this.disabled) {
            return;
        }

        // FullCalendar is downloaded on use. The calendar this is dragged to says so if that fails.
        fullCalendarLibrary.whenReady(this, ({ Draggable }) => {
            // Disabled, or made draggable by a later call, in the meantime.
            if (this.disabled || this.draggable) {
                return;
            }

            this.draggable = new Draggable(element);
            this.dragReady(this.draggable);
        });
    }

    @action argsChanged(element, [disabled = false]) {
        this.disabled = disabled;
        this.makeDraggable(element);
    }

    ready() {
        if (typeof this.args.onReady === 'function') {
            this.args.onReady(...arguments);
        }
    }

    dragReady() {
        if (typeof this.args.onDragReady === 'function') {
            this.args.onDragReady(...arguments);
        }
    }

    destroyDraggable() {
        if (this.draggable && typeof this.draggable.destroy === 'function') {
            this.draggable.destroy();
        }
        this.draggable = null;
    }
}
