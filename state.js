let state = {
    papers: [],
    archivedPapers: [],
    grants: [],
    archivedGrants: [],
    reviews: [],
    projects: [],
    courses: [],
    events: [],
    service: [],
    students: [],
    theme: 'dark',
    page: 'overview',
    linkedEntry: null, // [group, item] to show after following a link from the overview
    mode: 'papers',   // which of papers/grants the section board is showing
    loaded: false,
    currentUser: null
};

// localStorage key for each stored list (suffixed with the user id)
const LOCAL_KEYS = {
    papers: 'paper_tracker_data',
    archivedPapers: 'paper_tracker_archive',
    grants: 'grant_tracker_data',
    archivedGrants: 'grant_tracker_archive',
    reviews: 'reviews_tracker_data',
    projects: 'projects_tracker_data',
    courses: 'courses_tracker_data',
    events: 'events_tracker_data',
    service: 'service_tracker_data',
    students: 'students_tracker_data'
};

let editingCard = {
    paperIndex: null,
    sectionIndex: null,
    isNew: false
};

let confirmCallback = null;

function getItems() {
    return state.mode === 'grants' ? state.grants : state.papers;
}

function getArchivedItems() {
    return state.mode === 'grants' ? state.archivedGrants : state.archivedPapers;
}

function setItems(val) {
    if (state.mode === 'grants') state.grants = val;
    else state.papers = val;
}

function setArchivedItems(val) {
    if (state.mode === 'grants') state.archivedGrants = val;
    else state.archivedPapers = val;
}

// ── Paper statuses ───────────────────────────────────────────────

// Hidden papers are kept in archivedPapers, so they stay off every page
const PAPER_STATUSES = [
    { key: 'preparation', label: 'In preparation' },
    { key: 'submitted', label: 'Submitted', hidden: true },
    { key: 'reviews', label: 'Reviews needed' },
    { key: 'archived', label: 'Archived', hidden: true }
];

// Papers saved before there were statuses, or moved by an older copy of the site,
// get the default of the list they are in
function getPaperStatus(paper) {
    if (state.archivedPapers.includes(paper)) return paper.status === 'submitted' ? 'submitted' : 'archived';
    return paper.status === 'reviews' ? 'reviews' : 'preparation';
}

// Also adds the paper if it is new. A paper that changes lists goes to the end, or to index.
function setPaperStatus(paper, status, index = Infinity) {
    const { hidden } = PAPER_STATUSES.find(s => s.key === status);
    const from = [state.papers, state.archivedPapers].find(list => list.includes(paper));
    const to = hidden ? state.archivedPapers : state.papers;
    paper.status = status;
    if (from === to) return;
    if (from) from.splice(from.indexOf(paper), 1);
    to.splice(index, 0, paper);
}

// ── Persistence: user-scoped localStorage + Firestore ────────────

function clearTrackerData() {
    ALL_DOCS.forEach(key => { state[key] = []; });
    state.loaded = false;
}

// Next to each list, keep the version last seen in the cloud. If they differ, the
// list holds changes that were never uploaded, and the next load can add them.
function writeLocalCache(uid) {
    ALL_DOCS.filter(key => !blockedDocs.has(key)).forEach(key => {
        const name = `${LOCAL_KEYS[key]}_${uid}`;
        localStorage.setItem(name, JSON.stringify(state[key]));
        if (syncedJson[key]) localStorage.setItem(`${name}_synced`, syncedJson[key]);
        else localStorage.removeItem(`${name}_synced`);
    });
}

function saveToLocalStorage() {
    if (!state.currentUser || !state.loaded) {
        // Not signed in, or data still loading; do not persist
        return;
    }

    writeLocalCache(state.currentUser.uid);

    // Also persist to Firestore (debounced for current user)
    scheduleSave();
}

function showConfirmation(title, message, callback) {
    document.getElementById('confirmTitle').textContent = title;
    document.getElementById('confirmMessage').textContent = message;
    confirmCallback = callback;
    document.getElementById('confirmDialog').showModal();
}

function parseList(json) {
    if (!json) return null;
    try {
        const list = JSON.parse(json);
        return Array.isArray(list) ? list : null;
    } catch (e) {
        console.error('Error parsing saved data:', e);
        return null;
    }
}

// Load every list from Firestore, falling back to this browser's copy
async function loadAllData() {
    const uid = state.currentUser.uid;
    resetSyncState();
    const { docs, failed, denied } = await loadAllFromFirestore(uid);
    if (!state.currentUser || state.currentUser.uid !== uid) return; // signed out while loading

    // Data saved before accounts existed belongs to whoever has no papers or grants yet
    const isNewAccount = CORE_DOCS.every(key => docs[key] === null);

    ALL_DOCS.forEach(key => {
        const name = `${LOCAL_KEYS[key]}_${uid}`;
        let local = parseList(localStorage.getItem(name));
        const synced = parseList(localStorage.getItem(`${name}_synced`));

        if (Array.isArray(docs[key])) {
            // Add anything changed here that never reached the account
            const unsent = local && synced && !isSame(local, synced);
            state[key] = unsent ? mergeLists(synced, local, docs[key]) : docs[key];
            syncedJson[key] = toJson(docs[key]);
            return;
        }

        // Not in the cloud, or could not be read
        if (!local && isNewAccount && CORE_DOCS.includes(key)) {
            local = parseList(localStorage.getItem(LOCAL_KEYS[key]));
        }
        state[key] = local || [];

        if (failed.includes(key)) {
            syncedJson[key] = toJson(synced || state[key]);
            if (denied.includes(key)) deniedDocs.add(key);
            // With no copy here either, an edit would replace whatever is in the cloud
            else if (!local) blockedDocs.add(key);
            else staleDocs.add(key);
        }
    });

    state.loaded = true;
    writeLocalCache(uid);
    updateSyncNotice();
    scheduleSave(); // uploads anything that was only stored here
    listenForChanges(uid);
}

const RULES_NOTICE = 'Your Firebase security rules are blocking some pages, so their changes are only saved in this browser.';

function updateSyncNotice() {
    showSyncNotice(
        deniedDocs.size ? RULES_NOTICE
        : blockedDocs.size ? 'Some of your saved data could not be loaded. Reload the page before making changes.'
        : saveFailed ? 'Your latest changes are saved in this browser, but could not be saved to your account.'
        : staleDocs.size ? 'Could not reach your account, so this is the copy saved in this browser.'
        : '');
}

// A strip at the top of the page for load and save problems; empty text hides it
function showSyncNotice(text) {
    const el = document.getElementById('syncNotice');
    if (!el) return;
    el.textContent = text;
    el.hidden = !text;
}
