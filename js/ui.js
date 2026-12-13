/**
 * ui.js
 * Rendering och DOM-hantering.
 */

const DOM = {
    sidebar: document.getElementById('sidebar'),
    navItems: document.querySelectorAll('.nav-item'),
    badgeToday: document.getElementById('badgeToday'),
    badgeUpcoming: document.getElementById('badgeUpcoming'),
    badgeOverdue: document.getElementById('badgeOverdue'),
    viewTitle: document.getElementById('viewTitle'),
    viewDate: document.getElementById('viewDate'),
    progressBar: document.getElementById('progressBar'),
    progressPercentage: document.getElementById('progressPercentage'),
    progressDetail: document.getElementById('progressDetail'),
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
    searchBar: document.getElementById('searchBar'),
    searchInput: document.getElementById('searchInput'),
    statTotal: document.getElementById('statTotal'),
    statCompleted: document.getElementById('statCompleted'),
    statOverdue: document.getElementById('statOverdue'),
    statEfficiency: document.getElementById('statEfficiency'),
    statHigh: document.getElementById('statHigh'),
    statMedium: document.getElementById('statMedium'),
    statLow: document.getElementById('statLow'),
    modalOverlay: document.getElementById('modalOverlay'),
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
    taskAlarm: document.getElementById('taskAlarm'),
    taskTags: document.getElementById('taskTags'),
    modalDeleteSection: document.getElementById('modalDeleteSection'),
    btnDeleteTask: document.getElementById('btnDeleteTask'),
    toastContainer: document.getElementById('toastContainer'),
    alertPopupOverlay: document.getElementById('alertPopupOverlay')
};

const VIEW_TITLES = {
    today: 'Dagens uppgifter', upcoming: 'Kommande', overdue: 'Försenade',
    all: 'Alla uppgifter', completed: 'Avklarade'
};

function renderUI(state) {
    const tasks = getProcessedTasks();
    const view = state.currentView;
    const stats = getStatistics();

    document.querySelectorAll('.nav-item').forEach(i => i.classList.toggle('active', i.dataset.view === view));
    DOM.viewTitle.textContent = VIEW_TITLES[view] || 'Uppgifter';
    DOM.viewDate.textContent = formatDateFull(getTodayDate());

    DOM.badgeToday.textContent = tasks.filter(t => t.dueDate === getTodayDate() && !t.completed).length;
    DOM.badgeUpcoming.textContent = tasks.filter(t => t.dueDate > getTodayDate() && !t.completed).length;
    DOM.badgeOverdue.textContent = tasks.filter(t => isOverdue(t.dueDate) && !t.completed).length;

    DOM.progressBar.style.width = stats.todayTotal ? Math.round((stats.todayCompleted/stats.todayTotal)*100) + '%' : '0%';
    DOM.progressPercentage.textContent = stats.todayTotal ? Math.round((stats.todayCompleted/stats.todayTotal)*100) + '%' : '0%';
    DOM.progressDetail.textContent = `${stats.todayCompleted} av ${stats.todayTotal} uppgifter`;

    DOM.statTotal.textContent = stats.total;
    DOM.statCompleted.textContent = stats.completed;
    DOM.statOverdue.textContent = stats.overdue;
    DOM.statEfficiency.textContent = stats.efficiency + '%';
    DOM.statHigh.textContent = stats.high;
    DOM.statMedium.textContent = stats.medium;
    DOM.statLow.textContent = stats.low;

    if (view === 'today') renderTodayView(tasks);
    else renderListView(tasks, view);

    DOM.loadingSpinner.style.display = state.isLoading ? 'flex' : 'none';
}

function renderTodayView(tasks) {
    const c = classifyTasks(tasks);
    DOM.criticalGroup.style.display = c.critical.length ? 'block':'none';
    DOM.recommendedGroup.style.display = c.recommended.length ? 'block':'none';
    DOM.postponeGroup.style.display = c.postpone.length ? 'block':'none';
    DOM.completedGroup.style.display = c.completedToday.length ? 'block':'none';
    DOM.criticalTasks.innerHTML = renderCards(c.critical);
    DOM.recommendedTasks.innerHTML = renderCards(c.recommended);
    DOM.postponeTasks.innerHTML = renderCards(c.postpone);
    DOM.completedTodayTasks.innerHTML = renderCards(c.completedToday);
    const any = c.critical.length + c.recommended.length + c.postpone.length + c.completedToday.length > 0;
    DOM.emptyState.style.display = (!any && !TaskState.isLoading) ? 'flex' : 'none';
}

function renderListView(tasks, view) {
    DOM.criticalGroup.style.display = DOM.recommendedGroup.style.display = DOM.postponeGroup.style.display = DOM.completedGroup.style.display = 'none';
    DOM.recommendedGroup.style.display = 'block';
    DOM.recommendedGroup.querySelector('.group-title').innerHTML = `<i class="fa-solid fa-list"></i> ${VIEW_TITLES[view]}`;
    const filtered = getTasksForView(tasks, view);
    DOM.recommendedTasks.innerHTML = renderCards(filtered);
    DOM.emptyState.style.display = (filtered.length === 0 && !TaskState.isLoading) ? 'flex' : 'none';
}

function renderCards(tasks) {
    return tasks.map(t => {
        const checked = t.completed ? 'checked' : '';
        const compClass = t.completed ? 'completed' : '';
        const overdue = isOverdue(t.dueDate) && !t.completed;
        const alarmHTML = t.alarmMinutes && t.alarmMinutes !== 'none' ? `<span class="task-meta-item alarm-indicator"><i class="fa-solid fa-bell"></i> ${t.alarmMinutes}min</span>` : '';
        return `
        <div class="task-card ${compClass}" data-task-id="${t.taskId}">
            <div class="task-checkbox ${checked}" onclick="event.stopPropagation(); window.toggleTaskCompletion('${t.taskId}')"></div>
            <div class="task-content" onclick="openEditModal('${t.taskId}')">
                <div class="task-title">${escapeHTML(t.title)}</div>
                <div class="task-meta">
                    <span class="priority-badge priority-${t.priority}">${t.priority==='alta'?'HÖG':t.priority==='media'?'MELLAN':'LÅG'}</span>
                    <span class="task-meta-item ${overdue?'overdue-badge':''}"><i class="fa-solid ${overdue?'fa-exclamation-circle':'fa-calendar'}"></i> ${formatDate(t.dueDate)} ${overdue?'(FÖRSENAD)':''}</span>
                    ${t.dueTime ? `<span class="task-meta-item"><i class="fa-solid fa-clock"></i> ${t.dueTime}</span>` : ''}
                    ${alarmHTML}
                    ${t.estimatedTime ? `<span class="task-meta-item"><i class="fa-solid fa-hourglass-half"></i> ${t.estimatedTime}min</span>` : ''}
                    ${(t.tags||[]).map(tg => `<span class="tag-chip">#${escapeHTML(tg)}</span>`).join('')}
                    ${t._score !== undefined ? `<span class="task-score">⚡${t._score}</span>` : ''}
                </div>
            </div>
            <div class="task-actions-inline">
                <button class="btn-edit" onclick="event.stopPropagation(); openEditModal('${t.taskId}')"><i class="fa-solid fa-pen-to-square"></i></button>
                <button class="btn-delete" onclick="event.stopPropagation(); confirmDeleteTask('${t.taskId}')"><i class="fa-solid fa-trash"></i></button>
            </div>
        </div>`;
    }).join('');
}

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
    DOM.taskAlarm.value = '15';
    DOM.modalDeleteSection.style.display = 'none';
    DOM.modalOverlay.classList.add('active');
    DOM.taskTitle.focus();
}

function openEditModal(taskId) {
    const t = TaskState.tasks.find(x => x.taskId === taskId);
    if (!t) return;
    DOM.modalTitle.textContent = 'Redigera uppgift';
    DOM.taskId.value = t.taskId;
    DOM.taskTitle.value = t.title || '';
    DOM.taskDescription.value = t.description || '';
    DOM.taskPriority.value = t.priority || 'media';
    DOM.taskCategory.value = t.category || 'personal';
    DOM.taskDueDate.value = t.dueDate || getTodayDate();
    DOM.taskDueTime.value = t.dueTime || '';
    DOM.taskRecurrence.value = t.recurrence || 'none';
    DOM.taskEstimatedTime.value = t.estimatedTime || 30;
    DOM.taskAlarm.value = t.alarmMinutes || 'none';
    DOM.taskTags.value = (t.tags || []).join(', ');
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
    const data = {
        title: DOM.taskTitle.value.trim(),
        description: DOM.taskDescription.value.trim(),
        priority: DOM.taskPriority.value,
        category: DOM.taskCategory.value,
        dueDate: DOM.taskDueDate.value,
        dueTime: DOM.taskDueTime.value || null,
        recurrence: DOM.taskRecurrence.value,
        estimatedTime: parseInt(DOM.taskEstimatedTime.value) || 30,
        alarmMinutes: DOM.taskAlarm.value,
        tagsInput: DOM.taskTags.value
    };
    if (!data.title || !data.dueDate) {
        showToast('Titel och datum krävs', 'error'); return;
    }
    const taskId = DOM.taskId.value;
    if (taskId) {
        const updates = { ...data }; delete updates.tagsInput; updates.tags = parseTags(data.tagsInput);
        await updateTask(taskId, updates);
        showToast('Uppgift uppdaterad', 'success');
    } else {
        await addTask(data);
        showToast('Uppgift skapad', 'success');
    }
    closeModal();
}

async function confirmDeleteTask(taskId) {
    const t = TaskState.tasks.find(x => x.taskId === taskId);
    if (!t) return;
    if (confirm(`Radera "${t.title}"?`)) {
        await deleteTask(taskId);
        closeModal();
        showToast('Uppgift raderad', 'info');
    }
}

function showToast(msg, type='info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<i class="fa-solid ${type==='success'?'fa-circle-check':type==='error'?'fa-circle-exclamation':'fa-circle-info'}"></i> ${escapeHTML(msg)}`;
    DOM.toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
}

function escapeHTML(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

window.renderUI = renderUI;
window.openNewTaskModal = openNewTaskModal;
window.openEditModal = openEditModal;
window.closeModal = closeModal;
window.handleFormSubmit = handleFormSubmit;
window.confirmDeleteTask = confirmDeleteTask;
window.showToast = showToast;
window.DOM = DOM;