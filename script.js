const STORAGE_KEY = 'cyber_block_workspace_v1';

const editor = document.getElementById('editor');
const slashMenu = document.getElementById('slash-menu');
const slashItems = Array.from(document.querySelectorAll('.slash-item'));
const slashEmpty = document.getElementById('slash-empty');
const slashFilterBadge = document.getElementById('slash-filter-badge');
const blockCounter = document.getElementById('block-counter');
const saveStatus = document.getElementById('save-status');
const exportBtn = document.getElementById('export-btn');
const clearBtn = document.getElementById('clear-btn');
const docTitle = document.getElementById('doc-title');

// Confirmation Modal Elements
const confirmModal = document.getElementById('confirm-modal');
const cancelClearBtn = document.getElementById('cancel-clear-btn');
const confirmClearBtn = document.getElementById('confirm-clear-btn');

let activeBlock = null;
let draggedBlock = null;
let selectedMenuIndex = 0;

const PLACEHOLDERS = {
    paragraph: "Type '/' or markdown (#, -, [])...",
    h1: 'Heading 1',
    h2: 'Heading 2',
    list: 'List item...',
    bullet: 'Bullet item...',
    todo: 'To-do task...',
    quote: 'Intercepted quote...',
    code: '// Write code...'
};

// Serialize and auto-save document state to LocalStorage
function saveWorkspace() {
    const blocks = Array.from(editor.querySelectorAll('.block-row')).map((row) => {
        const type = row.dataset.type;
        const contentEl = row.querySelector('.block-content');
        const checkboxEl = row.querySelector('.todo-checkbox');

        return {
            type,
            text: contentEl ? contentEl.textContent : '',
            checked: checkboxEl ? checkboxEl.checked : false
        };
    });

    const state = {
        title: docTitle.textContent,
        blocks
    };

    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

    saveStatus.textContent = 'SAVING...';
    clearTimeout(saveStatus._timer);
    saveStatus._timer = setTimeout(() => {
        saveStatus.textContent = 'SYNCED';
    }, 300);
}

// Create a new block row element
function createBlock(type = 'paragraph', text = '', checked = false) {
    const row = document.createElement('div');
    row.className = `block-row${checked ? ' checked' : ''}`;
    row.dataset.type = type;

    // Left Drag Handle ::
    const handle = document.createElement('span');
    handle.className = 'block-handle';
    handle.textContent = '::';
    handle.title = 'Drag to reorder';
    handle.setAttribute('aria-label', 'Drag to reorder block');

    handle.addEventListener('mousedown', () => {
        row.draggable = true;
    });
    handle.addEventListener('mouseup', () => {
        row.draggable = false;
    });

    row.addEventListener('dragstart', (e) => {
        draggedBlock = row;
        row.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', '');
    });

    row.addEventListener('dragend', () => {
        row.draggable = false;
        row.classList.remove('dragging');
        draggedBlock = null;
        clearDragIndicators();
        refreshEditorState();
        saveWorkspace();
    });

    row.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (!draggedBlock || draggedBlock === row) return;

        clearDragIndicators();
        const rect = row.getBoundingClientRect();
        const midpoint = rect.top + rect.height / 2;
        if (e.clientY < midpoint) {
            row.classList.add('drag-over-top');
        } else {
            row.classList.add('drag-over-bottom');
        }
    });

    row.addEventListener('dragleave', () => {
        row.classList.remove('drag-over-top', 'drag-over-bottom');
    });

    row.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!draggedBlock || draggedBlock === row) return;

        const rect = row.getBoundingClientRect();
        const midpoint = rect.top + rect.height / 2;
        if (e.clientY < midpoint) {
            row.before(draggedBlock);
        } else {
            row.after(draggedBlock);
        }

        clearDragIndicators();
        refreshEditorState();
        saveWorkspace();
    });

    row.appendChild(handle);

    // Type-specific prefix visuals
    if (type === 'list') {
        const numMarker = document.createElement('span');
        numMarker.className = 'list-marker';
        numMarker.textContent = '01.';
        row.appendChild(numMarker);
    } else if (type === 'bullet') {
        const bullet = document.createElement('span');
        bullet.className = 'bullet-marker';
        bullet.textContent = '▸';
        row.appendChild(bullet);
    } else if (type === 'todo') {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'todo-checkbox';
        checkbox.checked = checked;
        checkbox.addEventListener('change', () => {
            row.classList.toggle('checked', checkbox.checked);
            saveWorkspace();
        });
        row.appendChild(checkbox);
    }

    // Divider or Editable Content
    if (type === 'divider') {
        const line = document.createElement('div');
        line.className = 'divider-line';
        row.appendChild(line);
    } else {
        const content = document.createElement('div');
        content.className = 'block-content';
        content.contentEditable = 'true';
        content.spellcheck = false;
        content.dataset.placeholder = PLACEHOLDERS[type] || PLACEHOLDERS.paragraph;
        content.textContent = text;

        content.addEventListener('keydown', (e) => handleKeyDown(e, row, content));
        content.addEventListener('input', () => handleInput(row, content));
        content.addEventListener('focus', () => {
            activeBlock = row;
        });

        row.appendChild(content);
    }

    // Hover Delete Button
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'block-delete';
    deleteBtn.textContent = '×';
    deleteBtn.title = 'Delete block';
    deleteBtn.setAttribute('aria-label', 'Delete block');
    deleteBtn.addEventListener('click', () => deleteBlock(row));
    row.appendChild(deleteBtn);

    return row;
}

function clearDragIndicators() {
    editor.querySelectorAll('.block-row').forEach((el) => {
        el.classList.remove('drag-over-top', 'drag-over-bottom');
    });
}

// Delete a block with smooth exit animation
function deleteBlock(row) {
    const prevRow = getPreviousEditableBlock(row);
    const nextRow = getNextEditableBlock(row);

    row.classList.add('removing');
    setTimeout(() => {
        row.remove();

        if (editor.querySelectorAll('.block-row').length === 0) {
            const fallback = createBlock('paragraph');
            editor.appendChild(fallback);
            focusBlock(fallback);
        } else if (prevRow) {
            focusBlock(prevRow);
        } else if (nextRow) {
            focusBlock(nextRow, true);
        }

        refreshEditorState();
        saveWorkspace();
    }, 150);
}

// Focus a block and place cursor at start or end
function focusBlock(row, atStart = false) {
    if (!row) return;
    const content = row.querySelector('.block-content');
    if (!content) return;

    content.focus();
    const range = document.createRange();
    const sel = window.getSelection();
    range.selectNodeContents(content);
    range.collapse(atStart);
    sel.removeAllRanges();
    sel.addRange(range);
}

// Convert an existing block to a new type
function transformBlock(row, newType, overrideText = null) {
    const oldContent = row.querySelector('.block-content');
    let cleanText = overrideText !== null ? overrideText : (oldContent ? oldContent.textContent : '');

    if (overrideText === null) {
        cleanText = cleanText.replace(/(?:^|\s)\/[^\s]*$/, '');
    }

    const newRow = createBlock(newType, cleanText);
    row.replaceWith(newRow);
    hideSlashMenu();

    if (newType === 'divider') {
        const nextBlock = createBlock('paragraph');
        newRow.after(nextBlock);
        focusBlock(nextBlock);
    } else {
        focusBlock(newRow, true);
    }

    refreshEditorState();
    saveWorkspace();
}

// Check for Markdown shortcuts at the beginning of a paragraph block
function checkMarkdownShortcut(row, content) {
    if (row.dataset.type !== 'paragraph') return false;

    // Normalize non-breaking spaces that contentEditable sometimes inserts
    const rawText = content.textContent.replace(/\u00A0/g, ' ');

    const rules = [
        { regex: /^#\s(.*)$/, type: 'h1' },
        { regex: /^##\s(.*)$/, type: 'h2' },
        { regex: /^[-*]\s(.*)$/, type: 'bullet' },
        { regex: /^\[\s?\]\s(.*)$/, type: 'todo' },
        { regex: /^1\.\s(.*)$/, type: 'list' },
        { regex: /^>\s(.*)$/, type: 'quote' },
        { regex: /^---\s(.*)$/, type: 'divider' }
    ];

    for (const rule of rules) {
        const match = rawText.match(rule.regex);
        if (match) {
            transformBlock(row, rule.type, match[1]);
            return true;
        }
    }
    return false;
}

// Extract slash filter query if '/' was typed at start or after a space
function getSlashQuery(text) {
    const match = text.match(/(?:^|\s)\/([^\s]*)$/);
    return match ? match[1].toLowerCase() : null;
}

// Filter visible slash items as user types
function filterSlashMenu(query) {
    let visibleCount = 0;

    slashItems.forEach((item) => {
        const name = item.querySelector('.slash-name').textContent.toLowerCase();
        const keywords = (item.dataset.keywords || '').toLowerCase();
        const isMatch = name.includes(query) || keywords.includes(query);

        item.classList.toggle('hidden', !isMatch);
        if (isMatch) visibleCount++;
    });

    slashFilterBadge.textContent = query ? `/${query}` : '';
    slashEmpty.classList.toggle('hidden', visibleCount > 0);
    selectedMenuIndex = 0;
    highlightVisibleItem();
}

function getVisibleSlashItems() {
    return slashItems.filter((item) => !item.classList.contains('hidden'));
}

function highlightVisibleItem() {
    const visible = getVisibleSlashItems();
    slashItems.forEach((item) => item.classList.remove('active'));

    if (visible.length > 0) {
        selectedMenuIndex = Math.max(0, Math.min(selectedMenuIndex, visible.length - 1));
        const activeItem = visible[selectedMenuIndex];
        activeItem.classList.add('active');
        activeItem.scrollIntoView({ block: 'nearest' });
    }
}

// Keyboard navigation & block creation/deletion
function handleKeyDown(e, row, content) {
    const menuOpen = !slashMenu.classList.contains('hidden');

    if (menuOpen) {
        const visible = getVisibleSlashItems();

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (visible.length > 0) {
                selectedMenuIndex = (selectedMenuIndex + 1) % visible.length;
                highlightVisibleItem();
            }
            return;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (visible.length > 0) {
                selectedMenuIndex = (selectedMenuIndex - 1 + visible.length) % visible.length;
                highlightVisibleItem();
            }
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            if (visible.length > 0) {
                const chosenType = visible[selectedMenuIndex].dataset.type;
                transformBlock(row, chosenType);
            } else {
                hideSlashMenu();
            }
            return;
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            hideSlashMenu();
            return;
        }
    }

    // ENTER -> Create a new block below
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const currentType = row.dataset.type;
        const isList = ['list', 'bullet', 'todo'].includes(currentType);
        const nextType = isList && content.textContent.trim() !== '' ? currentType : 'paragraph';

        const newRow = createBlock(nextType);
        row.after(newRow);
        refreshEditorState();
        saveWorkspace();
        focusBlock(newRow);
    }

    // BACKSPACE on an empty block -> Delete block & focus previous
    if (e.key === 'Backspace' && content.textContent === '') {
        if (row.dataset.type !== 'paragraph') {
            e.preventDefault();
            transformBlock(row, 'paragraph');
            return;
        }

        const prevRow = getPreviousEditableBlock(row);
        if (prevRow) {
            e.preventDefault();
            let sibling = row.previousElementSibling;
            while (sibling && sibling !== prevRow) {
                const toRemove = sibling;
                sibling = sibling.previousElementSibling;
                toRemove.remove();
            }
            row.remove();
            refreshEditorState();
            saveWorkspace();
            focusBlock(prevRow);
        }
    }

    // Arrow Up / Down between blocks
    if (e.key === 'ArrowUp' && !menuOpen) {
        const prevRow = getPreviousEditableBlock(row);
        if (prevRow) {
            e.preventDefault();
            focusBlock(prevRow);
        }
    }

    if (e.key === 'ArrowDown' && !menuOpen) {
        const nextRow = getNextEditableBlock(row);
        if (nextRow) {
            e.preventDefault();
            focusBlock(nextRow, true);
        }
    }
}

// Detect Markdown shortcuts, '/', and auto-save on every keystroke
function handleInput(row, content) {
    if (checkMarkdownShortcut(row, content)) {
        return;
    }

    const query = getSlashQuery(content.textContent);
    if (query !== null) {
        showSlashMenu(content, query);
    } else {
        hideSlashMenu();
    }
    saveWorkspace();
}

function showSlashMenu(targetEl, query = '') {
    const wasHidden = slashMenu.classList.contains('hidden');
    slashMenu.classList.remove('hidden');
    filterSlashMenu(query);

    if (wasHidden) {
        const rect = targetEl.getBoundingClientRect();
        const menuHeight = slashMenu.offsetHeight || 330;
        const spaceBelow = window.innerHeight - rect.bottom;
        const topPos = spaceBelow < menuHeight ? rect.top - menuHeight - 6 : rect.bottom + 6;

        slashMenu.style.top = `${Math.max(10, topPos)}px`;
        slashMenu.style.left = `${Math.min(rect.left, window.innerWidth - 295)}px`;
    }
}

function hideSlashMenu() {
    slashMenu.classList.add('hidden');
}

function getPreviousEditableBlock(row) {
    let prev = row.previousElementSibling;
    while (prev) {
        if (prev.querySelector('.block-content')) return prev;
        prev = prev.previousElementSibling;
    }
    return null;
}

function getNextEditableBlock(row) {
    let next = row.nextElementSibling;
    while (next) {
        if (next.querySelector('.block-content')) return next;
        next = next.nextElementSibling;
    }
    return null;
}

// Update block counter and sequential numbering for ordered lists
function refreshEditorState() {
    const rows = Array.from(editor.querySelectorAll('.block-row'));
    blockCounter.textContent = `BLOCKS: ${String(rows.length).padStart(2, '0')}`;

    let listIndex = 0;
    rows.forEach((row) => {
        if (row.dataset.type === 'list') {
            listIndex++;
            const marker = row.querySelector('.list-marker');
            if (marker) marker.textContent = `${String(listIndex).padStart(2, '0')}.`;
        } else {
            listIndex = 0;
        }
    });
}

// Convert workspace blocks to clean Markdown and trigger .md file download
function downloadAsMarkdown() {
    const titleText = docTitle.textContent.trim() || 'UNTITLED_PROTOCOL';
    const lines = [`# ${titleText}`, ''];
    let listCounter = 0;

    Array.from(editor.querySelectorAll('.block-row')).forEach((row) => {
        const type = row.dataset.type;
        const contentEl = row.querySelector('.block-content');
        const text = contentEl ? contentEl.textContent : '';

        if (type === 'list') {
            listCounter++;
            lines.push(`${listCounter}. ${text}`);
            return;
        } else {
            listCounter = 0;
        }

        switch (type) {
            case 'h1':
                lines.push(`# ${text}`);
                break;
            case 'h2':
                lines.push(`## ${text}`);
                break;
            case 'bullet':
                lines.push(`- ${text}`);
                break;
            case 'todo': {
                const checked = row.querySelector('.todo-checkbox')?.checked;
                lines.push(`- [${checked ? 'x' : ' '}] ${text}`);
                break;
            }
            case 'quote':
                lines.push(`> ${text}`);
                break;
            case 'code':
                lines.push('```', text, '```');
                break;
            case 'divider':
                lines.push('---');
                break;
            default:
                lines.push(text);
        }
    });

    const mdContent = lines.join('\n');
    const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);

    const safeFilename = titleText
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'cyber-notes';

    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeFilename}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
}

// Execute workspace wipe
function resetWorkspace() {
    localStorage.removeItem(STORAGE_KEY);
    docTitle.textContent = 'NEURAL_LOG // 01';
    editor.innerHTML = '';
    const initial = createBlock('paragraph');
    editor.appendChild(initial);
    refreshEditorState();
    saveWorkspace();
    focusBlock(initial);
}

// Mouse hover & click selection inside slash menu
slashItems.forEach((item) => {
    item.addEventListener('mouseenter', () => {
        const visible = getVisibleSlashItems();
        const idx = visible.indexOf(item);
        if (idx !== -1) {
            selectedMenuIndex = idx;
            highlightVisibleItem();
        }
    });

    item.addEventListener('click', () => {
        if (activeBlock) {
            transformBlock(activeBlock, item.dataset.type);
        }
    });
});

// Close slash menu when clicking outside
document.addEventListener('click', (e) => {
    if (!slashMenu.contains(e.target)) {
        hideSlashMenu();
    }
});

// Auto-save title edits & jump to first block on Enter
docTitle.addEventListener('input', saveWorkspace);
docTitle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        const firstBlock = editor.querySelector('.block-row');
        if (firstBlock) focusBlock(firstBlock);
    }
});

// Export Markdown button
exportBtn.addEventListener('click', downloadAsMarkdown);

// Clear Page Confirmation Modal Listeners
clearBtn.addEventListener('click', () => {
    confirmModal.classList.remove('hidden');
    confirmClearBtn.focus();
});

cancelClearBtn.addEventListener('click', () => {
    confirmModal.classList.add('hidden');
});

confirmClearBtn.addEventListener('click', () => {
    confirmModal.classList.add('hidden');
    resetWorkspace();
});

confirmModal.addEventListener('click', (e) => {
    if (e.target === confirmModal) {
        confirmModal.classList.add('hidden');
    }
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !confirmModal.classList.contains('hidden')) {
        confirmModal.classList.add('hidden');
    }
});

// Load saved workspace from LocalStorage on startup
(function init() {
    editor.innerHTML = '';
    const raw = localStorage.getItem(STORAGE_KEY);

    if (raw) {
        try {
            const saved = JSON.parse(raw);
            if (typeof saved.title === 'string') {
                docTitle.textContent = saved.title;
            }
            if (Array.isArray(saved.blocks) && saved.blocks.length > 0) {
                saved.blocks.forEach((b) => {
                    editor.appendChild(createBlock(b.type, b.text, b.checked));
                });
                refreshEditorState();
                const firstEditable = editor.querySelector('.block-row .block-content');
                if (firstEditable) focusBlock(firstEditable.closest('.block-row'));
                return;
            }
        } catch (err) {
            console.warn('Corrupted storage reset:', err);
        }
    }

    const firstBlock = createBlock('paragraph');
    editor.appendChild(firstBlock);
    refreshEditorState();
    saveWorkspace();
    focusBlock(firstBlock);
})();