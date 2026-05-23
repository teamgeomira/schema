/**
 * tasks.js
 * Globalt tillstånd och affärslogik.
 */
const TaskState = {
    tasks: [],
    currentView: 'today',
    searchQuery: '',
    isLoading: true,
    listeners: []
};

function subscribe(listener) {
    TaskState.listeners.push(listener);
    return () => { TaskState.listeners = TaskState.listeners.filter(l => l !== listener); };
}
function notifyStateChange() {
    TaskState.listeners.forEach(l => l(TaskState));
}

async function loadTasks() {
    TaskState.isLoading = true; notifyStateChange();
    try {
        if (isOnline()) {
            const tasks = await fetchTasksFromFirebase();
            TaskState.tasks = tasks;
            saveTasksToLocalStorage(tasks);
            await syncPendingChanges();
        } else {
            TaskState.tasks = loadTasksFromLocalStorage();
        }
    } catch(e) {
        TaskState.tasks = loadTasksFromLocalStorage();
    }
    TaskState.tasks = processRecurrences(TaskState.tasks);
    saveTasksToLocalStorage(TaskState.tasks);
    rescheduleAllAlarms(TaskState.tasks);
    TaskState.isLoading = false; notifyStateChange();
}

async function addTask(taskData) {
    const task = {
        ...taskData,
        taskId: generateId(),
        completed: false,
        completedDate: null,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        tags: parseTags(taskData.tagsInput || ''),
        estimatedTime: parseInt(taskData.estimatedTime) || 30,
        alarmMinutes: taskData.alarmMinutes || 'none',
        snoozeUntil: null
    };
    delete task.tagsInput;
    try {
        if (isOnline()) await createTaskInFirebase(task);
        else addPendingChange({ type:'create', data:task });
    } catch(e) { addPendingChange({ type:'create', data:task }); }
    TaskState.tasks.push(task);
    saveTasksToLocalStorage(TaskState.tasks);
    scheduleTaskAlarm(task);
    notifyStateChange();
    return task;
}

async function updateTask(taskId, updates) {
    const idx = TaskState.tasks.findIndex(t => t.taskId === taskId);
    if (idx === -1) return;
    TaskState.tasks[idx] = { ...TaskState.tasks[idx], ...updates, updatedAt: new Date().toISOString() };
    saveTasksToLocalStorage(TaskState.tasks);
    try {
        if (isOnline()) await updateTaskInFirebase(taskId, updates);
        else addPendingChange({ type:'update', taskId, data:updates });
    } catch(e) { addPendingChange({ type:'update', taskId, data:updates }); }
    // uppdatera larm
    const key = `alarm_${taskId}`;
    if (alarmTimers[key]) { clearTimeout(alarmTimers[key]); delete alarmTimers[key]; }
    scheduleTaskAlarm(TaskState.tasks[idx]);
    notifyStateChange();
}

async function deleteTask(taskId) {
    TaskState.tasks = TaskState.tasks.filter(t => t.taskId !== taskId);
    saveTasksToLocalStorage(TaskState.tasks);
    try {
        if (isOnline()) await deleteTaskFromFirebase(taskId);
        else addPendingChange({ type:'delete', taskId });
    } catch(e) { addPendingChange({ type:'delete', taskId }); }
    const key = `alarm_${taskId}`;
    if (alarmTimers[key]) { clearTimeout(alarmTimers[key]); delete alarmTimers[key]; }
    notifyStateChange();
}

async function toggleTaskCompletion(taskId) {
    const task = TaskState.tasks.find(t => t.taskId === taskId);
    if (!task) return;
    const now = new Date().toISOString();
    if (task.completed) {
        await updateTask(taskId, { completed: false, completedDate: null });
    } else {
        await updateTask(taskId, { completed: true, completedDate: getTodayDate() });
        if (task.recurrence && task.recurrence !== 'none') {
            const next = getNextRecurrenceDate(task.dueDate, task.recurrence);
            const newTask = { ...task, taskId: generateId(), dueDate: next, completed: false, completedDate: null, createdAt: now };
            try {
                if (isOnline()) await createTaskInFirebase(newTask);
                else addPendingChange({ type:'create', data:newTask });
            } catch(e) { addPendingChange({ type:'create', data:newTask }); }
            TaskState.tasks.push(newTask);
            saveTasksToLocalStorage(TaskState.tasks);
            scheduleTaskAlarm(newTask);
        }
    }
    notifyStateChange();
}

function processRecurrences(tasks) {
    const today = getTodayDate();
    tasks.forEach((task, i) => {
        if (task.completed || !task.recurrence || task.recurrence === 'none') return;
        if (isOverdue(task.dueDate)) {
            const next = getNextRecurrenceDate(task.dueDate, task.recurrence);
            if (next <= today) tasks[i] = { ...task, dueDate: next, updatedAt: new Date().toISOString() };
        }
    });
    return tasks;
}

function searchTasks(tasks, q) {
    if (!q) return tasks;
    q = q.toLowerCase();
    return tasks.filter(t => t.title.toLowerCase().includes(q) || (t.description||'').toLowerCase().includes(q) || (t.tags||[]).some(tg => tg.includes(q)));
}

function getProcessedTasks() {
    let tasks = TaskState.tasks.map(t => ({...t, _score: calculateTaskScore(t)}));
    if (TaskState.searchQuery) tasks = searchTasks(tasks, TaskState.searchQuery);
    return tasks;
}

function getStatistics() {
    const t = TaskState.tasks;
    const today = getTodayDate();
    const total = t.length, completed = t.filter(x => x.completed).length;
    const overdue = t.filter(x => isOverdue(x.dueDate) && !x.completed).length;
    const eff = total ? Math.round((completed/total)*100) : 0;
    return {
        total, completed, overdue, efficiency: eff,
        high: t.filter(x => x.priority==='alta' && !x.completed).length,
        medium: t.filter(x => x.priority==='media' && !x.completed).length,
        low: t.filter(x => x.priority==='baja' && !x.completed).length,
        todayCompleted: t.filter(x => x.completed && x.completedDate===today).length,
        todayTotal: t.filter(x => x.dueDate===today).length
    };
}

function parseTags(input) { return input ? input.split(',').map(s=>s.trim()).filter(Boolean) : []; }

// Global exponering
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