/**
 * app.js
 * Start och periodisk kontroll av försenade uppgifter.
 */

let periodicCheckInterval = null;

async function initApp() {
    console.log('🚀 TaskFlow startar...');
    initFirebase();
    updateConnectionStatus();

    subscribe(renderUI);

    setupRealtimeSync();
    await loadTasks();

    setupEventListeners();
    document.getElementById('loadingSpinner').style.display = 'none';

    // Begär notis-tillstånd
    checkNotificationPermission();

    // Starta periodisk kontroll av akuta uppgifter
    startPeriodicOverdueCheck();

    console.log('✅ TaskFlow redo.');
}

function checkNotificationPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
        setTimeout(() => document.getElementById('notificationPermissionModal').classList.add('active'), 2000);
    }
}
function closeNotificationModal() {
    document.getElementById('notificationPermissionModal').classList.remove('active');
}
async function requestNotificationPermission() {
    closeNotificationModal();
    // Rättat: anropade tidigare sig själv i en oändlig loop (RangeError)
    const granted = ('Notification' in window) && (await Notification.requestPermission()) === 'granted';
    if (granted) {
        showToast('Notifikationer på!', 'success');
        rescheduleAllAlarms(TaskState.tasks);
    } else {
        showToast('Notifikationer avstängda', 'info');
    }
}
window.closeNotificationModal = closeNotificationModal;
window.requestNotificationPermission = requestNotificationPermission;

function startPeriodicOverdueCheck() {
    if (periodicCheckInterval) clearInterval(periodicCheckInterval);
    periodicCheckInterval = setInterval(() => {
        if (TaskState.isLoading) return;
        const overdue = TaskState.tasks.filter(t => isOverdue(t.dueDate) && !t.completed && (!t.snoozeUntil || new Date(t.snoozeUntil) < new Date()));
        if (overdue.length > 0) {
            // Ta den mest kritiska
            overdue.sort((a,b) => calculateTaskScore(b) - calculateTaskScore(a));
            const worst = overdue[0];
            showAlertPopup(worst);
            playAlarmSound();
        }
    }, 30000); // var 30:e sekund
}

function setupRealtimeSync() {
    let unsub;
    if (unsub) unsub();
    if (isOnline()) {
        unsub = listenToTasks(tasks => {
            TaskState.tasks = tasks;
            saveTasksToLocalStorage(tasks);
            rescheduleAllAlarms(tasks);
            notifyStateChange();
        });
    }
}

function setupEventListeners() {
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', e => {
            e.preventDefault();
            TaskState.currentView = item.dataset.view;
            notifyStateChange();
            if (window.innerWidth <= 768) DOM.sidebar.classList.remove('open');
        });
    });
    document.getElementById('menuBtn').addEventListener('click', () => DOM.sidebar.classList.add('open'));
    document.getElementById('sidebarToggle').addEventListener('click', () => DOM.sidebar.classList.remove('open'));
    document.getElementById('btnNewTask').addEventListener('click', openNewTaskModal);
    document.getElementById('btnCloseModal').addEventListener('click', closeModal);
    document.getElementById('btnCancelTask').addEventListener('click', closeModal);
    DOM.modalOverlay.addEventListener('click', e => { if (e.target === DOM.modalOverlay) closeModal(); });
    DOM.taskForm.addEventListener('submit', handleFormSubmit);
    DOM.btnDeleteTask.addEventListener('click', () => {
        if (DOM.taskId.value) confirmDeleteTask(DOM.taskId.value);
    });
    document.getElementById('btnSearch').addEventListener('click', () => {
        DOM.searchBar.style.display = 'flex'; DOM.searchInput.focus();
    });
    document.getElementById('btnCloseSearch').addEventListener('click', () => {
        DOM.searchBar.style.display = 'none'; DOM.searchInput.value = ''; TaskState.searchQuery = ''; notifyStateChange();
    });
    DOM.searchInput.addEventListener('input', debounce(e => { TaskState.searchQuery = e.target.value; notifyStateChange(); }, 250));
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape') {
            if (DOM.modalOverlay.classList.contains('active')) closeModal();
            if (DOM.searchBar.style.display === 'flex') { DOM.searchBar.style.display = 'none'; DOM.searchInput.value = ''; TaskState.searchQuery = ''; notifyStateChange(); }
        }
        if ((e.ctrlKey||e.metaKey) && e.key === 'n') { e.preventDefault(); openNewTaskModal(); }
    });

    window.addEventListener('online', async () => { updateConnectionStatus(); setupRealtimeSync(); await syncPendingChanges(); await loadTasks(); });
    window.addEventListener('offline', () => { updateConnectionStatus(); });
    window.addEventListener('beforeunload', () => saveTasksToLocalStorage(TaskState.tasks));
}

// Starta
document.addEventListener('DOMContentLoaded', () => {
    const check = setInterval(() => {
        if (window.FirebaseModules) { clearInterval(check); initApp(); }
    }, 100);
    setTimeout(() => { clearInterval(check); if (!window.FirebaseModules) { console.warn('Firebase laddades inte, kör offline'); TaskState.isLoading = false; TaskState.tasks = loadTasksFromLocalStorage(); notifyStateChange(); setupEventListeners(); } }, 10000);
});