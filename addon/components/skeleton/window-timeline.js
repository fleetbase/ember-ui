import Component from '@glimmer/component';
import { htmlSafe } from '@ember/template';

/** Lanes with an event drawn on them, where on the day (in % of the track) and how long. */
const LANES = [
    { name: '3.5rem', event: [18, 22] },
    { name: '5.5rem', event: null },
    { name: '5rem', event: [46, 16] },
    { name: '6rem', event: null },
    { name: '6.5rem', event: [8, 14] },
    { name: '4.5rem', event: null },
];

const CARDS = ['8.5rem', '7.5rem', '8rem', '9rem', '8rem', '7rem', '8.5rem'];

/**
 * `Skeleton::WindowTimeline` — a scheduler page as a window draws it, edge to edge:
 * a 300px list of what is still to plan (its search, its count, its cards), then the
 * drivers' lanes on an hourly timeline, a few events on them.
 */
export default class SkeletonWindowTimelineComponent extends Component {
    hours = Array.from({ length: 6 });

    cards = CARDS.map((id, index) => ({ id, place: index % 2 ? '7rem' : '9.5rem' }));

    lanes = LANES.map(({ name, event }) => ({
        name,
        event: event ? htmlSafe(`left: ${event[0]}%; width: ${event[1]}%;`) : null,
    }));
}
