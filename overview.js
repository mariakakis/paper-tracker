/*
 * The home page: everything with a deadline, in columns that start with this
 * week and run up to four months ahead.
 */

const OVERVIEW_WEEKS = 5;
const OVERVIEW_MONTHS_AHEAD = 4;

const OVERVIEW_ROWS = [
    { key: 'papers', title: 'Papers' },
    { key: 'grants', title: 'Grants' },
    { key: 'reviews', title: 'Reviews' },
    { key: 'projects', title: 'Projects' },
    { key: 'courses', title: 'Courses' },
    { key: 'events', title: 'Conference Events' },
    { key: 'service', title: 'Departmental Service' },
    { key: 'students', title: 'Students', hideCount: true } // their tasks; papers and projects have rows above
];

// Columns as { unit, label, title, start, end }, where end is the day after the last one
function getOverviewColumns(today = new Date()) {
    const year = today.getFullYear();
    const month = today.getMonth();
    const monday = today.getDate() - ((today.getDay() + 6) % 7);
    const columns = [];

    for (let i = 0; i < OVERVIEW_WEEKS; i++) {
        const start = new Date(year, month, monday + i * 7);
        columns.push({
            unit: 'week',
            label: i === 0 ? 'This week' : i === 1 ? 'Next week' : 'Week of',
            title: start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
            start: toDateString(start),
            end: toDateString(new Date(year, month, monday + (i + 1) * 7))
        });
    }

    let start = new Date(year, month, monday + OVERVIEW_WEEKS * 7);
    const limit = new Date(year, month + OVERVIEW_MONTHS_AHEAD + 1, 1);
    while (start < limit) {
        const next = new Date(start.getFullYear(), start.getMonth() + 1, 1);
        columns.push({
            unit: 'month',
            label: start.getDate() === 1 ? 'Month' : 'Rest of',
            title: start.toLocaleDateString(undefined, { month: 'long' }),
            start: toDateString(start),
            end: toDateString(next)
        });
        start = next;
    }
    return columns;
}

// Blocks for one row, as { name, date, detail, done, entry, students }, where entry is
// the position of the group, and of the item in it if the block stands for one item
function getOverviewBlocks(key) {
    if (key === 'papers' || key === 'grants') {
        return state[key].map((p, i) => ({
            name: p.venue ? `${p.venue}: ${p.name}` : p.name,
            date: p.deadline_date,
            detail: key === 'papers' && getPaperStatus(p) === 'reviews' ? 'Reviews needed' : '',
            entry: [i],
            students: p.students
        })).filter(b => b.date);
    }

    if (key === 'reviews') {
        return state.reviews.flatMap((group, i) => getBatchDeadlines(group).filter(d => d.date).map(d => {
            const done = group.items.filter(item => item[d.step]).length;
            const total = group.items.length;
            const detail = total === 0 ? 'Nothing added yet'
                : d.step === 'reviewers_found_date' ? `Reviewers found for ${done} of ${total}`
                : isMeta(group) ? `${done} of ${total} meta-reviews done`
                : `${done} of ${total} done`;
            return { name: group.name, date: d.date, detail, done: d.done, entry: [i] };
        }));
    }

    return state[key].flatMap((group, i) => group.items
        .map((item, j) => ({ name: group.name, date: item.deadline_date, detail: item.name, done: Boolean(item.done_date), entry: [i, j], students: group.students }))
        .filter(b => b.date && !b.done));
}

// Reviews count what is left to write; every other row counts what you have going
function getOverviewCount(key) {
    if (key === 'reviews') {
        return state.reviews.reduce((sum, group) => sum + group.items.filter(item => !item.done_date).length, 0);
    }
    return state[key].length;
}

// True for the first month column, which has a gap before it
function startsMonths(columns, i) {
    return i > 0 && columns[i].unit === 'month' && columns[i - 1].unit === 'week';
}

function renderOverview(container) {
    const columns = getOverviewColumns();
    const table = createEl('table', 'overview-table');
    table.style.setProperty('--overview-columns', columns.length);

    const headRow = createEl('tr');
    headRow.appendChild(createEl('td'));
    columns.forEach((col, i) => {
        if (startsMonths(columns, i)) headRow.appendChild(createEl('td', 'overview-gap'));
        const th = createEl('th', i === 0 ? 'current' : '');
        th.scope = 'col';
        th.append(createEl('span', 'overview-col-label', col.label), createEl('span', 'overview-col-title', col.title));
        headRow.appendChild(th);
    });
    const thead = createEl('thead');
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = createEl('tbody');
    OVERVIEW_ROWS.forEach(row => tbody.appendChild(createOverviewRow(row, columns)));
    table.appendChild(tbody);
    container.appendChild(table);
}

function createOverviewRow(row, columns) {
    const tr = createEl('tr');
    const th = createEl('th');
    th.scope = 'row';
    const link = createEl('a', 'overview-row-title');
    link.href = `#${row.key}`;
    link.appendChild(createEl('span', '', row.title));
    if (!row.hideCount) link.appendChild(createEl('span', 'overview-count', getOverviewCount(row.key)));
    th.appendChild(link);
    tr.appendChild(th);

    const blocks = getOverviewBlocks(row.key).sort((a, b) => a.date.localeCompare(b.date));
    columns.forEach((col, i) => {
        if (startsMonths(columns, i)) tr.appendChild(createEl('td', 'overview-gap'));
        const td = createEl('td', i === 0 ? 'current' : '');
        const list = createEl('div', 'overview-cell');
        blocks
            // Anything overdue stays in the first column until it is done
            .filter(b => b.date < col.end && (b.date >= col.start || (i === 0 && !b.done)))
            .forEach(b => list.appendChild(createOverviewBlock(row.key, b)));
        td.appendChild(list);
        tr.appendChild(td);
    });
    return tr;
}

function createOverviewBlock(pageKey, block) {
    const status = getPaperDeadlineStatus({ deadline_date: block.date });
    const el = createEl('a', `overview-block ${block.done ? 'status-gray' : status.class}`);
    el.href = `#${[pageKey, ...block.entry].join('/')}`;
    el.title = block.done ? 'All done' : status.text;
    const date = formatShortDate(block.date) + (status.days < 0 && !block.done ? ` (${status.text})` : '');
    const name = createEl('strong', '', block.name);
    if (pageKey === 'students') name.prepend(createStudentIcon(block.name));
    el.append(name, createEl('span', 'overview-block-date', date));
    if (block.detail) el.appendChild(createEl('span', 'overview-block-detail', block.detail));
    const icons = createStudentIcons(block);
    if (icons) el.appendChild(icons);
    return el;
}
