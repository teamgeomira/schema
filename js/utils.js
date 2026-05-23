/**
 * utils.js
 * Verktyg: datum, prioriteringsalgoritm, ljud, notiser.
 */

// ==================== DATUM ====================
function getTodayDate() { return new Date().toISOString().split('T')[0]; }
function formatDate(dateStr) {
    if (!dateStr) return '';
    const [y,m,d] = dateStr.split('-');
    return new Date(y, m-1, d).toLocaleDateString('sv-SE', { day:'numeric', month:'short', year:'numeric' });
}
function formatDateFull(dateStr) {
    if (!dateStr) return '';
    const [y,m,d] = dateStr.split('-');
    return new Date(y, m-1, d).toLocaleDateString('sv-SE', { weekday:'long', day:'numeric', month:'long' });
}
function daysUntil(dateStr) {
    if (!dateStr) return 0;
    const today = new Date(getTodayDate());
    const target = new Date(dateStr);
    return Math.ceil((target - today) / (1000*60*60*24));
}
function isOverdue(dateStr) { return daysUntil(dateStr) < 0; }
function isToday(dateStr) { return dateStr === getTodayDate(); }
function getNextRecurrenceDate(currentDate, recurrence) {
    if (!currentDate || recurrence === 'none') return currentDate;
    const d = new Date(currentDate);
    if (recurrence === 'diaria') d.setDate(d.getDate()+1);
    else if (recurrence === 'semanal') d.setDate(d.getDate()+7);
    else if (recurrence === 'mensual') d.setMonth(d.getMonth()+1);
    return d.toISOString().split('T')[0];
}

// ==================== PRIORITERINGSALGORITM ====================
function calculateTaskScore(task) {
    if (task.completed) return -1;
    let score = 0;
    const prioMap = { alta:30, media:20, baja:10 };
    score += prioMap[task.priority] || 15;
    const days = daysUntil(task.dueDate);
    if (days < 0) {
        const penalty = Math.min(Math.abs(days)*3, 30);
        score += 30 + penalty;
    } else if (days === 0) score += 35;
    else if (days <= 1) score += 25;
    else if (days <= 3) score += 15;
    else if (days <= 7) score += 8;
    else score += Math.max(0, 5 - Math.floor(days/7));
    if (task.estimatedTime && task.estimatedTime <= 15) score += 5;
    else if (task.estimatedTime && task.estimatedTime <= 30) score += 3;
    if (task.recurrence && task.recurrence !== 'none' && isToday(task.dueDate)) score += 5;
    return Math.round(score);
}

function classifyTasks(tasks) {
    const today = getTodayDate();
    const scored = tasks.filter(t => !t.completed).map(t => ({...t, _score: calculateTaskScore(t)})).sort((a,b) => b._score - a._score);
    const critical = [], recommended = [], postpone = [];
    scored.forEach(t => {
        if (t._score >= 55) critical.push(t);
        else if (t._score >= 25) recommended.push(t);
        else postpone.push(t);
    });
    const MAX = 8;
    const allPrio = [...critical, ...recommended];
    if (allPrio.length > MAX) postpone.unshift(...allPrio.splice(MAX));
    const completedToday = tasks.filter(t => t.completed && t.completedDate === today);
    return { critical, recommended, postpone, completedToday, all: tasks };
}

function getTasksForView(tasks, view) {
    const today = getTodayDate();
    switch(view) {
        case 'today': return tasks.filter(t => t.dueDate === today && !t.completed);
        case 'upcoming': return tasks.filter(t => t.dueDate > today && !t.completed).sort((a,b)=> a.dueDate.localeCompare(b.dueDate));
        case 'overdue': return tasks.filter(t => isOverdue(t.dueDate) && !t.completed).sort((a,b)=> a.dueDate.localeCompare(b.dueDate));
        case 'completed': return tasks.filter(t => t.completed).sort((a,b)=> (b.completedDate||'').localeCompare(a.completedDate||''));
        default: return [...tasks].sort((a,b)=> (b._score||0) - (a._score||0));
    }
}

// ==================== LJUD & NOTISER ====================
let audioCtx = null;
function playAlarmSound() {
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(800, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.5);
        osc.connect(gain); gain.connect(audioCtx.destination);
        osc.start(); osc.stop(audioCtx.currentTime + 0.5);
    } catch(e) { console.warn('Ljud ej tillgängligt'); }
}

let alarmTimers = {};
function scheduleTaskAlarm(task) {
    if (!task.alarmMinutes || task.alarmMinutes === 'none' || task.completed) return;
    const key = `alarm_${task.taskId}`;
    if (alarmTimers[key]) clearTimeout(alarmTimers[key]);

    const now = Date.now();
    let targetTime;
    if (task.dueTime) targetTime = new Date(`${task.dueDate}T${task.dueTime}`).getTime();
    else targetTime = new Date(`${task.dueDate}T09:00:00`).getTime();
    const alarmOffset = parseInt(task.alarmMinutes) * 60 * 1000;
    const triggerTime = targetTime - alarmOffset;
    const delay = triggerTime - now;
    if (delay <= 0) return; // redan passerat
    alarmTimers[key] = setTimeout(() => {
        triggerAlarm(task);
        delete alarmTimers[key];
    }, delay);
    console.log(`⏰ Larm schemalagt: ${task.title} om ${Math.round(delay/60000)} min`);
}

function triggerAlarm(task) {
    // Ljud
    playAlarmSound();
    // Webnotis
    if ('Notification' in window && Notification.permission === 'granted') {
        const prio = task.priority === 'alta' ? '🔴' : task.priority === 'media' ? '🟡' : '🟢';
        new Notification(`⏰ ${task.title}`, {
            body: `${prio} ${formatDate(task.dueDate)}${task.dueTime ? ' kl. '+task.dueTime : ''}`,
            icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text y=".9em" font-size="90">⚡</text></svg>',
            tag: `taskflow-${task.taskId}`,
            requireInteraction: true
        });
    }
    // Toast
    showToast(`⏰ ${task.title}`, 'alarm');
    // Om uppgiften är försenad, visa popup
    if (isOverdue(task.dueDate) && !task.completed) {
        showAlertPopup(task);
    }
}

function cancelAllAlarms() {
    Object.values(alarmTimers).forEach(t => clearTimeout(t));
    alarmTimers = {};
}
function rescheduleAllAlarms(tasks) {
    cancelAllAlarms();
    tasks.forEach(t => { if (!t.completed) scheduleTaskAlarm(t); });
}

// Larm-popup (överlagring)
function showAlertPopup(task) {
    const overlay = document.getElementById('alertPopupOverlay');
    const body = document.getElementById('alertPopupBody');
    body.innerHTML = `
        <strong>${task.title}</strong><br>
        <small>${task.description || 'Ingen beskrivning'}</small><br>
        <span class="overdue-badge">Försenad sedan ${formatDate(task.dueDate)}</span>
    `;
    overlay.classList.add('active');
    // Koppla knappar
    document.getElementById('btnSnoozeAlarm').onclick = () => {
        overlay.classList.remove('active');
        task.snoozeUntil = new Date(Date.now() + 15*60*1000).toISOString();
        updateTask(task.taskId, { snoozeUntil: task.snoozeUntil });
    };
    document.getElementById('btnDismissAlarm').onclick = () => {
        overlay.classList.remove('active');
        toggleTaskCompletion(task.taskId); // eller bara stäng
    };
}

// ==================== ÖVRIGT ====================
function generateId() { return 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2,6); }
function debounce(fn, d=300) { let t; return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), d); }; }

window.TaskFlowUtils = { getTodayDate, formatDate, formatDateFull, daysUntil, isOverdue, isToday, getNextRecurrenceDate, calculateTaskScore, classifyTasks, getTasksForView, scheduleTaskAlarm, triggerAlarm, cancelAllAlarms, rescheduleAllAlarms, showAlertPopup, generateId, debounce };