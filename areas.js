/*
 * The Reviews, Projects, Courses, Events, Service and Students pages.
 *
 * Every page is a row of groups (a batch, project, course, event, role or student), each
 * holding a list of items:
 *   group: { name, notes, items: [ ... ] }
 *   item:  { name, notes, deadline_date, done_date }
 *
 * Reviews differ: the deadline belongs to the batch, along with your role in it.
 *   group: { ..., role: 'reviewer' | 'meta', deadline_date, find_reviewers_date }
 *   item (meta-reviewer only): { ..., reviewers_found_date, reviews_in_date }
 * On the Projects and Students pages, items with a done_date are kept but not shown.
 * Projects, like papers, also have students: [ names ] (see students.js).
 * Students also have a photo.
 */

const AREAS = {
    reviews: { group: 'Batch', item: 'Submission', empty: 'No reviews yet', hint: 'Add a batch for each conference or panel you are reviewing for.' },
    projects: { group: 'Project', item: 'Item', empty: 'No projects yet', hint: 'Add a project, then list what needs doing. Deadlines are optional.' },
    courses: { group: 'Course', item: 'Item', empty: 'No courses yet', hint: 'Add a course, then list what needs doing. Deadlines are optional.' },
    events: { group: 'Event', item: 'Item', empty: 'No events yet', hint: 'Add an event, then list what needs doing. Deadlines are optional.' },
    service: { group: 'Role', item: 'Item', empty: 'No service roles yet', hint: 'Add a role, then list what needs doing. Deadlines are optional.' },
    students: { group: 'Student', item: 'Task', empty: 'No students yet', hint: 'Add a student to see their papers, projects and tasks together.' }
};

// The three steps of a meta-review, and where each one's completion date is kept
const META_STEPS = [
    { label: 'Reviewers found', field: 'reviewers_found_date' },
    { label: 'Reviews in', field: 'reviews_in_date' },
    { label: 'Meta-review done', field: 'done_date' }
];

// Pages where an item disappears once it is done
const HIDE_DONE_AREAS = ['projects', 'students'];

function isMeta(group) {
    return group.role === 'meta';
}

function allHave(group, field) {
    return group.items.length > 0 && group.items.every(item => item[field]);
}

// The deadlines a review batch works towards
function getBatchDeadlines(group) {
    const main = { label: isMeta(group) ? 'Write meta-reviews' : '', field: 'deadline_date', step: 'done_date' };
    const list = isMeta(group)
        ? [{ label: 'Find reviewers', field: 'find_reviewers_date', step: 'reviewers_found_date' }, main]
        : [main];
    return list.map(d => ({ ...d, date: group[d.field], done: allHave(group, d.step) }));
}

// Earliest deadline that still has work left, or null
function getNextDeadline(areaKey, group) {
    const dates = areaKey === 'reviews'
        ? getBatchDeadlines(group).filter(d => !d.done).map(d => d.date)
        : group.items.filter(item => !item.done_date).map(item => item.deadline_date);
    if (areaKey === 'students') {
        const { papers, projects } = getAssignedWork(group.name);
        dates.push(...[...papers, ...projects].map(work => work.date));
    }
    return dates.filter(Boolean).sort()[0] || null;
}

function compareDates(a, b) {
    if (!a && !b) return 0;
    if (!a) return 1;
    if (!b) return -1;
    return a.localeCompare(b);
}

function sortAreaByDeadline(areaKey) {
    const groups = state[areaKey];
    groups.sort((a, b) =>
        compareDates(getNextDeadline(areaKey, a), getNextDeadline(areaKey, b)) || a.name.localeCompare(b.name));
    if (areaKey !== 'reviews') {
        groups.forEach(group => group.items.sort((a, b) => compareDates(a.deadline_date, b.deadline_date)));
    }
    saveAndRender();
}

function saveAndRender() {
    saveToLocalStorage();
    renderDashboard();
}

// ── Rendering ────────────────────────────────────────────────────

function renderArea(container, areaKey) {
    const area = AREAS[areaKey];
    if (state[areaKey].length === 0) {
        container.appendChild(createEmptyState(
            area.empty, area.hint, PAGES.find(p => p.key === areaKey).add, () => openGroupEditor(areaKey, null)));
        return;
    }
    state[areaKey].forEach((group, gIdx) => container.appendChild(createGroupColumn(areaKey, group, gIdx)));
}

function createGroupColumn(areaKey, group, gIdx) {
    const area = AREAS[areaKey];
    const column = createEl('section', 'board-column');
    const header = createEl('div', 'column-header');
    const top = createEl('div', 'column-header-top');

    const title = createEl('h3', '', group.name);
    title.title = group.name;
    enableInlineEdit(title, (name) => {
        if (areaKey === 'students') renameStudent(group.name, name);
        group.name = name;
        saveAndRender();
    });

    const actions = createEl('div', 'column-header-actions');
    actions.appendChild(createIconButton('add-card-btn', ICONS.add, `Add ${area.item.toLowerCase()} to ${group.name}`,
        `add-${gIdx}`, () => openItemEditor(areaKey, gIdx, null)));
    actions.appendChild(createEditButton(group, `edit-${gIdx}`, () => openGroupEditor(areaKey, gIdx)));
    if (areaKey === 'students') top.appendChild(createStudentIcon(group.name));
    top.append(title, actions);
    header.appendChild(top);

    if (areaKey === 'reviews') {
        header.appendChild(createEl('span', `role-tag ${isMeta(group) ? 'role-meta' : ''}`, isMeta(group) ? 'Meta-reviewer' : 'Reviewer'));
        getBatchDeadlines(group).forEach(d => header.appendChild(createBatchDeadline(group, d, gIdx)));
    } else if (areaKey !== 'students') {
        const next = getNextDeadline(areaKey, group);
        const text = next ? `Next: ${formatShortDate(next)}`
            : group.items.length === 0 ? 'Nothing added yet'
            : allHave(group, 'done_date') ? 'All done'
            : 'No deadlines';
        const line = createEl('div', 'column-subheader');
        line.appendChild(createEl('span', 'card-date', text));
        header.appendChild(line);
    }
    const icons = areaKey === 'projects' && createStudentIcons(group);
    if (icons) header.appendChild(icons);

    const cards = createEl('div', 'column-cards');
    const itemCards = group.items.flatMap((item, iIdx) =>
        item.done_date && HIDE_DONE_AREAS.includes(areaKey) ? [] : [createItemCard(areaKey, group, item, gIdx, iIdx)]);
    if (areaKey === 'students') renderStudentCards(cards, group, itemCards);
    else cards.append(...itemCards);
    column.append(header, cards);
    makeColumnDraggable(column, header, gIdx);
    return column;
}

function createBatchDeadline(group, deadline, gIdx) {
    const line = createEl('div', 'column-subheader batch-deadline');
    if (deadline.label) line.appendChild(createEl('span', 'batch-deadline-label', deadline.label));
    line.appendChild(createDateButton(deadline.date, 'Set a date', (val) => {
        group[deadline.field] = val;
    }, { focusKey: `${deadline.field}-${gIdx}` }));
    if (deadline.done) line.appendChild(createEl('span', 'deadline-indicator status-gray', 'All done'));
    else if (deadline.date) line.appendChild(createDeadlinePill(deadline.date));
    return line;
}

function createDeadlinePill(date) {
    const status = getPaperDeadlineStatus({ deadline_date: date });
    return createEl('span', `deadline-indicator ${status.class}`, status.text);
}

function createIconButton(className, icon, label, focusKey, onClick) {
    const btn = createEl('button', `card-action-btn ${className}`);
    btn.type = 'button';
    btn.innerHTML = icon;
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.dataset.focusKey = focusKey;
    btn.addEventListener('click', onClick);
    return btn;
}

function createEditButton(entry, focusKey, onClick) {
    const btn = createIconButton('note-btn', ICONS.edit, `Edit ${entry.name}`, focusKey, onClick);
    if (entry.notes) {
        btn.title = entry.notes;
        btn.appendChild(createEl('span', 'note-badge-dot'));
    }
    return btn;
}

const UNDO_MS = 8000;
let undoTimer = null;

function dismissUndo() {
    clearTimeout(undoTimer);
    document.querySelectorAll('.undo-notice').forEach(el => el.remove());
}

// A notice about something that just left the page, with a few seconds to bring it back
function showUndo(text, onUndo) {
    dismissUndo();
    const notice = createEl('div', 'undo-notice');
    notice.setAttribute('role', 'status');
    const btn = createEl('button', 'modal-btn secondary', 'Undo');
    btn.type = 'button';
    btn.addEventListener('click', () => {
        dismissUndo();
        onUndo();
    });
    notice.append(createEl('span', 'undo-notice-text', text), btn);
    document.body.appendChild(notice);
    undoTimer = setTimeout(dismissUndo, UNDO_MS);
}

// Completes an item that then disappears
function completeAndHide(areaKey, group, item, gIdx) {
    item.done_date = getTodayString();
    saveAndRender();
    // The tick that had the focus is gone
    document.querySelector(`[data-focus-key="add-${gIdx}"]`).focus({ preventScroll: true });

    showUndo(`Completed "${item.name}"`, () => {
        // A change from another copy of the site may have replaced the item, so fall back to its name
        const groups = state[areaKey];
        const done = groups.flatMap(g => g.items).find(i => i === item)
            || groups.filter(g => g.name === group.name).flatMap(g => g.items).find(i => i.name === item.name && i.done_date);
        if (!done) return;
        done.done_date = null;
        saveAndRender();
    });
}

// A tick that stores today's date in the given field, or clears it, unless onClick is given
function createTick(item, field, label, focusKey, onClick = () => {
    item[field] = item[field] ? null : getTodayString();
    saveAndRender();
}) {
    const btn = createIconButton('tick-btn', ICONS.check, label, focusKey, onClick);
    btn.setAttribute('aria-pressed', String(Boolean(item[field])));
    return btn;
}

function createItemCard(areaKey, group, item, gIdx, iIdx) {
    const key = `${gIdx}-${iIdx}`;
    const card = createEl('div', `kanban-card item-card${item.done_date ? ' is-done' : ''}`);
    makeCardDraggable(card, iIdx, group, 'items');
    const text = createEl('div', 'card-text');
    const title = createEl('div', 'card-title', item.name);
    enableInlineEdit(title, (name) => {
        item.name = name;
        saveAndRender();
    });
    text.appendChild(title);
    const editBtn = createEditButton(item, `edit-${key}`, () => openItemEditor(areaKey, gIdx, iIdx));

    if (areaKey === 'reviews' && isMeta(group)) {
        card.classList.add('meta-card');
        const top = createEl('div', 'meta-card-top');
        top.append(text, editBtn);
        const steps = createEl('div', 'meta-steps');
        META_STEPS.forEach((step, sIdx) => {
            const cell = createEl('div', `meta-step${item[step.field] ? ' is-done' : ''}`);
            cell.append(createTick(item, step.field, `${step.label}: ${item.name}`, `tick-${key}-${sIdx}`), createEl('span', '', step.label));
            steps.appendChild(cell);
        });
        card.append(top, steps);
        return card;
    }

    const details = createEl('div', 'card-details');
    if (areaKey === 'reviews') {
        if (item.done_date) details.appendChild(createEl('span', 'card-date', `Done ${formatShortDate(item.done_date)}`));
    } else {
        if (item.deadline_date || !item.done_date) {
            details.appendChild(createDateButton(item.deadline_date, 'No deadline', (val) => {
                item.deadline_date = val;
            }, { prefix: item.done_date ? 'Due ' : '', focusKey: `date-${key}` }));
        }
        if (item.done_date) details.appendChild(createEl('span', 'deadline-indicator status-gray', `Done ${formatShortDate(item.done_date)}`));
        else if (item.deadline_date) details.appendChild(createDeadlinePill(item.deadline_date));
    }
    if (details.children.length) text.appendChild(details);

    const actions = createEl('div', 'card-actions');
    const tick = createTick(item, 'done_date', `Done: ${item.name}`, `tick-${key}`,
        HIDE_DONE_AREAS.includes(areaKey) ? () => completeAndHide(areaKey, group, item, gIdx) : undefined);
    actions.append(tick, editBtn);
    card.append(text, actions);
    return card;
}

// ── Add / edit dialog ────────────────────────────────────────────

let entryDialog = null; // { onSave(values), onDelete }

function setupEntryModal() {
    const modal = document.getElementById('entryModal');
    document.getElementById('entryCancelBtn').addEventListener('click', () => modal.close());
    document.getElementById('entryDeleteBtn').addEventListener('click', () => {
        const { onDelete } = entryDialog;
        modal.close();
        onDelete();
    });
    document.getElementById('entryForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const values = {};
        new FormData(e.target).forEach((value, name) => { values[name] = value.trim() || null; });
        if (values.students) values.students = JSON.parse(values.students);
        if (!values.name) {
            document.getElementById('entry-name').focus();
            return;
        }
        entryDialog.onSave(values);
        modal.close();
        saveAndRender();
    });
}

// fields: [{ name, label, type: 'text' | 'date' | 'notes' | 'role' | 'status' | 'students' | 'photo', value }]
function openEntryDialog(title, fields, onSave, onDelete) {
    entryDialog = { onSave, onDelete };
    document.getElementById('entryModalTitle').textContent = title;
    document.getElementById('entryDeleteBtn').style.display = onDelete ? '' : 'none';
    const body = document.getElementById('entryFields');
    body.innerHTML = '';
    fields.forEach(field => body.appendChild(createField(field)));
    document.getElementById('entryModal').showModal();
    document.getElementById('entry-name').focus();
}

function createField(field) {
    const wrap = createEl('div', 'form-group');
    wrap.dataset.field = field.name;
    const label = createEl('label', '', field.label);
    label.htmlFor = `entry-${field.name}`;
    if (field.type === 'date') {
        wrap.append(label, createDateField(`entry-${field.name}`, field.name, field.value));
        return wrap;
    }
    if (field.type === 'photo') {
        wrap.append(label, createPhotoField(`entry-${field.name}`, field.name, field.value));
        return wrap;
    }
    if (field.type === 'students') {
        wrap.append(label, createStudentsField(`entry-${field.name}`, field.name, field.value));
        return wrap;
    }
    if (field.type === 'status') {
        const select = createPaperStatusSelect(field.value);
        select.id = `entry-${field.name}`;
        select.name = field.name;
        wrap.append(label, select);
        return wrap;
    }
    const input = document.createElement(field.type === 'notes' ? 'textarea' : field.type === 'role' ? 'select' : 'input');
    if (field.type === 'role') {
        input.append(new Option('Reviewer: I write the reviews', 'reviewer'), new Option('Meta-reviewer: I find reviewers and write the meta-review', 'meta'));
    } else if (field.type === 'notes') {
        input.rows = 3;
    } else {
        input.type = 'text';
        input.autocomplete = 'off';
    }
    input.id = `entry-${field.name}`;
    input.name = field.name;
    input.required = field.name === 'name';
    input.value = field.value || '';
    wrap.append(label, input);
    return wrap;
}

function openGroupEditor(areaKey, gIdx) {
    const area = AREAS[areaKey];
    const isNew = gIdx === null;
    const group = isNew ? { name: '', notes: null, items: [] } : state[areaKey][gIdx];
    const fields = [{ name: 'name', label: `${area.group} name`, type: 'text', value: group.name }];
    if (areaKey === 'reviews') {
        fields.push(
            { name: 'role', label: 'Your role', type: 'role', value: group.role || 'reviewer' },
            { name: 'find_reviewers_date', label: 'Deadline to find reviewers', type: 'date', value: group.find_reviewers_date },
            { name: 'deadline_date', label: 'Deadline', type: 'date', value: group.deadline_date }
        );
    }
    if (areaKey === 'students') {
        fields.push({ name: 'photo', label: 'Photo (optional)', type: 'photo', value: group.photo });
    }
    if (areaKey === 'projects') {
        fields.push({ name: 'students', label: 'Students', type: 'students', value: group.students });
    }
    fields.push({ name: 'notes', label: 'Notes', type: 'notes', value: group.notes });

    openEntryDialog(isNew ? `New ${area.group.toLowerCase()}` : `Edit ${group.name}`, fields, (values) => {
        if (areaKey === 'students' && !isNew) renameStudent(group.name, values.name);
        Object.assign(group, values);
        if (isNew) state[areaKey].push(group);
    }, isNew ? null : () => {
        showConfirmation(`Delete ${area.group.toLowerCase()}?`,
            areaKey === 'students'
                ? `Are you sure you want to delete "${group.name}" and their tasks? Their papers and projects stay. This cannot be undone.`
                : `Are you sure you want to delete "${group.name}" and everything in it? This cannot be undone.`,
            () => {
                state[areaKey] = state[areaKey].filter(g => g !== group);
                saveAndRender();
            });
    });

    if (areaKey === 'reviews') {
        // The reviewer-finding deadline only applies to meta-reviewers
        const role = document.getElementById('entry-role');
        const update = () => {
            const meta = role.value === 'meta';
            document.querySelector('[data-field="find_reviewers_date"]').style.display = meta ? '' : 'none';
            document.querySelector('[data-field="deadline_date"] label').textContent = meta ? 'Deadline for meta-reviews' : 'Deadline';
        };
        role.addEventListener('change', update);
        update();
    }
}

function openItemEditor(areaKey, gIdx, iIdx) {
    const area = AREAS[areaKey];
    const group = state[areaKey][gIdx];
    const isNew = iIdx === null;
    const item = isNew ? { name: '', notes: null, done_date: null } : group.items[iIdx];
    const fields = [{ name: 'name', label: `${area.item} name`, type: 'text', value: item.name }];
    if (areaKey !== 'reviews') {
        fields.push({ name: 'deadline_date', label: 'Deadline (optional)', type: 'date', value: item.deadline_date });
    }
    fields.push({ name: 'notes', label: 'Notes', type: 'notes', value: item.notes });

    openEntryDialog(isNew ? `New ${area.item.toLowerCase()} for ${group.name}` : `Edit ${item.name}`, fields, (values) => {
        Object.assign(item, values);
        if (isNew) group.items.push(item);
    }, isNew ? null : () => {
        showConfirmation(`Delete ${area.item.toLowerCase()}?`,
            `Are you sure you want to delete "${item.name}" from "${group.name}"?`,
            () => {
                group.items = group.items.filter(i => i !== item);
                saveAndRender();
            });
    });
}
