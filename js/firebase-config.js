/**
 * firebase-config.js
 * Firebase-konfiguration och CRUD-operationer för Realtime Database.
 * 
 * INSTRUKTIONER:
 * 1. Skapa ett projekt på https://console.firebase.google.com
 * 2. Lägg till en Realtime Database (testläge eller produktion).
 * 3. Kopiera din konfiguration från "Projektinställningar > SDK" och klistra in nedan.
 * 4. Ersätt värdena i firebaseConfig med dina egna.
 */

// ==================== KONFIGURATION ====================
// 🔴 ERSÄTT dessa värden med ditt Firebase-projekts konfiguration
const firebaseConfig = {
  apiKey: "AIzaSyDLezJUZMmeLllsdEPCUVkDBKwwR6OuoD8",
  authDomain: "userbase-5061c.firebaseapp.com",
  databaseURL: "https://userbase-5061c-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "userbase-5061c",
  storageBucket: "userbase-5061c.firebasestorage.app",
  messagingSenderId: "414829360217",
  appId: "1:414829360217:web:21d0839ee0ccfbea336d48"
};

// ==================== INITIALISERING ====================
let db = null;
let userId = null;

/**
 * Initierar Firebase och returnerar databasreferensen.
 * Använder ett anonymt användar-ID baserat på localStorage för att slippa autentisering.
 */
function initFirebase() {
    try {
        const { initializeApp, getDatabase } = window.FirebaseModules;
        const app = initializeApp(firebaseConfig);
        db = getDatabase(app);

        // Unik ID per enhet/webbläsare (utan autentisering)
        userId = localStorage.getItem('taskflow_userId');
        if (!userId) {
            userId = 'user_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
            localStorage.setItem('taskflow_userId', userId);
        }

        console.log('✅ Firebase initierat. Användar-ID:', userId);
        return db;
    } catch (error) {
        console.error('❌ Fel vid initiering av Firebase:', error);
        return null;
    }
}

// ==================== REFERENSER ====================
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

// ==================== CRUD-OPERATIONER ====================

/**
 * Skapar en ny uppgift i Firebase.
 * @param {Object} taskData - Uppgiftsdata (utan taskId, genereras automatiskt).
 * @returns {Promise<string>} - ID för den skapade uppgiften.
 */
async function createTaskInFirebase(taskData) {
    if (!db) throw new Error('Firebase är inte initierat');
    const { ref, set } = window.FirebaseModules;
    const taskId = 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
    const taskRef = ref(db, `users/${userId}/tasks/${taskId}`);

    const taskWithMeta = {
        ...taskData,
        taskId: taskId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    };

    await set(taskRef, taskWithMeta);
    return taskId;
}

/**
 * Hämtar alla användarens uppgifter från Firebase.
 * @returns {Promise<Array>} - Array med uppgifter.
 */
async function fetchTasksFromFirebase() {
    if (!db) throw new Error('Firebase är inte initierat');
    const { ref, get } = window.FirebaseModules;
    const tasksRef = ref(db, `users/${userId}/tasks`);

    const snapshot = await get(tasksRef);
    if (snapshot.exists()) {
        const data = snapshot.val();
        return Object.values(data);
    }
    return [];
}

/**
 * Uppdaterar en befintlig uppgift i Firebase.
 * @param {string} taskId - Uppgiftens ID.
 * @param {Object} updates - Fält att uppdatera.
 */
async function updateTaskInFirebase(taskId, updates) {
    if (!db) throw new Error('Firebase är inte initierat');
    const { ref, update } = window.FirebaseModules;
    const taskRef = ref(db, `users/${userId}/tasks/${taskId}`);

    await update(taskRef, {
        ...updates,
        updatedAt: new Date().toISOString()
    });
}

/**
 * Tar bort en uppgift från Firebase.
 * @param {string} taskId - Uppgiftens ID.
 */
async function deleteTaskFromFirebase(taskId) {
    if (!db) throw new Error('Firebase är inte initierat');
    const { ref, remove } = window.FirebaseModules;
    const taskRef = ref(db, `users/${userId}/tasks/${taskId}`);

    await remove(taskRef);
}

/**
 * Lyssna på realtidsändringar i användarens uppgifter.
 * @param {Function} callback - Funktion som tar emot den uppdaterade arrayen med uppgifter.
 * @returns {Function} - Funktion för att avbryta prenumerationen.
 */
function listenToTasks(callback) {
    if (!db) {
        console.warn('Firebase är inte tillgängligt, använder endast localStorage');
        return () => {};
    }
    const { ref, onValue } = window.FirebaseModules;
    const tasksRef = ref(db, `users/${userId}/tasks`);

    const unsubscribe = onValue(tasksRef, (snapshot) => {
        if (snapshot.exists()) {
            const data = snapshot.val();
            callback(Object.values(data));
        } else {
            callback([]);
        }
    }, (error) => {
        console.error('Fel vid lyssning på ändringar:', error);
        // Fallback: ladda från localStorage
        const localTasks = loadTasksFromLocalStorage();
        callback(localTasks);
    });

    return unsubscribe;
}

// ==================== SYNKRONISERING ====================

/**
 * Synkroniserar väntande lokala ändringar med Firebase.
 * Körs när anslutning upptäcks.
 */
async function syncPendingChanges() {
    const pending = loadPendingChanges();
    if (pending.length === 0) return;

    console.log(`🔄 Synkroniserar ${pending.length} väntande ändringar...`);

    for (const change of pending) {
        try {
            switch (change.type) {
                case 'create':
                    await createTaskInFirebase(change.data);
                    break;
                case 'update':
                    await updateTaskInFirebase(change.taskId, change.data);
                    break;
                case 'delete':
                    await deleteTaskFromFirebase(change.taskId);
                    break;
            }
        } catch (error) {
            console.error('Fel vid synkronisering av ändring:', error);
            // Om det misslyckas, behåll i väntelistan
            return;
        }
    }

    // Rensa väntande efter lyckad synk
    clearPendingChanges();
    console.log('✅ Synkronisering klar');
}

/**
 * Sparar en väntande ändring i localStorage för senare synk.
 */
function addPendingChange(change) {
    const pending = loadPendingChanges();
    pending.push({ ...change, timestamp: Date.now() });
    localStorage.setItem('taskflow_pendingChanges', JSON.stringify(pending));
}

function loadPendingChanges() {
    const data = localStorage.getItem('taskflow_pendingChanges');
    return data ? JSON.parse(data) : [];
}

function clearPendingChanges() {
    localStorage.removeItem('taskflow_pendingChanges');
}

// ==================== LOKAL LAGRING ====================
const LOCAL_TASKS_KEY = 'taskflow_localTasks';

function saveTasksToLocalStorage(tasks) {
    localStorage.setItem(LOCAL_TASKS_KEY, JSON.stringify(tasks));
}

function loadTasksFromLocalStorage() {
    const data = localStorage.getItem(LOCAL_TASKS_KEY);
    return data ? JSON.parse(data) : [];
}

// ==================== ANSLUTNING ====================
function isOnline() {
    return navigator.onLine;
}

function updateConnectionStatus() {
    const syncStatus = document.getElementById('syncStatus');
    if (!syncStatus) return;

    const icon = syncStatus.querySelector('i');
    const span = syncStatus.querySelector('span');

    if (isOnline()) {
        icon.className = 'fa-solid fa-cloud';
        span.textContent = 'Ansluten';
        syncStatus.classList.remove('offline');
    } else {
        icon.className = 'fa-solid fa-cloud-arrow-down';
        span.textContent = 'Offline';
        syncStatus.classList.add('offline');
    }
}

// Lyssna på anslutningshändelser
window.addEventListener('online', () => {
    updateConnectionStatus();
    syncPendingChanges();
});

window.addEventListener('offline', () => {
    updateConnectionStatus();
});