import mammoth from 'mammoth';
import * as XLSX from 'xlsx';

/**
 * Handles extraction of text from non-PDF office documents
 */
export class OfficeParser {
  /**
   * Parse a DOCX file
   * @param {ArrayBuffer} arrayBuffer 
   * @returns {Promise<string[]>} Returns array of strings (we treat it as one "page" for simplicity, or we can split by arbitrary length)
   */
  static async parseDocx(arrayBuffer) {
    try {
      const result = await mammoth.extractRawText({ arrayBuffer });
      const text = result.value;
      
      // Word documents don't have strict graphical pages like PDFs. 
      // We'll chunk it into logical "pages" of roughly 3000 characters to match PDF search behavior.
      return this.chunkText(text, 3000);
    } catch (e) {
      console.error('Error parsing DOCX:', e);
      throw new Error('No se pudo leer el documento Word.');
    }
  }

  /**
   * Parse an XLSX file
   * @param {ArrayBuffer} arrayBuffer 
   * @returns {Promise<string[]>} Returns array of strings (one per sheet)
   */
  static async parseXlsx(arrayBuffer) {
    try {
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });
      const sheetsText = [];

      for (const sheetName of workbook.SheetNames) {
        const worksheet = workbook.Sheets[sheetName];
        // Convert the sheet to CSV or formatted text
        const csv = XLSX.utils.sheet_to_csv(worksheet);
        // We consider each sheet as a "page"
        sheetsText.push(`--- HOJA: ${sheetName} ---\n${csv}`);
      }

      return sheetsText;
    } catch (e) {
      console.error('Error parsing XLSX:', e);
      throw new Error('No se pudo leer el documento Excel.');
    }
  }

  /**
   * Helper to split long text into logical pages
   * @param {string} text 
   * @param {number} chunkSize 
   */
  static chunkText(text, chunkSize) {
    const chunks = [];
    let i = 0;
    while (i < text.length) {
      chunks.push(text.slice(i, i + chunkSize));
      i += chunkSize;
    }
    return chunks.length > 0 ? chunks : [''];
  }
}
