import Component from '@glimmer/component';
import { initials } from '../../utils/shell';

const TONES = 4;

/**
 * `<Layout::OrgTile @name @isLarge>`: an organization's initials on a colour of its own,
 * the same one everywhere it is listed. For the eye only: write the name beside it.
 */
export default class LayoutOrgTileComponent extends Component {
    get initials() {
        return initials(this.args.name);
    }

    get tone() {
        const sum = [...String(this.args.name ?? '')].reduce((total, letter) => total + letter.codePointAt(0), 0);
        return `is-tone-${(sum % TONES) + 1}`;
    }
}
