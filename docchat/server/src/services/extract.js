import path from 'path';
// Import the inner file: the package's index.js runs a debug routine when imported as ESM.
import pdfParse from 'pdf-parse/lib/pdf-parse.js';
import { HttpError } from '../utils.js';

export async function extractText(file) {
  const ext = path.extname(file.originalname).toLowerCase();

  if (ext === '.txt' || ext === '.md') {
    return file.buffer.toString('utf8');
  }

  if (ext === '.pdf') {
    // Don't trust the extension alone: check the PDF magic number
    if (file.buffer.subarray(0, 5).toString() !== '%PDF-') {
      throw new HttpError(415, 'That file is not a valid PDF');
    }
    try {
      const data = await pdfParse(file.buffer);
      return data.text || '';
    } catch {
      throw new HttpError(422, 'Could not read this PDF (it may be corrupted or password protected)');
    }
  }

  throw new HttpError(415, 'Only PDF, TXT and MD files are supported');
}
