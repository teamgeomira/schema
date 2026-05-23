/**
 * tasks.js
 * Affärslogik och globalt tillstånd för uppgifter.
 * Mönster: Centraliserat tillstånd med händelsesystem.
 */

// ==================== GLOBALT TILLSTÅND ====================
const TaskState = {
    tasks: [],
    currentView: 'today',
    currentFilter: null,
    searchQuery: '',
    isLoading: true,
    listeners: [] // Prenumeranter för reaktiv rendering
};

/**
 * Prenumerera på tillståndsändringar.
 */
function subscribe(listener) {
    TaskState.listeners.push(listener);
    return () => {
        TaskState.listeners = TaskState.listeners.filter(l => l !== listener);
    };
}

/**
 * Meddela alla prenumeranter att tillståndet har ändrats.
 */
function notifyStateChange() {
    TaskState.listeners.forEach(listener => listener(TaskState));
}

// ==================== UPPGIFTSHANTERING ====================

/**
 * Ladda uppgifter från Firebase (med fallback till localStorage).
 */
async function loadTasks() {
    TaskState.isLoading = true;
    notifyStateChange();

    try {
        if (isOnline()) {
            const tasks = await fetchTasksFromFirebase();
            TaskState.tasks = tasks;
            saveTasksToLocalStorage(tasks);
            // Synkronisera väntande ändringar
            await syncPendingChanges();
        } else {
            TaskState.tasks = loadTasksFromLocalStorage();
        }
    } catch (error) {
        console.warn('Använder lokal lagring:', error.message);
        TaskState.tasks = loadTasksFromLocalStorage();
    }

    // Bearbeta automatiskt återkommande uppgifter
    TaskState.tasks = processRecurrences(TaskState.tasks);
    saveTasksToLocalStorage(TaskState.tasks);

    TaskState.isLoading = false;
    notifyStateChange();
}

/**
 * Skapa en ny uppgift och spara i Firebase och localStorage.
 */
async function addTask(taskData) {
    const task = {
        ...taskData,
        taskId: generateId(),
        completed: false,
        completedDate: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        tags: parseTags(taskData.tagsInput || ''),
        estimatedTime: parseInt(taskData.estimatedTime) || 30
    };

    // Ta bort temporärt fält
    delete task.tagsInput;

    try {
        if (isOnline()) {
            await createTaskInFirebase(task);
        } else {
            addPendingChange({ type: 'create', data: task });
        }
        TaskState.tasks.push(task);
        saveTasksToLocalStorage(TaskState.tasks);
        notifyStateChange();
        return task;
    } catch (error) {
        console.error('Kunde inte skapa uppgift:', error);
        // Spara lokalt som fallback
        TaskState.tasks.push(task);
        saveTasksToLocalStorage(TaskState.tasks);
        addPendingChange({ type: 'create', data: task });
        notifyStateChange();
        return task;
    }
}

/**
 * Uppdatera en befintlig uppgift.
 */
async function updateTask(taskId, updates) {
    const index = TaskState.tasks.findIndex(t => t.taskId === taskId);
    if (index === -1) return;

    const updatedTask = { ...TaskState.tasks[index], ...updates, updatedAt: new Date().toISOString() };
    TaskState.tasks[index] = updatedTask;
    saveTasksToLocalStorage(TaskState.tasks);

    try {
        if (isOnline()) {
            await updateTaskInFirebase(taskId, updates);
        } else {
            addPendingChange({ type: 'update', taskId, data: updates });
        }
    } catch (error) {
        addPendingChange({ type: 'update', taskId, data: updates });
    }

    notifyStateChange();
    return updatedTask;
}

/**
 * Ta bort en uppgift.
 */
async function deleteTask(taskId) {
    TaskState.tasks = TaskState.tasks.filter(t => t.taskId !== taskId);
    saveTasksToLocalStorage(TaskState.tasks);

    try {
        if (isOnline()) {
            await deleteTaskFromFirebase(taskId);
        } else {
            addPendingChange({ type: 'delete', taskId });
        }
    } catch (error) {
        addPendingChange({ type: 'delete', taskId });
    }

    notifyStateChange();
}

/**
 * Växla slutförd/ej slutförd för en uppgift.
 */
async function toggleTaskCompletion(taskId) {
    const task = TaskState.tasks.find(t => t.taskId === taskId);
    if (!task) return;

    const now = new Date().toISOString();
    const today = getTodayDate();

    if (task.completed) {
        // Avmarkera
        await updateTask(taskId, { completed: false, completedDate: null });
    } else {
        // Markera som slutförd
        await updateTask(taskId, { completed: true, completedDate: today });

        // Om uppgiften är återkommande, skapa nästa instans
        if (task.recurrence && task.recurrence !== 'none') {
            const nextDate = getNextRecurrenceDate(task.dueDate, task.recurrence);
            const newTaskData = {
                ...task,
                taskId: generateId(),
                dueDate: nextDate,
                completed: false,
                completedDate: null,
                createdAt: now,
                updatedAt: now
            };
            delete newTaskData._score;

            try {
                if (isOnline()) {
                    await createTaskInFirebase(newTaskData);
                } else {
                    addPendingChange({ type: 'create', data: newTaskData });
                }
                TaskState.tasks.push(newTaskData);
                saveTasksToLocalStorage(TaskState.tasks);
            } catch (error) {
                TaskState.tasks.push(newTaskData);
                saveTasksToLocalStorage(TaskState.tasks);
                addPendingChange({ type: 'create', data: newTaskData });
            }
        }
    }

    notifyStateChange();
}

// ==================== BEARBETA ÅTERKOMMANDE UPPGIFTER ====================

/**
 * Generera automatiskt instanser av återkommande uppgifter som har passerat.
 */
function processRecurrences(tasks) {
    const today = getTodayDate();
    const newTasks = [];
    const processed = new Set();

    for (const task of tasks) {
        if (task.completed || !task.recurrence || task.recurrence === 'none') continue;
        if (processed.has(task.taskId)) continue;
        processed.add(task.taskId);

        let currentDate = task.dueDate;
        const nextDate = getNextRecurrenceDate(currentDate, task.recurrence);

        // Om uppgiften är försenad och inte slutförd, flytta fram datumet
        if (isOverdue(currentDate) && nextDate <= today) {
            const updatedTask = { ...task, dueDate: nextDate, updatedAt: new Date().toISOString() };
            const idx = tasks.findIndex(t => t.taskId === task.taskId);
            if (idx !== -1) {
                tasks[idx] = updatedTask;
            }
        }
    }

    return tasks;
}

// ==================== SÖK OCH FILTER ====================

/**
 * Filtrera uppgifter baserat på söktext.
 */
function searchTasks(tasks, query) {
    if (!query || query.trim() === '') return tasks;
    const q = query.toLowerCase().trim();
    return tasks.filter(task =>
        task.title.toLowerCase().includes(q) ||
        (task.description && task.description.toLowerCase().includes(q)) ||
        (task.tags && task.tags.some(tag => tag.toLowerCase().includes(q))) ||
        (task.category && task.category.toLowerCase().includes(q))
    );
}

/**
 * Hämta bearbetade uppgifter för den aktuella vyn.
 */
function getProcessedTasks() {
    let tasks = [...TaskState.tasks];

    // Applicera sökning
    if (TaskState.searchQuery) {
        tasks = searchTasks(tasks, TaskState.searchQuery);
    }

    // Beräkna poäng för sortering
    tasks = tasks.map(t => ({ ...t, _score: calculateTaskScore(t) }));

    return tasks;
}

// ==================== STATISTIK ====================
function getStatistics() {
    const tasks = TaskState.tasks;
    const today = getTodayDate();

    const total = tasks.length;
    const completed = tasks.filter(t => t.completed).length;
    const overdue = tasks.filter(t => isOverdue(t.dueDate) && !t.completed).length;
    const efficiency = total > 0 ? Math.round((completed / total) * 100) : 0;

    const high = tasks.filter(t => t.priority === 'alta' && !t.completed).length;
    const medium = tasks.filter(t => t.priority === 'media' && !t.completed).length;
    const low = tasks.filter(t => t.priority === 'baja' && !t.completed).length;

    const todayTasks = tasks.filter(t => t.dueDate === today);
    const todayCompleted = todayTasks.filter(t => t.completed).length;
    const todayTotal = todayTasks.length;

    return {
        total, completed, overdue, efficiency,
        high, medium, low,
        todayCompleted, todayTotal
    };
}

// ==================== PARSA TAGGS ====================
function parseTags(tagsInput) {
    if (!tagsInput || typeof tagsInput !== 'string') return [];
    return tagsInput
        .split(',')
        .map(t => t.trim())
        .filter(t => t.length > 0)
        .map(t => t.toLowerCase().replace(/\s+/g, '-'));
}

// Exponera globalt
window.TaskState = TaskState;
window.loadTasks = loadTasks;
window.addTask = addTask;
window.updateTask = updateTask;
window.deleteTask = deleteTask;
window.toggleTaskCompletion = toggleTaskCompletion;
window.getProcessedTasks = getProcessedTasks;
window.getStatistics = getStatistics;
window.subscribe = subscribe;
window.notifyStateChange = notifyStateChange;