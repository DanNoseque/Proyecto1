/**
 * UI Controller - Manages all user interactions and screen transitions
 */

class UIController {
  /**
   * @param {import('./pdfManager').default} pdfManager 
   * @param {import('./searchEngine').default} searchEngine 
   * @param {import('./translationManager').default} translationManager 
   */
  constructor(pdfManager, searchEngine, translationManager) {
    this.pdfManager = pdfManager;
    this.searchEngine = searchEngine;
    this.translationManager = translationManager;
    this.searchTimeout = null;
    this.currentResults = [];
    this.activeSearchQueries = []; // Store base + translated queries
  }

  /**
   * Initialize all event listeners and UI state
   */
  init() {
    this.bindElements();
    this.bindEvents();
    this.renderLibrary();
    this.initAI(); // Pre-load IA models
  }

  async initAI() {
    this.showToast('Inicializando Inteligencia Artificial...', '');
    try {
      await this.translationManager.loadModel('es', 'en');
      await this.translationManager.loadModel('en', 'es');
      await this.translationManager.loadModel('es', 'de');
      this.showToast('IA Lista para buscar.', 'success');
    } catch (e) {
      console.warn('Network or caching issue for models', e);
    }
  }

  /**
   * Cache DOM elements
   */
  bindElements() {
    // Screens
    this.screenLibrary = document.getElementById('screen-library');
    this.screenViewer = document.getElementById('screen-viewer');

    // Search
    this.searchInput = document.getElementById('search-input');
    this.clearSearchBtn = document.getElementById('clear-search');
    this.searchResults = document.getElementById('search-results');
    this.resultsList = document.getElementById('results-list');
    this.resultsTitle = document.getElementById('results-title');
    this.closeResultsBtn = document.getElementById('close-results');

    // Library
    this.pdfList = document.getElementById('pdf-list');
    this.pdfCount = document.getElementById('pdf-count');
    this.emptyState = document.getElementById('empty-state');
    this.addPdfBtn = document.getElementById('add-pdf-btn');
    this.fileInput = document.getElementById('file-input');

    // Viewer
    this.backBtn = document.getElementById('back-btn');
    this.viewerTitle = document.getElementById('viewer-title');
    this.viewerPageInfo = document.getElementById('viewer-page-info');
    this.prevPageBtn = document.getElementById('prev-page');
    this.nextPageBtn = document.getElementById('next-page');
    this.pageNumberInput = document.getElementById('page-number-input');
    this.totalPagesSpan = document.getElementById('total-pages');
    this.zoomInBtn = document.getElementById('zoom-in-btn');
    this.zoomOutBtn = document.getElementById('zoom-out-btn');
    this.translateBtn = document.getElementById('translate-btn');

    this.pdfCanvas = document.getElementById('pdf-canvas');
    this.textView = document.getElementById('text-view');

    // Highlight bar
    this.highlightBar = document.getElementById('highlight-bar');
    this.highlightText = document.getElementById('highlight-text');
    this.highlightCounter = document.getElementById('highlight-counter');
    this.prevHighlightBtn = document.getElementById('prev-highlight');
    this.nextHighlightBtn = document.getElementById('next-highlight');
    this.closeHighlightBtn = document.getElementById('close-highlight');

    // Loading & Toast
    this.loadingOverlay = document.getElementById('loading-overlay');
    this.loadingText = document.getElementById('loading-text');
    this.toast = document.getElementById('toast');
  }

  /**
   * Bind all event listeners
   */
  bindEvents() {
    // Search
    this.searchInput.addEventListener('input', () => this.onSearchInput());
    this.clearSearchBtn.addEventListener('click', () => this.clearSearch());
    this.closeResultsBtn.addEventListener('click', () => this.closeResults());

    // Add PDF
    this.addPdfBtn.addEventListener('click', () => this.fileInput.click());
    this.fileInput.addEventListener('change', (e) => this.onFilesSelected(e));

    // Viewer Navigation
    this.backBtn.addEventListener('click', () => this.showLibrary());
    this.prevPageBtn.addEventListener('click', () => this.prevPage());
    this.nextPageBtn.addEventListener('click', () => this.nextPage());
    this.pageNumberInput.addEventListener('change', (e) => this.goToPage(parseInt(e.target.value)));
    this.pageNumberInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.target.blur();
        this.goToPage(parseInt(e.target.value));
      }
    });
    this.zoomInBtn.addEventListener('click', () => this.pdfManager.zoomIn());
    this.zoomOutBtn.addEventListener('click', () => this.pdfManager.zoomOut());
    
    // Translation
    this.translateBtn.addEventListener('click', () => this.translateCurrentPage());

    // Highlight navigation
    this.closeHighlightBtn.addEventListener('click', () => this.closeHighlight());
    this.prevHighlightBtn.addEventListener('click', () => this.navigateHighlight(-1));
    this.nextHighlightBtn.addEventListener('click', () => this.navigateHighlight(1));

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (this.screenViewer.classList.contains('active')) {
        if (e.key === 'ArrowLeft') this.prevPage();
        if (e.key === 'ArrowRight') this.nextPage();
        if (e.key === 'Escape') this.showLibrary();
      }
    });
  }

  /* ========================================
     SEARCH
     ======================================== */
  
  onSearchInput() {
    const query = this.searchInput.value.trim();
    
    // Show/hide clear button
    this.clearSearchBtn.classList.toggle('hidden', query.length === 0);

    // Debounce search
    clearTimeout(this.searchTimeout);
    
    if (query.length < 2) {
      this.closeResults();
      return;
    }

    this.searchTimeout = setTimeout(() => {
      this.performSearch(query);
    }, 300);
  }

  async performSearch(query) {
    this.searchResults.classList.remove('hidden');
    this.resultsList.innerHTML = `<div class="loading-state">Pensando e investigando con IA...</div>`;
    
    const queries = [query];
    
    try {
      if (this.translationManager.translators['es-en']) {
        const enQuery = await this.translationManager.translate(query, 'es', 'en');
        if (enQuery.toLowerCase() !== query.toLowerCase() && enQuery.trim() !== '') queries.push(enQuery);
      }
      if (this.translationManager.translators['es-de']) {
        const deQuery = await this.translationManager.translate(query, 'es', 'de');
        if (deQuery.toLowerCase() !== query.toLowerCase() && deQuery.trim() !== '') queries.push(deQuery);
      }
    } catch(e) {
      console.warn("Translation failed", e);
    }

    this.activeSearchQueries = queries;

    let allResults = [];
    for (const q of queries) {
      allResults.push(...this.searchEngine.search(q));
    }

    // Deduplicate and Sort
    const seen = new Set();
    this.currentResults = allResults.filter(r => {
      const id = `${r.docId}-${r.page}-${r.matchStart}`;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }).sort((a, b) => b.score - a.score).slice(0, 30);
    
    if (this.currentResults.length === 0) {
      this.showNoResults(query);
    } else {
      this.showResults(this.currentResults, query);
    }
  }

  showResults(results, query) {
    this.searchResults.classList.remove('hidden');
    this.emptyState.classList.add('hidden');
    this.pdfList.classList.add('hidden');
    
    const sectionHeader = document.querySelector('.section-header');
    if (sectionHeader) sectionHeader.classList.add('hidden');

    this.resultsTitle.textContent = `${results.length} resultado${results.length > 1 ? 's' : ''} para "${query}"`;

    this.resultsList.innerHTML = results.map((result, index) => `
      <div class="result-card" data-index="${index}" data-doc-id="${result.docId}" data-page="${result.page}">
        <div class="result-option">
          <span class="option-badge">Opción ${index + 1}</span>
          <span class="result-pdf-name">${this.escapeHtml(result.docName)}</span>
        </div>
        <div class="result-context">${result.contextHighlighted}</div>
        <div class="result-page">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
          </svg>
          Página ${result.page}
        </div>
      </div>
    `).join('');

    // Bind click events to result cards
    this.resultsList.querySelectorAll('.result-card').forEach(card => {
      card.addEventListener('click', () => {
        const docId = card.dataset.docId;
        const page = parseInt(card.dataset.page);
        const index = parseInt(card.dataset.index);
        this.openResultInViewer(docId, page, this.currentResults[index]);
      });
    });
  }

  showNoResults(query) {
    this.searchResults.classList.remove('hidden');
    this.emptyState.classList.add('hidden');
    this.pdfList.classList.add('hidden');
    
    const sectionHeader = document.querySelector('.section-header');
    if (sectionHeader) sectionHeader.classList.add('hidden');

    this.resultsTitle.textContent = `Sin resultados para "${query}"`;

    this.resultsList.innerHTML = `
      <div class="no-results">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
          <line x1="8" y1="8" x2="14" y2="14"/><line x1="14" y1="8" x2="8" y2="14"/>
        </svg>
        <p>No se encontró información sobre ese tema</p>
      </div>
    `;
  }

  closeResults() {
    this.searchResults.classList.add('hidden');
    this.pdfList.classList.remove('hidden');
    this.emptyState.classList.toggle('hidden', this.pdfManager.documents.size > 0);
    
    const sectionHeader = document.querySelector('.section-header');
    if (sectionHeader) sectionHeader.classList.remove('hidden');
  }

  clearSearch() {
    this.searchInput.value = '';
    this.clearSearchBtn.classList.add('hidden');
    this.closeResults();
    this.searchInput.focus();
  }

  /* ========================================
     PDF LIBRARY
     ======================================== */

  renderLibrary() {
    const docs = this.pdfManager.getAllDocuments();
    this.pdfCount.textContent = docs.length;

    // Update search index
    for (const doc of docs) {
      this.searchEngine.addDocument(doc.id, doc.name, doc.textByPage);
    }

    if (docs.length === 0) {
      this.emptyState.classList.remove('hidden');
      this.pdfList.innerHTML = '';
      return;
    }

    this.emptyState.classList.add('hidden');
    this.pdfList.innerHTML = docs.map(doc => `
      <div class="pdf-card" data-id="${doc.id}">
        <div class="pdf-card-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
            <line x1="16" y1="13" x2="8" y2="13"/>
            <line x1="16" y1="17" x2="8" y2="17"/>
          </svg>
        </div>
        <div class="pdf-card-info">
          <div class="pdf-card-name">${this.escapeHtml(doc.name)}</div>
          <div class="pdf-card-meta">${doc.pageCount} página${doc.pageCount > 1 ? 's' : ''} · ${this.formatDate(doc.addedAt)}</div>
        </div>
        <button class="pdf-card-delete" data-delete-id="${doc.id}" aria-label="Eliminar ${doc.name}">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      </div>
    `).join('');

    // Bind events
    this.pdfList.querySelectorAll('.pdf-card').forEach(card => {
      card.addEventListener('click', (e) => {
        // Don't open if clicking delete button
        if (e.target.closest('.pdf-card-delete')) return;
        const id = card.dataset.id;
        this.openPDFViewer(id);
      });
    });

    this.pdfList.querySelectorAll('.pdf-card-delete').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.deleteId;
        this.deletePDF(id);
      });
    });
  }

  async onFilesSelected(event) {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;

    for (const file of files) {
      const ext = file.name.split('.').pop().toLowerCase();
      if (!['pdf', 'docx', 'xlsx'].includes(ext)) {
        this.showToast('Formato no soportado', 'error');
        continue;
      }

      try {
        this.showLoading('Procesando Documento...');
        const doc = await this.pdfManager.loadDocument(file, (msg) => {
          this.loadingText.textContent = msg;
        });
        this.searchEngine.addDocument(doc.id, doc.name, doc.textByPage);
        this.showToast(`"${doc.name}" añadido correctamente`, 'success');
      } catch (error) {
        console.error('Error loading PDF:', error);
        this.showToast(`Error al cargar "${file.name}"`, 'error');
      }
    }

    this.hideLoading();
    this.renderLibrary();
    
    // Reset file input
    this.fileInput.value = '';
  }

  async deletePDF(id) {
    const doc = this.pdfManager.documents.get(id);
    if (!doc) return;

    // Confirm dialog
    if (!confirm(`¿Eliminar "${doc.name}"?`)) return;

    this.searchEngine.removeDocument(id);
    
    // Clean up heavy localStorage entries first
    try {
      localStorage.removeItem(`doc_text_${id}`);
      localStorage.removeItem(`doc_data_${id}`);
      localStorage.removeItem(`pdf_text_${id}`);
      localStorage.removeItem(`pdf_data_${id}`);
    } catch (e) { /* ignore */ }

    await this.pdfManager.removePDF(id);
    
    this.renderLibrary();
    this.showToast('Documento eliminado', 'success');
  }

  /* ========================================
     PDF VIEWER
     ======================================== */

  async openPDFViewer(docId, page = 1) {
    const doc = this.pdfManager.documents.get(docId);
    if (!doc) return;

    this.showLoading('Abriendo Documento...');

    try {
      await this.pdfManager.openDocument(docId, page);
      
      this.viewerTitle.textContent = doc.name;
      this.totalPagesSpan.textContent = this.pdfManager.getTotalPages();
      
      await this.renderDocumentViewport();
      this.updatePageControls();

      this.showViewer();
    } catch (error) {
      console.error('Error opening doc:', error);
      this.showToast('Error al abrir el documento', 'error');
    }

    this.hideLoading();
  }

  async renderDocumentViewport() {
    const doc = this.pdfManager.documents.get(this.pdfManager.currentDocId);
    if (!doc) return;

    if (doc.type === 'pdf') {
      this.pdfCanvas.classList.remove('hidden');
      this.textView.classList.add('hidden');
      await this.pdfManager.renderPage(this.pdfManager.currentPage);
      // Wait for canvas to draw, then inject highlights above it
      this.injectHighlightBoxes(doc, this.pdfManager.currentPage);
    } else {
      this.pdfCanvas.classList.add('hidden');
      this.textView.classList.remove('hidden');
      
      let text = doc.textByPage[this.pdfManager.currentPage - 1] || "";
      // Gather active query words
      let allWords = [];
      for (const q of this.activeSearchQueries) {
         let w = this.searchEngine.normalize(q.trim()).split(/\s+/).filter(w => w.length > 1);
         allWords.push(...w);
      }
      this.textView.innerHTML = this.searchEngine.highlightText(this.escapeHtml(text), allWords, false);
    }
  }

  async injectHighlightBoxes(doc, pageNum) {
    if (!this.pdfManager.currentPdfDoc) return;
    
    try {
      const page = await this.pdfManager.currentPdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const viewport = page.getViewport({ scale: this.pdfManager.scale });
      
      const textLayerDiv = document.getElementById('text-layer');
      textLayerDiv.innerHTML = '';
      textLayerDiv.style.width = viewport.width + 'px';
      textLayerDiv.style.height = viewport.height + 'px';
      
      // We must import renderTextLayer dynamically or assume it's in pdfManager
      // Since it's not exported to uiController, let's call a method on pdfManager
      await this.pdfManager.renderTextLayer(page, textLayerDiv, textContent, viewport);

      // Now highlight matching words!
      let allWords = [];
      for (const q of this.activeSearchQueries) {
         let w = this.searchEngine.normalize(q.trim()).split(/\s+/).filter(w => w.length > 1);
         allWords.push(...w);
      }

      if (allWords.length > 0) {
        for (const span of textLayerDiv.childNodes) {
          const spanText = span.textContent || "";
          const normalizedSpan = this.searchEngine.normalize(spanText);
          let matchFound = false;
          
          for (const word of allWords) {
            if (normalizedSpan.includes(word)) {
              matchFound = true; break;
            }
          }

          if (matchFound) {
            span.classList.add('pdf-highlight');
          }
        }
      }
    } catch (e) {
      console.warn("Could not inject text layer highlights", e);
    }
  }

  async translateCurrentPage() {
    const doc = this.pdfManager.documents.get(this.pdfManager.currentDocId);
    if (!doc) return;
    
    this.showLoading('IA: Traduciendo página...');
    try {
        let text = doc.textByPage[this.pdfManager.currentPage - 1] || "";
        
        // We translate to Spanish (Assuming source is EN or DE)
        // If it's a PDF, we must switch to Text View to show translation
        this.pdfCanvas.classList.add('hidden');
        this.textView.classList.remove('hidden');
        this.textView.innerHTML = '<div class="loading-state">Generando traducción inteligente...</div>';
        
        const translated = await this.translationManager.translate(text, 'en', 'es');
        this.textView.innerHTML = `<div style="padding:10px; background:#222; margin-bottom:10px; border-radius:4px; font-weight:bold; color:#0f0;"> Traducción IA Automática </div>` + this.escapeHtml(translated).replace(/\n/g, '<br>');
    } catch (e) {
        this.showToast('Error en la traducción. Revise si la IA cargó.', 'error');
    }
    this.hideLoading();
  }

  async openResultInViewer(docId, page, result) {
    await this.openPDFViewer(docId, page);

    // Show highlight bar
    this.highlightBar.classList.remove('hidden');
    this.highlightText.textContent = `Buscando: "${result.context.substring(0, 50)}..."`;
    this.highlightCounter.textContent = `Pág. ${page}`;
  }

  closeHighlight() {
    this.highlightBar.classList.add('hidden');
  }

  navigateHighlight(direction) {
    // For now, just navigate pages
    if (direction > 0) this.nextPage();
    else this.prevPage();
  }

  async prevPage() {
    const page = await this.pdfManager.prevPage();
    if (page) {
      await this.renderDocumentViewport();
      this.updatePageControls();
    }
  }

  async nextPage() {
    const page = await this.pdfManager.nextPage();
    if (page) {
      await this.renderDocumentViewport();
      this.updatePageControls();
    }
  }

  async goToPage(num) {
    const page = await this.pdfManager.goToPage(num);
    if (page) {
      await this.renderDocumentViewport();
      this.updatePageControls();
    }
  }

  updatePageControls() {
    const current = this.pdfManager.currentPage;
    const total = this.pdfManager.getTotalPages();

    this.pageNumberInput.value = current;
    this.pageNumberInput.max = total;
    this.totalPagesSpan.textContent = total;
    this.viewerPageInfo.textContent = `Página ${current} / ${total}`;

    this.prevPageBtn.disabled = current <= 1;
    this.nextPageBtn.disabled = current >= total;
  }

  /* ========================================
     SCREEN TRANSITIONS
     ======================================== */

  showViewer() {
    this.screenLibrary.classList.remove('active');
    this.screenLibrary.classList.add('slide-out');
    this.screenViewer.classList.add('active');
    this.addPdfBtn.classList.add('hidden');
  }

  showLibrary() {
    this.screenViewer.classList.remove('active');
    this.screenLibrary.classList.remove('slide-out');
    this.screenLibrary.classList.add('active');
    this.addPdfBtn.classList.remove('hidden');
    this.closeHighlight();
  }

  /* ========================================
     LOADING & TOAST
     ======================================== */

  showLoading(text = 'Cargando...') {
    this.loadingText.textContent = text;
    this.loadingOverlay.classList.remove('hidden');
  }

  hideLoading() {
    this.loadingOverlay.classList.add('hidden');
  }

  showToast(message, type = '') {
    this.toast.textContent = message;
    this.toast.className = 'toast';
    if (type) this.toast.classList.add(type);
    
    // Trigger show
    requestAnimationFrame(() => {
      this.toast.classList.add('show');
    });

    setTimeout(() => {
      this.toast.classList.remove('show');
      setTimeout(() => {
        this.toast.className = 'toast hidden';
      }, 300);
    }, 2500);
  }

  /* ========================================
     UTILITIES
     ======================================== */

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  formatDate(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    
    if (diff < 60000) return 'Ahora mismo';
    if (diff < 3600000) return `Hace ${Math.floor(diff / 60000)} min`;
    if (diff < 86400000) return `Hoy`;
    if (diff < 172800000) return 'Ayer';
    
    return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  }
}

export default UIController;
