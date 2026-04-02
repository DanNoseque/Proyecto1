/**
 * PDF Manager - Handles PDF loading, text extraction, and rendering
 */
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerURL from 'pdfjs-dist/build/pdf.worker.mjs?url';
import { OfficeParser } from './documentParser.js';

// Configure pdf.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerURL;

/**
 * @typedef {Object} PDFDocument
 * @property {string} id - Unique identifier
 * @property {string} name - File name
 * @property {number} pageCount - Number of pages
 * @property {string[]} textByPage - Extracted text per page
 * @property {string} dataUrl - Base64 data URL for storage (only for PDFs)
 * @property {number} addedAt - Timestamp
 * @property {string} type - Document type ('pdf', 'docx', 'xlsx')
 */

class PDFManager {
  constructor() {
    /** @type {Map<string, PDFDocument>} */
    this.documents = new Map();
    /** @type {import('pdfjs-dist').PDFDocumentProxy|null} */
    this.currentPdfDoc = null;
    this.currentDocId = null;
    this.currentPage = 1;
    this.scale = 1.5;
    this.canvas = null;
    this.ctx = null;
  }

  /**
   * Initialize with stored documents
   */
  async init() {
    this.canvas = document.getElementById('pdf-canvas');
    this.ctx = this.canvas.getContext('2d');
    await this.loadFromStorage();
  }

  /**
   * Generate unique ID
   */
  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
  }

  /**
   * Load a Document (PDF/DOCX/XLSX) from a File object, extract text, and store it
   * @param {File} file 
   * @param {Function} onProgress 
   * @returns {Promise<PDFDocument>}
   */
  async loadDocument(file, onProgress) {
    const arrayBuffer = await file.arrayBuffer();
    const extension = file.name.split('.').pop().toLowerCase();
    
    let textByPage = [];
    let pageCount = 0;
    let dataUrl = "";
    let docType = "pdf";

    if (extension === 'pdf') {
      docType = "pdf";
      // Create a copy for pdf.js to prevent ArrayBuffer detachment error
      const pdfData = new Uint8Array(arrayBuffer.slice(0));

      onProgress?.('Cargando PDF...');
      const pdfDoc = await pdfjsLib.getDocument({ data: pdfData }).promise;

      pageCount = pdfDoc.numPages;
      for (let i = 1; i <= pageCount; i++) {
        onProgress?.(`Extrayendo texto... Página ${i}/${pageCount}`);
        const page = await pdfDoc.getPage(i);
        const textContent = await page.getTextContent();
        const text = textContent.items.map(item => item.str).join(' ');
        textByPage.push(text);
      }

      // Convert to base64 for storage
      const base64 = this.arrayBufferToBase64(arrayBuffer);
      dataUrl = `data:application/pdf;base64,${base64}`;

    } else if (extension === 'docx') {
      docType = "docx";
      onProgress?.('Procesando Word...');
      textByPage = await OfficeParser.parseDocx(arrayBuffer);
      pageCount = textByPage.length;
    } else if (extension === 'xlsx') {
      docType = "xlsx";
      onProgress?.('Procesando Excel...');
      textByPage = await OfficeParser.parseXlsx(arrayBuffer);
      pageCount = textByPage.length;
    } else {
      throw new Error(`Formato no soportado: ${extension}`);
    }

    const doc = {
      id: this.generateId(),
      name: file.name,
      pageCount,
      textByPage,
      dataUrl,
      addedAt: Date.now(),
      type: docType
    };

    this.documents.set(doc.id, doc);
    await this.saveDocumentData(doc);
    await this.saveToStorage();

    return doc;
  }

  /**
   * Remove a PDF document
   * @param {string} id 
   */
  async removePDF(id) {
    this.documents.delete(id);
    await this.saveToStorage();
  }

  /**
   * Open a document for viewing
   * @param {string} id 
   * @param {number} page 
   */
  async openDocument(id, page = 1) {
    const doc = this.documents.get(id);
    if (!doc) return;

    this.currentDocId = id;
    this.currentPage = page;
    this.currentPdfDoc = null; // Clear previous state

    if (doc.type === 'pdf') {
      // Convert base64 back to Uint8Array
      const base64 = doc.dataUrl.split(',')[1];
      const binaryString = atob(base64);
      const bytes = new Uint8Array(binaryString.length);
      for (let i = 0; i < binaryString.length; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      this.currentPdfDoc = await pdfjsLib.getDocument({ data: bytes }).promise;
    }
  }

  /**
   * Render a specific page
   * @param {number} pageNum 
   */
  async renderPage(pageNum) {
    if (!this.currentPdfDoc) return;

    const page = await this.currentPdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: this.scale });

    // Set canvas dimensions for high DPI
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = viewport.width * dpr;
    this.canvas.height = viewport.height * dpr;
    this.canvas.style.width = viewport.width + 'px';
    this.canvas.style.height = viewport.height + 'px';

    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    await page.render({
      canvasContext: this.ctx,
      viewport: viewport,
    }).promise;

    this.currentPage = pageNum;
  }

  /**
   * Render invisible text layer for highlighting
   */
  async renderTextLayer(page, container, textContent, viewport) {
    // Set custom CSS variable for scaling
    container.style.setProperty('--scale-factor', viewport.scale);
    
    await pdfjsLib.renderTextLayer({
      textContentSource: textContent,
      container: container,
      viewport: viewport,
      textDivs: []
    }).promise;
  }

  /**
   * Navigate pages
   */
  async nextPage() {
    const doc = this.documents.get(this.currentDocId);
    if (!doc || this.currentPage >= doc.pageCount) return;
    this.currentPage++;
    return this.currentPage;
  }

  async prevPage() {
    if (!this.currentDocId || this.currentPage <= 1) return;
    this.currentPage--;
    return this.currentPage;
  }

  async goToPage(pageNum) {
    const doc = this.documents.get(this.currentDocId);
    if (!doc) return;
    this.currentPage = Math.max(1, Math.min(pageNum, doc.pageCount));
    return this.currentPage;
  }

  /**
   * Zoom (only applies to PDF canvas visually, but leaving generic)
   */
  async zoomIn() {
    this.scale = Math.min(this.scale + 0.3, 4);
    if (this.currentPdfDoc) await this.renderPage(this.currentPage);
  }

  async zoomOut() {
    this.scale = Math.max(this.scale - 0.3, 0.5);
    if (this.currentPdfDoc) await this.renderPage(this.currentPage);
  }

  /**
   * Get total pages of current document
   */
  getTotalPages() {
    const doc = this.documents.get(this.currentDocId);
    return doc ? doc.pageCount : 0;
  }

  /**
   * Get all documents as array
   * @returns {PDFDocument[]}
   */
  getAllDocuments() {
    return Array.from(this.documents.values()).sort((a, b) => b.addedAt - a.addedAt);
  }

  /**
   * Storage methods using localStorage (works in both web and Capacitor WebView)
   */
  async saveToStorage() {
    try {
      // Split storage: save each PDF separately
      const index = {};
      for (const [id, doc] of this.documents) {
        index[id] = {
          id: doc.id,
          name: doc.name,
          pageCount: doc.pageCount,
          addedAt: doc.addedAt,
          type: doc.type || 'pdf'
        };
      }
      localStorage.setItem('doc_index', JSON.stringify(index));
    } catch (error) {
      console.error('Error saving index to storage:', error);
    }
  }

  async saveDocumentData(doc) {
    // Save text data
    try {
      localStorage.setItem(`doc_text_${doc.id}`, JSON.stringify(doc.textByPage));
    } catch (e) {
      console.warn('Could not save text for', doc.name);
    }
    // Save PDF data only if it exists
    if (doc.type === 'pdf' && doc.dataUrl) {
      try {
        localStorage.setItem(`doc_data_${doc.id}`, doc.dataUrl);
      } catch (e) {
        console.warn('Could not save PDF data for', doc.name);
      }
    }
  }

  async loadFromStorage() {
    try {
      // Legacy support for pdf_index
      const indexStr = localStorage.getItem('doc_index') || localStorage.getItem('pdf_index');
      if (!indexStr) return;

      const index = JSON.parse(indexStr);
      for (const [id, meta] of Object.entries(index)) {
        const textStr = localStorage.getItem(`doc_text_${id}`) || localStorage.getItem(`pdf_text_${id}`);
        let dataUrl = null;
        if ((meta.type === 'pdf') || !meta.type) {
            dataUrl = localStorage.getItem(`doc_data_${id}`) || localStorage.getItem(`pdf_data_${id}`);
        }

        if (textStr && (dataUrl || meta.type !== 'pdf')) {
          this.documents.set(id, {
            ...meta,
            type: meta.type || 'pdf',
            textByPage: JSON.parse(textStr),
            dataUrl: dataUrl || "",
          });
        }
      }
    } catch (error) {
      console.error('Error loading from storage:', error);
    }
  }

  /**
   * Helper: ArrayBuffer to Base64
   */
  arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const chunkSize = 8192;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      binary += String.fromCharCode(...chunk);
    }
    return btoa(binary);
  }
}

export default PDFManager;
