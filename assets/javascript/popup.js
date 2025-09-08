let fullHistory = [];

document.addEventListener("DOMContentLoaded", () => {
  // On charge les données une seule fois au démarrage
  loadAndRenderHistory();
  setupEventListeners();
});

function setupEventListeners() {
  document.getElementById("clear-btn").addEventListener("click", clearHistory);
  document
    .getElementById("export-btn")
    .addEventListener("click", exportHistory);
  document.getElementById("search-box").addEventListener("input", (event) => {
    filterAndRenderHistory(event.target.value.toLowerCase());
  });

  // --- NOUVEAU: Écouteur d'événement unifié pour les actions sur l'historique ---
  document
    .getElementById("history")
    .addEventListener("click", handleHistoryClick);
}

// Renommée pour plus de clarté, charge les données depuis le storage
function loadAndRenderHistory() {
  const historyDiv = document.getElementById("history");
  historyDiv.innerHTML = `<div class="loading"><div class="spinner"></div>Chargement...</div>`;

  chrome.storage.local.get(["history"], (result) => {
    fullHistory = (result.history || []).sort(
      (a, b) => b.timestamp - a.timestamp
    );

    updateStats(fullHistory);
    renderHistory(fullHistory); // Premier affichage avec la liste complète
  });
}
function renderHistory(historyArray) {
  const historyDiv = document.getElementById("history");

  if (historyArray.length === 0) {
    historyDiv.innerHTML = `
      <div class="empty-state fade-in">
        <div class="empty-icon">🤷</div>
        <div class="empty-text">Aucun résultat trouvé</div>
        <div class="empty-subtitle">Essayez un autre mot-clé ou videz la recherche.</div>
      </div>
    `;
    return;
  }

  const groupedHistory = groupHistoryByDay(historyArray);
  let animationDelayIndex = 0;

  const historyHTML = Object.keys(groupedHistory)
    .map((dateKey) => {
      const group = groupedHistory[dateKey];

      const visitsHTML = group.visits
        .map((visit) => {
          const timeAgo = getTimeAgo(new Date(visit.timestamp));
          const domain = extractDomain(visit.url);
          const title = visit.title || "Page sans titre";
          // --- NOUVELLE LOGIQUE POUR LE FAVICON ---
          // On utilise le favicon s'il existe, sinon une icône par défaut.
          // Vous pouvez remplacer 'default_icon.png' par le chemin d'une icône que vous incluez dans votre extension.
          // Ou utiliser un service externe comme `https://www.google.com/s2/favicons?domain=${domain}`
          const favIconSrc =
            visit.favIconUrl ||
            `https://www.google.com/s2/favicons?sz=32&domain_url=${domain}`;

          // --- LOGIQUE MISE À JOUR POUR LE FLOU ---
          const isBlurred = visit.isBlurred || false;
          const blurClass = isBlurred ? "blurred" : "";
          const blurIcon = isBlurred ? "🙈" : "👁️";
          const itemHTML = `
        <div class="history-item fade-in ${blurClass}" style="animation-delay: ${
            animationDelayIndex * 30
          }ms" data-visit-id="${visit.id}">
          <button class="blur-btn" title="Masquer/Afficher">${blurIcon}</button>
          <div class="visit-content">
            <img src="${favIconSrc}" class="visit-favicon" alt="favicon" />
            <div class="visit-details">
              <a href="${
                visit.url
              }" target="_blank" class="visit-link" title="${title}">${title}</a>
              <div class="visit-url" title="${visit.url}">${domain}</div>
              <div class="visit-time">${timeAgo}</div>
            </div>
          </div>
        </div>
      `;
          animationDelayIndex++;
          return itemHTML;
        })
        .join("");

      // On retourne un bloc complet avec l'en-tête de date et les visites
      return `<div class="date-group">
                <div class="date-header">${group.label}</div>
                ${visitsHTML}
              </div>`;
    })
    .join("");

  historyDiv.innerHTML = historyHTML;
}
// --- NOUVEAU: Fonction pour filtrer et afficher ---
function filterAndRenderHistory(searchTerm) {
  if (!searchTerm) {
    // Si la recherche est vide, on affiche tout
    renderHistory(fullHistory);
    return;
  }

  const filteredHistory = fullHistory.filter((visit) => {
    const title = (visit.title || "").toLowerCase();
    const url = (visit.url || "").toLowerCase();
    return title.includes(searchTerm) || url.includes(searchTerm);
  });

  renderHistory(filteredHistory);
}

// --- NOUVEAU: Gestion centralisée des clics dans la liste ---
function handleHistoryClick(event) {
  // On vérifie si l'élément cliqué (ou un de ses parents) est le bouton de flou
  const blurButton = event.target.closest(".blur-btn");
  if (blurButton) {
    const historyItem = blurButton.closest(".history-item");
    const visitId = historyItem.dataset.visitId;
    toggleBlurState(visitId);
  }
}

// --- NOUVEAU: Fonction pour changer l'état masqué et sauvegarder ---
function toggleBlurState(visitId) {
  // 1. Trouver l'index de l'élément dans notre historique complet
  const visitIndex = fullHistory.findIndex((v) => v.id === visitId);
  if (visitIndex === -1) return;

  // 2. Inverser l'état 'isBlurred'
  fullHistory[visitIndex].isBlurred = !fullHistory[visitIndex].isBlurred;

  // 3. Sauvegarder l'historique complet mis à jour dans le storage
  chrome.storage.local.set({ history: fullHistory }, () => {
    // 4. Mettre à jour l'interface pour refléter le changement
    // On récupère le terme de recherche actuel pour ré-afficher la liste filtrée
    const searchTerm = document
      .getElementById("search-box")
      .value.toLowerCase();
    filterAndRenderHistory(searchTerm);
  });
}

// --- NOUVEAU: Fonction pour formater les dates de manière conviviale ---
function getFormattedDate(timestamp) {
  const date = new Date(timestamp);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);

  today.setHours(0, 0, 0, 0);
  yesterday.setHours(0, 0, 0, 0);
  date.setHours(0, 0, 0, 0);

  if (date.getTime() === today.getTime()) {
    return "Aujourd'hui";
  }
  if (date.getTime() === yesterday.getTime()) {
    return "Hier";
  }
  // Pour les autres jours, retourne un format lisible comme "Mardi 5 septembre 2025"
  return new Date(timestamp).toLocaleDateString("fr-FR", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

// --- NOUVEAU: Fonction pour grouper l'historique par jour ---
function groupHistoryByDay(historyArray) {
  return historyArray.reduce((acc, visit) => {
    const visitDate = new Date(visit.timestamp);
    // On utilise une clé simple comme 'YYYY-MM-DD' pour le groupement
    const dateKey = `${visitDate.getFullYear()}-${
      visitDate.getMonth() + 1
    }-${visitDate.getDate()}`;

    if (!acc[dateKey]) {
      acc[dateKey] = {
        label: getFormattedDate(visit.timestamp), // Le label lisible pour l'affichage
        visits: [],
      };
    }
    acc[dateKey].visits.push(visit);
    return acc;
  }, {});
}

function updateStats(history) {
  const totalVisits = history.length;
  const uniqueDomains = new Set(
    history.map((visit) => extractDomain(visit.url))
  ).size;

  // Visites d'aujourd'hui
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const todayVisits = history.filter((visit) => {
    const visitDate = new Date(visit.timestamp);
    visitDate.setHours(0, 0, 0, 0);
    return visitDate.getTime() === today.getTime();
  }).length;

  // Mise à jour avec animation
  animateNumber("total-visits", totalVisits);
  animateNumber("unique-domains", uniqueDomains);
  animateNumber("today-visits", todayVisits);
}

function animateNumber(elementId, targetValue) {
  const element = document.getElementById(elementId);
  const startValue = 0;
  const duration = 1000;
  const increment = targetValue / (duration / 16);
  let currentValue = startValue;

  const timer = setInterval(() => {
    currentValue += increment;
    if (currentValue >= targetValue) {
      currentValue = targetValue;
      clearInterval(timer);
    }
    element.textContent = Math.floor(currentValue);
  }, 16);
}

function extractDomain(url) {
  try {
    const domain = new URL(url).hostname;
    return domain.replace("www.", "");
  } catch {
    return url;
  }
}

function getTimeAgo(date) {
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return "À l'instant";
  if (diffMins < 60) return `${diffMins}m`;
  if (diffHours < 24) return `${diffHours}h`;
  if (diffDays < 7) return `${diffDays}j`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}sem`;

  return date.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
  });
}

function clearHistory() {
  if (confirm("Êtes-vous sûr de vouloir effacer tout l'historique ?")) {
    chrome.storage.local.set({ history: [] }, () => {
      showNotification("Historique effacé avec succès", "success");
      loadAndRenderHistory();
    });
  }
}

function exportHistory() {
  chrome.storage.local.get(["history"], (result) => {
    const history = result.history || [];

    if (history.length === 0) {
      showNotification("Aucune donnée à exporter", "warning");
      return;
    }

    const csvContent = [
      ["Titre", "URL", "Date de visite"].join(","),
      ...history.map((visit) =>
        [
          `"${visit.title || "Sans titre"}"`,
          `"${visit.url}"`,
          `"${new Date(visit.timestamp).toLocaleString("fr-FR")}"`,
        ].join(",")
      ),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);

    link.setAttribute("href", url);
    link.setAttribute(
      "download",
      `historique-prive-${new Date().toISOString().split("T")[0]}.csv`
    );
    link.style.visibility = "hidden";

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showNotification("Historique exporté avec succès", "success");
  });
}

function showNotification(message, type = "info") {
  // Créer une notification temporaire
  const notification = document.createElement("div");
  notification.style.cssText = `
    position: fixed;
    top: 10px;
    right: 10px;
    padding: 12px 16px;
    border-radius: 8px;
    color: white;
    font-size: 12px;
    font-weight: 500;
    z-index: 1000;
    animation: slideIn 0.3s ease-out;
    max-width: 200px;
  `;

  switch (type) {
    case "success":
      notification.style.background =
        "linear-gradient(135deg, #4ecdc4, #44a08d)";
      break;
    case "warning":
      notification.style.background =
        "linear-gradient(135deg, #ffd93d, #ff9a00)";
      break;
    default:
      notification.style.background =
        "linear-gradient(135deg, #667eea, #764ba2)";
  }

  notification.textContent = message;
  document.body.appendChild(notification);

  setTimeout(() => {
    notification.style.animation = "slideOut 0.3s ease-in forwards";
    setTimeout(() => document.body.removeChild(notification), 300);
  }, 3000);
}

// Ajouter les animations CSS pour les notifications
const style = document.createElement("style");
style.textContent = `
  @keyframes slideIn {
    from {
      transform: translateX(100%);
      opacity: 0;
    }
    to {
      transform: translateX(0);
      opacity: 1;
    }
  }
  
  @keyframes slideOut {
    from {
      transform: translateX(0);
      opacity: 1;
    }
    to {
      transform: translateX(100%);
      opacity: 0;
    }
  }
`;
document.head.appendChild(style);
