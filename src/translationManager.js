import { pipeline, env } from '@xenova/transformers';

// Configure transformers to use local cache and optimize for web
env.allowLocalModels = false; // We download from HF Hub
env.useBrowserCache = true; // Use IndexedDB

class TranslationManager {
  constructor() {
    this.translators = {};
    this.isLoading = false;
  }

  /**
   * Load a translation model
   * @param {string} sourceLang 
   * @param {string} targetLang 
   * @param {Function} onProgress
   */
  async loadModel(sourceLang, targetLang, onProgress) {
    const key = `${sourceLang}-${targetLang}`;
    // Marian models on Xenova are typically named "opus-mt-{src}-{tgt}"
    const modelName = `Xenova/opus-mt-${sourceLang}-${targetLang}`;
    
    if (this.translators[key]) return; // Already loaded

    this.isLoading = true;
    try {
      this.translators[key] = await pipeline('translation', modelName, {
        progress_callback: (x) => {
          if (x.status === 'downloading') {
            onProgress?.(`IA: Descargando ${sourceLang}-${targetLang} (${Math.round(x.progress || 0)}%)`);
          } else if (x.status === 'init') {
            onProgress?.(`IA: Preparando modelo libre...`);
          }
        }
      });
    } catch (e) {
      console.error(`Failed to load model ${modelName}`, e);
      throw new Error(`Error descargando traductor para ${sourceLang}`);
    } finally {
      this.isLoading = false;
    }
  }

  /**
   * Translate text
   * @param {string} text 
   * @param {string} sourceLang 
   * @param {string} targetLang 
   * @returns {Promise<string>}
   */
  async translate(text, sourceLang, targetLang) {
    const key = `${sourceLang}-${targetLang}`;
    if (!text || !text.trim()) return text;
    if (!this.translators[key]) {
      throw new Error(`Modelo no cargado. Primero cargue el modelo para ${key}`);
    }
    
    // The opus models generally have a maximum token length. 
    // For single words or short phrases it's fine. For full pages, we chunk it by sentences.
    const chunks = this.chunkSentences(text);
    let translatedText = '';

    for (const chunk of chunks) {
      if (!chunk.trim()) {
        translatedText += chunk;
        continue;
      }
      const result = await this.translators[key](chunk);
      translatedText += result[0].translation_text + ' ';
    }

    return translatedText.trim();
  }

  /**
   * Split text into sentences for batch processing
   */
  chunkSentences(text) {
    // Simple split by period, newline, or typical ends. Keep the delimiters.
    return text.match(/[^.!?\n]+[.!?\n]+/g) || [text];
  }
}

export default TranslationManager;
