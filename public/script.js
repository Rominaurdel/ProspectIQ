let socket = null;
let currentData = [];
let filteredData = [];
let sortColumn = -1;
let sortDirection = 'asc';

// Initialisation
document.addEventListener('DOMContentLoaded', function() {
    initializeWebSocket();
    initializeEventListeners();
    loadFilesList();
});

// Initialisation WebSocket
function initializeWebSocket() {
    socket = io();
    
    socket.on('connect', () => {
        console.log('🔌 Connecté au serveur WebSocket');
    });
    
    socket.on('disconnect', () => {
        console.log('🔌 Déconnecté du serveur WebSocket');
    });
    
    socket.on('search_start', (data) => {
        handleSearchStart(data);
    });
    
    socket.on('data_chunk', (data) => {
        handleDataChunk(data);
    });
    
    socket.on('search_complete', (data) => {
        handleSearchComplete(data);
    });
    
    socket.on('search_error', (data) => {
        handleSearchError(data);
    });
}

// Initialisation des événements
function initializeEventListeners() {
    // Formulaires de recherche
    document.getElementById('advancedSearchForm').addEventListener('submit', handleOptimizedSearch);
    document.getElementById('companySearchForm').addEventListener('submit', handleCompanySearch);
    
    // Recherche dans le tableau
    document.getElementById('tableSearch').addEventListener('input', handleTableSearch);
    
    // Mise à jour des sliders
    document.getElementById('scoreMin').addEventListener('input', () => updateScoreDisplay('scoreMin'));
    document.getElementById('scoreMax').addEventListener('input', () => updateScoreDisplay('scoreMax'));
}

// Gestion des onglets
function showTab(tabName) {
    // Masquer tous les contenus d'onglets
    document.querySelectorAll('.tab-content').forEach(content => {
        content.classList.remove('active');
    });
    
    // Désactiver tous les boutons d'onglets
    document.querySelectorAll('.tab-button').forEach(button => {
        button.classList.remove('active');
    });
    
    // Afficher le contenu de l'onglet sélectionné
    document.getElementById(tabName + '-search').classList.add('active');
    
    // Activer le bouton de l'onglet sélectionné
    event.target.classList.add('active');
}

// Mise à jour de l'affichage des scores
function updateScoreDisplay(scoreId) {
    const slider = document.getElementById(scoreId);
    const display = document.getElementById(scoreId + 'Display');
    display.textContent = slider.value;
}

// Recherche optimisée avec champs séparés
async function handleOptimizedSearch(event) {
    event.preventDefault();
    
    const formData = new FormData(event.target);
    
    // Récupérer les critères de recherche
    const cityName = formData.get('cityName')?.trim() || '';
    const postalCode = formData.get('postalCode')?.trim() || '';
    const streetName = formData.get('streetName')?.trim() || '';
    const companyNameSearch = formData.get('companyNameSearch')?.trim() || '';
    
    // Vérifier qu'au moins un critère est rempli
    if (!cityName && !postalCode && !streetName && !companyNameSearch) {
        showMessage('Veuillez remplir au moins un critère de recherche', 'error');
        return;
    }
    
    // Construire la requête de recherche
    const searchTerm = buildSearchQuery(cityName, postalCode, streetName, companyNameSearch);
    
    const filters = {
        effectifMin: formData.get('effectifMin') || '',
        effectifMax: formData.get('effectifMax') || '',
        scoreMin: formData.get('scoreMin') || '0',
        scoreMax: formData.get('scoreMax') || '100',
        classeRisque: formData.get('classeRisque') || '',
        viabilite: formData.get('viabilite') || '',
        secteur: formData.get('secteur') || '',
        croissanceMin: formData.get('croissanceMin') || '',
        caMin: formData.get('caMin') || '',
        caMax: formData.get('caMax') || '',
        maxCompanies: formData.get('maxCompanies') || '',
        // Ajouter les critères de recherche pour le cache
        // Note: utiliser 'companyName' pour correspondre au serveur
        cityName,
        postalCode,
        streetName,
        companyName: companyNameSearch
    };
    
    // Supprimer les filtres vides
    Object.keys(filters).forEach(key => {
        if (filters[key] === '') {
            delete filters[key];
        }
    });
    
    // Convertir maxCompanies en nombre si présent
    if (filters.maxCompanies) {
        filters.maxCompanies = parseInt(filters.maxCompanies);
    }
    
    await performSearch(searchTerm, filters);
}

// Fonction pour construire la requête de recherche optimisée
function buildSearchQuery(cityName, postalCode, streetName, companyNameSearch) {
    const queries = [];
    
    // Code postal (priorité la plus haute)
    if (postalCode) {
        queries.push(`codePostalEtablissement:${postalCode}`);
    }
    
    // Nom de ville
    if (cityName) {
        // Gérer les espaces dans les noms de ville
        const cityNormalized = cityName.trim().replace(/\s+/g, ' ');
        if (cityNormalized.includes(' ')) {
            // Pour les noms avec espaces, utiliser une recherche par mots-clés
            queries.push(`libelleCommuneEtablissement:*${cityNormalized.replace(' ', '*')}*`);
        } else {
            queries.push(`libelleCommuneEtablissement:${cityNormalized}*`);
        }
    }
    
    // Nom de rue
    if (streetName) {
        // Préserver les espaces dans les noms de rue
        let streetNormalized = streetName.trim().replace(/\s+/g, ' ');
        
        // Supprimer seulement les types de voie en début/fin, pas au milieu
        streetNormalized = streetNormalized
            .replace(/^(rue|avenue|boulevard|place|chemin|impasse|allée)\s+/i, '')
            .replace(/\s+(rue|avenue|boulevard|place|chemin|impasse|allée)$/i, '')
            .trim();
        
        if (streetNormalized) {
            if (streetNormalized.includes(' ')) {
                // Pour les noms avec espaces, utiliser une recherche par mots-clés
                queries.push(`libelleVoieEtablissement:*${streetNormalized.replace(' ', '*')}*`);
            } else {
                queries.push(`libelleVoieEtablissement:*${streetNormalized}*`);
            }
        }
    }
    
    // Nom d'entreprise
    if (companyNameSearch) {
        // Préserver les espaces dans les noms d'entreprise
        let companyNormalized = companyNameSearch.trim().replace(/\s+/g, ' ');
        
        // Supprimer les formes juridiques seulement si elles sont isolées
        companyNormalized = companyNormalized
            .replace(/\s+(sarl|sas|sa|eurl|sci|snc|scp|scop|ltd|inc|corp|llc|gmbh)$/i, '')
            .replace(/^(sarl|sas|sa|eurl|sci|snc|scp|scop|ltd|inc|corp|llc|gmbh)\s+/i, '')
            .trim();
        
        if (companyNormalized) {
            if (companyNormalized.includes(' ')) {
                // Pour les noms avec espaces, utiliser une recherche par mots-clés (ET logique)
                const mots = companyNormalized.split(' ').filter(mot => mot.length >= 2);
                if (mots.length > 1) {
                    const rechercheEntreprise = mots.map(mot => `denominationUniteLegale:*${mot}*`).join(' AND ');
                    queries.push(`(${rechercheEntreprise})`);
                } else {
                    queries.push(`denominationUniteLegale:*${companyNormalized}*`);
                }
            } else {
                queries.push(`denominationUniteLegale:*${companyNormalized}*`);
            }
        }
    }
    
    // Combiner les requêtes avec AND si plusieurs critères (pour que tous les critères soient respectés)
    // Si un seul critère, le retourner tel quel
    if (queries.length === 0) {
        return 'libelleCommuneEtablissement:*'; // Fallback
    } else if (queries.length === 1) {
        return queries[0];
    } else {
        // Utiliser AND pour que tous les critères soient respectés
        return `(${queries.join(' AND ')})`;
    }
}

// Recherche par entreprise
async function handleCompanySearch(event) {
    event.preventDefault();
    
    const formData = new FormData(event.target);
    const companyName = formData.get('location'); // Le nom d'entreprise est dans le champ location
    const companyLocation = formData.get('companyLocation');
    
    if (!companyName.trim()) {
        showMessage('Veuillez entrer un nom d\'entreprise', 'error');
        return;
    }
    
    // Construire la requête de recherche
    let searchTerm = companyName.trim();
    
    // Si une localisation est spécifiée, on fait une recherche combinée
    if (companyLocation && companyLocation.trim()) {
        // Pour l'instant, on privilégie le nom d'entreprise
        // La localisation sera utilisée comme filtre post-recherche
        searchTerm = companyName.trim();
    }
    
    const filters = {
        secteur: formData.get('secteur') || '',
        effectifMin: formData.get('effectifMin') || '',
        maxCompanies: formData.get('maxCompanies') || '',
        companyLocation: companyLocation || '' // Filtre de localisation
    };
    
    // Supprimer les filtres vides
    Object.keys(filters).forEach(key => {
        if (filters[key] === '') {
            delete filters[key];
        }
    });
    
    // Convertir maxCompanies en nombre si présent
    if (filters.maxCompanies) {
        filters.maxCompanies = parseInt(filters.maxCompanies);
    }
    
    await performSearch(searchTerm, filters);
}

// Effectuer une recherche avec streaming
async function performSearch(location, filters) {
    try {
        // Réinitialiser l'interface
        resetSearchInterface();
        
        // Afficher la section des résultats
        document.getElementById('results').style.display = 'block';
        document.getElementById('loadingProgress').style.display = 'block';
        
        // Lancer la recherche avec streaming
        const response = await fetch('/search-stream', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                location,
                filters,
                socketId: socket.id
            })
        });
        
        const result = await response.json();
        
        if (!result.success) {
            throw new Error(result.message);
        }
        
    } catch (error) {
        console.error('Erreur lors de la recherche:', error);
        showMessage('Erreur lors de la recherche: ' + error.message, 'error');
        hideLoading();
    }
}

// Réinitialiser l'interface de recherche
function resetSearchInterface() {
    currentData = [];
    filteredData = [];
    document.getElementById('resultsTableBody').innerHTML = '';
    document.getElementById('resultsCount').textContent = '0 entreprises';
    document.getElementById('cacheStatus').textContent = '';
    document.getElementById('progressFill').style.width = '0%';
    document.getElementById('progressText').textContent = 'Initialisation...';
    document.getElementById('progressCount').textContent = '0 / 0';
}

// Gestion du début de recherche
function handleSearchStart(data) {
    console.log('🔍 Début de recherche:', data);
    
    const statusText = data.fromCache ? '📦 Chargement depuis le cache...' : '🌐 Recherche en cours...';
    document.getElementById('progressText').textContent = statusText;
    
    if (data.fromCache) {
        document.getElementById('cacheStatus').textContent = '📦 Données en cache';
    }
    
    if (data.total) {
        document.getElementById('progressCount').textContent = `0 / ${data.total}`;
    }
    
    // Afficher la limite de sécurité si elle est personnalisée
    if (data.maxCompanies && data.maxCompanies !== 10000) {
        const limitText = data.maxCompanies === 0 ? 'Aucune limite' : `${data.maxCompanies.toLocaleString()} entreprises max`;
        document.getElementById('progressText').textContent += ` (🛡️ ${limitText})`;
    }
}

// Gestion des chunks de données
function handleDataChunk(data) {
    console.log('📦 Chunk reçu:', data.data.length, 'entreprises');
    
    // Ajouter les nouvelles données
    currentData = currentData.concat(data.data);
    
    // Ajouter au tableau
    addRowsToTable(data.data);
    
    // Mettre à jour les compteurs
    updateProgress(data);
    
    // Mettre à jour le compteur d'entreprises
    document.getElementById('resultsCount').textContent = `${currentData.length} entreprises`;
}

// Gestion de la fin de recherche
function handleSearchComplete(data) {
    console.log('✅ Recherche terminée:', data);
    
    document.getElementById('loadingProgress').style.display = 'none';
    document.getElementById('progressText').textContent = 'Terminé !';
    document.getElementById('progressFill').style.width = '100%';
    
    if (data.fromCache) {
        document.getElementById('cacheStatus').textContent = '📦 Données chargées depuis le cache';
    } else {
        document.getElementById('cacheStatus').textContent = '🌐 Données récupérées en temps réel';
    }
    
    // Appliquer la recherche dans le tableau si nécessaire
    const searchTerm = document.getElementById('tableSearch').value;
    if (searchTerm) {
        handleTableSearch();
    }
    
    showMessage(`Recherche terminée ! ${data.total} entreprises trouvées.`, 'success');
}

// Gestion des erreurs de recherche
function handleSearchError(data) {
    console.error('❌ Erreur de recherche:', data);
    document.getElementById('loadingProgress').style.display = 'none';
    showMessage('Erreur lors de la recherche: ' + data.error, 'error');
}

// Mettre à jour la barre de progression
function updateProgress(data) {
    if (data.total) {
        const percentage = (data.progress / data.total) * 100;
        document.getElementById('progressFill').style.width = percentage + '%';
        document.getElementById('progressCount').textContent = `${data.progress} / ${data.total}`;
    }
    
    if (data.page) {
        document.getElementById('progressText').textContent = `Page ${data.page} en cours...`;
    }
}

// Ajouter des lignes au tableau
function addRowsToTable(companies) {
    const tbody = document.getElementById('resultsTableBody');
    
    companies.forEach(company => {
        const row = createTableRow(company);
        tbody.appendChild(row);
    });
}

// Créer une ligne de tableau
function createTableRow(company) {
    const row = document.createElement('tr');
    row.className = 'new-row';
    
    const enrichissement = company.enrichissement || {};
    const uniteLegale = company.uniteLegale || {};
    const deepseekEnrichissement = company.deepseekEnrichissement || {};
    
    // Construction de l'adresse avec vérification des valeurs
    // Essayer d'abord l'adresse complète de DeepSeek, sinon construire depuis les champs individuels
    let adresse = '';
    let adresseComplete = '';
    
    if (deepseekEnrichissement.adresseComplete) {
        adresseComplete = deepseekEnrichissement.adresseComplete;
        // Extraire l'adresse de base (sans code postal/ville) si possible
        const parts = adresseComplete.split(',');
        adresse = parts[0] || adresseComplete;
    } else {
        // Essayer plusieurs chemins pour accéder aux données d'adresse
        // L'API INSEE peut retourner les données dans différentes structures
        const adresseEtablissement = company.adresseEtablissement || {};
        const periodesEtablissement = company.periodesEtablissement || [];
        const dernierePeriode = periodesEtablissement.length > 0 ? periodesEtablissement[periodesEtablissement.length - 1] : {};
        const adressePeriode = dernierePeriode.adresseEtablissement || {};
        
        // Essayer d'abord les champs à la racine, puis dans adresseEtablissement, puis dans periodesEtablissement
        const numeroVoie = company.numeroVoieEtablissement || 
                          adresseEtablissement.numeroVoieEtablissement || 
                          adressePeriode.numeroVoieEtablissement || '';
        const typeVoie = company.typeVoieEtablissement || 
                        adresseEtablissement.typeVoieEtablissement || 
                        adressePeriode.typeVoieEtablissement || '';
        const libelleVoie = company.libelleVoieEtablissement || 
                           adresseEtablissement.libelleVoieEtablissement || 
                           adressePeriode.libelleVoieEtablissement || '';
        const complement = company.complementAdresseEtablissement || 
                          adresseEtablissement.complementAdresseEtablissement || 
                          adressePeriode.complementAdresseEtablissement || '';
        const codePostal = company.codePostalEtablissement || 
                          adresseEtablissement.codePostalEtablissement || 
                          adressePeriode.codePostalEtablissement || '';
        const commune = company.libelleCommuneEtablissement || 
                       adresseEtablissement.libelleCommuneEtablissement || 
                       adressePeriode.libelleCommuneEtablissement || '';
        
        const adresseParts = [numeroVoie, typeVoie, libelleVoie, complement].filter(Boolean);
        adresse = adresseParts.length > 0 ? adresseParts.join(' ') : 'Adresse non renseignée';
        
        const localiteParts = [codePostal, commune].filter(Boolean);
        if (localiteParts.length > 0) {
            adresseComplete = `${adresse}, ${localiteParts.join(' ')}`.trim();
        } else {
            adresseComplete = adresse;
        }
    }
    
    // Dénomination avec vérification - essayer plusieurs sources
    let denomination = 'Non renseigné';
    if (uniteLegale && uniteLegale.denominationUniteLegale) {
        denomination = uniteLegale.denominationUniteLegale;
    } else if (uniteLegale && uniteLegale.prenom1UniteLegale && uniteLegale.nomUniteLegale) {
        denomination = `${uniteLegale.prenom1UniteLegale} ${uniteLegale.nomUniteLegale}`.trim();
    } else if (company.denomination) {
        // Fallback si la dénomination est directement sur l'objet company
        denomination = company.denomination;
    }
    
    // Secteur avec vérification - essayer plusieurs sources
    let secteurActivite = 'Secteur non déterminé';
    if (deepseekEnrichissement && deepseekEnrichissement.domaineActivite) {
        secteurActivite = deepseekEnrichissement.domaineActivite;
    } else if (enrichissement && enrichissement.secteurActivite) {
        secteurActivite = enrichissement.secteurActivite;
    } else if (company.secteurActivite) {
        // Fallback si le secteur est directement sur l'objet company
        secteurActivite = company.secteurActivite;
    }
    
    // Nombre d'employés avec vérification
    const nombreEmployes = enrichissement.nombreEmployes || 'Non déterminé';
    
    // Score avec classe CSS et vérification
    const scoreSolvabilite = enrichissement.scoreSolvabilite || 0;
    const scoreClass = scoreSolvabilite >= 70 ? 'score-high' : 
                      scoreSolvabilite >= 50 ? 'score-medium' : 'score-low';
    
    // Risque avec classe CSS et vérification
    const classeRisque = enrichissement.classeRisque || 'NON DÉTERMINÉ';
    const riskClass = `risk-${classeRisque.toLowerCase().replace(/\s+/g, '-').replace('é', 'e')}`;
    
    // Viabilité avec classe CSS et vérification
    const viabilite = enrichissement.viabilite || 'NON DÉTERMINÉ';
    const viabilityClass = viabilite.toLowerCase();
    
    // Croissance avec classe CSS et vérification
    const croissanceEstimee = enrichissement.croissanceEstimee || '+0%';
    const growthClass = croissanceEstimee.startsWith('+') ? 'growth-positive' : 'growth-negative';
    
    // CA avec vérification
    const chiffreAffaires = enrichissement.chiffreAffairesEstime || 0;
    
    // Récupérer code postal et commune pour l'affichage
    const codePostal = company.codePostalEtablissement || '';
    const commune = company.libelleCommuneEtablissement || '';
    const localite = [codePostal, commune].filter(Boolean).join(' ');
    
    row.innerHTML = `
        <td title="${company.siret || 'Non renseigné'}">${company.siret || 'Non renseigné'}</td>
        <td title="${denomination}">${denomination}</td>
        <td title="${secteurActivite}">${secteurActivite}</td>
        <td title="${adresseComplete}">
            ${adresse}${localite ? '<br><small>' + localite + '</small>' : ''}
        </td>
        <td>${nombreEmployes}</td>
        <td class="score-cell ${scoreClass}">${scoreSolvabilite}/100</td>
        <td class="risk-cell ${riskClass}">${classeRisque}</td>
        <td class="viability-cell ${viabilityClass}">${viabilite}</td>
        <td class="growth-cell ${growthClass}">${croissanceEstimee}</td>
        <td class="ca-cell">${formatCurrency(chiffreAffaires)}</td>
    `;
    
    return row;
}

// Formater la devise
function formatCurrency(amount) {
    if (!amount || isNaN(amount)) {
        return '0 €';
    }
    return new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: 'EUR',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(amount);
}

// Recherche dans le tableau
function handleTableSearch() {
    const searchTerm = document.getElementById('tableSearch').value.toLowerCase();
    const rows = document.querySelectorAll('#resultsTableBody tr');
    let visibleCount = 0;
    
    rows.forEach(row => {
        const text = row.textContent.toLowerCase();
        if (text.includes(searchTerm)) {
            row.style.display = '';
            visibleCount++;
        } else {
            row.style.display = 'none';
        }
    });
    
    document.getElementById('resultsCount').textContent = 
        `${visibleCount} entreprises${searchTerm ? ' (filtrées)' : ''}`;
}

// Vider la recherche dans le tableau
function clearTableSearch() {
    document.getElementById('tableSearch').value = '';
    handleTableSearch();
}

// Tri du tableau
function sortTable(columnIndex) {
    const tbody = document.getElementById('resultsTableBody');
    const rows = Array.from(tbody.querySelectorAll('tr'));
    
    // Déterminer la direction du tri
    if (sortColumn === columnIndex) {
        sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
    } else {
        sortDirection = 'asc';
        sortColumn = columnIndex;
    }
    
    // Trier les lignes
    rows.sort((a, b) => {
        const aValue = a.cells[columnIndex].textContent.trim();
        const bValue = b.cells[columnIndex].textContent.trim();
        
        // Tri numérique pour certaines colonnes
        if (columnIndex === 5 || columnIndex === 9) { // Score ou CA
            const aNum = parseFloat(aValue.replace(/[^\d.-]/g, ''));
            const bNum = parseFloat(bValue.replace(/[^\d.-]/g, ''));
            return sortDirection === 'asc' ? aNum - bNum : bNum - aNum;
        }
        
        // Tri alphabétique
        const comparison = aValue.localeCompare(bValue, 'fr');
        return sortDirection === 'asc' ? comparison : -comparison;
    });
    
    // Réorganiser le tableau
    rows.forEach(row => tbody.appendChild(row));
    
    // Mettre à jour les indicateurs de tri dans l'en-tête
    updateSortIndicators(columnIndex);
}

// Mettre à jour les indicateurs de tri
function updateSortIndicators(activeColumn) {
    const headers = document.querySelectorAll('#resultsTable th');
    
    headers.forEach((header, index) => {
        const text = header.textContent.replace(/ [↑↓]/, '');
        if (index === activeColumn) {
            header.textContent = text + (sortDirection === 'asc' ? ' ↑' : ' ↓');
        } else {
            header.textContent = text;
        }
    });
}

// Afficher un message
function showMessage(message, type = 'info') {
    // Supprimer les anciens messages
    const existingMessages = document.querySelectorAll('.message');
    existingMessages.forEach(msg => msg.remove());
    
    const messageDiv = document.createElement('div');
    messageDiv.className = `message message-${type}`;
    
    const icon = type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️';
    
    messageDiv.innerHTML = `
        <span class="message-icon">${icon}</span>
        <span class="message-text">${message}</span>
        <button class="message-close" onclick="this.parentElement.remove()">×</button>
    `;
    
    document.querySelector('.container').insertBefore(messageDiv, document.querySelector('main'));
    
    // Auto-suppression après 5 secondes
    setTimeout(() => {
        if (messageDiv.parentElement) {
            messageDiv.remove();
        }
    }, 5000);
}

// Masquer le chargement
function hideLoading() {
    document.getElementById('loading').style.display = 'none';
    document.getElementById('loadingProgress').style.display = 'none';
}

// Charger la liste des fichiers
async function loadFilesList() {
    try {
        const response = await fetch('/exports');
        const data = await response.json();
        
        if (data.success) {
            displayFilesList(data.files);
        }
    } catch (error) {
        console.error('Erreur lors du chargement des fichiers:', error);
    }
}

// Afficher la liste des fichiers
function displayFilesList(files) {
    const filesContent = document.getElementById('filesContent');
    
    if (files.length === 0) {
        filesContent.innerHTML = '<p>Aucun fichier généré pour le moment.</p>';
        return;
    }
    
    const filesGrid = document.createElement('div');
    filesGrid.className = 'files-grid';
    
    files.forEach(file => {
        const fileCard = document.createElement('div');
        fileCard.className = 'file-card';
        
        const createdDate = new Date(file.created).toLocaleString('fr-FR');
        
        fileCard.innerHTML = `
            <div class="file-info">
                <h4>${file.filename}</h4>
                <p><strong>Taille:</strong> ${file.sizeFormatted}</p>
                <p><strong>Créé le:</strong> ${createdDate}</p>
            </div>
            <div class="file-actions">
                <a href="/download/${file.filename}" class="download-btn">📥 Télécharger</a>
            </div>
        `;
        
        filesGrid.appendChild(fileCard);
    });
    
    filesContent.innerHTML = '';
    filesContent.appendChild(filesGrid);
}

// ===== FONCTIONS DE FILTRAGE DE TABLEAU =====

// Appliquer les filtres de tableau
function applyTableFilters() {
    const employeesFilter = Array.from(document.getElementById('filterEmployees').selectedOptions).map(opt => opt.value);
    const scoreFilter = Array.from(document.getElementById('filterScore').selectedOptions).map(opt => opt.value);
    const riskFilter = Array.from(document.getElementById('filterRisk').selectedOptions).map(opt => opt.value);
    const viabilityFilter = Array.from(document.getElementById('filterViability').selectedOptions).map(opt => opt.value);
    
    const rows = document.querySelectorAll('#resultsTableBody tr');
    let visibleCount = 0;
    
    rows.forEach(row => {
        const cells = row.cells;
        let showRow = true;
        
        // Filtre par nombre d'employés (colonne 4)
        if (employeesFilter.length > 0) {
            const employees = parseInt(cells[4].textContent);
            const employeeMatch = employeesFilter.some(range => {
                switch(range) {
                    case '0': return employees === 0;
                    case '1-9': return employees >= 1 && employees <= 9;
                    case '10-49': return employees >= 10 && employees <= 49;
                    case '50-99': return employees >= 50 && employees <= 99;
                    case '100-249': return employees >= 100 && employees <= 249;
                    case '250-499': return employees >= 250 && employees <= 499;
                    case '500+': return employees >= 500;
                    default: return false;
                }
            });
            if (!employeeMatch) showRow = false;
        }
        
        // Filtre par score (colonne 5)
        if (scoreFilter.length > 0 && showRow) {
            const scoreText = cells[5].textContent;
            const score = parseInt(scoreText.split('/')[0]);
            const scoreMatch = scoreFilter.some(range => {
                switch(range) {
                    case '0-20': return score >= 0 && score <= 20;
                    case '21-40': return score >= 21 && score <= 40;
                    case '41-60': return score >= 41 && score <= 60;
                    case '61-80': return score >= 61 && score <= 80;
                    case '81-100': return score >= 81 && score <= 100;
                    default: return false;
                }
            });
            if (!scoreMatch) showRow = false;
        }
        
        // Filtre par risque (colonne 6)
        if (riskFilter.length > 0 && showRow) {
            const risk = cells[6].textContent.trim();
            if (!riskFilter.includes(risk)) showRow = false;
        }
        
        // Filtre par viabilité (colonne 7)
        if (viabilityFilter.length > 0 && showRow) {
            const viability = cells[7].textContent.trim();
            if (!viabilityFilter.includes(viability)) showRow = false;
        }
        
        // Appliquer la visibilité
        if (showRow) {
            row.style.display = '';
            visibleCount++;
        } else {
            row.style.display = 'none';
        }
    });
    
    // Mettre à jour le compteur
    const hasFilters = employeesFilter.length > 0 || scoreFilter.length > 0 || 
                      riskFilter.length > 0 || viabilityFilter.length > 0;
    document.getElementById('resultsCount').textContent = 
        `${visibleCount} entreprises${hasFilters ? ' (filtrées)' : ''}`;
}

// Sélectionner tous les filtres
function selectAllFilters() {
    const selects = ['filterEmployees', 'filterScore', 'filterRisk', 'filterViability'];
    
    selects.forEach(selectId => {
        const select = document.getElementById(selectId);
        for (let option of select.options) {
            option.selected = true;
        }
    });
    
    applyTableFilters();
}

// Effacer tous les filtres
function clearAllFilters() {
    const selects = ['filterEmployees', 'filterScore', 'filterRisk', 'filterViability'];
    
    selects.forEach(selectId => {
        const select = document.getElementById(selectId);
        for (let option of select.options) {
            option.selected = false;
        }
    });
    
    applyTableFilters();
}

// Réinitialiser les filtres de tableau
function resetTableFilters() {
    // Effacer tous les filtres
    clearAllFilters();
    
    // Effacer la recherche textuelle
    document.getElementById('tableSearch').value = '';
    
    // Réafficher toutes les lignes
    const rows = document.querySelectorAll('#resultsTableBody tr');
    rows.forEach(row => {
        row.style.display = '';
    });
    
    // Mettre à jour le compteur
    document.getElementById('resultsCount').textContent = `${rows.length} entreprises`;
}
