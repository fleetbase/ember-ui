import Component from '@glimmer/component';
import { tracked } from '@glimmer/tracking';
import { action, computed } from '@ember/object';

/**
 * Where `position: fixed` puts (0, 0) for this element, and the scale its
 * pixels are drawn at. That is the viewport at 1:1, unless an ancestor with a
 * transform or filter (a canvas window, a sheet, a scaled container) is the
 * containing block; then viewport coordinates must be shifted and scaled.
 */
export function fixedOrigin(element) {
    if (!element?.style) {
        return { left: 0, top: 0, scale: 1 };
    }

    const { position, left, top } = element.style;
    Object.assign(element.style, { position: 'fixed', left: '0px', top: '0px' });
    const rect = element.getBoundingClientRect();
    Object.assign(element.style, { position, left, top });
    const scale = element.offsetWidth ? rect.width / element.offsetWidth : 1;
    return { left: rect.left, top: rect.top, scale: scale || 1 };
}

export default class TableCellDropdownComponent extends Component {
    @tracked tableCellNode;
    defaultButtonText = 'Actions';

    @computed('args.column.ddButtonText', 'defaultButtonText') get buttonText() {
        const { ddButtonText } = this.args.column ?? {};

        if (ddButtonText === undefined) {
            return this.defaultButtonText;
        }

        if (ddButtonText === false) {
            return null;
        }

        return ddButtonText;
    }

    get renderInPlace() {
        return this.args.column?.renderInPlace ?? true;
    }

    @action setupComponent(dropdownWrapperNode) {
        const tableCellNode = this.getOwnerTableCell(dropdownWrapperNode);

        if (tableCellNode) {
            tableCellNode.style.overflow = 'visible';
        }

        this.tableCellNode = tableCellNode;
    }

    @action onOpen() {
        if (!this.tableCellNode) {
            return;
        }

        const currentZIndex = Number.parseInt(this.tableCellNode.style.zIndex, 10) || 0;
        this.tableCellNode.style.zIndex = currentZIndex + 1;
    }

    @action onClose() {
        if (!this.tableCellNode) {
            return;
        }

        /* istanbul ignore next -- onOpen sets the cell's zIndex before onClose can run, so it
           always parses to a number here */
        const currentZIndex = Number.parseInt(this.tableCellNode.style.zIndex, 10) || 1;
        this.tableCellNode.style.zIndex = currentZIndex - 1;
    }

    @action getOwnerTableCell(dropdownWrapperNode) {
        while (dropdownWrapperNode) {
            dropdownWrapperNode = dropdownWrapperNode.parentNode;

            if (dropdownWrapperNode?.tagName?.toLowerCase() === 'td') {
                return dropdownWrapperNode;
            }
        }

        return undefined;
    }

    @action calculatePosition(trigger, content) {
        if (typeof this.args.column?.calculatePosition === 'function') {
            return this.args.column.calculatePosition(trigger, content);
        }

        const triggerRect = trigger.getBoundingClientRect();
        const contentRect = content?.getBoundingClientRect?.();
        /* istanbul ignore next -- calculatePosition is called with the dropdown's own content
           element, which is in the document and has a width by then */
        const contentWidth = contentRect?.width || 224;
        const contentHeight = contentRect?.height || 0;

        // Beside the trigger, top-aligned, kept on screen when the row is near the bottom.
        const margin = 8;
        const top = Math.max(margin, Math.min(triggerRect.top, window.innerHeight - contentHeight - margin));
        const origin = fixedOrigin(content);

        const style = {
            position: 'fixed',
            marginTop: '0px',
            left: (triggerRect.left - contentWidth - 3 - origin.left) / origin.scale,
            top: (top - origin.top) / origin.scale,
        };

        return { style };
    }
}
