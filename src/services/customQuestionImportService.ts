import JSZip from 'jszip';

export interface PreparedQuestionPhoto {
  id: string;
  fileName: string;
  mime: string;
  base64: string;
  previewUrl: string;
}

export interface PreparedQuestionFile {
  kind: 'docx' | 'pdf' | 'txt';
  fileName: string;
  fileSizeBytes: number;
  extractedText?: string;
  pdfBase64?: string;
}

export const MAX_CUSTOM_PHOTOS = 6;
const MAX_DOCX_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_PDF_BYTES = 2.5 * 1024 * 1024; // 2.5 MB (~3.3 MB base64, safely inside Vercel 4.5 MB limit)
const MAX_TXT_BYTES = 1 * 1024 * 1024; // 1 MB
const MAX_EXTRACTED_TEXT_CHARS = 30_000;
const MAX_DOCX_XML_CHARS = 4_000_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo procesar la imagen seleccionada.'));
    img.src = src;
  });
}

export async function compressQuestionPhoto(
  file: File,
  maxSidePx = 1400,
  quality = 0.76
): Promise<PreparedQuestionPhoto> {
  const mime = (file.type || '').toLowerCase();
  const isImage =
    mime.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '');
  if (!isImage) {
    throw new Error('Selecciona una fotografía válida (JPG, PNG o WEBP).');
  }

  const dataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(dataUrl);

  const scale = Math.min(1, maxSidePx / Math.max(img.width || 1, img.height || 1));
  const targetWidth = Math.max(1, Math.round((img.width || 1) * scale));
  const targetHeight = Math.max(1, Math.round((img.height || 1) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tu navegador no pudo preparar la fotografía para lectura.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const compressedUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = compressedUrl.replace(/^data:image\/jpeg;base64,/, '');

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    fileName: file.name || 'foto-preguntas.jpg',
    mime: 'image/jpeg',
    base64,
    previewUrl: compressedUrl,
  };
}

function extractTextFromWordXml(xmlString: string): string {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlString, 'application/xml');
  if (xmlDoc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('El documento Word (.docx) tiene una estructura dañada o no compatible.');
  }

  const lines: string[] = [];
  const paragraphs = xmlDoc.getElementsByTagNameNS('*', 'p');

  for (let i = 0; i < paragraphs.length; i += 1) {
    const p = paragraphs[i];
    const parts: string[] = [];

    const walk = (node: Node) => {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as Element;
        const local = el.localName;
        if (local === 't') {
          parts.push(el.textContent || '');
          return;
        }
        if (local === 'tab') {
          parts.push(' ');
          return;
        }
        if (local === 'br' || local === 'cr') {
          parts.push('\n');
          return;
        }
      }
      for (let child = node.firstChild; child; child = child.nextSibling) {
        walk(child);
      }
    };

    walk(p);
    const line = parts.join('').replace(/[ \t]+/g, ' ').trim();
    if (line) {
      lines.push(line);
    }
  }

  return lines.join('\n').trim();
}

async function extractTextFromDocxFile(file: File): Promise<string> {
  if (file.size > MAX_DOCX_BYTES) {
    throw new Error('El archivo Word supera el máximo de 10 MB. Reduce imágenes pesadas o guarda las preguntas en un nuevo archivo .docx.');
  }

  const buffer = await file.arrayBuffer();
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error('No se pudo abrir el archivo Word (.docx). Verifica que esté guardado en formato .docx estándar.');
  }

  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('Este archivo no contiene texto de Word válido (word/document.xml).');
  }

  const xmlText = await docEntry.async('string');
  if (xmlText.length > MAX_DOCX_XML_CHARS) {
    throw new Error('El documento Word es demasiado extenso para procesarse de una sola vez.');
  }

  const extracted = extractTextFromWordXml(xmlText);
  if (!extracted || extracted.length < 5) {
    throw new Error(
      'El archivo Word parece vacío o contiene solo imágenes pegadas. Si tus preguntas son imágenes dentro de Word, súbelas como Fotos o guárdalo como PDF.'
    );
  }

  return extracted.slice(0, MAX_EXTRACTED_TEXT_CHARS);
}

export async function prepareCustomQuestionFile(file: File): Promise<PreparedQuestionFile> {
  const lowerName = (file.name || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (lowerName.endsWith('.doc') && !lowerName.endsWith('.docx')) {
    throw new Error(
      'Los archivos Word antiguos (.doc) no se pueden leer directamente. Ábrelo en Word y guárdalo como .docx o PDF para subirlo.'
    );
  }

  // Word (.docx)
  if (
    lowerName.endsWith('.docx') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    const extractedText = await extractTextFromDocxFile(file);
    return {
      kind: 'docx',
      fileName: file.name || 'preguntas.docx',
      fileSizeBytes: file.size,
      extractedText,
    };
  }

  // PDF (.pdf)
  if (lowerName.endsWith('.pdf') || mime === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(
        'Este PDF pesa más de 2.5 MB. Puedes subir el archivo original en Word (.docx), comprimir el PDF, o subir hasta 6 fotos de las páginas.'
      );
    }
    const dataUrl = await readFileAsDataUrl(file);
    const pdfBase64 = dataUrl.replace(/^data:application\/pdf;base64,/i, '').trim();
    if (!pdfBase64) {
      throw new Error('No se pudo leer el contenido del archivo PDF.');
    }
    return {
      kind: 'pdf',
      fileName: file.name || 'preguntas.pdf',
      fileSizeBytes: file.size,
      pdfBase64,
    };
  }

  // Plain text (.txt / .md)
  if (lowerName.endsWith('.txt') || lowerName.endsWith('.md') || mime.startsWith('text/')) {
    if (file.size > MAX_TXT_BYTES) {
      throw new Error('El archivo de texto supera el límite de 1 MB.');
    }
    const text = (await file.text()).trim();
    if (text.length < 5) {
      throw new Error('El archivo de texto está vacío.');
    }
    return {
      kind: 'txt',
      fileName: file.name || 'preguntas.txt',
      fileSizeBytes: file.size,
      extractedText: text.slice(0, MAX_EXTRACTED_TEXT_CHARS),
    };
  }

  throw new Error(
    'Formato no compatible. Sube un archivo Word (.docx), PDF (.pdf) o Texto (.txt), o usa la opción de Fotos.'
  );
}
