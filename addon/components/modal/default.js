import Component from '@glimmer/component';
import { modalZIndex } from '../../utils/layers';

export default class ModalDefaultComponent extends Component {
    get modalZIndex() {
        return this.args.options?._zIndex ?? this.args.zIndex ?? modalZIndex();
    }
}
