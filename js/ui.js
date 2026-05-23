/**
 * ui.js
 * Rendering av användargränssnittet och DOM-manipulation.
 * Helt separerad från affärslogiken.
 */

// ==================== DOM-REFERENSER ====================
const DOM = {
    // Sidopanel
    sidebar: document.getElementById('sidebar'),
    navItems: document.querySelectorAll('.nav-item'),
    badgeToday: document.getElementById('badgeToday'),
    badgeUpcoming: document.getElementById('badgeUpcoming'),
    badgeOverdue: document.getElementById('badgeOverdue'),

    // Header
    viewTitle: document.getElementById('viewTitle'),
    viewDate: document.getElementById('viewDate'),

    // Framsteg
    progressBar: document.getElementById('progressBar'),
    progressPercentage: document.getElementById('progressPercentage'),
    progressDetail: document.getElementById('progressDetail'),

    // Uppgiftssektioner
    criticalGroup: document.getElementById('criticalGroup'),
    recommendedGroup: document.getElementById('recommendedGroup'),
    postponeGroup: document.getElementById('postponeGroup'),
    completedGroup: document.getElementById('completedGroup'),
    criticalTasks: document.getElementById('criticalTasks'),
    recommendedTasks: document.getElementById('recommendedTasks'),
    postponeTasks: document.getElementById('postponeTasks'),
    completedTodayTasks: document.getElementById('completedTodayTasks'),
    emptyState: document.getElementById('emptyState'),
    loadingSpinner: document.getElementById('loadingSpinner'),

    // Sök
    searchBar: document.getElementById('searchBar'),
    searchInput: document.getElementById('searchInput'),

    // Statistik
    statTotal: document.getElementById('statTotal'),
    statCompleted: document.getElementById('statCompleted'),
    statOverdue: document.getElementById('statOverdue'),
    statEfficiency: document.getElementById('statEfficiency'),
    statHigh: document.getElementById('statHigh'),
    statMedium: document.getElementById('statMedium'),
    statLow: document.getElementById('statLow'),

    // Modal
    modalOverlay: document.getElementById('modalOverlay'),
    taskModal: document.getElementById('taskModal'),
    modalTitle: document.getElementById('modalTitle'),
    taskForm: document.getElementById('taskForm'),
    taskId: document.getElementById('taskId'),
    taskTitle: document.getElementById('taskTitle'),
    taskDescription: document.getElementById('taskDescription'),
    taskPriority: document.getElementById('taskPriority'),
    taskCategory: document.getElementById('taskCategory'),
    taskDueDate: document.getElementById('taskDueDate'),
    taskDueTime: document.getElementById('taskDueTime'),
    taskRecurrence: document.getElementById('taskRecurrence'),
    taskEstimatedTime: document.getElementById('taskEstimatedTime'),
    taskTags: document.getElementById('taskTags'),
    modalDeleteSection: document.getElementById('modalDeleteSection'),
    btnDeleteTask: document.getElementById('btnDeleteTask'),

    // Toast
    toastContainer: document.getElementById('toastContainer'),
    syncStatus: document.getElementById('syncStatus')
};

// ==================== VY-TITLAR ====================
const VIEW_TITLES = {
    today: 'Dagens uppgifter',
    upcoming: 'Kommande uppgifter',
    overdue: 'Försenade uppgifter',
    all: 'Alla uppgifter',
    completed: 'Avklarade uppgifter'
};

// ==================== HUVUDRENDERING ====================

/**
 * Renderar hela gränssnittet baserat på aktuellt tillstånd.
 */
function renderUI(state) {
    const tasks = getProcessedTasks();
    const view = state.currentView;
    const stats = getStatistics();

    // Uppdatera aktiv vy i sidopanelen
    updateActiveNav(view);

    // Uppdatera titel
    DOM.viewTitle.textContent = VIEW_TITLES[view] || 'Uppgifter';
    DOM.viewDate.textContent = formatDateFull(getTodayDate());

    // Uppdatera badges
    updateBadges(tasks);

    // Uppdatera framsteg
    updateProgress(stats);

    // Uppdatera statistikpanel
    updateStatsPanel(stats);

    // Rendera innehåll enligt vy
    if (view === 'today') {
        renderTodayView(tasks);
    } else {
        renderListView(tasks, view);
    }

    // Visa/dölj tomt tillstånd och laddindikator
    DOM.loadingSpinner.style.display = state.isLoading ? 'flex' : 'none';
}

/**
 * Renderar dagens vy med intelligent klassificering.
 */
function renderTodayView(tasks) {
    const classified = classifyTasks(tasks);

    // Visa grupper
    DOM.criticalGroup.style.display = classified.critical.length > 0 ? 'block' : 'none';
    DOM.recommendedGroup.style.display = classified.recommended.length > 0 ? 'block' : 'none';
    DOM.postponeGroup.style.display = classified.postpone.length > 0 ? 'block' : 'none';
    DOM.completedGroup.style.display = classified.completedToday.length > 0 ? 'block' : 'none';

    // Rendera listor
    DOM.criticalTasks.innerHTML = renderTaskCards(classified.critical);
    DOM.recommendedTasks.innerHTML = renderTaskCards(classified.recommended);
    DOM.postponeTasks.innerHTML = renderTaskCards(classified.postpone);
    DOM.completedTodayTasks.innerHTML = renderTaskCards(classified.completedToday);

    // Tomt tillstånd
    const hasAnyTasks = classified.critical.length + classified.recommended.length +
                        classified.postpone.length + classified.completedToday.length > 0;
    DOM.emptyState.style.display = hasAnyTasks && !TaskState.isLoading ? 'none' : 'flex';
}

/**
 * Renderar listvyer (kommande, försenade, alla, avklarade).
 */
function renderListView(tasks, view) {
    // Dölj klassificeringsgrupper
    DOM.criticalGroup.style.display = 'none';
    DOM.recommendedGroup.style.display = 'none';
    DOM.postponeGroup.style.display = 'none';
    DOM.completedGroup.style.display = 'none';

    const filteredTasks = getTasksForView(tasks, view);

    // Visa i generisk grupp
    DOM.recommendedGroup.style.display = 'block';
    DOM.recommendedGroup.querySelector('.group-title').innerHTML =
        `<i class="fa-solid fa-list"></i> ${VIEW_TITLES[view]}`;
    DOM.recommendedTasks.innerHTML = renderTaskCards(filteredTasks);

    DOM.emptyState.style.display = filteredTasks.length === 0 && !TaskState.isLoading ? 'flex' : 'none';
}

/**
 * Genererar HTML för uppgiftskorten.
 */
function renderTaskCards(tasks) {
    if (!tasks || tasks.length === 0) return '';

    return tasks.map(task => {
        const isChecked = task.completed ? 'checked' : '';
        const completedClass = task.completed ? 'completed' : '';
        const overdueClass = isOverdue(task.dueDate) && !task.completed ? 'overdue' : '';

        const priorityBadge = `
            <span class="priority-badge priority-${task.priority}">
                ${task.priority === 'alta' ? 'HÖG' : task.priority === 'media' ? 'MELLAN' : 'LÅG'}
            </span>
        `;

        const tagsHTML = (task.tags || []).map(tag =>
            `<span class="tag-chip">#${tag}</span>`
        ).join('');

        const dueDateFormatted = formatDate(task.dueDate);
        const isOverdueFlag = isOverdue(task.dueDate) && !task.completed;
        const dueDateHTML = `
            <span class="task-meta-item ${isOverdueFlag ? 'overdue-badge' : ''}">
                <i class="fa-solid ${isOverdueFlag ? 'fa-exclamation-circle' : 'fa-calendar'}"></i>
                ${dueDateFormatted}
                ${isOverdueFlag ? ' (FÖRSENAD)' : ''}
            </span>
        `;

        const timeHTML = task.dueTime ? `
            <span class="task-meta-item">
                <i class="fa-solid fa-clock"></i> ${task.dueTime}
            </span>
        ` : '';

        const recurrenceHTML = task.recurrence && task.recurrence !== 'none' ? `
            <span class="task-meta-item recurrence-icon">
                <i class="fa-solid fa-rotate"></i> ${task.recurrence === 'diaria' ? 'daglig' : task.recurrence === 'semanal' ? 'veckovis' : 'månadsvis'}
            </span>
        ` : '';

        const categoryIcons = {
            personal: '👤',
            trabajo: '💼',
            estudio: '📚',
            salud: '❤️',
            finanzas: '💰',
            otro: '📌'
        };

        const scoreHTML = task._score !== undefined && task._score >= 0 ? `
            <span class="task-score" title="Prioritetspoäng">
                ⚡${task._score}
            </span>
        ` : '';

        return `
            <div class="task-card ${completedClass} ${overdueClass}" data-task-id="${task.taskId}">
                <div class="task-checkbox ${isChecked}"
                     onclick="event.stopPropagation(); window.toggleTaskCompletion('${task.taskId}')"
                     title="${task.completed ? 'Avmarkera' : 'Slutför'}">
                </div>
                <div class="task-content" onclick="openEditModal('${task.taskId}')">
                    <div class="task-title">${escapeHTML(task.title)}</div>
                    <div class="task-meta">
                        ${priorityBadge}
                        ${dueDateHTML}
                        ${timeHTML}
                        ${recurrenceHTML}
                        ${task.estimatedTime ? `<span class="task-meta-item"><i class="fa-solid fa-hourglass-half"></i> ${task.estimatedTime}min</span>` : ''}
                        ${task.category ? `<span class="task-meta-item category-icon">${categoryIcons[task.category] || '📌'} ${task.category}</span>` : ''}
                        ${tagsHTML}
                        ${scoreHTML}
                    </div>
                </div>
                <div class="task-actions-inline">
                    <button class="btn-edit" onclick="event.stopPropagation(); openEditModal('${task.taskId}')" title="Redigera">
                        <i class="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button class="btn-delete" onclick="event.stopPropagation(); confirmDeleteTask('${task.taskId}')" title="Radera">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');
}

// ==================== UI-UPPDATERINGAR ====================

function updateActiveNav(view) {
    DOM.navItems.forEach(item => {
        item.classList.toggle('active', item.dataset.view === view);
    });
}

function updateBadges(tasks) {
    const today = getTodayDate();
    const todayCount = tasks.filter(t => t.dueDate === today && !t.completed).length;
    const upcomingCount = tasks.filter(t => t.dueDate > today && !t.completed).length;
    const overdueCount = tasks.filter(t => isOverdue(t.dueDate) && !t.completed).length;

    DOM.badgeToday.textContent = todayCount;
    DOM.badgeUpcoming.textContent = upcomingCount;
    DOM.badgeOverdue.textContent = overdueCount;
}

function updateProgress(stats) {
    const { todayTotal, todayCompleted } = stats;
    const percentage = todayTotal > 0 ? Math.round((todayCompleted / todayTotal) * 100) : 0;

    DOM.progressBar.style.width = percentage + '%';
    DOM.progressPercentage.textContent = percentage + '%';
    DOM.progressDetail.textContent = `${todayCompleted} av ${todayTotal} uppgifter`;

    // Ändra färg baserat på framsteg
    if (percentage >= 80) {
        DOM.progressPercentage.style.color = 'var(--accent-green)';
    } else if (percentage >= 40) {
        DOM.progressPercentage.style.color = 'var(--accent-yellow)';
    } else if (todayTotal > 0) {
        DOM.progressPercentage.style.color = 'var(--accent-orange)';
    } else {
        DOM.progressPercentage.style.color = 'var(--text-muted)';
    }
}

function updateStatsPanel(stats) {
    DOM.statTotal.textContent = stats.total;
    DOM.statCompleted.textContent = stats.completed;
    DOM.statOverdue.textContent = stats.overdue;
    DOM.statEfficiency.textContent = stats.efficiency + '%';
    DOM.statHigh.textContent = stats.high;
    DOM.statMedium.textContent = stats.medium;
    DOM.statLow.textContent = stats.low;
}

// ==================== MODAL ====================

function openNewTaskModal() {
    DOM.modalTitle.textContent = 'Ny uppgift';
    DOM.taskForm.reset();
    DOM.taskId.value = '';
    DOM.taskDueDate.value = getTodayDate();
    DOM.taskDueTime.value = '';
    DOM.taskEstimatedTime.value = '30';
    DOM.taskPriority.value = 'media';
    DOM.taskRecurrence.value = 'none';
    DOM.taskCategory.value = 'personal';
    DOM.modalDeleteSection.style.display = 'none';
    DOM.modalOverlay.classList.add('active');
    DOM.taskTitle.focus();
}

function openEditModal(taskId) {
    const task = TaskState.tasks.find(t => t.taskId === taskId);
    if (!task) return;

    DOM.modalTitle.textContent = 'Redigera uppgift';
    DOM.taskId.value = task.taskId;
    DOM.taskTitle.value = task.title || '';
    DOM.taskDescription.value = task.description || '';
    DOM.taskPriority.value = task.priority || 'media';
    DOM.taskCategory.value = task.category || 'personal';
    DOM.taskDueDate.value = task.dueDate || getTodayDate();
    DOM.taskDueTime.value = task.dueTime || '';
    DOM.taskRecurrence.value = task.recurrence || 'none';
    DOM.taskEstimatedTime.value = task.estimatedTime || 30;
    DOM.taskTags.value = (task.tags || []).join(', ');
    DOM.modalDeleteSection.style.display = 'flex';
    DOM.modalOverlay.classList.add('active');
    DOM.taskTitle.focus();
}

function closeModal() {
    DOM.modalOverlay.classList.remove('active');
    DOM.taskForm.reset();
    DOM.taskId.value = '';
    DOM.modalDeleteSection.style.display = 'none';
}

async function handleFormSubmit(e) {
    e.preventDefault();

    const taskData = {
        title: DOM.taskTitle.value.trim(),
        description: DOM.taskDescription.value.trim(),
        priority: DOM.taskPriority.value,
        category: DOM.taskCategory.value,
        dueDate: DOM.taskDueDate.value,
        dueTime: DOM.taskDueTime.value || null,
        recurrence: DOM.taskRecurrence.value,
        estimatedTime: parseInt(DOM.taskEstimatedTime.value) || 30,
        tagsInput: DOM.taskTags.value
    };

    if (!taskData.title || !taskData.dueDate) {
        showToast('Vänligen fyll i titel och slutdatum.', 'error');
        return;
    }

    const taskId = DOM.taskId.value;

    try {
        if (taskId) {
            // Redigera
            const updates = { ...taskData };
            delete updates.tagsInput;
            updates.tags = parseTags(taskData.tagsInput);
            await updateTask(taskId, updates);
            showToast('Uppgiften har uppdaterats', 'success');
        } else {
            // Skapa
            await addTask(taskData);
            showToast('Uppgiften har skapats', 'success');
        }
        closeModal();
    } catch (error) {
        showToast('Kunde inte spara uppgiften: ' + error.message, 'error');
    }
}

async function confirmDeleteTask(taskId) {
    const task = TaskState.tasks.find(t => t.taskId === taskId);
    if (!task) return;

    if (confirm(`Vill du radera uppgiften "${task.title}"? Det går inte att ångra.`)) {
        await deleteTask(taskId);
        closeModal();
        showToast('Uppgiften har raderats', 'info');
    }
}

// ==================== TOAST ====================
function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    const icons = {
        success: 'fa-circle-check',
        error: 'fa-circle-exclamation',
        info: 'fa-circle-info'
    };

    toast.innerHTML = `
        <i class="fa-solid ${icons[type] || icons.info}"></i>
        <span>${message}</span>
    `;

    DOM.toastContainer.appendChild(toast);

    // Ta bort efter animation
    setTimeout(() => {
        if (toast.parentNode) {
            toast.remove();
        }
    }, 3200);
}

// ==================== HJÄLPMETODER ====================
function escapeHTML(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

// Exponera globalt
window.renderUI = renderUI;
window.openNewTaskModal = openNewTaskModal;
window.openEditModal = openEditModal;
window.closeModal = closeModal;
window.handleFormSubmit = handleFormSubmit;
window.confirmDeleteTask = confirmDeleteTask;
window.showToast = showToast;
window.DOM = DOM;