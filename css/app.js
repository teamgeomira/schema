/**
 * app.js
 * Punto de entrada de la aplicación.
 * Inicializa Firebase, carga datos, configura eventos y arranca la UI.
 */

// ==================== INICIALIZACIÓN ====================
async function initApp() {
    console.log('🚀 Iniciando TaskFlow...');

    // 1. Inicializar Firebase
    const db = initFirebase();
    updateConnectionStatus();

    // 2. Suscribir la UI al estado
    subscribe((state) => {
        renderUI(state);
    });

    // 3. Configurar listeners de Firebase en tiempo real
    setupRealtimeSync();

    // 4. Cargar tareas iniciales
    await loadTasks();

    // 5. Configurar eventos de la interfaz
    setupEventListeners();

    // 6. Ocultar spinner inicial
    document.getElementById('loadingSpinner').style.display = 'none';

    console.log('✅ TaskFlow listo.');
}

// ==================== SINCRONIZACIÓN EN TIEMPO REAL ====================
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

// Reconectar cuando haya conexión
window.addEventListener('online', () => {
    updateConnectionStatus();
    setupRealtimeSync();
    syncPendingChanges().then(() => loadTasks());
    showToast('Conexión restablecida', 'success');
});

window.addEventListener('offline', () => {
    updateConnectionStatus();
    if (unsubscribeFirebase) {
        unsubscribeFirebase();
        unsubscribeFirebase = null;
    }
    showToast('Modo offline — los cambios se sincronizarán después', 'info');
});

// ==================== EVENT LISTENERS ====================
function setupEventListeners() {
    // Navegación del sidebar
    DOM.navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const view = item.dataset.view;
            TaskState.currentView = view;
            notifyStateChange();

            // Cerrar sidebar en móvil
            if (window.innerWidth <= 768) {
                DOM.sidebar.classList.remove('open');
            }
        });
    });

    // Botón menú móvil
    document.getElementById('menuBtn').addEventListener('click', () => {
        DOM.sidebar.classList.add('open');
    });

    // Botón cerrar sidebar
    document.getElementById('sidebarToggle').addEventListener('click', () => {
        DOM.sidebar.classList.remove('open');
    });

    // Cerrar sidebar al hacer clic fuera (móvil)
    document.addEventListener('click', (e) => {
        if (window.innerWidth <= 768 &&
            !DOM.sidebar.contains(e.target) &&
            e.target !== document.getElementById('menuBtn') &&
            !document.getElementById('menuBtn').contains(e.target)) {
            DOM.sidebar.classList.remove('open');
        }
    });

    // Botón nueva tarea
    document.getElementById('btnNewTask').addEventListener('click', openNewTaskModal);

    // Cerrar modal
    document.getElementById('btnCloseModal').addEventListener('click', closeModal);
    document.getElementById('btnCancelTask').addEventListener('click', closeModal);
    DOM.modalOverlay.addEventListener('click', (e) => {
        if (e.target === DOM.modalOverlay) {
            closeModal();
        }
    });

    // Enviar formulario
    DOM.taskForm.addEventListener('submit', handleFormSubmit);

    // Eliminar tarea desde modal
    DOM.btnDeleteTask.addEventListener('click', () => {
        const taskId = DOM.taskId.value;
        if (taskId) {
            confirmDeleteTask(taskId);
        }
    });

    // Búsqueda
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

    // Tecla Escape para cerrar modal y búsqueda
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
        // Atajo: Ctrl+N para nueva tarea
        if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
            e.preventDefault();
            openNewTaskModal();
        }
    });

    // Sincronización periódica (cada 5 minutos)
    setInterval(() => {
        if (isOnline()) {
            syncPendingChanges();
        }
    }, 5 * 60 * 1000);

    // Cerrar sesión en servicio workers y cache (opcional para PWA)
    setupOfflinePersistence();
}

// ==================== PERSISTENCIA OFFLINE AVANZADA ====================
function setupOfflinePersistence() {
    // Guardar antes de cerrar la página
    window.addEventListener('beforeunload', () => {
        saveTasksToLocalStorage(TaskState.tasks);
    });

    // Sincronizar al volver a estar en línea
    window.addEventListener('online', async () => {
        updateConnectionStatus();
        await syncPendingChanges();
        await loadTasks();
    });
}

// ==================== ARRANQUE ====================
// Esperar a que Firebase SDK esté disponible
document.addEventListener('DOMContentLoaded', () => {
    // Verificar que Firebase Modules esté cargado
    const checkFirebase = setInterval(() => {
        if (window.FirebaseModules) {
            clearInterval(checkFirebase);
            initApp();
        }
    }, 100);

    // Timeout de seguridad (10 segundos)
    setTimeout(() => {
        clearInterval(checkFirebase);
        if (!window.FirebaseModules) {
            console.warn('⚠️ Firebase SDK no cargó. Funcionando solo con localStorage.');
            // Funcionamiento offline puro
            TaskState.isLoading = false;
            TaskState.tasks = loadTasksFromLocalStorage();
            notifyStateChange();
            setupEventListeners();
        }
    }, 10000);
});