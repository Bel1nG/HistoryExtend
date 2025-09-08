// =======================================================
// FICHIER : background.js (Version Finale Corrigée)
// =======================================================

// --- Configuration ---
const CONFIG = {
  MAX_HISTORY_ITEMS: 1000,
  CLEANUP_PERIOD_MINUTES: 24 * 60,
  EXCLUDED_PROTOCOLS: [
    "chrome:",
    "chrome-extension:",
    "about:",
    "moz-extension:",
    "file:",
  ],
};

// --- Point d'entrée principal du Service Worker ---
chrome.history.onVisited.addListener(handleVisit);
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.url) {
    handleTabUpdate(tab);
  }
});

// --- Événements du Cycle de Vie ---
chrome.runtime.onInstalled.addListener((details) => {
  console.log(`🔒 Extension installée/mise à jour (${details.reason})`);
  initializeStorage();
  scheduleCleanup();
  createContextMenus();
});

chrome.runtime.onStartup.addListener(() => {
  console.log("✨ Navigateur démarré.");
});

// --- Écouteur pour les alarmes ---
// Cet écouteur est maintenant attaché au plus haut niveau.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "dailyCleanup") {
    cleanupOldVisits();
  }
});

// --- Fonctions de Tracking ---
function handleVisit(historyItem) {
  chrome.storage.local.get(["settings"], (result) => {
    const settings = result.settings || {};
    if (settings.enableTracking === false || !isValidUrl(historyItem.url))
      return;
    const visit = {
      id: generateId(),
      url: historyItem.url,
      title: historyItem.title || extractTitleFromUrl(historyItem.url),
      timestamp: historyItem.lastVisitTime || Date.now(),
      visitCount: 1,
      source: "history_api",
      incognito: false,
      isBlurred: false,
    };
    saveVisit(visit);
  });
}

function handleTabUpdate(tab) {
  if (!isValidUrl(tab.url)) return;
  chrome.storage.local.get(["settings"], (result) => {
    const settings = result.settings || {};
    if (settings.enableTracking === false) return;
    if (tab.incognito && settings.trackIncognito === false) return;
    const visit = {
      id: generateId(),
      url: tab.url,
      title: tab.title || extractTitleFromUrl(tab.url),
      timestamp: Date.now(),
      visitCount: 1,
      source: "tab_update",
      incognito: tab.incognito || false,
      favIconUrl: tab.favIconUrl || null,
      isBlurred: false,
    };
    saveVisit(visit);
  });
}

// --- Fonctions Utilitaires et de Gestion ---
function initializeStorage() {
  chrome.storage.local.get(["history", "settings"], (result) => {
    if (!result.history) {
      chrome.storage.local.set({
        history: [],
        settings: {
          enableTracking: true,
          maxItems: CONFIG.MAX_HISTORY_ITEMS,
          autoCleanup: true,
          trackIncognito: true,
        },
      });
    }
  });
}

function isValidUrl(url) {
  if (!url || typeof url !== "string" || url.length > 2048) return false;
  for (const protocol of CONFIG.EXCLUDED_PROTOCOLS) {
    if (url.startsWith(protocol)) return false;
  }
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

function extractTitleFromUrl(url) {
  try {
    const urlObj = new URL(url);
    const domain = urlObj.hostname.replace("www.", "");
    return domain;
  } catch {
    return "URL Invalide";
  }
}

function saveVisit(newVisit) {
  chrome.storage.local.get(["history", "settings"], (result) => {
    let history = result.history || [];
    const settings = result.settings || {};
    const recentVisitIndex = history.findIndex(
      (visit) =>
        visit.url === newVisit.url &&
        newVisit.timestamp - visit.timestamp < 300000
    );
    if (recentVisitIndex > -1) {
      history[recentVisitIndex].visitCount =
        (history[recentVisitIndex].visitCount || 1) + 1;
      history[recentVisitIndex].timestamp = newVisit.timestamp;
      history[recentVisitIndex].title = newVisit.title;
    } else {
      history.unshift(newVisit);
    }
    if (history.length > (settings.maxItems || CONFIG.MAX_HISTORY_ITEMS)) {
      history = history.slice(0, settings.maxItems || CONFIG.MAX_HISTORY_ITEMS);
    }
    chrome.storage.local.set({ history }, () => {
      if (chrome.runtime.lastError)
        console.error(
          "Erreur de sauvegarde:",
          chrome.runtime.lastError.message
        );
    });
  });
}

function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 7);
}

// --- Fonctions de Maintenance et Menus ---
function scheduleCleanup() {
  chrome.alarms.create("dailyCleanup", {
    periodInMinutes: CONFIG.CLEANUP_PERIOD_MINUTES,
  });
}

function cleanupOldVisits() {
  chrome.storage.local.get(["history", "settings"], (result) => {
    const settings = result.settings || {};
    if (!settings.autoCleanup) return;
    const history = result.history || [];
    const cleanupDays = settings.cleanupDays || 30;
    const timeLimit = Date.now() - cleanupDays * 24 * 60 * 60 * 1000;
    const cleanedHistory = history.filter(
      (visit) => visit.timestamp > timeLimit
    );
    if (cleanedHistory.length < history.length) {
      chrome.storage.local.set({ history: cleanedHistory });
      console.log(
        `🧹 Nettoyage: ${
          history.length - cleanedHistory.length
        } visites supprimées`
      );
    }
  });
}

function createContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "view-private-history",
      title: "📋 Voir l'historique privé",
      contexts: ["action"],
    });
    chrome.contextMenus.create({
      id: "clear-private-history",
      title: "🗑️ Effacer tout l'historique privé",
      contexts: ["action"],
    });
  });
}

chrome.contextMenus.onClicked.addListener((info) => {
  if (info.menuItemId === "view-private-history") {
    chrome.action.openPopup();
  } else if (info.menuItemId === "clear-private-history") {
    chrome.storage.local.set({ history: [] });
  }
});

// --- Communication avec le Frontend ---
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "getStats") {
    getHistoryStats().then(sendResponse);
    return true;
  }
  if (request.action === "updateSettings") {
    chrome.storage.local.set({ settings: request.settings }, () => {
      sendResponse({ success: true });
    });
    return true;
  }
});

async function getHistoryStats() {
  return new Promise((resolve) => {
    chrome.storage.local.get(["history"], (result) => {
      const history = result.history || [];
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      resolve({
        totalVisits: history.length,
        uniqueDomains: new Set(history.map((v) => extractDomain(v.url))).size,
        todayVisits: history.filter((v) => new Date(v.timestamp) >= today)
          .length,
      });
    });
  });
}
