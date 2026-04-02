/**
 * Search Engine - Indexes PDF text and performs searches
 */

class SearchEngine {
  constructor() {
    /** @type {Map<string, {name: string, textByPage: string[]}>} */
    this.index = new Map();
  }

  /**
   * Index a document for searching
   * @param {string} id - Document ID
   * @param {string} name - Document name
   * @param {string[]} textByPage - Text content per page
   */
  addDocument(id, name, textByPage) {
    this.index.set(id, { name, textByPage });
  }

  /**
   * Remove a document from the index
   * @param {string} id 
   */
  removeDocument(id) {
    this.index.delete(id);
  }

  /**
   * Normalize text for accent-insensitive search
   * @param {string} text 
   * @returns {string}
   */
  normalize(text) {
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  /**
   * Search across all indexed documents
   * @param {string} query 
   * @returns {SearchResult[]}
   */
  search(query) {
    let cleanQuery = query.trim();
    let exactMatch = false;

    // Detect exact match syntax ("word" or *word*)
    if ((cleanQuery.startsWith('"') && cleanQuery.endsWith('"')) || 
        (cleanQuery.startsWith('*') && cleanQuery.endsWith('*'))) {
      exactMatch = true;
      cleanQuery = cleanQuery.substring(1, cleanQuery.length - 1).trim();
    }

    if (!cleanQuery || cleanQuery.length < 2) return [];

    const normalizedQuery = this.normalize(cleanQuery);
    const queryWords = normalizedQuery.split(/\s+/).filter(w => w.length > 1);
    const results = [];

    for (const [docId, doc] of this.index) {
      for (let pageIdx = 0; pageIdx < doc.textByPage.length; pageIdx++) {
        const pageText = doc.textByPage[pageIdx];
        const normalizedPage = this.normalize(pageText);

        // Check if all query words appear on this page
        const allWordsFound = queryWords.every(word => {
          if (!exactMatch) return normalizedPage.includes(word);
          const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          return new RegExp(`\\b${escaped}\\b`).test(normalizedPage);
        });
        
        if (!allWordsFound) continue;

        // Find the best matching segment
        const segments = this.findMatchingSegments(pageText, normalizedPage, queryWords, normalizedQuery, exactMatch);
        
        for (const segment of segments) {
          results.push({
            docId,
            docName: doc.name,
            page: pageIdx + 1,
            context: segment.context,
            contextHighlighted: segment.highlighted,
            score: segment.score,
            matchStart: segment.matchStart,
          });
        }
      }
    }

    // Sort by score (best match first)
    results.sort((a, b) => b.score - a.score);

    // Limit results
    return results.slice(0, 20);
  }

  /**
   * Find matching text segments with context
   * @param {string} originalText 
   * @param {string} normalizedText 
   * @param {string[]} queryWords 
   * @param {string} fullQuery 
   * @returns {Array}
   */
  findMatchingSegments(originalText, normalizedText, queryWords, fullQuery, exactMatch) {
    const segments = [];
    const contextRadius = 80; // characters of context around match

    // First try exact phrase match (only if not forcing exact word bounds for each word separately, though we can skip phrase match if exactMatch is active for simplicity and fall back to cluster match, which will do phrase match effectively anyway).
    if (!exactMatch) {
      let idx = normalizedText.indexOf(fullQuery);
      if (idx !== -1) {
        while (idx !== -1 && segments.length < 3) {
          const segment = this.extractContext(originalText, idx, fullQuery.length, contextRadius, queryWords, exactMatch);
          segment.score = 100; // Highest score for exact match
          segments.push(segment);
          idx = normalizedText.indexOf(fullQuery, idx + 1);
        }
        return segments;
      }
    }

    // Fall back to word-by-word matching
    // Find the position where most query words are closest together
    const positions = [];
    for (const word of queryWords) {
      if (!exactMatch) {
        let pos = normalizedText.indexOf(word);
        while (pos !== -1) {
          positions.push({ word, pos, len: word.length });
          pos = normalizedText.indexOf(word, pos + 1);
        }
      } else {
        const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\b${escaped}\\b`, 'g');
        let match;
        while ((match = regex.exec(normalizedText)) !== null) {
          positions.push({ word, pos: match.index, len: word.length });
        }
      }
    }

    if (positions.length === 0) return segments;

    // Group positions into clusters
    positions.sort((a, b) => a.pos - b.pos);
    
    const used = new Set();
    for (const p of positions) {
      if (used.has(`${p.pos}-${p.word}`)) continue;
      
      const segment = this.extractContext(originalText, p.pos, p.len, contextRadius, queryWords, exactMatch);
      segment.score = queryWords.length > 1 ? 50 : 70;
      segments.push(segment);
      used.add(`${p.pos}-${p.word}`);
      
      if (segments.length >= 3) break;
    }

    return segments;
  }

  /**
   * Extract context around a match position
   * @param {string} text - Original text
   * @param {number} matchPos - Position of match
   * @param {number} matchLen - Length of match
   * @param {number} radius - Context radius
   * @param {string[]} queryWords - Words to highlight
   * @returns {Object}
   */
  extractContext(text, matchPos, matchLen, radius, queryWords, exactMatch) {
    let start = Math.max(0, matchPos - radius);
    let end = Math.min(text.length, matchPos + matchLen + radius);

    // Adjust to word boundaries
    while (start > 0 && text[start - 1] !== ' ' && text[start - 1] !== '\n') start--;
    while (end < text.length && text[end] !== ' ' && text[end] !== '\n') end++;

    let context = text.substring(start, end).trim();
    if (start > 0) context = '...' + context;
    if (end < text.length) context = context + '...';

    // Create highlighted version
    const highlighted = this.highlightText(context, queryWords, exactMatch);

    return {
      context,
      highlighted,
      matchStart: matchPos,
    };
  }

  /**
   * Highlight matching words in text
   * @param {string} text 
   * @param {string[]} queryWords 
   * @returns {string}
   */
  highlightText(text, queryWords, exactMatch) {
    let result = text;
    const normalizedResult = this.normalize(text);

    // Build a map of positions to highlight
    const highlights = [];
    for (const word of queryWords) {
      if (!exactMatch) {
        let idx = normalizedResult.indexOf(word);
        while (idx !== -1) {
          highlights.push({ start: idx, end: idx + word.length });
          idx = normalizedResult.indexOf(word, idx + 1);
        }
      } else {
        const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\b${escaped}\\b`, 'g');
        let match;
        while ((match = regex.exec(normalizedResult)) !== null) {
          highlights.push({ start: match.index, end: match.index + word.length });
        }
      }
    }

    // Merge overlapping highlights
    highlights.sort((a, b) => a.start - b.start);
    const merged = [];
    for (const h of highlights) {
      if (merged.length > 0 && h.start <= merged[merged.length - 1].end) {
        merged[merged.length - 1].end = Math.max(merged[merged.length - 1].end, h.end);
      } else {
        merged.push({ ...h });
      }
    }

    // Apply highlights (from end to start to maintain positions)
    for (let i = merged.length - 1; i >= 0; i--) {
      const { start, end } = merged[i];
      const before = result.substring(0, start);
      const match = result.substring(start, end);
      const after = result.substring(end);
      result = before + '<mark>' + match + '</mark>' + after;
    }

    return result;
  }
}

/**
 * @typedef {Object} SearchResult
 * @property {string} docId - Document ID
 * @property {string} docName - Document name
 * @property {number} page - Page number (1-based)
 * @property {string} context - Raw context text
 * @property {string} contextHighlighted - Context with <mark> tags
 * @property {number} score - Relevance score
 * @property {number} matchStart - Position in page text
 */

export default SearchEngine;
