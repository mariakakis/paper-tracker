const ICONS = {
    edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>',
    archive: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8v13H3V8"></path><path d="M1 3h22v5H1z"></path><line x1="10" y1="12" x2="14" y2="12"></line></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    add: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>'
};

const PAGES = [
    { key: 'overview', title: 'Overview' },
    { key: 'papers', title: 'Papers', add: 'Add paper' },
    { key: 'grants', title: 'Grants', add: 'Add grant' },
    { key: 'reviews', title: 'Reviews', add: 'Add batch' },
    { key: 'projects', title: 'Projects', add: 'Add project' },
    { key: 'courses', title: 'Courses', add: 'Add course' },
    { key: 'events', title: 'Events', add: 'Add event' },
    { key: 'service', title: 'Service', add: 'Add role' },
    { key: 'students', title: 'Students', add: 'Add student' }
];

let renderedPage = null;
let renderedDay = null;

function renderDashboard() {
    const container = document.getElementById('boardContainer');
    if (!container) return;
    renderHeader();

    // Rebuilding the page should not lose the reader's place
    const samePage = renderedPage === state.page;
    const scrollLeft = samePage ? container.scrollLeft : 0;
    const active = document.activeElement;
    const focusKey = samePage && active && container.contains(active) ? active.dataset.focusKey : null;
    renderedPage = state.page;
    renderedDay = getTodayString();

    container.innerHTML = '';
    container.className = state.page === 'overview' ? 'overview-layout' : 'board-grid paper-columns-layout';
    if (state.page === 'papers' || state.page === 'grants') container.classList.add('compact-board');
    updateArchiveBadge();
    if (!state.currentUser) return;

    if (!state.loaded) {
        const loading = document.createElement('p');
        loading.className = 'loading-text';
        loading.textContent = 'Loading…';
        container.appendChild(loading);
        return;
    }

    if (state.page === 'overview') renderOverview(container);
    else if (AREAS[state.page]) renderArea(container, state.page);
    else renderPaperBoard(container);

    container.scrollLeft = scrollLeft;
    if (focusKey) {
        const el = [...container.querySelectorAll('[data-focus-key]')].find(e => e.dataset.focusKey === focusKey);
        if (el) el.focus({ preventScroll: true });
    }
    if (state.linkedEntry) showLinkedEntry(container);
}

// Scroll to the paper, batch or item that an overview block stands for and flash it
function showLinkedEntry(container) {
    const [groupIndex, itemIndex] = state.linkedEntry;
    state.linkedEntry = null;
    history.replaceState(null, '', `#${state.page}`); // positions change, so don't keep them

    const column = container.querySelectorAll('.board-column')[groupIndex];
    const card = column && column.querySelector(`.kanban-card[data-index="${itemIndex}"]`);
    const el = card || column;
    if (!el) return;
    if (card) card.scrollIntoView({ block: 'center', inline: 'center' });
    else column.querySelector('.column-header').scrollIntoView({ block: 'nearest', inline: 'center' });
    el.classList.add('is-linked');
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
}

function renderHeader() {
    const page = PAGES.find(p => p.key === state.page);
    const signedIn = Boolean(state.currentUser);
    document.getElementById('pageTitle').textContent = page.title;
    document.title = signedIn && state.page !== 'overview' ? `ChalkBoard · ${page.title}` : 'ChalkBoard';
    document.getElementById('todayLabel').textContent =
        new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

    const nav = document.getElementById('pageNav');
    if (!nav.children.length) {
        PAGES.forEach(p => {
            const link = document.createElement('a');
            link.href = `#${p.key}`;
            link.textContent = p.title;
            nav.appendChild(link);
        });
    }
    [...nav.children].forEach(link => {
        if (link.hash === `#${state.page}`) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });

    document.getElementById('pageToolbar').style.display = state.page === 'overview' ? 'none' : '';
    document.getElementById('addLabel').textContent = page.add || '';
    document.getElementById('archiveBtn').style.display = AREAS[state.page] ? 'none' : '';
    document.getElementById('archiveLabel').textContent = state.page === 'papers' ? 'Submitted & archived' : 'Archive';
}

function createEmptyState(heading, text, buttonLabel, onAdd) {
    const wrap = document.createElement('div');
    wrap.className = 'empty-board-state';
    const content = document.createElement('div');
    content.className = 'empty-state-content';
    const title = document.createElement('h3');
    title.textContent = heading;
    const body = document.createElement('p');
    // One sentence per line
    text.split(/(?<=\.) /).forEach(sentence => body.appendChild(createEl('span', '', sentence)));
    const btn = document.createElement('button');
    btn.className = 'action-btn secondary';
    btn.textContent = buttonLabel;
    btn.addEventListener('click', onAdd);
    content.append(title, body, btn);
    wrap.appendChild(content);
    return wrap;
}

function renderPaperBoard(container) {
    if (getItems().length === 0) {
        const isGrants = state.mode === 'grants';
        container.appendChild(createEmptyState(
            `No ${isGrants ? 'grants' : 'papers'} yet`,
            'Start tracking your writing progress and deadlines.',
            isGrants ? 'Add grant' : 'Add paper',
            addNewPaper
        ));
    } else {
        renderPaperColumns(container);
    }
}

function renderPaperColumns(container) {
    getItems().forEach((paper, pIdx) => {
        const column = createColumnElement(paper, pIdx);
        container.appendChild(column);
    });
}

function createColumnElement(paper, pIdx) {
    const column = document.createElement('div');
    column.className = 'board-column';

    const header = createColumnWithSubheader(paper, pIdx);
    makeColumnDraggable(column, header, pIdx);
    column.appendChild(header);

    const cardsContainer = createCardsContainer(paper, pIdx);
    column.appendChild(cardsContainer);



    return column;
}

function createColumnWithSubheader(paper, pIdx) {
    const header = document.createElement('div');
    header.className = 'column-header';

    const headerTop = document.createElement('div');
    headerTop.className = 'column-header-top';

    const title = document.createElement('h3');
    title.textContent = paper.name;
    title.title = paper.name;
    enableInlineEdit(title, (newName) => {
        getItems()[pIdx].name = newName;
        saveToLocalStorage();
        renderDashboard();
    });

    const headerActions = document.createElement('div');
    headerActions.className = 'column-header-actions';

    const addBtn = document.createElement('button');
    addBtn.className = 'card-action-btn add-card-btn';
    addBtn.innerHTML = ICONS.add;
    addBtn.title = 'Add Section';
    addBtn.addEventListener('click', () => createNewSection(pIdx));
    headerActions.appendChild(addBtn);

    const noteBtn = createPaperNoteButton(pIdx);
    headerActions.appendChild(noteBtn);

    const archiveBtn = createArchivePaperButton(pIdx);
    headerActions.appendChild(archiveBtn);

    headerTop.appendChild(title);
    headerTop.appendChild(headerActions);
    header.appendChild(headerTop);
    const meta = createEl('div', 'column-meta');
    if (state.mode === 'papers') {
        const select = createPaperStatusSelect(getPaperStatus(paper), paper.name);
        select.dataset.focusKey = `status-${pIdx}`;
        select.addEventListener('change', () => changePaperStatus(paper, select.value));
        meta.appendChild(select);
    }
    if (paper.venue) {
        const venue = createEl('div', 'column-venue', paper.venue);
        venue.title = paper.venue;
        meta.appendChild(venue);
    }
    if (meta.children.length) header.appendChild(meta);

    const subheader = createColumnSubheader(paper);
    header.appendChild(subheader);
    const icons = state.mode === 'papers' && createStudentIcons(paper);
    if (icons) header.appendChild(icons);

    return header;
}

// name is the paper's, for a list that has no label next to it
function createPaperStatusSelect(value, name) {
    const select = createEl('select');
    select.append(...PAPER_STATUSES.map(s => new Option(s.label, s.key)));
    select.value = value;
    if (name) {
        select.className = `status-select${value === 'reviews' ? ' needs-reviews' : ''}`;
        select.setAttribute('aria-label', `Status of ${name}`);
    }
    return select;
}

// For a paper on the page. If its new status hides it, offers to bring it back.
function changePaperStatus(paper, status) {
    const was = getPaperStatus(paper);
    const index = state.papers.indexOf(paper);
    setPaperStatus(paper, status);
    saveAndRender();
    if (state.papers.includes(paper)) return;

    document.getElementById('archiveBtn').focus({ preventScroll: true }); // where the paper went
    const { label } = PAPER_STATUSES.find(s => s.key === status);
    showUndo(`Moved "${paper.name}" to ${label}`, () => {
        // A change from another copy of the site may have replaced the paper, so fall back to its name
        const hidden = state.archivedPapers.find(p => p === paper)
            || state.archivedPapers.find(p => p.name === paper.name && getPaperStatus(p) === status);
        if (!hidden) return;
        setPaperStatus(hidden, was, index);
        saveAndRender();
    });
}

function createPaperNoteButton(pIdx) {
    const paper = getItems()[pIdx];
    const btn = document.createElement('button');
    btn.className = 'card-action-btn note-btn';
    btn.title = paper.notes || `Edit ${paper.name}`;
    btn.setAttribute('aria-label', `Edit ${paper.name}`);
    btn.innerHTML = ICONS.edit;
    if (paper.notes) {
        const badge = document.createElement('span');
        badge.className = 'note-badge-dot';
        btn.appendChild(badge);
    }
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openPaperEditor(pIdx);
    });
    return btn;
}

function createArchivePaperButton(pIdx) {
    const btn = document.createElement('button');
    btn.className = 'card-action-btn';
    btn.title = state.mode === 'grants' ? 'Archive grant' : 'Archive paper';
    btn.innerHTML = ICONS.archive;
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        archivePaper(pIdx);
    });
    return btn;
}

function createColumnSubheader(paper) {
    const subheader = document.createElement('div');
    subheader.className = 'column-subheader';

    const deadInfo = getPaperDeadlineStatus(paper);

    const deadlineEl = document.createElement('span');
    deadlineEl.className = `deadline-indicator ${deadInfo.class}`;
    deadlineEl.innerHTML = deadInfo.text;

    const dateLike = createDateButton(paper.deadline_date, 'Set a date', (val) => {
        paper.deadline_date = val;
    }, { focusKey: `date-${getItems().indexOf(paper)}` });

    let unstartedCount = 0, overdueCount = 0, needsReviewCount = 0, upToDateCount = 0;
    paper.sections.forEach(sec => {
        const urg = getSectionUrgency(sec);
        if (urg === 'unstarted') unstartedCount++;
        else if (urg === 'overdue') overdueCount++;
        else if (urg === 'needsreview') needsReviewCount++;
        else if (urg === 'uptodate') upToDateCount++;
    });

    const statusEl = document.createElement('span');
    statusEl.className = 'column-status-summary';
    const parts = [];
    if (unstartedCount) parts.push(`<span><span class="status-dot-gray"></span>${unstartedCount}</span>`);
    if (overdueCount) parts.push(`<span><span class="status-dot-red"></span>${overdueCount}</span>`);
    if (needsReviewCount) parts.push(`<span><span class="status-dot-yellow"></span>${needsReviewCount}</span>`);
    if (upToDateCount) parts.push(`<span><span class="status-dot-green"></span>${upToDateCount}</span>`);
    statusEl.innerHTML = parts.join('') || '';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'column-subheader-left';
    leftGroup.appendChild(dateLike);
    leftGroup.appendChild(deadlineEl);
    subheader.appendChild(leftGroup);
    subheader.appendChild(statusEl);

    return subheader;
}

function createCardsContainer(paper, pIdx) {
    const cardsContainer = document.createElement('div');
    cardsContainer.className = 'column-cards';

    paper.sections.forEach((section, sIdx) => {
        const cardEl = createCardElement(section, pIdx, sIdx);
        cardsContainer.appendChild(cardEl);
    });

    return cardsContainer;
}

function createCardElement(section, pIdx, sIdx) {
    const card = document.createElement('div');
    card.className = 'kanban-card';
    makeCardDraggable(card, sIdx, getItems()[pIdx], 'sections');

    const urgency = getSectionUrgency(section);
    const isDeadline = section.name.toLowerCase().includes('deadline');
    const elapsed = calculateDaysElapsed(section.date_last_reviewed, isDeadline);

    const text = document.createElement('div');
    text.className = 'card-text';

    const title = document.createElement('div');
    title.className = 'card-title';
    title.textContent = section.name;
    title.title = section.name;
    enableInlineEdit(title, (newName) => {
        getItems()[pIdx].sections[sIdx].name = newName;
        saveToLocalStorage();
        renderDashboard();
    }, SECTION_SUGGESTIONS);
    text.appendChild(title);

    const details = document.createElement('div');
    details.className = 'card-details';
    details.appendChild(createCardDateArea(section, pIdx, sIdx));

    const badgeInfo = getCardBadgeInfo(section, urgency, isDeadline, elapsed);
    if (badgeInfo.text) {
        const badge = document.createElement('span');
        badge.className = `card-badge ${badgeInfo.className}`;
        badge.textContent = badgeInfo.text;
        details.appendChild(badge);
    }

    text.appendChild(details);
    card.appendChild(text);
    card.appendChild(createCardActions(pIdx, sIdx));

    return card;
}

function getCardBadgeInfo(section, urgency, isDeadline, elapsed) {
    if (isDeadline) {
        let cls = urgency === 'overdue' ? 'status-red' : 'status-green';
        if (!section.date_last_reviewed) {
            return { text: 'No Deadline', className: 'status-gray' };
        } else if (elapsed >= 0) {
            return { text: `${elapsed}d left`, className: cls };
        } else {
            return { text: `${Math.abs(elapsed)}d overdue`, className: 'status-red' };
        }
    } else {
        if (urgency === 'unstarted') {
            return { text: '', className: '' };
        } else {
            const cls = urgency === 'uptodate' ? 'status-green' : (urgency === 'needsreview' ? 'status-yellow' : 'status-red');
            return { text: `${elapsed}d`, className: cls };
        }
    }
}

function createCardDateArea(section, pIdx, sIdx) {
    const isDeadline = section.name.toLowerCase().includes('deadline');
    return createDateButton(section.date_last_reviewed, isDeadline ? 'Set a date' : 'Never reviewed', (val) => {
        section.date_last_reviewed = val;
    }, {
        title: isDeadline ? 'Change deadline' : 'Last reviewed (click to change)',
        focusKey: `date-${pIdx}-${sIdx}`
    });
}

function createCardActions(pIdx, sIdx) {
    const group = document.createElement('div');
    group.className = 'card-actions';

    const reviewBtn = document.createElement('button');
    reviewBtn.className = 'card-action-btn review-btn';
    reviewBtn.title = 'Mark as reviewed today';
    reviewBtn.innerHTML = ICONS.check;
    reviewBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        quickReviewToday(pIdx, sIdx, reviewBtn);
    });

    const noteBtn = document.createElement('button');
    noteBtn.className = 'card-action-btn note-btn';
    const section = getItems()[pIdx].sections[sIdx];
    noteBtn.title = section.notes || 'Add a note';
    noteBtn.innerHTML = ICONS.edit;
    if (section.notes) {
        const badge = document.createElement('span');
        badge.className = 'note-badge-dot';
        noteBtn.appendChild(badge);
    }
    noteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openNoteEditor(pIdx, sIdx);
    });

    group.appendChild(reviewBtn);
    group.appendChild(noteBtn);
    return group;
}

function enableInlineEdit(el, onSave, suggestions) {
    el.style.cursor = 'pointer';
    el.addEventListener('dblclick', () => {
        const currentText = el.textContent;
        const input = document.createElement('input');
        input.type = 'text';
        input.autocomplete = 'off';
        input.value = currentText;
        input.className = 'inline-edit-input';
        input.style.width = Math.max(currentText.length * 0.8 + 2, 4) + 'rem';

        el.replaceWith(input);
        input.focus();
        input.select();

        let hintCleanup = null;
        if (suggestions) {
            const wrapper = enableGhostAutocomplete(input, suggestions);
            input.focus();
            input.select();
            hintCleanup = wrapper;
        }

        const finish = () => {
            const newVal = input.value.trim() || currentText;
            onSave(newVal);
            if (hintCleanup) {
                input.parentNode.replaceWith(el);
            } else {
                input.replaceWith(el);
            }
        };

        input.addEventListener('blur', finish);
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                input.blur();
            } else if (e.key === 'Escape') {
                input.value = currentText;
                input.blur();
            }
        });
    });
}

function createNoteEditorOverlay(titleText, initialNotes, placeholder, onSave, onDelete) {
    const existing = document.querySelector('.note-editor-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.className = 'note-editor-overlay';

    const popup = document.createElement('div');
    popup.className = 'note-editor-popup';

    const title = document.createElement('div');
    title.className = 'note-editor-title';
    title.textContent = titleText;
    popup.appendChild(title);

    const textarea = document.createElement('textarea');
    textarea.value = initialNotes || '';
    textarea.placeholder = placeholder;
    textarea.rows = 4;

    const btnRow = document.createElement('div');
    btnRow.className = 'note-editor-actions';

    const deleteBtn = document.createElement('button');
    deleteBtn.textContent = 'Delete';
    deleteBtn.className = 'modal-btn danger-outline';
    deleteBtn.addEventListener('click', () => {
        overlay.remove();
        if (onDelete) onDelete();
    });

    const saveBtn = document.createElement('button');
    saveBtn.textContent = 'Save';
    saveBtn.className = 'modal-btn primary';
    saveBtn.addEventListener('click', () => {
        onSave(textarea.value.trim() || null);
        overlay.remove();
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = 'Cancel';
    cancelBtn.className = 'modal-btn secondary';
    cancelBtn.addEventListener('click', () => overlay.remove());

    const leftGroup = document.createElement('div');
    leftGroup.className = 'note-editor-left-btn';
    leftGroup.appendChild(deleteBtn);

    const rightGroup = document.createElement('div');
    rightGroup.className = 'note-editor-right-btns';
    rightGroup.appendChild(saveBtn);
    rightGroup.appendChild(cancelBtn);

    btnRow.appendChild(leftGroup);
    btnRow.appendChild(rightGroup);
    popup.appendChild(textarea);
    popup.appendChild(btnRow);
    overlay.appendChild(popup);
    document.body.appendChild(overlay);

    textarea.focus();

    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.remove();
    });
    overlay.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') overlay.remove();
    });
}

function openNoteEditor(pIdx, sIdx) {
    const section = getItems()[pIdx].sections[sIdx];
    const titleText = `Notes: ${getItems()[pIdx].name} > ${section.name}`;
    createNoteEditorOverlay(
        titleText,
        section.notes,
        'Add a note...',
        (val) => {
            section.notes = val;
            saveToLocalStorage();
            renderDashboard();
        },
        () => {
            triggerDeleteConfirmation(pIdx, sIdx);
            renderDashboard();
        }
    );
}

function openCardEditor(pIdx, sIdx) {
    editingCard.paperIndex = pIdx;
    editingCard.sectionIndex = sIdx;

    const paper = getItems()[pIdx];
    const isNew = editingCard.isNew;
    const section = isNew ? null : paper.sections[sIdx];

    document.getElementById('modalTitle').textContent = isNew
        ? `New Section for ${paper.name}`
        : `Edit Section: ${section.name}`;

    document.getElementById('deleteCardBtn').style.display = isNew ? 'none' : '';
    document.getElementById('closeModalBtn').style.display = isNew ? 'none' : '';
    document.getElementById('editSectionName').value = isNew ? '' : section.name;

    document.getElementById('cardModal').showModal();
}

function saveCardEdits() {
    const pIdx = editingCard.paperIndex;
    if (pIdx === null) return;
    const name = document.getElementById('editSectionName').value.trim();

    if (editingCard.isNew) {
        const sIdx = getItems()[pIdx].sections.length;
        editingCard.sectionIndex = sIdx;
        getItems()[pIdx].sections.push({
            name,
            date_last_reviewed: null,
            notes: ""
        });
    } else {
        const sIdx = editingCard.sectionIndex;
        if (sIdx === null) return;
        getItems()[pIdx].sections[sIdx].name = name;
    }

    editingCard.isNew = false;
    saveToLocalStorage();
    renderDashboard();
    document.getElementById('cardModal').close();
}

// Add a paper or grant (pIdx is null) or edit one
function openPaperEditor(pIdx) {
    const kind = state.mode === 'grants' ? 'Grant' : 'Paper';
    const isNew = pIdx === null;
    const paper = isNew ? { name: '', sections: [] } : getItems()[pIdx];
    const fields = [
        { name: 'name', label: `${kind} name`, type: 'text', value: paper.name },
        { name: 'venue', label: `${kind === 'Grant' ? 'Program' : 'Venue'} (optional)`, type: 'text', value: paper.venue },
        { name: 'deadline_date', label: 'Submission deadline', type: 'date', value: paper.deadline_date }
    ];
    if (kind === 'Paper') {
        fields.splice(1, 0, { name: 'status', label: 'Status', type: 'status', value: getPaperStatus(paper) });
        fields.push({ name: 'students', label: 'Students', type: 'students', value: paper.students });
    }
    fields.push({ name: 'notes', label: 'Notes', type: 'notes', value: paper.notes });

    openEntryDialog(isNew ? `New ${kind.toLowerCase()}` : `Edit ${paper.name}`, fields, ({ status, ...values }) => {
        Object.assign(paper, values);
        if (kind === 'Grant') {
            if (isNew) state.grants.push(paper);
        } else if (isNew) setPaperStatus(paper, status);
        else if (status !== getPaperStatus(paper)) changePaperStatus(paper, status);
    }, isNew ? null : () => triggerDeletePaperConfirmation(pIdx));
}

function addNewPaper() {
    openPaperEditor(null);
}

function quickReviewToday(pIdx, sIdx, btnEl) {
    const section = getItems()[pIdx].sections[sIdx];
    section.date_last_reviewed = getTodayString();
    saveToLocalStorage();

    btnEl.classList.add('review-success');
    setTimeout(() => {
        renderDashboard();
    }, 400);
}

function createNewSection(pIdx) {
    editingCard.isNew = true;
    openCardEditor(pIdx, null);
}

function triggerDeleteConfirmation(pIdx, sIdx) {
    if (pIdx === null || sIdx === null) return;
    const sectionName = getItems()[pIdx].sections[sIdx].name;
    const paperName = getItems()[pIdx].name;

    document.getElementById('cardModal').close();

    showConfirmation(
        "Delete Section?",
        `Are you sure you want to delete "${sectionName}" from "${paperName}"?`,
        () => {
            getItems()[pIdx].sections.splice(sIdx, 1);
            saveToLocalStorage();
            renderDashboard();
        }
    );
}

function triggerDeletePaperConfirmation(pIdx) {
    if (pIdx === null) return;
    const paperName = getItems()[pIdx].name;

    showConfirmation(
        state.mode === 'grants' ? 'Delete Grant?' : 'Delete Paper?',
        `Are you sure you want to delete "${paperName}" and all its sections? This cannot be undone.`,
        () => {
            getItems().splice(pIdx, 1);
            saveToLocalStorage();
            renderDashboard();
        }
    );
}

function archivePaper(pIdx) {
    if (pIdx === null || pIdx === undefined) return;
    const paper = getItems()[pIdx];
    if (!paper) return;
    showConfirmation(
        'Archive Paper?',
        `Move "${paper.name}" to the archive?`,
        () => {
            if (state.mode === 'papers') {
                setPaperStatus(paper, 'archived');
            } else {
                getArchivedItems().push(JSON.parse(JSON.stringify(getItems()[pIdx])));
                getItems().splice(pIdx, 1);
            }
            saveToLocalStorage();
            renderDashboard();
        }
    );
}

function updateArchiveBadge() {
    const archiveBadge = document.getElementById('archiveCount');
    if (archiveBadge) {
        const count = state.currentUser ? (getArchivedItems() || []).length : 0;
        archiveBadge.textContent = count > 0 ? count : '';
    }
}

function showArchiveModal() {
    const existing = document.getElementById('archiveModal');
    if (existing) {
        existing.showModal();
        return;
    }

    const dialog = document.createElement('dialog');
    dialog.id = 'archiveModal';
    dialog.className = 'glass-modal';

    const content = document.createElement('div');
    content.className = 'modal-content';

    const header = document.createElement('div');
    header.className = 'modal-header';
    const titleArea = document.createElement('div');
    titleArea.className = 'modal-title-area';
    const title = document.createElement('h2');
    title.textContent = state.mode === 'grants' ? 'Archived Grants' : 'Submitted and Archived Papers';
    titleArea.appendChild(title);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'close-modal-btn';
    closeBtn.innerHTML = '&times;';
    closeBtn.addEventListener('click', () => dialog.close());

    header.appendChild(titleArea);
    header.appendChild(closeBtn);
    content.appendChild(header);

    const body = document.createElement('div');
    body.style.padding = '1rem';

    // Hidden papers are listed by status, which can be changed here to bring one back
    const renderRows = () => {
        body.replaceChildren();
        const isGrants = state.mode === 'grants';
        if (getArchivedItems().length === 0) {
            const empty = createEl('p', '', isGrants ? 'No archived grants.' : 'No submitted or archived papers.');
            empty.style.color = 'var(--text-muted)';
            empty.style.textAlign = 'center';
            body.appendChild(empty);
            return;
        }
        const sorted = [...getArchivedItems()].sort((a, b) =>
            compareDates(a.deadline_date, b.deadline_date) || a.name.localeCompare(b.name));
        if (isGrants) {
            sorted.forEach(grant => body.appendChild(createArchiveRow(grant, createRestoreButton(grant, dialog))));
            return;
        }
        PAPER_STATUSES.filter(s => s.hidden).forEach(({ key, label }) => {
            const papers = sorted.filter(p => getPaperStatus(p) === key);
            if (!papers.length) return;
            body.appendChild(createEl('h3', 'archive-section-title', label));
            papers.forEach(paper => {
                const select = createPaperStatusSelect(key, paper.name);
                select.addEventListener('change', () => {
                    setPaperStatus(paper, select.value);
                    saveAndRender();
                    if (!state.archivedPapers.includes(paper)) {
                        dialog.close();
                        return;
                    }
                    renderRows();
                    [...body.querySelectorAll('select')].find(el => el.paper === paper).focus();
                });
                select.paper = paper;
                body.appendChild(createArchiveRow(paper, select));
            });
        });
    };
    renderRows();

    content.appendChild(body);
    dialog.appendChild(content);

    dialog.addEventListener('close', () => {
        document.body.removeChild(dialog);
    });

    document.body.appendChild(dialog);
    dialog.showModal();
}

function createArchiveRow(entry, control) {
    const row = createEl('div', 'archive-row');
    const name = createEl('span', 'archive-row-name', entry.name);
    name.title = entry.name;
    row.append(
        name,
        createEl('span', 'archive-row-deadline', entry.deadline_date ? formatDisplayDate(entry.deadline_date) : 'No deadline'),
        control
    );
    return row;
}

function createRestoreButton(grant, dialog) {
    const btn = createEl('button', 'modal-btn primary', 'Restore');
    btn.addEventListener('click', () => {
        state.archivedGrants.splice(state.archivedGrants.indexOf(grant), 1);
        state.grants.push(grant);
        dialog.close();
        saveAndRender();
    });
    return btn;
}

const SECTION_SUGGESTIONS = [
    'Abstract', 'Introduction', 'Related Work', 'Methods',
    'Implementation', 'Dataset', 'Results', 'Evaluation',
    'Discussion', 'Conclusion', 'Findings', 'Objectives', 'Appendix'
];

function enableGhostAutocomplete(input, suggestions) {
    let currentHint = '';

    const wrapper = document.createElement('span');
    wrapper.className = 'ghost-autocomplete-wrapper';

    const parent = input.parentNode;
    parent.insertBefore(wrapper, input);
    wrapper.appendChild(input);

    const hint = document.createElement('span');
    hint.className = 'ghost-autocomplete-hint';
    wrapper.appendChild(hint);

    const cs = window.getComputedStyle(input);
    hint.style.paddingLeft = cs.paddingLeft;
    hint.style.paddingTop = cs.paddingTop;
    hint.style.paddingRight = cs.paddingRight;
    hint.style.paddingBottom = cs.paddingBottom;
    hint.style.fontSize = cs.fontSize;
    hint.style.fontFamily = cs.fontFamily;
    hint.style.lineHeight = cs.lineHeight;
    hint.style.letterSpacing = cs.letterSpacing;

    wrapper.style.background = cs.background;
    wrapper.style.border = cs.border;
    wrapper.style.borderRadius = cs.borderRadius;

    input.addEventListener('input', () => {
        const val = input.value;
        if (!val) {
            hint.textContent = '';
            currentHint = '';
            return;
        }
        const match = suggestions.find(s =>
            s.toLowerCase().startsWith(val.toLowerCase()) && s.length > val.length
        );
        if (match) {
            hint.textContent = match;
            currentHint = match;
        } else {
            hint.textContent = '';
            currentHint = '';
        }
    });

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Tab' && currentHint) {
            e.preventDefault();
            input.value = currentHint;
            hint.textContent = '';
            currentHint = '';
        }
    });

    return wrapper;
}

const sectionNameInput = document.getElementById('editSectionName');
if (sectionNameInput) {
    enableGhostAutocomplete(sectionNameInput, SECTION_SUGGESTIONS);
}
