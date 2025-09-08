// --- Variables globales pour stocker les instances des graphiques ---
let topDomainsChart = null;
let activityByHourChart = null;

// Initialisation de la page des options
document.addEventListener("DOMContentLoaded", () => {
  loadSettings();
  loadStatsAndCharts();
  setupEventListeners();
});

// Configuration des écouteurs d'événements
function setupEventListeners() {
  // Switches
  document
    .getElementById("enable-tracking")
    .addEventListener("change", saveSettings);
  document
    .getElementById("track-incognito")
    .addEventListener("change", saveSettings);
  document
    .getElementById("auto-cleanup")
    .addEventListener("change", saveSettings);

  // Inputs numériques
  document.getElementById("max-items").addEventListener("change", saveSettings);
  document
    .getElementById("cleanup-days")
    .addEventListener("change", saveSettings);

  // Boutons d'action
  document
    .getElementById("export-btn")
    .addEventListener("click", exportHistory);
  document.getElementById("backup-btn").addEventListener("click", createBackup);
  document.getElementById("clear-btn").addEventListener("click", clearHistory);
  // --- NOUVEAUX ÉCOUTEURS AJOUTÉS ---
  document.getElementById("import-btn").addEventListener("click", () => {
    // Déclenche le clic sur l'input de fichier caché
    document.getElementById("import-file-input").click();
  });

  document
    .getElementById("import-file-input")
    .addEventListener("change", importBackup);
}

// Chargement des paramètres
function loadSettings() {
  chrome.storage.local.get(["settings"], (result) => {
    const settings = result.settings || getDefaultSettings();

    document.getElementById("enable-tracking").checked =
      settings.enableTracking;
    document.getElementById("track-incognito").checked =
      settings.trackIncognito;
    document.getElementById("auto-cleanup").checked = settings.autoCleanup;
    document.getElementById("max-items").value = settings.maxItems;
    document.getElementById("cleanup-days").value = settings.cleanupDays || 30;
  });
}

// Paramètres par défaut
function getDefaultSettings() {
  return {
    enableTracking: true,
    trackIncognito: true,
    autoCleanup: true,
    maxItems: 1000,
    cleanupDays: 30,
  };
}

// Sauvegarde des paramètres
function saveSettings() {
  const settings = {
    enableTracking: document.getElementById("enable-tracking").checked,
    trackIncognito: document.getElementById("track-incognito").checked,
    autoCleanup: document.getElementById("auto-cleanup").checked,
    maxItems: parseInt(document.getElementById("max-items").value),
    cleanupDays: parseInt(document.getElementById("cleanup-days").value),
  };

  chrome.storage.local.set({ settings }, () => {
    showNotification("Paramètres sauvegardés avec succès", "success");

    // Informer le service worker des changements
    chrome.runtime.sendMessage({
      action: "updateSettings",
      settings: settings,
    });
  });
}

// Chargement des statistiques
// --- FONCTION PRINCIPALE MISE À JOUR ---
function loadStatsAndCharts() {
  chrome.storage.local.get(["history"], (result) => {
    const history = result.history || [];

    // 1. Calcul des statistiques simples (inchangé)
    const totalVisits = history.length;
    const uniqueDomains = new Set(
      history.map((visit) => extractDomain(visit.url))
    ).size;
    const dataSize = new Blob([JSON.stringify(history)]).size;
    const sizeInMB = dataSize / (1024 * 1024);
    const oldestVisit =
      history.length > 0
        ? Math.min(...history.map((v) => v.timestamp))
        : Date.now();
    const daysTracking = Math.ceil(
      (Date.now() - oldestVisit) / (1000 * 60 * 60 * 24)
    );

    animateCounter("total-visits", totalVisits);
    animateCounter("unique-domains", uniqueDomains);
    animateCounter("storage-used", sizeInMB, true);
    animateCounter("days-tracking", daysTracking);

    // 2. Calcul des données pour les graphiques
    const topDomainsData = getTopDomains(history, 5);
    const activityByHourData = getActivityByHour(history);

    // 3. Dessiner les graphiques
    renderTopDomainsChart(topDomainsData);
    renderActivityByHourChart(activityByHourData);
  });
}

// --- NOUVELLES FONCTIONS D'ANALYSE DE DONNÉES ---

function getTopDomains(history, limit) {
  const domainCounts = history.reduce((acc, visit) => {
    const domain = extractDomain(visit.url);
    if (domain && domain !== "unknown") {
      acc[domain] = (acc[domain] || 0) + 1;
    }
    return acc;
  }, {});

  return Object.entries(domainCounts)
    .sort(([, a], [, b]) => b - a)
    .slice(0, limit);
}

function getActivityByHour(history) {
  // Crée un tableau de 24 zéros [0, 0, ..., 0]
  const hourlyCounts = Array(24).fill(0);

  history.forEach((visit) => {
    const hour = new Date(visit.timestamp).getHours();
    hourlyCounts[hour]++;
  });

  return hourlyCounts;
}

// --- NOUVELLES FONCTIONS DE RENDU DES GRAPHIQUES ---

function renderTopDomainsChart(data) {
  const ctx = document.getElementById("topDomainsChart").getContext("2d");

  // Détruire l'ancien graphique s'il existe (pour les rechargements)
  if (topDomainsChart) {
    topDomainsChart.destroy();
  }

  topDomainsChart = new Chart(ctx, {
    type: "doughnut", // Type de graphique
    data: {
      labels: data.map((item) => item[0]), // Noms des domaines
      datasets: [
        {
          label: "Visites",
          data: data.map((item) => item[1]), // Nombre de visites
          backgroundColor: [
            "#667eea",
            "#764ba2",
            "#4ecdc4",
            "#ff6b6b",
            "#feca57",
          ],
          borderColor: "rgba(255, 255, 255, 0.5)",
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      plugins: {
        legend: {
          position: "right",
          labels: { color: "#4a5568" },
        },
      },
    },
  });
}

function renderActivityByHourChart(data) {
  const ctx = document.getElementById("activityByHourChart").getContext("2d");

  if (activityByHourChart) {
    activityByHourChart.destroy();
  }

  activityByHourChart = new Chart(ctx, {
    type: "bar", // Type de graphique
    data: {
      labels: Array.from({ length: 24 }, (_, i) => `${i}h`), // [ "0h", "1h", ..., "23h" ]
      datasets: [
        {
          label: "Nombre de visites",
          data: data,
          backgroundColor: "rgba(102, 126, 234, 0.6)",
          borderColor: "rgba(102, 126, 234, 1)",
          borderWidth: 1,
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      scales: {
        y: {
          beginAtZero: true,
          ticks: { color: "#718096" },
          grid: { color: "rgba(226, 232, 240, 0.5)" },
        },
        x: { ticks: { color: "#718096" }, grid: { display: false } },
      },
      plugins: {
        legend: { display: false },
      },
    },
  });
}

// Animation des compteurs
function animateCounter(elementId, targetValue, isDecimal = false) {
  const element = document.getElementById(elementId);
  if (!element) return;

  // CORRIGÉ: S'assurer que les valeurs sont des nombres
  const target = parseFloat(targetValue) || 0;
  const start = parseFloat(element.textContent) || 0;

  const duration = 1500;
  const increment = (target - start) / (duration / 16);
  let currentValue = start;

  const timer = setInterval(() => {
    currentValue += increment;
    if (
      (increment > 0 && currentValue >= target) ||
      (increment < 0 && currentValue <= target)
    ) {
      currentValue = target;
      clearInterval(timer);
    }

    element.textContent = isDecimal
      ? currentValue.toFixed(2)
      : Math.floor(currentValue);
  }, 16);
}

// Extraction du domaine
function extractDomain(url) {
  try {
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return "unknown";
  }
}

// Exportation de l'historique
function exportHistory() {
  chrome.storage.local.get(["history"], (result) => {
    const history = result.history || [];

    if (history.length === 0) {
      showNotification("Aucune donnée à exporter", "error");
      return;
    }

    // Préparer les données CSV
    const csvHeader = [
      "Titre",
      "URL",
      "Date de visite",
      "Nombre de visites",
      "Source",
      "Mode incognito",
    ];
    const csvData = history.map((visit) => [
      `"${(visit.title || "Sans titre").replace(/"/g, '""')}"`,
      `"${visit.url}"`,
      `"${new Date(visit.timestamp).toLocaleString("fr-FR")}"`,
      visit.visitCount || 1,
      visit.source || "unknown",
      visit.incognito ? "Oui" : "Non",
    ]);

    const csvContent = [
      csvHeader.join(","),
      ...csvData.map((row) => row.join(",")),
    ].join("\n");

    // Télécharger le fichier
    downloadFile(
      csvContent,
      `historique-prive-${new Date().toISOString().split("T")[0]}.csv`,
      "text/csv"
    );

    showNotification(`${history.length} visites exportées`, "success");
  });
}

// Création d'une sauvegarde complète
function createBackup() {
  chrome.storage.local.get(null, (data) => {
    const backup = {
      version: "2.0.0",
      exportDate: new Date().toISOString(),
      data: data,
    };

    downloadFile(
      JSON.stringify(backup, null, 2),
      `sauvegarde-historique-prive-${
        new Date().toISOString().split("T")[0]
      }.json`,
      "application/json"
    );

    showNotification("Sauvegarde créée avec succès", "success");
  });
}

// Téléchargement de fichier
function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;
  link.style.display = "none";

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  URL.revokeObjectURL(url);
}

// Effacement de l'historique
function clearHistory() {
  const confirmation = confirm(
    "⚠️ ATTENTION ⚠️\n\n" +
      "Cette action supprimera définitivement TOUT votre historique privé.\n" +
      "Cette action est irréversible.\n\n" +
      "Voulez-vous vraiment continuer ?"
  );

  if (!confirmation) return;

  // Double confirmation
  const doubleConfirmation = confirm(
    "Dernière confirmation :\n\n" +
      "Êtes-vous ABSOLUMENT sûr de vouloir supprimer tout l'historique ?\n" +
      'Tapez "OUI" dans votre tête puis cliquez sur OK.'
  );

  if (!doubleConfirmation) return;

  chrome.storage.local.set({ history: [] }, () => {
    showNotification("Historique complètement effacé", "success");

    // Recharger les statistiques
    setTimeout(() => {
      loadStats();
    }, 1000);
  });
}

// Affichage des notifications
function showNotification(message, type = "success") {
  // Supprimer les notifications existantes
  const existingNotifications = document.querySelectorAll(".notification");
  existingNotifications.forEach((n) => n.remove());

  const notification = document.createElement("div");
  notification.className = `notification ${type}`;
  notification.textContent = message;

  document.body.appendChild(notification);

  // Animation d'apparition
  setTimeout(() => {
    notification.classList.add("show");
  }, 100);

  // Auto-suppression après 4 secondes
  setTimeout(() => {
    notification.classList.remove("show");
    setTimeout(() => {
      if (notification.parentNode) {
        notification.parentNode.removeChild(notification);
      }
    }, 300);
  }, 4000);
}

// Actualisation automatique des statistiques toutes les 30 secondes
setInterval(() => {
  loadStats();
}, 30000);

// Gestion des raccourcis clavier
document.addEventListener("keydown", (e) => {
  // Ctrl/Cmd + S pour sauvegarder
  if ((e.ctrlKey || e.metaKey) && e.key === "s") {
    e.preventDefault();
    saveSettings();
  }

  // Ctrl/Cmd + E pour exporter
  if ((e.ctrlKey || e.metaKey) && e.key === "e") {
    e.preventDefault();
    exportHistory();
  }

  // Ctrl/Cmd + B pour backup
  if ((e.ctrlKey || e.metaKey) && e.key === "b") {
    e.preventDefault();
    createBackup();
  }
});

// Validation des inputs numériques
document.getElementById("max-items").addEventListener("input", function () {
  const value = parseInt(this.value);
  if (value < 100) this.value = 100;
  if (value > 10000) this.value = 10000;
});

document.getElementById("cleanup-days").addEventListener("input", function () {
  const value = parseInt(this.value);
  if (value < 1) this.value = 1;
  if (value > 365) this.value = 365;
});

// Message de bienvenue pour les nouveaux utilisateurs
chrome.storage.local.get(["firstRun"], (result) => {
  if (!result.firstRun) {
    setTimeout(() => {
      showNotification(
        "Bienvenue ! Configurez vos paramètres selon vos besoins.",
        "success"
      );
      chrome.storage.local.set({ firstRun: false });
    }, 1000);
  }
});

// Dans options.js (à la fin du fichier)

// Fonction pour importer une sauvegarde
function importBackup(event) {
  const file = event.target.files[0];
  if (!file) {
    return; // Aucun fichier sélectionné
  }

  if (!file.name.endsWith(".json")) {
    showNotification(
      "Veuillez sélectionner un fichier de sauvegarde .json valide.",
      "error"
    );
    return;
  }

  const reader = new FileReader();

  reader.onload = function (e) {
    try {
      const backupData = JSON.parse(e.target.result);

      // Validation de base du fichier de sauvegarde
      if (
        backupData.version &&
        backupData.data &&
        backupData.data.history &&
        backupData.data.settings
      ) {
        const confirmation = confirm(
          "✅ Sauvegarde valide trouvée.\n\n" +
            "Cela remplacera votre historique et vos paramètres actuels par le contenu de ce fichier.\n" +
            "Cette action est irréversible.\n\n" +
            "Voulez-vous continuer ?"
        );

        if (confirmation) {
          // Restaurer les données
          chrome.storage.local.set(backupData.data, () => {
            showNotification("Sauvegarde importée avec succès !", "success");

            // Recharger les paramètres et les statistiques pour refléter les nouvelles données
            loadSettings();
            loadStats();
          });
        }
      } else {
        throw new Error("Le fichier ne semble pas être une sauvegarde valide.");
      }
    } catch (error) {
      console.error("Erreur lors de l'importation de la sauvegarde:", error);
      showNotification(`Erreur : ${error.message}`, "error");
    } finally {
      // Réinitialiser l'input de fichier pour permettre de re-sélectionner le même fichier
      event.target.value = null;
    }
  };

  reader.onerror = function () {
    showNotification("Erreur lors de la lecture du fichier.", "error");
    event.target.value = null;
  };

  reader.readAsText(file);
}
