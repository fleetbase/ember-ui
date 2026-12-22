import Component from '@glimmer/component';
import { action } from '@ember/object';
import { inject as service } from '@ember/service';

/**
 * `Layout::Canvas::DocsWindow` — the guide a window's 📖 opens, as a window of its own beside the
 * page's window (the split's right place), over the same map. Its bar opens the guide in a browser
 * tab or closes it; the page's window takes the whole area again.
 */
export default class LayoutCanvasDocsWindowComponent extends Component {
    @service docsPanel;

    @action close() {
        this.docsPanel.close();
    }

    @action openExternal() {
        this.docsPanel.openExternal();
    }
}
