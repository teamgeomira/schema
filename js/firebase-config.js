/**
 * firebase-config.js
 * Firebase-konfiguration och CRUD för Realtime Database.
 * Använder din specifika projektkonfiguration.
 */

const firebaseConfig = {
    apiKey: "AIzaSyDLezJUZMmeLllsdEPCUVkDBKwwR6OuoD8",
    authDomain: "userbase-5061c.firebaseapp.com",
    databaseURL: "https://userbase-5061c-default-rtdb.europe-west1.firebasedatabase.app",
    projectId: "userbase-5061c",
    storageBucket: "userbase-5061c.firebasestorage.app",
    messagingSenderId: "414829360217",
    appId: "1:414829360217:web:21d0839ee0ccfbea336d48"
};

let db = null;
let userId = null;

function initFirebase() {
    try {
        const { initializeApp, getDatabase } = window.FirebaseModules;
        const app = initializeApp(firebaseConfig);
        db = getDatabase(app);
        userId = localStorage.getItem('taskflow_userId');
        if (!userId) {
            userId = 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            localStorage.setItem('taskflow_userId', userId);
        }
        console.log('✅ Firebase initierat. Användar-ID:', userId);
        return db;
    } catch (error) {
        console.error('❌ Firebase-initiering misslyckades:', error);
        return null;
    }
}

function getUserTasksRef() {
    if (!db) return null;
    const { ref } = window.FirebaseModules;
    return ref(db, `users/${userId}/tasks`);
}

function getTaskRef(taskId) {
    if (!db) return null;
    const { ref } = window.FirebaseModules;
    return ref(db, `users/${userId}/tasks/${taskId}`);
}

async function createTaskInFirebase(taskData) {
    if (!db) throw new Error('Firebase ej initierad');
    const { ref, set } = window.FirebaseModules;
    const taskId = 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    const taskRef = ref(db, `users/${userId}/tasks/${taskId}`);
    const taskWithMeta = { ...taskData, taskId, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    await set(taskRef, taskWithMeta);
    return taskId;
}

async function fetchTasksFromFirebase() {
    if (!db) throw new Error('Firebase ej initierad');
    const { ref, get } = window.FirebaseModules;
    const tasksRef = ref(db, `users/${userId}/tasks`);
    const snapshot = await get(tasksRef);
    if (snapshot.exists()) return Object.values(snapshot.val());
    return [];
}

async function updateTaskInFirebase(taskId, updates) {
    if (!db) throw new Error('Firebase ej initierad');
    const { ref, update } = window.FirebaseModules;
    const taskRef = ref(db, `users/${userId}/tasks/${taskId}`);
    await update(taskRef, { ...updates, updatedAt: new Date().toISOString() });
}

async function deleteTaskFromFirebase(taskId) {
    if (!db) throw new Error('Firebase ej initierad');
    const { ref, remove } = window.FirebaseModules;
    const taskRef = ref(db, `users/${userId}/tasks/${taskId}`);
    await remove(taskRef);
}

function listenToTasks(callback) {
    if (!db) {
        console.warn('Firebase ej tillgänglig, kör lokalt');
        return () => {};
    }
    const { ref, onValue } = window.FirebaseModules;
    const tasksRef = ref(db, `users/${userId}/tasks`);
    const unsubscribe = onValue(tasksRef, (snapshot) => {
        if (snapshot.exists()) {
            callback(Object.values(snapshot.val()));
        } else {
            callback([]);
        }
    }, (error) => {
        console.error('Lyssningsfel:', error);
        callback(loadTasksFromLocalStorage());
    });
    return unsubscribe;
}

// Synkronisering och offline-stöd
async function syncPendingChanges() {
    const pending = loadPendingChanges();
    if (pending.length === 0) return;
    console.log(`🔄 Synkroniserar ${pending.length} ändringar...`);
    for (const change of pending) {
        try {
            if (change.type === 'create') await createTaskInFirebase(change.data);
            else if (change.type === 'update') await updateTaskInFirebase(change.taskId, change.data);
            else if (change.type === 'delete') await deleteTaskFromFirebase(change.taskId);
        } catch (e) { return; }
    }
    clearPendingChanges();
    console.log('✅ Synk klar');
}

function addPendingChange(change) {
    const pending = loadPendingChanges();
    pending.push({ ...change, timestamp: Date.now() });
    localStorage.setItem('taskflow_pendingChanges', JSON.stringify(pending));
}
function loadPendingChanges() { return JSON.parse(localStorage.getItem('taskflow_pendingChanges') || '[]'); }
function clearPendingChanges() { localStorage.removeItem('taskflow_pendingChanges'); }

const LOCAL_TASKS_KEY = 'taskflow_localTasks';
function saveTasksToLocalStorage(tasks) { localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(tasks)); }
function loadTasksFromLocalStorage() { return JSON.parse(localStorage.getItem(LOCAL_TASKS_KEY) || '[]'); }

function isOnline() { return navigator.onLine; }
function updateConnectionStatus() {
    const el = document.getElementById('syncStatus');
    if (!el) return;
    const i = el.querySelector('i');
    const s = el.querySelector('span');
    if (isOnline()) { i.className = 'fa-solid fa-cloud'; s.textContent = 'Ansluten'; el.classList.remove('offline'); }
    else { i.className = 'fa-solid fa-cloud-arrow-down'; s.textContent = 'Offline'; el.classList.add('offline'); }
}
window.addEventListener('online', () => { updateConnectionStatus(); syncPendingChanges(); });
window.addEventListener('offline', () => { updateConnectionStatus(); });