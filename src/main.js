/**
 * PDF Search Assistant - Main Entry Point
 */
import PDFManager from './pdfManager.js';
import SearchEngine from './searchEngine.js';
import UIController from './uiController.js';
import TranslationManager from './translationManager.js';
import './style.css';

async function initApp() {
  // Initialize PDF Manager
  const pdfManager = new PDFManager();
  await pdfManager.init();

  // Initialize Search Engine
  const searchEngine = new SearchEngine();

  // Initialize Translation Manager
  const translationManager = new TranslationManager();

  // Index all stored documents
  for (const doc of pdfManager.getAllDocuments()) {
    searchEngine.addDocument(doc.id, doc.name, doc.textByPage);
  }

  // Initialize UI
  const uiController = new UIController(pdfManager, searchEngine, translationManager);
  uiController.init();

  console.log('📄 PDF Search Assistant initialized');
  console.log(`📚 ${pdfManager.documents.size} PDFs loaded from storage`);
}

// Start the app
document.addEventListener('DOMContentLoaded', initApp);
