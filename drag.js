/*
 * Reordering by dragging with a mouse, trackpad or pen: the boxes on a page
 * sideways by their headers, and the items in a box up and down.
 */

const DRAG_THRESHOLD = 5;     // pixels to move before a press counts as a drag
const DRAG_SCROLL_EDGE = 60;  // distance from the side at which the page scrolls
const DRAG_SCROLL_STEP = 10;

// The drag in progress: { el, handlers, startX, startY, x, y, active, frame }
let activeDrag = null;

// el follows the pointer once it has moved far enough from where it was pressed.
// handlers: { move(drag), scroll(drag), drop() }
function beginDrag(e, el, handlers) {
    // Touch is left alone so that swiping still scrolls the page
    if (e.button !== 0 || e.pointerType === 'touch' || e.target.closest('button, input, select, a')) return;
    activeDrag = {
        el,
        handlers,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false
    };
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragEnd);
    window.addEventListener('pointercancel', cancelDrag);
    window.addEventListener('keydown', onDragKey, true);
}

function onDragMove(e) {
    const drag = activeDrag;
    if (e.buttons === 0) { // released outside the window
        onDragEnd();
        return;
    }
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.active) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) < DRAG_THRESHOLD) return;
        drag.active = true;
        drag.el.classList.add('dragging');
        document.body.classList.add('is-dragging');
        drag.frame = requestAnimationFrame(scrollWhileDragging);
    }
    updateDrag();
}

function updateDrag() {
    if (activeDrag.el.isConnected) activeDrag.handlers.move(activeDrag);
    else cancelDrag(); // the page was redrawn during the drag
}

function onDragKey(e) {
    if (e.key !== 'Escape' || !activeDrag.active) return;
    e.preventDefault();
    e.stopPropagation();
    cancelDrag();
}

// Keeps scrolling while the pointer rests near an edge
function scrollWhileDragging() {
    if (!activeDrag) return;
    if (activeDrag.handlers.scroll(activeDrag)) updateDrag();
    if (activeDrag) activeDrag.frame = requestAnimationFrame(scrollWhileDragging);
}

// Which way to scroll for a pointer at pos: a step back, a step on, or 0
function getScrollStep(pos, start, end) {
    if (pos > end - DRAG_SCROLL_EDGE) return DRAG_SCROLL_STEP;
    if (pos < start + DRAG_SCROLL_EDGE) return -DRAG_SCROLL_STEP;
    return 0;
}

// Runs change, which moves elements in the page, and slides them to their new places
function slideOthers(others, change) {
    const from = others.map(el => [el.offsetLeft, el.offsetTop]);
    change();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    others.forEach((el, i) => {
        const x = from[i][0] - el.offsetLeft;
        const y = from[i][1] - el.offsetTop;
        if (x || y) el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], { duration: 180, easing: 'ease-out' });
    });
}

function stopDrag() {
    const drag = activeDrag;
    activeDrag = null;
    cancelAnimationFrame(drag.frame);
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', onDragEnd);
    window.removeEventListener('pointercancel', cancelDrag);
    window.removeEventListener('keydown', onDragKey, true);
    document.body.classList.remove('is-dragging');
    return drag;
}

function cancelDrag() {
    if (stopDrag().active) renderDashboard(); // puts everything back
}

function onDragEnd() {
    const { active, el, handlers } = stopDrag();
    if (!active) return;
    if (el.isConnected) handlers.drop();
    renderDashboard();
}

// Saves the list in the order its elements are now in; data-index is where each one was.
// Entries without an element, such as completed tasks, stay where they are.
function saveOrder(elements, list, setList) {
    const order = elements.map(el => Number(el.dataset.index));
    const places = [...order].sort((a, b) => a - b);
    if (!order.some((from, i) => from !== places[i])) return;
    const reordered = [...list];
    places.forEach((place, i) => { reordered[place] = list[order[i]]; });
    setList(reordered);
    saveToLocalStorage();
}

// ── Boxes ────────────────────────────────────────────────────────

function makeColumnDraggable(column, header, index) {
    column.dataset.index = index;
    header.addEventListener('pointerdown', (e) => {
        const container = column.parentNode;
        const grabX = e.clientX - column.getBoundingClientRect().left;
        const getColumns = () => [...container.querySelectorAll('.board-column')];

        beginDrag(e, column, {
            move({ x }) {
                const columns = getColumns();
                const others = columns.filter(c => c !== column);
                // offsetLeft ignores the sliding animation, so the target stays steady
                const origin = columns[0].offsetLeft;
                const left = x - grabX - container.getBoundingClientRect().left + container.scrollLeft;
                const slot = columns.length > 1 ? columns[1].offsetLeft - origin : column.offsetWidth;
                const target = Math.max(0, Math.min(others.length, Math.round(left / slot)));
                if (target !== columns.indexOf(column)) {
                    slideOthers(others, () => container.insertBefore(column, others[target] || null));
                }
                column.style.transform = `translateX(${left - (column.offsetLeft - origin)}px)`;
            },
            scroll({ x }) {
                const bounds = container.getBoundingClientRect();
                const before = container.scrollLeft;
                container.scrollLeft += getScrollStep(x, bounds.left, bounds.right);
                return container.scrollLeft !== before;
            },
            drop() {
                const isArea = Boolean(AREAS[state.page]);
                saveOrder(getColumns(), isArea ? state[state.page] : getItems(), (list) => {
                    if (isArea) state[state.page] = list;
                    else setItems(list);
                });
            }
        });
    });
}

// ── Items in a box ───────────────────────────────────────────────

// The card stands for owner[field][index], and can move within that list
function makeCardDraggable(card, index, owner, field) {
    card.classList.add('is-draggable');
    card.dataset.index = index;
    card.addEventListener('pointerdown', (e) => {
        const container = card.parentNode;
        const grabY = e.clientY - card.getBoundingClientRect().top;
        const getCards = () => [...container.querySelectorAll('.is-draggable')];

        beginDrag(e, card, {
            move({ y }) {
                const cards = getCards();
                const others = cards.filter(c => c !== card);
                const last = cards[cards.length - 1];
                // Stay inside the list, which positions its cards (so offsetTop is within it)
                const top = Math.max(cards[0].offsetTop, Math.min(
                    last.offsetTop + last.offsetHeight - card.offsetHeight,
                    y - grabY - container.getBoundingClientRect().top));

                // Cards differ in height, so swap once the leading edge passes a neighbour's middle
                const place = cards.indexOf(card);
                const middle = c => c.offsetTop + c.offsetHeight / 2;
                const target = others.filter((c, i) => (i < place ? top > middle(c) : top + card.offsetHeight > middle(c))).length;
                if (target !== place) {
                    slideOthers(others, () => {
                        if (target < others.length) container.insertBefore(card, others[target]);
                        else others[others.length - 1].after(card);
                    });
                }
                card.style.transform = `translateY(${top - card.offsetTop}px)`;
            },
            scroll({ y }) {
                const before = window.scrollY;
                window.scrollBy(0, getScrollStep(y, 0, window.innerHeight));
                return window.scrollY !== before;
            },
            drop() {
                saveOrder(getCards(), owner[field], (list) => { owner[field] = list; });
            }
        });
    });
}
