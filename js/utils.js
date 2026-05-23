/**
 * utils.js
 * Allmänna hjälpfunktioner: datum, formatering, intelligent prioriteringsalgoritm.
 */

// ==================== DATUMFORMATERING ====================

/**
 * Hämtar dagens datum i formatet YYYY-MM-DD.
 */
function getTodayDate() {
    const now = new Date();
    return now.toISOString().split('T')[0];
}

/**
 * Formaterar ett ISO-datum till svenskt läsbart format.
 * @param {string} dateStr - Datum i format YYYY-MM-DD.
 * @returns {string} - Formaterat datum.
 */
function formatDate(dateStr) {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-');
    const date = new Date(year, month - 1, day);
    const options = { day: 'numeric', month: 'short', year: 'numeric' };
    return date.toLocaleDateString('sv-SE', options);
}

/**
 * Formaterar datum med veckodag.
 */
function formatDateFull(dateStr) {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-');
    const date = new Date(year, month - 1, day);
    const options = { weekday: 'long', day: 'numeric', month: 'long' };
    return date.toLocaleDateString('sv-SE', options);
}

/**
 * Beräknar dagar kvar till ett datum (positivt = dagar kvar, negativt = försenat).
 */
function daysUntil(dateStr) {
    if (!dateStr) return 0;
    const today = new Date(getTodayDate());
    const target = new Date(dateStr);
    const diffTime = target.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

/**
 * Kontrollerar om ett datum har passerat (är försenat).
 */
function isOverdue(dateStr) {
    return daysUntil(dateStr) < 0;
}

/**
 * Kontrollerar om ett datum är idag.
 */
function isToday(dateStr) {
    return dateStr === getTodayDate();
}

/**
 * Genererar nästa datum baserat på upprepning.
 * @param {string} currentDate - Nuvarande datum YYYY-MM-DD.
 * @param {string} recurrence - 'diaria', 'semanal', 'mensual' eller 'none'.
 * @returns {string} - Nytt datum YYYY-MM-DD.
 */
function getNextRecurrenceDate(currentDate, recurrence) {
    if (!currentDate || recurrence === 'none') return currentDate;

    const date = new Date(currentDate);

    switch (recurrence) {
        case 'diaria':
            date.setDate(date.getDate() + 1);
            break;
        case 'semanal':
            date.setDate(date.getDate() + 7);
            break;
        case 'mensual':
            date.setMonth(date.getMonth() + 1);
            break;
    }

    return date.toISOString().split('T')[0];
}

// ==================== INTELLIGENT PRIORITERINGSALGORITM ====================

/**
 * Beräknar en prioritetspoäng för en uppgift.
 * 
 * Faktorer som beaktas:
 * - Brådska: hur nära slutdatumet är (0-40 poäng)
 * - Grundprioritet: hög=30, mellan=20, låg=10
 * - Försening: straffpoäng för försenade dagar (0-30 extrapoäng)
 * - Beräknad tid: korta uppgifter får en liten fördel (0-5 poäng)
 * 
 * Max teoretisk poäng: ca 105 poäng
 * 
 * @param {Object} task - Uppgiftsobjekt.
 * @returns {number} - Prioritetsvärde (högre = mer brådskande).
 */
function calculateTaskScore(task) {
    if (task.completed) return -1; // Avklarade har ingen prioritet

    let score = 0;

    // 1. Grundprioritet
    const priorityMap = { alta: 30, media: 20, baja: 10 };
    score += priorityMap[task.priority] || 15;

    // 2. Brådska baserat på datum
    const daysRemaining = daysUntil(task.dueDate);

    if (daysRemaining < 0) {
        // Försenad: ökande straff (max 30 extrapoäng)
        const overduePenalty = Math.min(Math.abs(daysRemaining) * 3, 30);
        score += 30 + overduePenalty;
    } else if (daysRemaining === 0) {
        // Idag: maximal brådska
        score += 35;
    } else if (daysRemaining <= 1) {
        score += 25;
    } else if (daysRemaining <= 3) {
        score += 15;
    } else if (daysRemaining <= 7) {
        score += 8;
    } else {
        score += Math.max(0, 5 - Math.floor(daysRemaining / 7));
    }

    // 3. Beräknad tid: snabba uppgifter (<30 min) får liten bonus
    if (task.estimatedTime && task.estimatedTime <= 15) {
        score += 5;
    } else if (task.estimatedTime && task.estimatedTime <= 30) {
        score += 3;
    }

    // 4. Om den är återkommande och ska göras idag, liten extra boost
    if (task.recurrence && task.recurrence !== 'none' && isToday(task.dueDate)) {
        score += 5;
    }

    return Math.round(score);
}

/**
 * Klassificerar uppgifter i grupper baserat på poäng.
 * 
 * @param {Array} tasks - Lista med uppgifter.
 * @returns {Object} - Klassificerade uppgifter.
 */
function classifyTasks(tasks) {
    const today = getTodayDate();
    const scored = tasks
        .filter(t => !t.completed) // Ta bort avklarade från klassificeringen
        .map(t => ({ ...t, _score: calculateTaskScore(t) }))
        .sort((a, b) => b._score - a._score);

    const critical = [];    // Poäng >= 55
    const recommended = []; // Poäng 25-54
    const postpone = [];    // Poäng < 25

    for (const task of scored) {
        if (task._score >= 55) {
            critical.push(task);
        } else if (task._score >= 25) {
            recommended.push(task);
        } else {
            postpone.push(task);
        }
    }

    // Begränsa antalet rekommenderade per dag (undvik överbelastning)
    const MAX_DAILY_TASKS = 8;
    const allPriority = [...critical, ...recommended];

    // Om för många, flytta de med lägst poäng till "kan skjutas upp"
    if (allPriority.length > MAX_DAILY_TASKS) {
        const overflow = allPriority.splice(MAX_DAILY_TASKS);
        postpone.unshift(...overflow);
    }

    // Avklarade idag
    const completedToday = tasks.filter(t =>
        t.completed && t.completedDate === today
    );

    return {
        critical,
        recommended,
        postpone,
        completedToday,
        all: tasks
    };
}

/**
 * Hämtar uppgifter för en specifik vy.
 */
function getTasksForView(tasks, view) {
    const today = getTodayDate();

    switch (view) {
        case 'today':
            return tasks.filter(t => t.dueDate === today && !t.completed);
        case 'upcoming':
            return tasks.filter(t => t.dueDate > today && !t.completed)
                .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        case 'overdue':
            return tasks.filter(t => isOverdue(t.dueDate) && !t.completed)
                .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
        case 'completed':
            return tasks.filter(t => t.completed)
                .sort((a, b) => (b.completedDate || '').localeCompare(a.completedDate || ''));
        case 'all':
        default:
            return [...tasks].sort((a, b) => b._score - a._score);
    }
}

// ==================== SLUG / ID:N ====================
function generateId() {
    return 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
}

// ==================== DEBOUNCE ====================
function debounce(fn, delay = 300) {
    let timeout;
    return function (...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => fn.apply(this, args), delay);
    };
}

// ==================== EXPORT (för kompatibilitet) ====================
// I en modulär miljö skulle export användas, här använder vi window för vanilla JS
window.TaskFlowUtils = {
    getTodayDate,
    formatDate,
    formatDateFull,
    daysUntil,
    isOverdue,
    isToday,
    getNextRecurrenceDate,
    calculateTaskScore,
    classifyTasks,
    getTasksForView,
    generateId,
    debounce
};