import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BRAND_NAME, BRAND_SLOGAN, MODULE_METADATA } from '../constants/education';
import type {
  ActivityConfig,
  ClassContent,
  EducationalDiagram,
  EvaluationContent,
  LearningGuideContent,
  MaterialContent,
  ModuleType,
  PresentationContent,
  WorkshopContent,
} from '../types';

export interface ExportOptions {
  moduleType: ModuleType;
  config: ActivityConfig;
  content: MaterialContent;
  teacherName: string;
  institution: string;
  includeSolutions: boolean;
  qrCodeDataUrl?: string;
  qrCodeToken?: string;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeFilename(title: string, ext: 'docx' | 'pdf' | 'xlsx'): string {
  const clean = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return `AULALISTA_${clean || 'Material'}.${ext}`;
}

function renderDiagramToPngDataUrl(diagram?: EducationalDiagram): string | null {
  if (!diagram || !diagram.nodes || diagram.nodes.length === 0) return null;
  if (typeof document === 'undefined') return null;

  const width = 1000;
  const nodes = diagram.nodes.slice(0, 5);
  const height = 220 + Math.ceil(nodes.length / 2) * 125;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Background
  ctx.fillStyle = '#F7F9FC';
  ctx.fillRect(0, 0, width, height);

  // Header strip
  ctx.fillStyle = '#0B1F3A';
  ctx.fillRect(0, 0, width, 96);

  // Gold accent hairline
  ctx.fillStyle = '#C89B3C';
  ctx.fillRect(0, 96, width, 5);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(diagram.title.slice(0, 65), 36, 46);

  ctx.fillStyle = '#93C5FD';
  ctx.font = '16px sans-serif';
  ctx.fillText(diagram.subtitle.slice(0, 95), 36, 76);

  // Draw cards for each node
  const colWidth = 445;
  const cardHeight = 96;
  const gapX = 36;
  const startX = 36;
  const startY = 132;

  nodes.forEach((node, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = startX + col * (colWidth + gapX);
    const y = startY + row * (cardHeight + 24);

    // Card surface
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x, y, colWidth, cardHeight, 10);
    ctx.fill();
    ctx.stroke();

    // Index badge square
    ctx.fillStyle = idx % 2 === 0 ? '#1D63FF' : '#0891B2';
    ctx.beginPath();
    ctx.roundRect(x + 16, y + 18, 34, 34, 7);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(String(idx + 1), x + 28, y + 41);

    // Label
    ctx.fillStyle = '#0B1F3A';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText(node.label.slice(0, 36), x + 64, y + 36);

    // Detail wrapped to 2 lines
    ctx.fillStyle = '#475569';
    ctx.font = '14px sans-serif';
    const detail = node.detail.slice(0, 105);
    const line1 = detail.slice(0, 50);
    const line2 = detail.slice(50, 102);
    ctx.fillText(line1, x + 64, y + 60);
    if (line2) {
      ctx.fillText(line2.trim(), x + 64, y + 80);
    }
  });

  return canvas.toDataURL('image/png');
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// ============================================================
// WORD (.docx) — PUBLICATION-READY JUSTIFIED ACADEMIC LAYOUT
// ============================================================

const DOCX_TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
};

function makeDocxSectionHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    keepNext: true,
    keepLines: true,
    spacing: { before: 280, after: 120 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 8, color: '1D63FF' },
    },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 26,
        color: '0B1F3A',
        font: 'Calibri',
      }),
    ],
  });
}

function makeDocxBodyParagraph(
  text: string,
  boldPrefix?: string,
  opts?: {
    keepNext?: boolean;
    indentLeft?: number;
    hanging?: number;
    after?: number;
    alignment?: (typeof AlignmentType)[keyof typeof AlignmentType];
  }
): Paragraph {
  const runs: TextRun[] = [];
  if (boldPrefix) {
    runs.push(
      new TextRun({
        text: `${boldPrefix} `,
        bold: true,
        size: 22,
        color: '0B1F3A',
        font: 'Calibri',
      })
    );
  }
  runs.push(new TextRun({ text: text || '', size: 22, color: '1E293B', font: 'Calibri' }));
  return new Paragraph({
    alignment: opts?.alignment ?? AlignmentType.JUSTIFIED,
    widowControl: true,
    keepNext: opts?.keepNext ?? false,
    indent:
      opts?.indentLeft !== undefined
        ? { left: opts.indentLeft, hanging: opts.hanging }
        : undefined,
    spacing: { after: opts?.after ?? 115, line: 276 },
    children: runs,
  });
}

function makeDocxBulletParagraph(text: string, bullet = '•', indentLeft = 360): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    widowControl: true,
    indent: { left: indentLeft, hanging: 220 },
    spacing: { after: 85, line: 276 },
    children: [
      new TextRun({ text: `${bullet}  `, bold: true, size: 22, color: '1D63FF', font: 'Calibri' }),
      new TextRun({ text: text || '', size: 22, color: '1E293B', font: 'Calibri' }),
    ],
  });
}

function makeDocxResponseLines(count: number): Paragraph[] {
  const safeCount = Math.max(2, Math.min(8, count || 3));
  const items: Paragraph[] = [];
  for (let i = 0; i < safeCount; i++) {
    items.push(
      new Paragraph({
        keepNext: i < safeCount - 1,
        spacing: { before: 130, after: 80 },
        border: {
          bottom: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
        },
        children: [new TextRun({ text: ' ', size: 20, font: 'Calibri' })],
      })
    );
  }
  return items;
}

function makeDocxTable(
  headers: string[],
  rows: string[][],
  opts?: { centerColumns?: number[]; boldFirstCol?: boolean }
): Table {
  const centerCols = new Set(opts?.centerColumns || []);

  const headerRow = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: headers.map(
      (h, colIdx) =>
        new TableCell({
          shading: { type: ShadingType.CLEAR, fill: '0B1F3A', color: 'auto' },
          verticalAlign: VerticalAlign.CENTER,
          margins: { top: 105, bottom: 105, left: 130, right: 130 },
          children: [
            new Paragraph({
              alignment: centerCols.has(colIdx) ? AlignmentType.CENTER : AlignmentType.LEFT,
              children: [
                new TextRun({
                  text: h,
                  bold: true,
                  size: 20,
                  color: 'FFFFFF',
                  font: 'Calibri',
                }),
              ],
            }),
          ],
        })
    ),
  });

  const bodyRows = rows.map(
    (r, rowIdx) =>
      new TableRow({
        cantSplit: true,
        children: r.map((cell, colIdx) => {
          const textVal = String(cell ?? '').trim();
          const isCenter = centerCols.has(colIdx);
          const isLongNarrative = !isCenter && textVal.length >= 38;
          return new TableCell({
            shading:
              rowIdx % 2 === 1
                ? { type: ShadingType.CLEAR, fill: 'F8FAFC', color: 'auto' }
                : undefined,
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 90, bottom: 90, left: 130, right: 130 },
            children: [
              new Paragraph({
                alignment: isCenter
                  ? AlignmentType.CENTER
                  : isLongNarrative
                    ? AlignmentType.JUSTIFIED
                    : AlignmentType.LEFT,
                widowControl: true,
                spacing: { line: 255 },
                children: [
                  new TextRun({
                    text: textVal || ' ',
                    bold: Boolean(opts?.boldFirstCol && colIdx === 0),
                    size: 20,
                    color: opts?.boldFirstCol && colIdx === 0 ? '0B1F3A' : '1E293B',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          });
        }),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: DOCX_TABLE_BORDERS,
    rows: [headerRow, ...bodyRows],
  });
}

export async function exportMaterialToWord(options: ExportOptions): Promise<void> {
  const { moduleType, config, content, teacherName, institution, includeSolutions, qrCodeDataUrl, qrCodeToken } =
    options;
  const moduleLabel = MODULE_METADATA[moduleType].label;
  const docTitle = content.title || config.topic;
  const dateStr = new Date().toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const children: (Paragraph | Table)[] = [];

  // COVER PAGE
  children.push(
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 280, after: 110 },
      children: [
        new TextRun({ text: BRAND_NAME, bold: true, size: 32, color: '0B1F3A', font: 'Calibri' }),
        new TextRun({ text: `   |   ${BRAND_SLOGAN}`, size: 20, color: '0891B2', font: 'Calibri' }),
      ],
    }),
    new Paragraph({
      spacing: { after: 320 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 14, color: 'C89B3C' } },
      children: [new TextRun({ text: ' ', size: 10 })],
    }),
    new Paragraph({
      spacing: { before: 320, after: 140 },
      children: [
        new TextRun({
          text: moduleLabel.toUpperCase(),
          bold: true,
          size: 22,
          color: '1D63FF',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 240 },
      children: [
        new TextRun({
          text: docTitle,
          bold: true,
          size: 50,
          color: '0B1F3A',
          font: 'Calibri',
        }),
      ],
    }),
    makeDocxBodyParagraph(
      config.learningObjective || 'Recurso pedagógico estructurado para el aula.',
      'Objetivo de aprendizaje:'
    ),
    new Paragraph({ spacing: { before: 180, after: 100 }, children: [] }),
    makeDocxTable(
      ['Campo', 'Detalle del recurso'],
      [
        ['Institución', institution || 'Institución Educativa'],
        ['Docente', teacherName || 'Docente'],
        ['Asignatura / Especialidad', config.subject],
        ['Tema', config.topic],
        ['Nivel educativo', config.level],
        ['Edad / Grupo', `${config.studentAge || 'Acorde al nivel'} · ${config.studentCount} estudiantes`],
        ['Duración y dificultad', `${config.duration} · Dificultad ${config.difficulty}`],
        ['Fecha de emisión', dateStr],
      ],
      { boldFirstCol: true }
    ),
    new Paragraph({
      spacing: { before: 260 },
      children: [
        new TextRun({
          text: 'Nombre del estudiante: _____________________________________________    Fecha: _______________',
          size: 20,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    })
  );

  if (moduleType === 'evaluacion' && qrCodeDataUrl) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 200, after: 40 },
        children: [
          new ImageRun({
            data: dataUrlToUint8Array(qrCodeDataUrl),
            transformation: { width: 112, height: 112 },
            type: 'png',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { after: 60 },
        children: [
          new TextRun({
            text: `QR Calificador Docente (${qrCodeToken || 'AULALISTA'}) · Uso exclusivo del profesor · Sin respuestas ni datos privados`,
            size: 16,
            color: '64748B',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  children.push(new Paragraph({ children: [new PageBreak()] }));

  // Embedded Educational Visual Diagram
  const diagramDataUrl = renderDiagramToPngDataUrl(content.diagram);
  if (diagramDataUrl) {
    children.push(
      makeDocxSectionHeading('Esquema visual del tema'),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 220 },
        children: [
          new ImageRun({
            data: dataUrlToUint8Array(diagramDataUrl),
            transformation: { width: 560, height: 270 },
            type: 'png',
          }),
        ],
      })
    );
  }

  // MODULE-SPECIFIC BODY (ALL NARRATIVE PARAGRAPHS FULLY JUSTIFIED)
  if (moduleType === 'clase') {
    const c = content as ClassContent;
    children.push(makeDocxSectionHeading('Objetivos de aprendizaje'));
    c.objectives.forEach((obj) => children.push(makeDocxBulletParagraph(obj)));

    children.push(makeDocxSectionHeading('Introducción y motivación'));
    c.introduction
      .split(/\n+/)
      .filter(Boolean)
      .forEach((para) => children.push(makeDocxBodyParagraph(para)));

    children.push(makeDocxSectionHeading('Desarrollo temático'));
    c.explanations.forEach((ex, i) => {
      children.push(makeDocxBodyParagraph(ex.explanation, `${i + 1}. ${ex.heading}:`));
      ex.keyPoints.forEach((kp) => children.push(makeDocxBulletParagraph(kp, '–', 460)));
    });

    children.push(makeDocxSectionHeading('Ejemplos aplicados'));
    c.examples.forEach((eg) => {
      children.push(makeDocxBodyParagraph(eg.scenario, `${eg.title}:`, { keepNext: true }));
      children.push(makeDocxBodyParagraph(eg.walkthrough, 'Resolución paso a paso:'));
    });

    children.push(
      makeDocxSectionHeading('Secuencia de actividades en aula'),
      makeDocxTable(
        ['Actividad', 'Duración', 'Modalidad', 'Instrucciones'],
        c.activities.map((a) => [a.name, a.duration, a.modality, a.instructions]),
        { centerColumns: [1], boldFirstCol: true }
      )
    );

    if (c.materialsNeeded?.length) {
      children.push(makeDocxSectionHeading('Materiales sugeridos'));
      c.materialsNeeded.forEach((m) => children.push(makeDocxBulletParagraph(m)));
    }
    children.push(makeDocxSectionHeading('Conclusión y cierre'), makeDocxBodyParagraph(c.conclusion));
  } else if (moduleType === 'taller') {
    const w = content as WorkshopContent;
    children.push(makeDocxSectionHeading('Presentación e instrucciones'), makeDocxBodyParagraph(w.introduction));
    w.generalInstructions.forEach((inst, i) =>
      children.push(makeDocxBulletParagraph(inst, `${i + 1}.`))
    );

    children.push(makeDocxSectionHeading('Ejercicios prácticos'));
    w.exercises.forEach((ex) => {
      children.push(
        makeDocxBodyParagraph(
          ex.prompt,
          `Ejercicio ${ex.number} (${ex.category} · ${ex.points} pts):`,
          { keepNext: true }
        ),
        ...makeDocxResponseLines(ex.responseLines)
      );
    });

    children.push(
      makeDocxSectionHeading('Rúbrica de valoración'),
      makeDocxTable(
        ['Criterio', 'Desempeño Superior', 'Desempeño Básico', 'Por Mejorar'],
        w.rubric.map((r) => [r.criterion, r.excellent, r.good, r.needsWork]),
        { boldFirstCol: true }
      )
    );

    if (includeSolutions) {
      children.push(
        new Paragraph({ children: [new PageBreak()] }),
        makeDocxSectionHeading('Solucionario exclusivo para el profesor')
      );
      w.answerKey.forEach((ans) => {
        children.push(
          makeDocxBodyParagraph(ans.solution, `Solución ejercicio ${ans.exerciseNumber}:`, { keepNext: true }),
          makeDocxBodyParagraph(ans.teacherTip, 'Sugerencia docente:')
        );
      });
    }
  } else if (moduleType === 'evaluacion') {
    const e = content as EvaluationContent;
    children.push(
      makeDocxSectionHeading(`Instrucciones generales (Total: ${e.totalPoints} puntos)`),
      makeDocxBodyParagraph(e.instructions)
    );

    children.push(makeDocxSectionHeading('Parte I: Selección múltiple'));
    e.multipleChoice.forEach((q) => {
      children.push(
        makeDocxBodyParagraph(`${q.question} (${q.points} pts)`, `${q.number}.`, {
          keepNext: true,
          after: 70,
        })
      );
      q.options.forEach((opt, idx) =>
        children.push(
          makeDocxBodyParagraph(opt, undefined, {
            indentLeft: 420,
            after: idx === q.options.length - 1 ? 140 : 55,
            keepNext: idx < q.options.length - 1,
          })
        )
      );
    });

    children.push(
      makeDocxSectionHeading('Parte II: Verdadero o Falso'),
      makeDocxTable(
        ['#', 'Enunciado', 'V', 'F', 'Pts'],
        e.trueFalse.map((tf) => [String(tf.number), tf.statement, ' ', ' ', String(tf.points)]),
        { centerColumns: [0, 2, 3, 4], boldFirstCol: true }
      )
    );

    children.push(makeDocxSectionHeading('Parte III: Preguntas abiertas'));
    e.openQuestions.forEach((oq) => {
      children.push(
        makeDocxBodyParagraph(`${oq.question} (${oq.points} pts)`, `${oq.number}.`, { keepNext: true }),
        ...makeDocxResponseLines(oq.responseLines)
      );
    });

    if (includeSolutions) {
      children.push(
        new Paragraph({ children: [new PageBreak()] }),
        makeDocxSectionHeading('Clave de respuestas para el docente'),
        makeDocxTable(
          ['Sección / #', 'Respuesta correcta', 'Justificación / Criterio'],
          [
            ...e.multipleChoice.map((q) => [`SM #${q.number}`, q.correctOption, q.explanation]),
            ...e.trueFalse.map((tf) => [`V/F #${tf.number}`, tf.answer ? 'Verdadero' : 'Falso', tf.justification]),
            ...e.openQuestions.map((oq) => [
              `Abierta #${oq.number}`,
              oq.expectedAnswer,
              oq.gradingCriteria,
            ]),
          ],
          { centerColumns: [0], boldFirstCol: true }
        )
      );
    }
  } else if (moduleType === 'presentacion') {
    const p = content as PresentationContent;
    children.push(makeDocxSectionHeading('Guion y contenido por diapositivas'));
    p.slides.forEach((slide) => {
      children.push(
        makeDocxBodyParagraph(
          `Diseño sugerido: ${slide.layout.toUpperCase()}`,
          `Diapositiva ${slide.slideNumber}: ${slide.title}`,
          { keepNext: true, after: 75 }
        )
      );
      slide.bullets.forEach((b) => children.push(makeDocxBulletParagraph(b)));
      children.push(
        makeDocxBodyParagraph(slide.visualSuggestion, 'Apoyo visual sugerido:', { after: 70 }),
        makeDocxBodyParagraph(slide.speakerNotes, 'Notas para el docente:', { after: 150 })
      );
    });
  } else {
    const g = content as LearningGuideContent;
    children.push(makeDocxSectionHeading('Introducción'), makeDocxBodyParagraph(g.introduction));
    children.push(makeDocxSectionHeading('Metas de aprendizaje'));
    g.learningGoals.forEach((goal) => children.push(makeDocxBulletParagraph(goal)));

    g.conceptualSections.forEach((sec, idx) => {
      children.push(makeDocxSectionHeading(`${idx + 1}. ${sec.title}`));
      sec.body
        .split(/\n+/)
        .filter(Boolean)
        .forEach((para) => children.push(makeDocxBodyParagraph(para)));
      if (sec.summaryTable && sec.summaryTable.headers?.length && sec.summaryTable.rows?.length) {
        children.push(makeDocxTable(sec.summaryTable.headers, sec.summaryTable.rows));
      }
    });

    children.push(makeDocxSectionHeading('Práctica guiada'));
    g.guidedPractice.forEach((gp) => {
      children.push(
        makeDocxBodyParagraph(gp.prompt, `${gp.number}.`, { keepNext: true }),
        ...makeDocxResponseLines(gp.responseLines)
      );
    });

    children.push(
      makeDocxSectionHeading('Autoevaluación del estudiante'),
      makeDocxTable(
        ['Criterio de autoevaluación', 'Lo logré', 'En proceso'],
        g.selfAssessment.map((item) => [item, ' ', ' ']),
        { centerColumns: [1, 2] }
      )
    );

    if (g.recommendedResources?.length) {
      children.push(makeDocxSectionHeading('Recursos y lecturas recomendadas'));
      g.recommendedResources.forEach((r) => children.push(makeDocxBulletParagraph(r)));
    }
  }

  const runningHeader = new Header({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' } },
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: `${BRAND_NAME}  ·  ${institution || 'Institución Educativa'}  ·  ${config.subject}`,
            size: 16,
            color: '64748B',
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });

  const runningFooter = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' } },
        spacing: { before: 80 },
        children: [
          new TextRun({
            text: `${docTitle.slice(0, 52)}   ·   Página `,
            size: 16,
            color: '64748B',
            font: 'Calibri',
          }),
          new TextRun({ children: [PageNumber.CURRENT], size: 16, bold: true, color: '0B1F3A', font: 'Calibri' }),
          new TextRun({ text: ' de ', size: 16, color: '64748B', font: 'Calibri' }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, bold: true, color: '0B1F3A', font: 'Calibri' }),
        ],
      }),
    ],
  });

  const doc = new Document({
    creator: BRAND_NAME,
    title: docTitle,
    description: `${moduleLabel} generado con ${BRAND_NAME}`,
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: { width: 12240, height: 15840 }, // US Letter (8.5 x 11 in)
            margin: {
              top: 1134, // 2.0 cm
              bottom: 1134,
              left: 1280, // 2.25 cm
              right: 1280,
              header: 560,
              footer: 560,
            },
          },
        },
        headers: {
          default: runningHeader,
          first: new Header({ children: [] }),
        },
        footers: {
          default: runningFooter,
          first: new Footer({ children: [] }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, sanitizeFilename(docTitle, 'docx'));
}

// ============================================================
// PDF (.pdf) — TRUE FULL-JUSTIFIED ACADEMIC PRINT ENGINE
// ============================================================

function renderJustifiedLine(
  pdf: jsPDF,
  line: string,
  x: number,
  y: number,
  maxWidth: number
): void {
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 1) {
    pdf.text(line.trim(), x, y);
    return;
  }
  const naturalWidth = pdf.getTextWidth(words.join(' '));
  // Only justify lines that fill at least 58% of the column to avoid ugly wide gaps
  if (naturalWidth < maxWidth * 0.58 || naturalWidth >= maxWidth) {
    pdf.text(words.join(' '), x, y);
    return;
  }
  const wordsWidth = words.reduce((sum, w) => sum + pdf.getTextWidth(w), 0);
  const gap = (maxWidth - wordsWidth) / (words.length - 1);
  let cursorX = x;
  for (let i = 0; i < words.length; i++) {
    pdf.text(words[i], cursorX, y);
    cursorX += pdf.getTextWidth(words[i]) + gap;
  }
}

export async function exportMaterialToPdf(options: ExportOptions): Promise<void> {
  const { moduleType, config, content, teacherName, institution, includeSolutions, qrCodeDataUrl, qrCodeToken } =
    options;
  const moduleLabel = MODULE_METADATA[moduleType].label;
  const docTitle = content.title || config.topic;
  const dateStr = new Date().toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 19;
  const maxWidth = pageWidth - margin * 2;
  const contentTopY = 24;
  const bottomLimitY = pageHeight - 19;

  // COVER PAGE
  pdf.setFillColor(11, 31, 58);
  pdf.rect(0, 0, pageWidth, 62, 'F');
  pdf.setFillColor(200, 155, 60);
  pdf.rect(0, 62, pageWidth, 2.4, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(22);
  pdf.text(BRAND_NAME, margin, 25);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10);
  pdf.setTextColor(147, 197, 253);
  pdf.text(BRAND_SLOGAN.toUpperCase(), margin, 33);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(11.5);
  pdf.text(moduleLabel.toUpperCase(), margin, 50);

  // Title Block
  pdf.setTextColor(11, 31, 58);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(23);
  const titleLines = pdf.splitTextToSize(docTitle, maxWidth);
  pdf.text(titleLines, margin, 83);

  let coverY = 83 + titleLines.length * 9.5 + 5;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10.8);
  pdf.setTextColor(71, 85, 105);
  const objText = `Objetivo de aprendizaje: ${config.learningObjective || 'Recurso pedagógico estructurado para el aula.'}`;
  const objLines: string[] = pdf.splitTextToSize(objText, maxWidth);
  objLines.forEach((line, idx) => {
    if (idx < objLines.length - 1) {
      renderJustifiedLine(pdf, line, margin, coverY, maxWidth);
    } else {
      pdf.text(line, margin, coverY);
    }
    coverY += 5.4;
  });
  coverY += 7;

  autoTable(pdf, {
    startY: coverY,
    margin: { left: margin, right: margin },
    head: [['Información del recurso', 'Detalle']],
    body: [
      ['Institución', institution || 'Institución Educativa'],
      ['Docente', teacherName || 'Docente'],
      ['Asignatura / Especialidad', config.subject],
      ['Tema', config.topic],
      ['Nivel educativo', config.level],
      ['Grupo', `${config.studentAge || 'Acorde al nivel'} · ${config.studentCount} estudiantes`],
      ['Duración y dificultad', `${config.duration} · ${config.difficulty}`],
      ['Fecha', dateStr],
    ],
    headStyles: { fillColor: [11, 31, 58], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [247, 249, 252] },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 52, textColor: [11, 31, 58] } },
    styles: {
      fontSize: 9.8,
      cellPadding: 3.4,
      overflow: 'linebreak',
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
  });

  // Evaluation Opaque Teacher Grading QR (Zero Answers / Zero PII)
  if (moduleType === 'evaluacion' && qrCodeDataUrl) {
    const qrSize = 26;
    const qrX = pageWidth - margin - qrSize;
    const qrY = pageHeight - 62;
    pdf.setDrawColor(203, 213, 225);
    pdf.setLineWidth(0.3);
    pdf.roundedRect(margin, qrY - 3, maxWidth, qrSize + 6, 2, 2);
    pdf.addImage(qrCodeDataUrl, 'PNG', qrX - 2, qrY, qrSize, qrSize);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.setTextColor(11, 31, 58);
    pdf.text('Código QR Protegido · Calificador IA (Uso Docente)', margin + 4, qrY + 7);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(71, 85, 105);
    pdf.text(`Identificador de evaluación: ${qrCodeToken || 'AULALISTA'}`, margin + 4, qrY + 13);
    pdf.text(
      'Este QR no contiene respuestas, solucionarios, notas ni datos personales.',
      margin + 4,
      qrY + 18.5
    );
    pdf.text(
      'Requiere sesión verificada y PIN privado del profesor propietario.',
      margin + 4,
      qrY + 23.5
    );
  }

  // Student Name Line at Bottom of Cover
  pdf.setTextColor(71, 85, 105);
  pdf.setFontSize(10);
  pdf.text(
    'Estudiante: _________________________________________________   Fecha: _______________',
    margin,
    pageHeight - 23
  );

  // CONTENT PAGES
  pdf.addPage();
  let y = contentTopY;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimitY) {
      pdf.addPage();
      y = contentTopY;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(24);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13);
    pdf.setTextColor(11, 31, 58);
    pdf.text(title, margin, y);
    pdf.setDrawColor(29, 99, 255);
    pdf.setLineWidth(0.5);
    pdf.line(margin, y + 2.4, pageWidth - margin, y + 2.4);
    y += 9;
  };

  const drawJustifiedBlock = (
    text: string,
    x = margin,
    width = maxWidth,
    lineHeight = 5.3,
    afterGap = 3.2
  ) => {
    const paragraphs = String(text || '')
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10.3);
    pdf.setTextColor(30, 41, 59);

    for (const para of paragraphs) {
      const lines: string[] = pdf.splitTextToSize(para, width);
      lines.forEach((line, idx) => {
        ensureSpace(lineHeight + 1);
        const isLastLine = idx === lines.length - 1;
        if (!isLastLine) {
          renderJustifiedLine(pdf, line, x, y, width);
        } else {
          pdf.text(line, x, y);
        }
        y += lineHeight;
      });
      y += afterGap;
    }
  };

  const addParagraph = (text: string, boldPrefix?: string) => {
    if (boldPrefix) {
      ensureSpace(16);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(10.5);
      pdf.setTextColor(11, 31, 58);
      const prefixLines: string[] = pdf.splitTextToSize(boldPrefix, maxWidth);
      prefixLines.forEach((pLine) => {
        ensureSpace(5.4);
        pdf.text(pLine, margin, y);
        y += 5.2;
      });
      drawJustifiedBlock(text, margin, maxWidth, 5.2, 3.4);
    } else {
      drawJustifiedBlock(text, margin, maxWidth, 5.2, 3.2);
    }
  };

  const addBulletItem = (text: string, marker = '•', indentMm = 5) => {
    ensureSpace(8);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10.3);
    pdf.setTextColor(29, 99, 255);
    pdf.text(marker, margin + 1, y);
    drawJustifiedBlock(text, margin + indentMm + 2, maxWidth - indentMm - 2, 5.1, 2.2);
  };

  const addAnswerLines = (count: number) => {
    const safeCount = Math.max(2, Math.min(7, count || 3));
    ensureSpace(safeCount * 7.2 + 4);
    pdf.setDrawColor(148, 163, 184);
    pdf.setLineWidth(0.25);
    for (let i = 0; i < safeCount; i++) {
      y += 6.8;
      pdf.line(margin, y, pageWidth - margin, y);
    }
    y += 5.5;
  };

  const getLastTableY = () => {
    const finalY = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
    return finalY ? finalY + 8 : y + 10;
  };

  const sharedTableOpts = {
    margin: { left: margin, right: margin, top: contentTopY, bottom: 18 },
    headStyles: { fillColor: [11, 31, 58] as [number, number, number], textColor: 255, fontStyle: 'bold' as const },
    alternateRowStyles: { fillColor: [248, 250, 252] as [number, number, number] },
    styles: {
      fontSize: 9.2,
      cellPadding: 3,
      overflow: 'linebreak' as const,
      lineColor: [203, 213, 225] as [number, number, number],
      lineWidth: 0.2,
      textColor: [30, 41, 59] as [number, number, number],
    },
  };

  // Visual Educational Diagram
  const diagramDataUrl = renderDiagramToPngDataUrl(content.diagram);
  if (diagramDataUrl) {
    addSectionTitle('Esquema visual del tema');
    ensureSpace(74);
    pdf.addImage(diagramDataUrl, 'PNG', margin, y, maxWidth, 70);
    y += 76;
  }

  if (moduleType === 'clase') {
    const c = content as ClassContent;
    addSectionTitle('Objetivos de aprendizaje');
    c.objectives.forEach((o) => addBulletItem(o));
    addSectionTitle('Introducción y motivación');
    addParagraph(c.introduction);
    addSectionTitle('Desarrollo conceptual');
    c.explanations.forEach((ex, i) => {
      addParagraph(ex.explanation, `${i + 1}. ${ex.heading}`);
      ex.keyPoints.forEach((kp) => addBulletItem(kp, '–', 6));
    });
    addSectionTitle('Ejemplos prácticos');
    c.examples.forEach((eg) => {
      addParagraph(eg.scenario, eg.title);
      addParagraph(eg.walkthrough, 'Resolución paso a paso:');
    });
    addSectionTitle('Actividades en el aula');
    autoTable(pdf, {
      ...sharedTableOpts,
      startY: y,
      head: [['Actividad', 'Duración', 'Modalidad', 'Instrucciones']],
      body: c.activities.map((a) => [a.name, a.duration, a.modality, a.instructions]),
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 34 },
        1: { halign: 'center', cellWidth: 22 },
        2: { cellWidth: 26 },
      },
    });
    y = getLastTableY();
    if (c.materialsNeeded?.length) {
      addSectionTitle('Materiales sugeridos');
      c.materialsNeeded.forEach((m) => addBulletItem(m));
    }
    addSectionTitle('Conclusión y cierre');
    addParagraph(c.conclusion);
  } else if (moduleType === 'taller') {
    const w = content as WorkshopContent;
    addSectionTitle('Instrucciones generales');
    addParagraph(w.introduction);
    w.generalInstructions.forEach((inst, i) => addBulletItem(inst, `${i + 1}.`, 5.5));
    addSectionTitle('Ejercicios prácticos');
    w.exercises.forEach((ex) => {
      addParagraph(ex.prompt, `Ejercicio ${ex.number} · ${ex.category} (${ex.points} pts)`);
      addAnswerLines(ex.responseLines);
    });
    addSectionTitle('Rúbrica de evaluación');
    autoTable(pdf, {
      ...sharedTableOpts,
      startY: y,
      head: [['Criterio', 'Superior', 'Básico', 'Por mejorar']],
      body: w.rubric.map((r) => [r.criterion, r.excellent, r.good, r.needsWork]),
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 34 } },
    });
    y = getLastTableY();
    if (includeSolutions) {
      pdf.addPage();
      y = contentTopY;
      addSectionTitle('Solucionario exclusivo para el profesor');
      w.answerKey.forEach((ans) => {
        addParagraph(ans.solution, `Solución ejercicio ${ans.exerciseNumber}`);
        addParagraph(ans.teacherTip, 'Sugerencia docente:');
      });
    }
  } else if (moduleType === 'evaluacion') {
    const e = content as EvaluationContent;
    addSectionTitle(`Instrucciones generales (Puntaje total: ${e.totalPoints} pts)`);
    addParagraph(e.instructions);
    addSectionTitle('I. Selección múltiple');
    e.multipleChoice.forEach((q) => {
      addParagraph(`${q.question} (${q.points} pts)`, `Pregunta ${q.number}`);
      q.options.forEach((opt) => drawJustifiedBlock(opt, margin + 6, maxWidth - 6, 4.9, 1.8));
      y += 2;
    });
    addSectionTitle('II. Verdadero o Falso');
    autoTable(pdf, {
      ...sharedTableOpts,
      startY: y,
      head: [['#', 'Enunciado', 'V', 'F', 'Pts']],
      body: e.trueFalse.map((tf) => [String(tf.number), tf.statement, '', '', String(tf.points)]),
      columnStyles: {
        0: { halign: 'center', cellWidth: 10, fontStyle: 'bold' },
        2: { halign: 'center', cellWidth: 12 },
        3: { halign: 'center', cellWidth: 12 },
        4: { halign: 'center', cellWidth: 13 },
      },
    });
    y = getLastTableY();
    addSectionTitle('III. Preguntas abiertas');
    e.openQuestions.forEach((oq) => {
      addParagraph(`${oq.question} (${oq.points} pts)`, `Pregunta ${oq.number}`);
      addAnswerLines(oq.responseLines);
    });
    if (includeSolutions) {
      pdf.addPage();
      y = contentTopY;
      addSectionTitle('Clave de respuestas para el docente');
      autoTable(pdf, {
        ...sharedTableOpts,
        startY: y,
        head: [['Ítem', 'Respuesta correcta', 'Justificación / Criterio']],
        body: [
          ...e.multipleChoice.map((q) => [`SM #${q.number}`, q.correctOption, q.explanation]),
          ...e.trueFalse.map((tf) => [`V/F #${tf.number}`, tf.answer ? 'Verdadero' : 'Falso', tf.justification]),
          ...e.openQuestions.map((oq) => [`Abierta #${oq.number}`, oq.expectedAnswer, oq.gradingCriteria]),
        ],
        columnStyles: { 0: { halign: 'center', fontStyle: 'bold', cellWidth: 24 } },
      });
    }
  } else if (moduleType === 'presentacion') {
    const p = content as PresentationContent;
    addSectionTitle('Diapositivas y guion del docente');
    p.slides.forEach((slide) => {
      addParagraph(`Diseño sugerido: ${slide.layout.toUpperCase()}`, `Diapositiva ${slide.slideNumber}: ${slide.title}`);
      slide.bullets.forEach((b) => addBulletItem(b));
      addParagraph(slide.visualSuggestion, 'Apoyo visual sugerido:');
      addParagraph(slide.speakerNotes, 'Notas para el docente:');
    });
  } else {
    const g = content as LearningGuideContent;
    addSectionTitle('Introducción y metas de aprendizaje');
    addParagraph(g.introduction);
    g.learningGoals.forEach((goal) => addBulletItem(goal));
    g.conceptualSections.forEach((sec, idx) => {
      addSectionTitle(`${idx + 1}. ${sec.title}`);
      addParagraph(sec.body);
      if (sec.summaryTable && sec.summaryTable.headers?.length && sec.summaryTable.rows?.length) {
        autoTable(pdf, {
          ...sharedTableOpts,
          startY: y,
          head: [sec.summaryTable.headers],
          body: sec.summaryTable.rows,
        });
        y = getLastTableY();
      }
    });
    addSectionTitle('Práctica guiada');
    g.guidedPractice.forEach((gp) => {
      addParagraph(gp.prompt, `Actividad ${gp.number}`);
      addAnswerLines(gp.responseLines);
    });
    addSectionTitle('Autoevaluación del estudiante');
    autoTable(pdf, {
      ...sharedTableOpts,
      startY: y,
      head: [['Criterio de autoevaluación', 'Lo logré', 'En proceso']],
      body: g.selfAssessment.map((item) => [item, '', '']),
      columnStyles: {
        1: { halign: 'center', cellWidth: 24 },
        2: { halign: 'center', cellWidth: 26 },
      },
    });
    y = getLastTableY();
    if (g.recommendedResources?.length) {
      addSectionTitle('Recursos y lecturas recomendadas');
      g.recommendedResources.forEach((r) => addBulletItem(r));
    }
  }

  // Running Header (pages 2+) & Footer (all pages)
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    if (i > 1) {
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        `${BRAND_NAME} · ${institution || 'Institución Educativa'} · ${config.subject}`,
        margin,
        12
      );
      pdf.setDrawColor(200, 155, 60);
      pdf.setLineWidth(0.35);
      pdf.line(margin, 14.5, pageWidth - margin, 14.5);
    }
    pdf.setDrawColor(226, 232, 240);
    pdf.setLineWidth(0.25);
    pdf.line(margin, pageHeight - 14.5, pageWidth - margin, pageHeight - 14.5);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.2);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`${BRAND_NAME} · ${config.subject} · ${config.level}`, margin, pageHeight - 9.5);
    pdf.text(`Página ${i} de ${totalPages}`, pageWidth - margin, pageHeight - 9.5, { align: 'right' });
  }

  pdf.save(sanitizeFilename(docTitle, 'pdf'));
}

// ============================================================
// EXCEL (.xlsx) — JUSTIFIED PRINT-READY ACADEMIC WORKBOOK
// ============================================================

const XLSX_COLORS = {
  navy: 'FF0B1F3A',
  navyMid: 'FF16325B',
  blue: 'FF1D63FF',
  gold: 'FFC89B3C',
  white: 'FFFFFFFF',
  slateText: 'FF0F172A',
  mutedText: 'FF475569',
  zebra: 'FFF8FAFC',
  surface: 'FFF1F5F9',
  border: 'FFCBD5E1',
};

const XLSX_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: XLSX_COLORS.border } },
  bottom: { style: 'thin', color: { argb: XLSX_COLORS.border } },
  left: { style: 'thin', color: { argb: XLSX_COLORS.border } },
  right: { style: 'thin', color: { argb: XLSX_COLORS.border } },
};

function estimateExcelRowHeight(cells: { text: string; width: number }[], minHeight = 24): number {
  let maxLines = 1;
  for (const item of cells) {
    const clean = String(item.text || '');
    if (!clean) continue;
    const charsPerLine = Math.max(10, Math.floor(item.width * 0.92));
    const segments = clean.split('\n');
    let totalLines = 0;
    for (const seg of segments) {
      totalLines += Math.max(1, Math.ceil(seg.length / charsPerLine));
    }
    if (totalLines > maxLines) maxLines = totalLines;
  }
  return Math.max(minHeight, maxLines * 15.5 + 10);
}

function addMaterialBanner(
  sheet: ExcelJS.Worksheet,
  colCount: number,
  title: string,
  subtitle: string
): number {
  sheet.mergeCells(1, 1, 1, colCount);
  sheet.getRow(1).height = 30;
  const c1 = sheet.getCell(1, 1);
  c1.value = title;
  c1.font = { name: 'Calibri', size: 13.5, bold: true, color: { argb: XLSX_COLORS.white } };
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.navy } };
  c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  sheet.mergeCells(2, 1, 2, colCount);
  sheet.getRow(2).height = 20;
  const c2 = sheet.getCell(2, 1);
  c2.value = subtitle;
  c2.font = { name: 'Calibri', size: 10, color: { argb: 'FFE2E8F0' } };
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.navyMid } };
  c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  sheet.mergeCells(3, 1, 3, colCount);
  sheet.getRow(3).height = 5;
  sheet.getCell(3, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.gold } };

  sheet.getRow(4).height = 8;
  return 5;
}

function addSectionRibbon(sheet: ExcelJS.Worksheet, rowIdx: number, colCount: number, label: string): number {
  sheet.mergeCells(rowIdx, 1, rowIdx, colCount);
  const row = sheet.getRow(rowIdx);
  row.height = 24;
  const cell = row.getCell(1);
  cell.value = label.toUpperCase();
  cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: XLSX_COLORS.white } };
  cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.blue } };
  cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  return rowIdx + 1;
}

function addTableHeader(sheet: ExcelJS.Worksheet, rowIdx: number, headers: string[]): number {
  const row = sheet.getRow(rowIdx);
  row.values = headers;
  row.height = 25;
  headers.forEach((_, idx) => {
    const cell = row.getCell(idx + 1);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: XLSX_COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.navy } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = XLSX_BORDER;
  });
  return rowIdx + 1;
}

function addStyledJustifiedRow(
  sheet: ExcelJS.Worksheet,
  rowIdx: number,
  values: (string | number)[],
  colWidths: number[],
  opts?: { zebra?: boolean; centerCols?: number[]; justifyCols?: number[]; boldCols?: number[] }
): number {
  const row = sheet.getRow(rowIdx);
  row.values = values;
  const centerSet = new Set(opts?.centerCols || []);
  const justifySet = new Set(opts?.justifyCols || []);
  const boldSet = new Set(opts?.boldCols || []);
  const bg = opts?.zebra ? XLSX_COLORS.zebra : XLSX_COLORS.white;

  values.forEach((_, idx) => {
    const col = idx + 1;
    const cell = row.getCell(col);
    cell.font = {
      name: 'Calibri',
      size: 10,
      bold: boldSet.has(col),
      color: { argb: boldSet.has(col) ? XLSX_COLORS.navy : XLSX_COLORS.slateText },
    };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: centerSet.has(col) ? 'center' : justifySet.has(col) ? 'justify' : 'left',
      wrapText: true,
    };
    cell.border = XLSX_BORDER;
  });

  row.height = estimateExcelRowHeight(
    values.map((v, i) => ({ text: String(v ?? ''), width: colWidths[i] || 20 }))
  );
  return rowIdx + 1;
}

function configureMaterialSheetPrint(
  sheet: ExcelJS.Worksheet,
  orientation: 'portrait' | 'landscape',
  printTitlesRow?: string
) {
  sheet.views = [{ showGridLines: true }];
  sheet.pageSetup = {
    paperSize: 9, // A4
    orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printTitlesRow,
    margins: { left: 0.45, right: 0.45, top: 0.55, bottom: 0.55, header: 0.25, footer: 0.25 },
  };
  sheet.headerFooter = {
    oddFooter: `&L${BRAND_NAME} · Material listo para imprimir&RPágina &P de &N`,
  };
}

export async function exportMaterialToExcel(options: ExportOptions): Promise<void> {
  const { moduleType, config, content, teacherName, institution, includeSolutions } = options;
  const moduleLabel = MODULE_METADATA[moduleType].label;
  const docTitle = content.title || config.topic;
  const dateStr = new Date().toLocaleDateString('es-CO');
  const subtitle = `${institution || 'Institución Educativa'} · Docente: ${teacherName || 'Docente'} · ${config.subject} · ${config.level} · ${dateStr}`;

  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND_NAME;
  wb.created = new Date();

  const ws = wb.addWorksheet('Material Principal', {
    properties: { tabColor: { argb: XLSX_COLORS.navy } },
  });
  const mainWidths = [16, 26, 46, 26];
  ws.columns = mainWidths.map((w) => ({ width: w }));

  let r = addMaterialBanner(ws, 4, `${BRAND_NAME} · ${moduleLabel.toUpperCase()} — ${docTitle}`, subtitle);

  // Metadata summary block
  r = addSectionRibbon(ws, r, 4, 'Ficha técnica del recurso');
  const metaRows: [string, string, string, string][] = [
    ['Asignatura', config.subject, 'Nivel educativo', config.level],
    ['Tema', config.topic, 'Duración / Dificultad', `${config.duration} · ${config.difficulty}`],
    ['Grupo', `${config.studentAge || 'Acorde al nivel'} (${config.studentCount} est.)`, 'Fecha', dateStr],
  ];
  metaRows.forEach((mr, idx) => {
    r = addStyledJustifiedRow(ws, r, mr, mainWidths, { zebra: idx % 2 === 1, boldCols: [1, 3] });
  });

  // Objective merged justified row
  ws.mergeCells(r, 2, r, 4);
  const objRow = ws.getRow(r);
  objRow.getCell(1).value = 'Objetivo';
  objRow.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: XLSX_COLORS.navy } };
  objRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: XLSX_COLORS.surface } };
  objRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };
  objRow.getCell(1).border = XLSX_BORDER;

  const objVal = config.learningObjective || 'Recurso pedagógico estructurado para el aula.';
  objRow.getCell(2).value = objVal;
  objRow.getCell(2).font = { name: 'Calibri', size: 10, color: { argb: XLSX_COLORS.slateText } };
  objRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'justify', wrapText: true };
  for (let c = 2; c <= 4; c++) objRow.getCell(c).border = XLSX_BORDER;
  objRow.height = estimateExcelRowHeight([{ text: objVal, width: mainWidths[1] + mainWidths[2] + mainWidths[3] }], 26);
  r += 2;

  if (moduleType === 'clase') {
    const c = content as ClassContent;
    r = addSectionRibbon(ws, r, 4, 'Objetivos e introducción');
    r = addTableHeader(ws, r, ['Sección', 'Subtítulo', 'Contenido', 'Observaciones']);
    r = addStyledJustifiedRow(ws, r, ['Objetivos', 'Metas de clase', c.objectives.map((o, i) => `${i + 1}. ${o}`).join('\n'), '—'], mainWidths, { justifyCols: [3], boldCols: [1] });
    r = addStyledJustifiedRow(ws, r, ['Introducción', 'Motivación inicial', c.introduction, '—'], mainWidths, { zebra: true, justifyCols: [3], boldCols: [1] });
    r += 1;

    r = addSectionRibbon(ws, r, 4, 'Desarrollo temático y ejemplos');
    r = addTableHeader(ws, r, ['Bloque', 'Título', 'Explicación / Desarrollo', 'Ideas clave']);
    c.explanations.forEach((ex, i) => {
      r = addStyledJustifiedRow(
        ws,
        r,
        [`Tema ${i + 1}`, ex.heading, ex.explanation, ex.keyPoints.map((k) => `• ${k}`).join('\n')],
        mainWidths,
        { zebra: i % 2 === 1, centerCols: [1], justifyCols: [3, 4], boldCols: [1, 2] }
      );
    });
    c.examples.forEach((eg, i) => {
      r = addStyledJustifiedRow(
        ws,
        r,
        [`Ejemplo ${i + 1}`, eg.title, eg.scenario, `Resolución: ${eg.walkthrough}`],
        mainWidths,
        { zebra: i % 2 === 1, centerCols: [1], justifyCols: [3, 4], boldCols: [1, 2] }
      );
    });
    r += 1;

    r = addSectionRibbon(ws, r, 4, 'Secuencia de actividades en el aula');
    r = addTableHeader(ws, r, ['Duración', 'Actividad', 'Instrucciones', 'Modalidad']);
    c.activities.forEach((a, i) => {
      r = addStyledJustifiedRow(ws, r, [a.duration, a.name, a.instructions, a.modality], mainWidths, {
        zebra: i % 2 === 1,
        centerCols: [1, 4],
        justifyCols: [3],
        boldCols: [2],
      });
    });
    r += 1;

    r = addSectionRibbon(ws, r, 4, 'Cierre y materiales');
    r = addStyledJustifiedRow(
      ws,
      r,
      ['Conclusión', 'Cierre pedagógico', c.conclusion, (c.materialsNeeded || []).map((m) => `• ${m}`).join('\n') || '—'],
      mainWidths,
      { justifyCols: [3, 4], boldCols: [1] }
    );
  } else if (moduleType === 'taller') {
    const w = content as WorkshopContent;
    r = addSectionRibbon(ws, r, 4, 'Instrucciones generales');
    r = addStyledJustifiedRow(
      ws,
      r,
      ['Presentación', 'Indicaciones', `${w.introduction}\n${w.generalInstructions.map((g, i) => `${i + 1}. ${g}`).join('\n')}`, 'Uso en clase o casa'],
      mainWidths,
      { justifyCols: [3], boldCols: [1] }
    );
    r += 1;

    r = addSectionRibbon(ws, r, 4, 'Ejercicios prácticos del taller');
    r = addTableHeader(ws, r, ['Ejercicio', 'Categoría', 'Enunciado / Consigna', 'Puntaje']);
    w.exercises.forEach((ex, i) => {
      r = addStyledJustifiedRow(
        ws,
        r,
        [`Ejercicio ${ex.number}`, ex.category, ex.prompt, `${ex.points} pts`],
        mainWidths,
        { zebra: i % 2 === 1, centerCols: [1, 4], justifyCols: [3], boldCols: [1] }
      );
    });
    r += 1;

    r = addSectionRibbon(ws, r, 4, 'Rúbrica de valoración');
    r = addTableHeader(ws, r, ['Criterio', 'Desempeño Superior', 'Desempeño Básico', 'Por Mejorar']);
    w.rubric.forEach((rb, i) => {
      r = addStyledJustifiedRow(ws, r, [rb.criterion, rb.excellent, rb.good, rb.needsWork], mainWidths, {
        zebra: i % 2 === 1,
        justifyCols: [2, 3, 4],
        boldCols: [1],
      });
    });

    if (includeSolutions && w.answerKey?.length) {
      const wsSol = wb.addWorksheet('Solucionario Docente', {
        properties: { tabColor: { argb: XLSX_COLORS.gold } },
      });
      const solWidths = [16, 54, 42];
      wsSol.columns = solWidths.map((cw) => ({ width: cw }));
      let sr = addMaterialBanner(wsSol, 3, `SOLUCIONARIO EXCLUSIVO DOCENTE — ${docTitle}`, subtitle);
      const solHeaderRow = sr;
      sr = addTableHeader(wsSol, sr, ['Ejercicio', 'Solución esperada', 'Sugerencia docente']);
      w.answerKey.forEach((ans, i) => {
        sr = addStyledJustifiedRow(
          wsSol,
          sr,
          [`Ejercicio ${ans.exerciseNumber}`, ans.solution, ans.teacherTip],
          solWidths,
          { zebra: i % 2 === 1, centerCols: [1], justifyCols: [2, 3], boldCols: [1] }
        );
      });
      configureMaterialSheetPrint(wsSol, 'landscape', `${solHeaderRow}:${solHeaderRow}`);
    }
  } else if (moduleType === 'evaluacion') {
    const e = content as EvaluationContent;
    r = addSectionRibbon(ws, r, 4, `Instrucciones generales (Total: ${e.totalPoints} puntos)`);
    r = addStyledJustifiedRow(ws, r, ['Indicaciones', 'Normas de examen', e.instructions, `${e.totalPoints} puntos`], mainWidths, {
      centerCols: [4],
      justifyCols: [3],
      boldCols: [1, 4],
    });
    r += 1;

    r = addSectionRibbon(ws, r, 4, 'Parte I: Selección múltiple');
    r = addTableHeader(ws, r, ['#', 'Pregunta', 'Opciones de respuesta', 'Puntaje']);
    e.multipleChoice.forEach((q, i) => {
      r = addStyledJustifiedRow(
        ws,
        r,
        [`SM #${q.number}`, q.question, q.options.join('\n'), `${q.points} pts`],
        mainWidths,
        { zebra: i % 2 === 1, centerCols: [1, 4], justifyCols: [2, 3], boldCols: [1] }
      );
    });
    r += 1;

    r = addSectionRibbon(ws, r, 4, 'Parte II: Verdadero o Falso');
    r = addTableHeader(ws, r, ['#', 'Sección', 'Enunciado', 'V / F · Puntaje']);
    e.trueFalse.forEach((tf, i) => {
      r = addStyledJustifiedRow(
        ws,
        r,
        [`V/F #${tf.number}`, 'Verdadero / Falso', tf.statement, `( ) V  ( ) F  ·  ${tf.points} pts`],
        mainWidths,
        { zebra: i % 2 === 1, centerCols: [1, 4], justifyCols: [3], boldCols: [1] }
      );
    });
    r += 1;

    r = addSectionRibbon(ws, r, 4, 'Parte III: Preguntas abiertas');
    r = addTableHeader(ws, r, ['#', 'Tipo', 'Pregunta abierta', 'Puntaje']);
    e.openQuestions.forEach((oq, i) => {
      r = addStyledJustifiedRow(
        ws,
        r,
        [`Abierta #${oq.number}`, 'Desarrollo escrito', oq.question, `${oq.points} pts`],
        mainWidths,
        { zebra: i % 2 === 1, centerCols: [1, 4], justifyCols: [3], boldCols: [1] }
      );
    });

    if (includeSolutions) {
      const wsKey = wb.addWorksheet('Clave Docente', {
        properties: { tabColor: { argb: XLSX_COLORS.gold } },
      });
      const keyWidths = [16, 42, 54];
      wsKey.columns = keyWidths.map((cw) => ({ width: cw }));
      let kr = addMaterialBanner(wsKey, 3, `CLAVE DE RESPUESTAS DOCENTE — ${docTitle}`, subtitle);
      const keyHeaderRow = kr;
      kr = addTableHeader(wsKey, kr, ['Ítem', 'Respuesta correcta / esperada', 'Justificación / Criterio']);
      const allKeyRows = [
        ...e.multipleChoice.map((q) => [`SM #${q.number}`, q.correctOption, q.explanation]),
        ...e.trueFalse.map((tf) => [`V/F #${tf.number}`, tf.answer ? 'Verdadero' : 'Falso', tf.justification]),
        ...e.openQuestions.map((oq) => [`Abierta #${oq.number}`, oq.expectedAnswer, oq.gradingCriteria]),
      ];
      allKeyRows.forEach((krVals, i) => {
        kr = addStyledJustifiedRow(wsKey, kr, krVals, keyWidths, {
          zebra: i % 2 === 1,
          centerCols: [1],
          justifyCols: [2, 3],
          boldCols: [1],
        });
      });
      configureMaterialSheetPrint(wsKey, 'landscape', `${keyHeaderRow}:${keyHeaderRow}`);
    }
  } else if (moduleType === 'presentacion') {
    const p = content as PresentationContent;
    r = addSectionRibbon(ws, r, 4, 'Guion estructurado por diapositivas');
    r = addTableHeader(ws, r, ['Diapositiva', 'Título y diseño', 'Puntos clave', 'Apoyo visual y guion docente']);
    p.slides.forEach((slide, i) => {
      r = addStyledJustifiedRow(
        ws,
        r,
        [
          `Diapositiva ${slide.slideNumber}`,
          `${slide.title}\n(${slide.layout.toUpperCase()})`,
          slide.bullets.map((b) => `• ${b}`).join('\n'),
          `Visual: ${slide.visualSuggestion}\nGuion: ${slide.speakerNotes}`,
        ],
        mainWidths,
        { zebra: i % 2 === 1, centerCols: [1], justifyCols: [3, 4], boldCols: [1, 2] }
      );
    });
  } else {
    const g = content as LearningGuideContent;
    r = addSectionRibbon(ws, r, 4, 'Introducción y metas de aprendizaje');
    r = addStyledJustifiedRow(
      ws,
      r,
      ['Introducción', 'Propósito', g.introduction, g.learningGoals.map((lg) => `• ${lg}`).join('\n')],
      mainWidths,
      { justifyCols: [3, 4], boldCols: [1] }
    );
    r += 1;

    r = addSectionRibbon(ws, r, 4, 'Desarrollo conceptual');
    r = addTableHeader(ws, r, ['Sección', 'Tema', 'Desarrollo', 'Notas']);
    g.conceptualSections.forEach((sec, i) => {
      r = addStyledJustifiedRow(ws, r, [`Sección ${i + 1}`, sec.title, sec.body, 'Lectura guiada'], mainWidths, {
        zebra: i % 2 === 1,
        centerCols: [1, 4],
        justifyCols: [3],
        boldCols: [1, 2],
      });
    });
    r += 1;

    r = addSectionRibbon(ws, r, 4, 'Práctica guiada y autoevaluación');
    r = addTableHeader(ws, r, ['Actividad', 'Tipo', 'Consigna / Criterio', 'Estado']);
    g.guidedPractice.forEach((gp, i) => {
      r = addStyledJustifiedRow(ws, r, [`Práctica ${gp.number}`, 'Actividad guiada', gp.prompt, 'Por desarrollar'], mainWidths, {
        zebra: i % 2 === 1,
        centerCols: [1, 4],
        justifyCols: [3],
        boldCols: [1],
      });
    });
    g.selfAssessment.forEach((sa, i) => {
      r = addStyledJustifiedRow(ws, r, [`Auto #${i + 1}`, 'Autoevaluación', sa, '( ) Lo logré  ( ) En proceso'], mainWidths, {
        zebra: i % 2 === 1,
        centerCols: [1, 4],
        justifyCols: [3],
        boldCols: [1],
      });
    });
  }

  configureMaterialSheetPrint(ws, 'landscape');

  const rawBuffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([rawBuffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerDownload(blob, sanitizeFilename(docTitle, 'xlsx'));
}
