import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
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

function sanitizeFilename(title: string, ext: 'docx' | 'pdf'): string {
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

function makeDocxSectionHeading(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 280, after: 120 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: '1D63FF' },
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

function makeDocxBodyParagraph(text: string, boldPrefix?: string): Paragraph {
  const runs: TextRun[] = [];
  if (boldPrefix) {
    runs.push(new TextRun({ text: `${boldPrefix} `, bold: true, size: 22, color: '0B1F3A', font: 'Calibri' }));
  }
  runs.push(new TextRun({ text, size: 22, color: '1E293B', font: 'Calibri' }));
  return new Paragraph({
    spacing: { after: 110, line: 276 },
    children: runs,
  });
}

function makeDocxResponseLines(count: number): Paragraph[] {
  const safeCount = Math.max(2, Math.min(8, count || 3));
  const items: Paragraph[] = [];
  for (let i = 0; i < safeCount; i++) {
    items.push(
      new Paragraph({
        spacing: { before: 120, after: 80 },
        border: {
          bottom: { style: BorderStyle.SINGLE, size: 4, color: '94A3B8' },
        },
        children: [new TextRun({ text: ' ', size: 20 })],
      })
    );
  }
  return items;
}

function makeDocxTable(headers: string[], rows: string[][]): Table {
  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(
      (h) =>
        new TableCell({
          shading: { type: ShadingType.CLEAR, fill: '0B1F3A', color: 'auto' },
          margins: { top: 100, bottom: 100, left: 140, right: 140 },
          children: [
            new Paragraph({
              children: [new TextRun({ text: h, bold: true, size: 20, color: 'FFFFFF', font: 'Calibri' })],
            }),
          ],
        })
    ),
  });

  const bodyRows = rows.map(
    (r, rowIdx) =>
      new TableRow({
        children: r.map(
          (cell) =>
            new TableCell({
              shading:
                rowIdx % 2 === 1
                  ? { type: ShadingType.CLEAR, fill: 'F1F5F9', color: 'auto' }
                  : undefined,
              margins: { top: 90, bottom: 90, left: 140, right: 140 },
              children: [
                new Paragraph({
                  children: [new TextRun({ text: String(cell || ''), size: 20, color: '1E293B', font: 'Calibri' })],
                }),
              ],
            })
        ),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows],
  });
}

export async function exportMaterialToWord(options: ExportOptions): Promise<void> {
  const { moduleType, config, content, teacherName, institution, includeSolutions, qrCodeDataUrl, qrCodeToken } =
    options;
  const moduleLabel = MODULE_METADATA[moduleType].label;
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
      spacing: { before: 400, after: 120 },
      children: [
        new TextRun({ text: BRAND_NAME, bold: true, size: 32, color: '0B1F3A', font: 'Calibri' }),
        new TextRun({ text: `   |   ${BRAND_SLOGAN}`, size: 20, color: '0891B2', font: 'Calibri' }),
      ],
    }),
    new Paragraph({
      spacing: { after: 360 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 14, color: 'C89B3C' } },
      children: [new TextRun({ text: ' ', size: 12 })],
    }),
    new Paragraph({
      spacing: { before: 400, after: 160 },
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
      spacing: { after: 260 },
      children: [
        new TextRun({
          text: content.title || config.topic,
          bold: true,
          size: 52,
          color: '0B1F3A',
          font: 'Calibri',
        }),
      ],
    }),
    makeDocxBodyParagraph(
      config.learningObjective || 'Recurso pedagógico estructurado para el aula.',
      'Objetivo de aprendizaje:'
    ),
    new Paragraph({ spacing: { before: 240, after: 120 }, children: [] }),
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
      ]
    ),
    new Paragraph({
      spacing: { before: 280 },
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
            transformation: { width: 580, height: 280 },
            type: 'png',
          }),
        ],
      })
    );
  }

  // MODULE-SPECIFIC BODY
  if (moduleType === 'clase') {
    const c = content as ClassContent;
    children.push(makeDocxSectionHeading('Objetivos de aprendizaje'));
    c.objectives.forEach((obj) => children.push(makeDocxBodyParagraph(`• ${obj}`)));

    children.push(makeDocxSectionHeading('Introducción y motivación'), makeDocxBodyParagraph(c.introduction));

    children.push(makeDocxSectionHeading('Desarrollo temático'));
    c.explanations.forEach((ex, i) => {
      children.push(makeDocxBodyParagraph(ex.explanation, `${i + 1}. ${ex.heading}:`));
      ex.keyPoints.forEach((kp) => children.push(makeDocxBodyParagraph(`   – ${kp}`)));
    });

    children.push(makeDocxSectionHeading('Ejemplos aplicados'));
    c.examples.forEach((eg) => {
      children.push(makeDocxBodyParagraph(eg.scenario, `${eg.title}:`));
      children.push(makeDocxBodyParagraph(eg.walkthrough, 'Resolución paso a paso:'));
    });

    children.push(
      makeDocxSectionHeading('Secuencia de actividades en aula'),
      makeDocxTable(
        ['Actividad', 'Duración', 'Modalidad', 'Instrucciones'],
        c.activities.map((a) => [a.name, a.duration, a.modality, a.instructions])
      )
    );

    if (c.materialsNeeded?.length) {
      children.push(makeDocxSectionHeading('Materiales sugeridos'));
      c.materialsNeeded.forEach((m) => children.push(makeDocxBodyParagraph(`• ${m}`)));
    }
    children.push(makeDocxSectionHeading('Conclusión y cierre'), makeDocxBodyParagraph(c.conclusion));
  } else if (moduleType === 'taller') {
    const w = content as WorkshopContent;
    children.push(makeDocxSectionHeading('Presentación e instrucciones'), makeDocxBodyParagraph(w.introduction));
    w.generalInstructions.forEach((inst, i) => children.push(makeDocxBodyParagraph(`${i + 1}. ${inst}`)));

    children.push(makeDocxSectionHeading('Ejercicios prácticos'));
    w.exercises.forEach((ex) => {
      children.push(
        makeDocxBodyParagraph(ex.prompt, `Ejercicio ${ex.number} (${ex.category} · ${ex.points} pts):`),
        ...makeDocxResponseLines(ex.responseLines)
      );
    });

    children.push(
      makeDocxSectionHeading('Rúbrica de valoración'),
      makeDocxTable(
        ['Criterio', 'Desempeño Superior', 'Desempeño Básico', 'Por Mejorar'],
        w.rubric.map((r) => [r.criterion, r.excellent, r.good, r.needsWork])
      )
    );

    if (includeSolutions) {
      children.push(
        new Paragraph({ children: [new PageBreak()] }),
        makeDocxSectionHeading('Solucionario exclusivo para el profesor')
      );
      w.answerKey.forEach((ans) => {
        children.push(
          makeDocxBodyParagraph(ans.solution, `Solución ejercicio ${ans.exerciseNumber}:`),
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
      children.push(makeDocxBodyParagraph(`${q.question} (${q.points} pts)`, `${q.number}.`));
      q.options.forEach((opt) => children.push(makeDocxBodyParagraph(`    ${opt}`)));
    });

    children.push(
      makeDocxSectionHeading('Parte II: Verdadero o Falso'),
      makeDocxTable(
        ['#', 'Enunciado', 'V', 'F', 'Pts'],
        e.trueFalse.map((tf) => [String(tf.number), tf.statement, '   ', '   ', String(tf.points)])
      )
    );

    children.push(makeDocxSectionHeading('Parte III: Preguntas abiertas'));
    e.openQuestions.forEach((oq) => {
      children.push(
        makeDocxBodyParagraph(`${oq.question} (${oq.points} pts)`, `${oq.number}.`),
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
          ]
        )
      );
    }
  } else if (moduleType === 'presentacion') {
    const p = content as PresentationContent;
    children.push(makeDocxSectionHeading('Guion y contenido por diapositivas'));
    p.slides.forEach((slide) => {
      children.push(
        makeDocxBodyParagraph(
          `Tipo: ${slide.layout.toUpperCase()}`,
          `Diapositiva ${slide.slideNumber}: ${slide.title}`
        )
      );
      slide.bullets.forEach((b) => children.push(makeDocxBodyParagraph(`• ${b}`)));
      children.push(
        makeDocxBodyParagraph(slide.visualSuggestion, 'Apoyo visual sugerido:'),
        makeDocxBodyParagraph(slide.speakerNotes, 'Notas para el docente:')
      );
    });
  } else {
    const g = content as LearningGuideContent;
    children.push(makeDocxSectionHeading('Introducción'), makeDocxBodyParagraph(g.introduction));
    children.push(makeDocxSectionHeading('Metas de aprendizaje'));
    g.learningGoals.forEach((goal) => children.push(makeDocxBodyParagraph(`• ${goal}`)));

    g.conceptualSections.forEach((sec, idx) => {
      children.push(makeDocxSectionHeading(`${idx + 1}. ${sec.title}`), makeDocxBodyParagraph(sec.body));
      if (sec.summaryTable && sec.summaryTable.headers?.length && sec.summaryTable.rows?.length) {
        children.push(makeDocxTable(sec.summaryTable.headers, sec.summaryTable.rows));
      }
    });

    children.push(makeDocxSectionHeading('Práctica guiada'));
    g.guidedPractice.forEach((gp) => {
      children.push(
        makeDocxBodyParagraph(gp.prompt, `${gp.number}.`),
        ...makeDocxResponseLines(gp.responseLines)
      );
    });

    children.push(
      makeDocxSectionHeading('Autoevaluación del estudiante'),
      makeDocxTable(
        ['Criterio de autoevaluación', 'Lo logré', 'En proceso'],
        g.selfAssessment.map((item) => [item, ' ', ' '])
      )
    );

    if (g.recommendedResources?.length) {
      children.push(makeDocxSectionHeading('Recursos y lecturas recomendadas'));
      g.recommendedResources.forEach((r) => children.push(makeDocxBodyParagraph(`• ${r}`)));
    }
  }

  const doc = new Document({
    creator: BRAND_NAME,
    title: content.title || config.topic,
    description: `${moduleLabel} generado con ${BRAND_NAME}`,
    sections: [{ children }],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, sanitizeFilename(content.title || config.topic, 'docx'));
}

export async function exportMaterialToPdf(options: ExportOptions): Promise<void> {
  const { moduleType, config, content, teacherName, institution, includeSolutions, qrCodeDataUrl, qrCodeToken } =
    options;
  const moduleLabel = MODULE_METADATA[moduleType].label;
  const dateStr = new Date().toLocaleDateString('es-CO', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 18;
  const maxWidth = pageWidth - margin * 2;

  // COVER PAGE
  pdf.setFillColor(11, 31, 58);
  pdf.rect(0, 0, pageWidth, 64, 'F');
  pdf.setFillColor(200, 155, 60);
  pdf.rect(0, 64, pageWidth, 2.5, 'F');

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(22);
  pdf.text(BRAND_NAME, margin, 26);

  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(10.5);
  pdf.setTextColor(147, 197, 253);
  pdf.text(BRAND_SLOGAN.toUpperCase(), margin, 34);

  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.text(moduleLabel.toUpperCase(), margin, 52);

  // Title Block
  pdf.setTextColor(11, 31, 58);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(24);
  const titleLines = pdf.splitTextToSize(content.title || config.topic, maxWidth);
  pdf.text(titleLines, margin, 86);

  let coverY = 86 + titleLines.length * 10 + 6;
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(11);
  pdf.setTextColor(71, 85, 105);
  const objLines = pdf.splitTextToSize(
    `Objetivo: ${config.learningObjective || 'Recurso pedagógico estructurado.'}`,
    maxWidth
  );
  pdf.text(objLines, margin, coverY);
  coverY += objLines.length * 6 + 10;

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
    styles: { fontSize: 10, cellPadding: 3.5 },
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
    pdf.text(
      `Identificador de evaluación: ${qrCodeToken || 'AULALISTA'}`,
      margin + 4,
      qrY + 13
    );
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
    pageHeight - 24
  );

  // CONTENT PAGES
  pdf.addPage();
  let y = margin + 4;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 20) {
      pdf.addPage();
      y = margin + 4;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(16);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(13.5);
    pdf.setTextColor(11, 31, 58);
    pdf.text(title, margin, y);
    pdf.setDrawColor(29, 99, 255);
    pdf.setLineWidth(0.5);
    pdf.line(margin, y + 2.5, pageWidth - margin, y + 2.5);
    y += 9;
  };

  const addParagraph = (text: string, boldPrefix?: string) => {
    pdf.setFontSize(10.5);
    const fullText = boldPrefix ? `${boldPrefix} ${text}` : text;
    const lines = pdf.splitTextToSize(fullText, maxWidth);
    ensureSpace(lines.length * 5.2 + 4);
    pdf.setFont('helvetica', boldPrefix ? 'bold' : 'normal');
    pdf.setTextColor(30, 41, 59);
    if (boldPrefix) {
      // Print first line bold prefix cleanly by rendering normal full text after bold title line
      pdf.text(boldPrefix, margin, y);
      y += 5.2;
      pdf.setFont('helvetica', 'normal');
      const bodyLines = pdf.splitTextToSize(text, maxWidth);
      ensureSpace(bodyLines.length * 5.2 + 3);
      pdf.text(bodyLines, margin, y);
      y += bodyLines.length * 5.2 + 3;
    } else {
      pdf.text(lines, margin, y);
      y += lines.length * 5.2 + 3;
    }
  };

  const addAnswerLines = (count: number) => {
    const safeCount = Math.max(2, Math.min(7, count || 3));
    ensureSpace(safeCount * 7.5 + 4);
    pdf.setDrawColor(148, 163, 184);
    pdf.setLineWidth(0.25);
    for (let i = 0; i < safeCount; i++) {
      y += 7;
      pdf.line(margin, y, pageWidth - margin, y);
    }
    y += 5;
  };

  const getLastTableY = () => {
    const finalY = (pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY;
    return finalY ? finalY + 8 : y + 10;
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
    c.objectives.forEach((o) => addParagraph(`• ${o}`));
    addSectionTitle('Introducción');
    addParagraph(c.introduction);
    addSectionTitle('Desarrollo conceptual');
    c.explanations.forEach((ex, i) => {
      addParagraph(ex.explanation, `${i + 1}. ${ex.heading}`);
      ex.keyPoints.forEach((kp) => addParagraph(`  - ${kp}`));
    });
    addSectionTitle('Ejemplos prácticos');
    c.examples.forEach((eg) => {
      addParagraph(`${eg.scenario}\nResolución: ${eg.walkthrough}`, eg.title);
    });
    addSectionTitle('Actividades en el aula');
    autoTable(pdf, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Actividad', 'Duración', 'Modalidad', 'Instrucciones']],
      body: c.activities.map((a) => [a.name, a.duration, a.modality, a.instructions]),
      headStyles: { fillColor: [11, 31, 58] },
      styles: { fontSize: 9.5, cellPadding: 3 },
    });
    y = getLastTableY();
    addSectionTitle('Conclusión');
    addParagraph(c.conclusion);
  } else if (moduleType === 'taller') {
    const w = content as WorkshopContent;
    addSectionTitle('Instrucciones generales');
    addParagraph(w.introduction);
    w.generalInstructions.forEach((inst, i) => addParagraph(`${i + 1}. ${inst}`));
    addSectionTitle('Ejercicios prácticos');
    w.exercises.forEach((ex) => {
      addParagraph(ex.prompt, `Ejercicio ${ex.number} · ${ex.category} (${ex.points} pts)`);
      addAnswerLines(ex.responseLines);
    });
    addSectionTitle('Rúbrica de evaluación');
    autoTable(pdf, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Criterio', 'Superior', 'Básico', 'Por mejorar']],
      body: w.rubric.map((r) => [r.criterion, r.excellent, r.good, r.needsWork]),
      headStyles: { fillColor: [11, 31, 58] },
      styles: { fontSize: 9, cellPadding: 2.8 },
    });
    y = getLastTableY();
    if (includeSolutions) {
      pdf.addPage();
      y = margin + 4;
      addSectionTitle('Solucionario para el profesor');
      w.answerKey.forEach((ans) => {
        addParagraph(`${ans.solution}\nSugerencia docente: ${ans.teacherTip}`, `Ejercicio ${ans.exerciseNumber}`);
      });
    }
  } else if (moduleType === 'evaluacion') {
    const e = content as EvaluationContent;
    addSectionTitle(`Instrucciones (Puntaje total: ${e.totalPoints} pts)`);
    addParagraph(e.instructions);
    addSectionTitle('I. Selección múltiple');
    e.multipleChoice.forEach((q) => {
      addParagraph(`${q.question} (${q.points} pts)`, `${q.number}.`);
      q.options.forEach((opt) => addParagraph(`   ${opt}`));
    });
    addSectionTitle('II. Verdadero o Falso');
    autoTable(pdf, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['#', 'Enunciado', 'V', 'F', 'Pts']],
      body: e.trueFalse.map((tf) => [String(tf.number), tf.statement, '', '', String(tf.points)]),
      headStyles: { fillColor: [11, 31, 58] },
      styles: { fontSize: 9.5, cellPadding: 3 },
    });
    y = getLastTableY();
    addSectionTitle('III. Preguntas abiertas');
    e.openQuestions.forEach((oq) => {
      addParagraph(`${oq.question} (${oq.points} pts)`, `${oq.number}.`);
      addAnswerLines(oq.responseLines);
    });
    if (includeSolutions) {
      pdf.addPage();
      y = margin + 4;
      addSectionTitle('Clave de respuestas para el docente');
      autoTable(pdf, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [['Ítem', 'Respuesta correcta', 'Justificación / Criterio']],
        body: [
          ...e.multipleChoice.map((q) => [`SM #${q.number}`, q.correctOption, q.explanation]),
          ...e.trueFalse.map((tf) => [`V/F #${tf.number}`, tf.answer ? 'Verdadero' : 'Falso', tf.justification]),
          ...e.openQuestions.map((oq) => [`Abierta #${oq.number}`, oq.expectedAnswer, oq.gradingCriteria]),
        ],
        headStyles: { fillColor: [11, 31, 58] },
        styles: { fontSize: 9, cellPadding: 2.8 },
      });
    }
  } else if (moduleType === 'presentacion') {
    const p = content as PresentationContent;
    addSectionTitle('Diapositivas y guion del docente');
    p.slides.forEach((slide) => {
      addParagraph(
        `${slide.bullets.map((b) => `• ${b}`).join('\n')}\nApoyo visual: ${slide.visualSuggestion}\nNotas del docente: ${slide.speakerNotes}`,
        `Diapositiva ${slide.slideNumber}: ${slide.title}`
      );
    });
  } else {
    const g = content as LearningGuideContent;
    addSectionTitle('Introducción y metas');
    addParagraph(g.introduction);
    g.learningGoals.forEach((goal) => addParagraph(`• ${goal}`));
    g.conceptualSections.forEach((sec, idx) => {
      addSectionTitle(`${idx + 1}. ${sec.title}`);
      addParagraph(sec.body);
      if (sec.summaryTable && sec.summaryTable.headers?.length && sec.summaryTable.rows?.length) {
        autoTable(pdf, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [sec.summaryTable.headers],
          body: sec.summaryTable.rows,
          headStyles: { fillColor: [11, 31, 58] },
          styles: { fontSize: 9, cellPadding: 2.8 },
        });
        y = getLastTableY();
      }
    });
    addSectionTitle('Práctica guiada');
    g.guidedPractice.forEach((gp) => {
      addParagraph(gp.prompt, `${gp.number}.`);
      addAnswerLines(gp.responseLines);
    });
    addSectionTitle('Autoevaluación');
    autoTable(pdf, {
      startY: y,
      margin: { left: margin, right: margin },
      head: [['Criterio', 'Lo logré', 'En proceso']],
      body: g.selfAssessment.map((item) => [item, '', '']),
      headStyles: { fillColor: [11, 31, 58] },
      styles: { fontSize: 9.5, cellPadding: 3 },
    });
  }

  // Page numbers footer
  const totalPages = pdf.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    pdf.setPage(i);
    pdf.setFontSize(8.5);
    pdf.setTextColor(148, 163, 184);
    pdf.text(`${BRAND_NAME} · ${config.subject} · ${config.level}`, margin, pageHeight - 10);
    pdf.text(`Página ${i} de ${totalPages}`, pageWidth - margin - 24, pageHeight - 10);
  }

  pdf.save(sanitizeFilename(content.title || config.topic, 'pdf'));
}
