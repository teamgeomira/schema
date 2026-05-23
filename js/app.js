/**
 * app.js
 * Applikationens startpunkt.
 * Initierar Firebase, laddar data, konfigurerar händelser och startar gränssnittet.
 */

// ==================== INITIALISERING ====================
async function initApp() {
    console.log('🚀 Startar TaskFlow...');

    // 1. Initiera Firebase
    const db = initFirebase();
    updateConnectionStatus();

    // 2. Prenumerera gränssnittet på tillståndsändringar
    subscribe((state) => {
        renderUI(state);
    });

    // 3. Konfigurera realtidslyssnare för Firebase
    setupRealtimeSync();

    // 4. Ladda uppgifter första gången
    await loadTasks();

    // 5. Konfigurera UI-händelser
    setupEventListeners();

    // 6. Dölj laddindikator
    document.getElementById('loadingSpinner').style.display = 'none';

    console.log('✅ TaskFlow redo.');
}

// ==================== REALTIDSSYNKRONISERING ====================
let unsubscribeFirebase = null;

function setupRealtimeSync() {
    if (unsubscribeFirebase) {
        unsubscribeFirebase();
    }

    if (isOnline()) {
        unsubscribeFirebase = listenToTasks((tasks) => {
            TaskState.tasks = tasks;
            saveTasksToLocalStorage(tasks);
            notifyStateChange();
        });
    }
}

// Återanslut när nätet kommer tillbaka
window.addEventListener('online', () => {
    updateConnectionStatus();
    setupRealtimeSync();
    syncPendingChanges().then(() => loadTasks());
    showToast('Anslutningen återupprättad', 'success');
});

window.addEventListener('offline', () => {
    updateConnectionStatus();
    if (unsubscribeFirebase) {
        unsubscribeFirebase();
        unsubscribeFirebase = null;
    }
    showToast('Offlineläge — ändringar synkroniseras senare', 'info');
});

// ==================== HÄNDELSELYSSNARE ====================
function setupEventListeners() {
    // Sidopanelens navigation
    DOM.navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const view = item.dataset.view;
            TaskState.currentView = view;
            notifyStateChange();

            // Stäng sidopanelen på mobilen
            if (window.innerWidth <= 768) {
                DOM.sidebar.classList.remove('open');
            }
        });
    });

    // Menyknapp mobil
    document.getElementById('menuBtn').addEventListener('click', () => {
        DOM.sidebar.classList.add('open');
    });

    // Stäng sidopanelen
    document.getElementById('sidebarToggle').addEventListener('click', () => {
        DOM.sidebar.classList.remove('open');
    });

    // Stäng sidopanelen vid klick utanför (mobil)
    document.addEventListener('click', (e) => {
        if (window.innerWidth <= 768 &&
            !DOM.sidebar.contains(e.target) &&
            e.target !== document.getElementById('menuBtn') &&
            !document.getElementById('menuBtn').contains(e.target)) {
            DOM.sidebar.classList.remove('open');
        }
    });

    // Knapp för ny uppgift
    document.getElementById('btnNewTask').addEventListener('click', openNewTaskModal);

    // Stäng modal
    document.getElementById('btnCloseModal').addEventListener('click', closeModal);
    document.getElementById('btnCancelTask').addEventListener('click', closeModal);
    DOM.modalOverlay.addEventListener('click', (e) => {
        if (e.target === DOM.modalOverlay) {
            closeModal();
        }
    });

    // Skicka formulär
    DOM.taskForm.addEventListener('submit', handleFormSubmit);

    // Radera uppgift från modal
    DOM.btnDeleteTask.addEventListener('click', () => {
        const taskId = DOM.taskId.value;
        if (taskId) {
            confirmDeleteTask(taskId);
        }
    });

    // Sök
    document.getElementById('btnSearch').addEventListener('click', () => {
        DOM.searchBar.style.display = 'flex';
        DOM.searchInput.focus();
    });

    document.getElementById('btnCloseSearch').addEventListener('click', () => {
        DOM.searchBar.style.display = 'none';
        DOM.searchInput.value = '';
        TaskState.searchQuery = '';
        notifyStateChange();
    });

    DOM.searchInput.addEventListener('input', debounce((e) => {
        TaskState.searchQuery = e.target.value;
        notifyStateChange();
    }, 250));

    // Escape-tangenten för att stänga modal och sökfält
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            if (DOM.modalOverlay.classList.contains('active')) {
                closeModal();
            }
            if (DOM.searchBar.style.display === 'flex') {
                DOM.searchBar.style.display = 'none';
                DOM.searchInput.value = '';
                TaskState.searchQuery = '';
                notifyStateChange();
            }
        }
        // Genväg: Ctrl+N för ny uppgift
        if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
            e.preventDefault();
            openNewTaskModal();
        }
    });

    // Periodisk synkronisering (var 5:e minut)
    setInterval(() => {
        if (isOnline()) {
            syncPendingChanges();
        }
    }, 5 * 60 * 1000);

    // Offline-persistens
    setupOfflinePersistence();
}

// ==================== OFFLINE-PERSISTENS ====================
function setupOfflinePersistence() {
    // Spara innan sidan stängs
    window.addEventListener('beforeunload', () => {
        saveTasksToLocalStorage(TaskState.tasks);
    });

    // Synka när nätet kommer tillbaka
    window.addEventListener('online', async () => {
        updateConnectionStatus();
        await syncPendingChanges();
        await loadTasks();
    });
}

// ==================== UPPSTART ====================
// Vänta tills Firebase SDK är tillgänglig
document.addEventListener('DOMContentLoaded', () => {
    const checkFirebase = setInterval(() => {
        if (window.FirebaseModules) {
            clearInterval(checkFirebase);
            initApp();
        }
    }, 100);

    // Timeout-säkerhet (10 sekunder)
    setTimeout(() => {
        clearInterval(checkFirebase);
        if (!window.FirebaseModules) {
            console.warn('⚠️ Firebase SDK laddade inte. Kör enbart med localStorage.');
            // Ren offline-funktion
            TaskState.isLoading = false;
            TaskState.tasks = loadTasksFromLocalStorage();
            notifyStateChange();
            setupEventListeners();
        }
    }, 10000);
});