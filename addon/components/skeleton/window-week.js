import Component from '@glimmer/component';

/** Which days of each lane have a shift drawn on them. */
const ROWS = [
    { name: '3.5rem', shifts: [0, 1, 3] },
    { name: '5.5rem', shifts: [2] },
    { name: '5rem', shifts: [0, 4] },
    { name: '6rem', shifts: [] },
    { name: '6.5rem', shifts: [1, 2] },
    { name: '4.5rem', shifts: [5] },
];

/**
 * `Skeleton::WindowWeek` — a week of lanes as a window draws it, edge to edge: a
 * 33px header of days, a 52px row per driver with shifts on some days, and the
 * 31px totals row, on the same 220px lane column the real grid has.
 */
export default class SkeletonWindowWeekComponent extends Component {
    days = Array.from({ length: 7 });

    rows = ROWS.map(({ name, shifts }) => ({
        name,
        days: Array.from({ length: 7 }, (_, day) => shifts.includes(day)),
    }));
}
