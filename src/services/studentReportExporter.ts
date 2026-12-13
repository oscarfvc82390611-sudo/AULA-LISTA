import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BRAND_NAME } from '../constants/education';
export { exportCourseReportToExcel, exportStudentReportToExcel } from './studentExcelExporter';
import type { StudentCourse, StudentRecord } from '../types';
import {
  ACADEMIC_PERIODS,
  ATTENDANCE_STATUS_LABELS,
  computeCourseStats,
  computeStudentSummary,
  formatGrade,
  GRADE_CATEGORY_LABELS,
  OBSERVATION_TYPE_LABELS,
  STANDING_META,
  type PeriodFilter,
} from './studentAnalytics';

function slugifyFile(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 55);
}

function periodLabel(periodFilter: PeriodFilter): string {
  if (periodFilter === 'ALL') return 'Todos los períodos (Consolidado)';
  return ACADEMIC_PERIODS.find((p) => p.id === periodFilter)?.label || periodFilter;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ============================================================
// 1. INDIVIDUAL STUDENT EXPORTS (PDF, WORD, EXCEL)
// ============================================================

export function exportStudentReportToPdf(params: {
  student: StudentRecord;
  course: StudentCourse;
  teacherName: string;
  institution: string;
  periodFilter: PeriodFilter;
}): void {
  const { student, course, teacherName, institution, periodFilter } = params;
  const summary = computeStudentSummary(student, course.passingGrade, periodFilter);
  const filteredGrades =
    periodFilter === 'ALL'
      ? student.grades || []
      : (student.grades || []).filter((g) => g.period === periodFilter);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;

  // Institutional header band
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 30, 'F');
  doc.setFillColor(200, 155, 60);
  doc.rect(0, 30, pageWidth, 1.5, 'F');

  doc.setTextColor(223, 183, 91);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`${BRAND_NAME} · INFORME ACADÉMICO INTEGRAL DEL ESTUDIANTE`, margin, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text(student.fullName, margin, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `${course.name} · ${course.subject} (${course.level}) · ${periodLabel(periodFilter)}`,
    margin,
    26.5
  );

  let y = 38;

  // Student & Guardian metadata table
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [15, 23, 42] },
    headStyles: { fillColor: [241, 245, 249], textColor: [11, 31, 58], fontStyle: 'bold' },
    head: [['Información del Estudiante', 'Datos del Acudiente y Contacto']],
    body: [
      [
        `Estudiante: ${student.fullName}${student.documentId ? `\nDocumento/Código: ${student.documentId}` : ''}\nCumpleaños: ${summary.birthday.formattedDate}${summary.birthday.age !== null ? ` (${summary.birthday.age} años)` : ''}\nCorreo: ${student.email || 'No registrado'} · Tel: ${student.phone || 'No registrado'}`,
        `Acudiente: ${student.guardianName || 'No registrado'}${student.guardianRelation ? ` (${student.guardianRelation})` : ''}\nTeléfono / WhatsApp: ${student.guardianPhone || 'No registrado'}\nCorreo acudiente: ${student.guardianEmail || 'No registrado'}\nInstitución: ${institution || 'Institución Educativa'} · Docente: ${teacherName}`,
      ],
    ],
  });

  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 32;
  y += 6;

  // Exact KPI Summary table
  const standingInfo = STANDING_META[summary.grades.standing];
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 9, halign: 'center', cellPadding: 3 },
    headStyles: { fillColor: [11, 31, 58], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [['Promedio Actual', '% Evaluado', 'Estado Académico', 'Asistencia', 'Fallas']],
    body: [
      [
        `${formatGrade(summary.grades.average)} / 5.00`,
        summary.grades.evaluatedWeight > 0 ? `${summary.grades.evaluatedWeight}%` : `${summary.grades.gradeCount} notas`,
        `${standingInfo.label} (Mín. ${course.passingGrade.toFixed(1)})`,
        summary.attendance.attendancePct !== null ? `${summary.attendance.attendancePct}%` : 'Sin registros',
        `${summary.attendance.absent} fallas · ${summary.attendance.late} tard.`,
      ],
    ],
  });

  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20;
  y += 6;

  // Period breakdown strip
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, halign: 'center', cellPadding: 2.2 },
    headStyles: { fillColor: [241, 245, 249], textColor: [11, 31, 58], fontStyle: 'bold' },
    head: [['Período 1', 'Período 2', 'Período 3', 'Período 4', 'Nota más alta / baja']],
    body: [
      [
        formatGrade(summary.grades.periodAverages.P1),
        formatGrade(summary.grades.periodAverages.P2),
        formatGrade(summary.grades.periodAverages.P3),
        formatGrade(summary.grades.periodAverages.P4),
        summary.grades.highestScore !== null
          ? `${formatGrade(summary.grades.highestScore)} / ${formatGrade(summary.grades.lowestScore)}`
          : '—',
      ],
    ],
  });

  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 16;
  y += 7;

  // Detailed Grades Table
  doc.setTextColor(11, 31, 58);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Detalle de Calificaciones (Exámenes, Evaluaciones, Talleres y Tareas)', margin, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'striped',
    styles: {
      fontSize: 8.2,
      cellPadding: 2.6,
      overflow: 'linebreak',
      valign: 'middle',
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
    },
    headStyles: { fillColor: [29, 99, 255], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 20 },
      1: { halign: 'center', cellWidth: 11 },
      2: { halign: 'center', cellWidth: 22 },
      4: { halign: 'center', cellWidth: 15 },
      5: { halign: 'center', fontStyle: 'bold', cellWidth: 14 },
    },
    head: [['Fecha', 'Per.', 'Tipo', 'Actividad / Evaluación', 'Peso %', 'Nota', 'Observación']],
    body:
      filteredGrades.length > 0
        ? filteredGrades.map((g) => [
            g.date || '—',
            g.period,
            GRADE_CATEGORY_LABELS[g.category],
            g.title,
            g.weight > 0 ? `${g.weight}%` : 'Libre',
            g.score.toFixed(2),
            g.comment || '—',
          ])
        : [['—', '—', '—', 'Aún no hay calificaciones registradas en este período.', '—', '—', '—']],
  });

  y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 20;
  y += 7;

  // Observations & Attendance Log
  if ((student.observations || []).length > 0 || student.notes) {
    if (y > 245) {
      doc.addPage();
      y = 20;
    }
    doc.setTextColor(11, 31, 58);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('Observador Pedagógico y Seguimiento', margin, y);
    y += 3;

    const obsRows: string[][] = [];
    if (student.notes) {
      obsRows.push(['General', 'Nota base', student.notes]);
    }
    for (const o of student.observations || []) {
      obsRows.push([o.date, OBSERVATION_TYPE_LABELS[o.type], o.text]);
    }

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      styles: {
        fontSize: 8.3,
        cellPadding: 2.8,
        overflow: 'linebreak',
        valign: 'middle',
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      headStyles: { fillColor: [11, 31, 58], textColor: [255, 255, 255], fontStyle: 'bold' },
      columnStyles: {
        0: { halign: 'center', cellWidth: 24 },
        1: { halign: 'center', cellWidth: 32, fontStyle: 'bold' },
      },
      head: [['Fecha', 'Categoría', 'Descripción']],
      body: obsRows,
    });
    y = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y + 18;
    y += 10;
  }

  // Signature block
  if (y > 255) {
    doc.addPage();
    y = 25;
  }
  doc.setDrawColor(148, 163, 184);
  doc.line(margin, y + 10, margin + 72, y + 10);
  doc.line(pageWidth - margin - 72, y + 10, pageWidth - margin, y + 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Firma Docente: ${teacherName}`, margin, y + 15);
  doc.text(
    `Firma Acudiente: ${student.guardianName || '______________________'}`,
    pageWidth - margin - 72,
    y + 15
  );

  // Page footer
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Generado con ${BRAND_NAME} · ${new Date().toLocaleDateString('es-CO')} · Página ${p} de ${pageCount}`,
      margin,
      doc.internal.pageSize.getHeight() - 8
    );
  }

  doc.save(`informe-${slugifyFile(student.fullName)}-${slugifyFile(course.name)}.pdf`);
}

export async function exportStudentReportToWord(params: {
  student: StudentRecord;
  course: StudentCourse;
  teacherName: string;
  institution: string;
  periodFilter: PeriodFilter;
}): Promise<void> {
  const { student, course, teacherName, institution, periodFilter } = params;
  const summary = computeStudentSummary(student, course.passingGrade, periodFilter);
  const filteredGrades =
    periodFilter === 'ALL'
      ? student.grades || []
      : (student.grades || []).filter((g) => g.period === periodFilter);

  const cellBorder = {
    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  };

  const makeCell = (
    text: string,
    opts?: {
      bold?: boolean;
      shade?: string;
      color?: string;
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    }
  ) =>
    new TableCell({
      borders: cellBorder,
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 85, bottom: 85, left: 110, right: 110 },
      shading: opts?.shade
        ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.shade }
        : undefined,
      children: [
        new Paragraph({
          alignment: opts?.align ?? AlignmentType.LEFT,
          widowControl: true,
          spacing: { line: 250 },
          children: [
            new TextRun({
              text,
              bold: opts?.bold,
              color: opts?.color || '0F172A',
              size: 19,
              font: 'Calibri',
            }),
          ],
        }),
      ],
    });

  const gradeRows =
    filteredGrades.length > 0
      ? filteredGrades.map(
          (g) =>
            new TableRow({
              cantSplit: true,
              children: [
                makeCell(g.date || '—', { align: AlignmentType.CENTER }),
                makeCell(g.period, { align: AlignmentType.CENTER }),
                makeCell(GRADE_CATEGORY_LABELS[g.category], { align: AlignmentType.CENTER }),
                makeCell(g.title, { bold: true }),
                makeCell(g.weight > 0 ? `${g.weight}%` : 'Libre', { align: AlignmentType.CENTER }),
                makeCell(g.score.toFixed(2), { bold: true, align: AlignmentType.CENTER }),
                makeCell(g.comment || '—', {
                  align: (g.comment || '').length >= 30 ? AlignmentType.JUSTIFIED : AlignmentType.LEFT,
                }),
              ],
            })
        )
      : [
          new TableRow({
            cantSplit: true,
            children: [
              makeCell('—', { align: AlignmentType.CENTER }),
              makeCell('—', { align: AlignmentType.CENTER }),
              makeCell('—', { align: AlignmentType.CENTER }),
              makeCell('Sin calificaciones registradas en este período'),
              makeCell('—', { align: AlignmentType.CENTER }),
              makeCell('—', { align: AlignmentType.CENTER }),
              makeCell('—', { align: AlignmentType.CENTER }),
            ],
          }),
        ];

  const doc = new Document({
    creator: BRAND_NAME,
    title: `Informe académico - ${student.fullName}`,
    sections: [
      {
        properties: {
          page: {
            size: { width: 12240, height: 15840 },
            margin: { top: 1080, bottom: 1080, left: 1150, right: 1150, header: 520, footer: 520 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' } },
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: `${BRAND_NAME}  ·  ${institution || 'Institución Educativa'}  ·  ${course.name}`,
                    size: 16,
                    color: '64748B',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' } },
                spacing: { before: 60 },
                children: [
                  new TextRun({
                    text: `Informe individual: ${student.fullName}   ·   Página `,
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
          }),
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: `${BRAND_NAME} · INFORME ACADÉMICO DEL ESTUDIANTE`,
                bold: true,
                color: '0B1F3A',
                size: 26,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 240 },
            children: [
              new TextRun({
                text: `${institution || 'Institución Educativa'} · ${course.name} (${course.subject}) · ${periodLabel(periodFilter)}`,
                color: '475569',
                size: 20,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            heading: HeadingLevel.HEADING_2,
            keepNext: true,
            spacing: { after: 100 },
            children: [new TextRun({ text: `Estudiante: ${student.fullName}`, color: '0B1F3A', font: 'Calibri' })],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: [
                  makeCell('Documento / Código', { bold: true, shade: 'F1F5F9' }),
                  makeCell(student.documentId || 'No registrado'),
                  makeCell('Cumpleaños / Edad', { bold: true, shade: 'F1F5F9' }),
                  makeCell(
                    `${summary.birthday.formattedDate}${summary.birthday.age !== null ? ` (${summary.birthday.age} años)` : ''}`
                  ),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('Correo estudiante', { bold: true, shade: 'F1F5F9' }),
                  makeCell(student.email || 'No registrado'),
                  makeCell('Teléfono estudiante', { bold: true, shade: 'F1F5F9' }),
                  makeCell(student.phone || 'No registrado'),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('Acudiente', { bold: true, shade: 'F1F5F9' }),
                  makeCell(
                    `${student.guardianName || 'No registrado'}${student.guardianRelation ? ` (${student.guardianRelation})` : ''}`
                  ),
                  makeCell('Contacto acudiente', { bold: true, shade: 'F1F5F9' }),
                  makeCell(
                    `${student.guardianPhone || 'Sin tel.'} · ${student.guardianEmail || 'Sin correo'}`
                  ),
                ],
              }),
              new TableRow({
                children: [
                  makeCell('Promedio / Estado', { bold: true, shade: 'E0F2FE' }),
                  makeCell(
                    `${formatGrade(summary.grades.average)} / 5.00 · ${STANDING_META[summary.grades.standing].label}`,
                    { bold: true }
                  ),
                  makeCell('Asistencia', { bold: true, shade: 'E0F2FE' }),
                  makeCell(
                    `${summary.attendance.attendancePct !== null ? `${summary.attendance.attendancePct}%` : 'Sin datos'} (${summary.attendance.present} pres. / ${summary.attendance.absent} fallas / ${summary.attendance.late} tard.)`
                  ),
                ],
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 300, after: 120 },
            heading: HeadingLevel.HEADING_2,
            keepNext: true,
            children: [new TextRun({ text: 'Registro de Calificaciones', color: '0B1F3A', font: 'Calibri' })],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                tableHeader: true,
                cantSplit: true,
                children: [
                  makeCell('Fecha', { bold: true, shade: '0B1F3A', color: 'FFFFFF', align: AlignmentType.CENTER }),
                  makeCell('Per.', { bold: true, shade: '0B1F3A', color: 'FFFFFF', align: AlignmentType.CENTER }),
                  makeCell('Tipo', { bold: true, shade: '0B1F3A', color: 'FFFFFF', align: AlignmentType.CENTER }),
                  makeCell('Actividad', { bold: true, shade: '0B1F3A', color: 'FFFFFF' }),
                  makeCell('Peso', { bold: true, shade: '0B1F3A', color: 'FFFFFF', align: AlignmentType.CENTER }),
                  makeCell('Nota', { bold: true, shade: '0B1F3A', color: 'FFFFFF', align: AlignmentType.CENTER }),
                  makeCell('Comentario', { bold: true, shade: '0B1F3A', color: 'FFFFFF' }),
                ],
              }),
              ...gradeRows,
            ],
          }),
          new Paragraph({
            spacing: { before: 300, after: 120 },
            heading: HeadingLevel.HEADING_2,
            keepNext: true,
            children: [new TextRun({ text: 'Observador y Notas del Docente', color: '0B1F3A', font: 'Calibri' })],
          }),
          ...(student.notes
            ? [
                new Paragraph({
                  alignment: AlignmentType.JUSTIFIED,
                  widowControl: true,
                  spacing: { after: 120, line: 276 },
                  children: [
                    new TextRun({ text: 'Nota general: ', bold: true, font: 'Calibri', size: 21 }),
                    new TextRun({ text: student.notes, font: 'Calibri', size: 21 }),
                  ],
                }),
              ]
            : []),
          ...((student.observations || []).length > 0
            ? (student.observations || []).map(
                (o) =>
                  new Paragraph({
                    alignment: AlignmentType.JUSTIFIED,
                    widowControl: true,
                    spacing: { after: 95, line: 276 },
                    children: [
                      new TextRun({
                        text: `[${o.date} · ${OBSERVATION_TYPE_LABELS[o.type]}] `,
                        bold: true,
                        font: 'Calibri',
                        size: 21,
                      }),
                      new TextRun({ text: o.text, font: 'Calibri', size: 21 }),
                    ],
                  })
              )
            : [
                new Paragraph({
                  alignment: AlignmentType.JUSTIFIED,
                  children: [
                    new TextRun({ text: 'Sin observaciones registradas.', italics: true, font: 'Calibri', size: 20 }),
                  ],
                }),
              ]),
          new Paragraph({
            spacing: { before: 420 },
            children: [
              new TextRun({
                text: `Docente: ${teacherName}    |    Firma Acudiente: ____________________________`,
                color: '475569',
                size: 19,
                font: 'Calibri',
              }),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `informe-${slugifyFile(student.fullName)}-${slugifyFile(course.name)}.docx`);
}

// ============================================================
// 2. CONSOLIDATED COURSE PLANILLA EXPORTS (PDF, WORD, EXCEL)
// ============================================================

export function exportCourseReportToPdf(params: {
  course: StudentCourse;
  students: StudentRecord[];
  teacherName: string;
  institution: string;
  periodFilter: PeriodFilter;
}): void {
  const { course, students, teacherName, institution, periodFilter } = params;
  const stats = computeCourseStats(course, students, periodFilter);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;

  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, pageWidth, 26, 'F');
  doc.setFillColor(200, 155, 60);
  doc.rect(0, 26, pageWidth, 1.5, 'F');

  doc.setTextColor(223, 183, 91);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(`${BRAND_NAME} · PLANILLA CONSOLIDADA DE NOTAS, ASISTENCIA Y SEGUIMIENTO`, margin, 9.5);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(`${course.name} — ${course.subject} (${course.level} · ${course.academicYear})`, margin, 17.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Institución: ${institution || 'Institución Educativa'} · Docente: ${teacherName} · ${periodLabel(periodFilter)} · Nota aprobatoria: ${course.passingGrade.toFixed(1)}`,
    margin,
    23
  );

  // Course KPI Strip
  autoTable(doc, {
    startY: 32,
    margin: { left: margin, right: margin },
    theme: 'grid',
    styles: { fontSize: 8.5, halign: 'center', cellPadding: 2.3 },
    headStyles: { fillColor: [241, 245, 249], textColor: [11, 31, 58], fontStyle: 'bold' },
    head: [
      [
        'Estudiantes Activos',
        'Promedio del Curso',
        '% Aprobación',
        'Aprobando',
        'En Riesgo',
        'Va Perdiendo',
        'Asistencia Prom.',
      ],
    ],
    body: [
      [
        String(stats.activeStudents),
        formatGrade(stats.courseAverage),
        stats.passingRatePct !== null ? `${stats.passingRatePct}%` : '—',
        String(stats.passingCount),
        String(stats.atRiskCount),
        String(stats.failingCount),
        stats.averageAttendancePct !== null ? `${stats.averageAttendancePct}%` : '—',
      ],
    ],
  });

  const yAfterKpi =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 48) + 5;

  // Main Roster Table
  autoTable(doc, {
    startY: yAfterKpi,
    margin: { left: margin, right: margin },
    theme: 'striped',
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [11, 31, 58], textColor: [255, 255, 255], fontStyle: 'bold' },
    head: [
      [
        '#',
        'Estudiante',
        'Acudiente / Tel.',
        'Cumpleaños',
        'P1',
        'P2',
        'P3',
        'P4',
        'Promedio',
        'Asist. %',
        'Fallas',
        'Estado',
      ],
    ],
    body: stats.summaries.map((item, idx) => [
      String(idx + 1),
      item.student.fullName,
      `${item.student.guardianName || '—'}${item.student.guardianPhone ? ` (${item.student.guardianPhone})` : ''}`,
      item.birthday.hasBirthDate ? item.birthday.monthDayLabel : '—',
      formatGrade(item.grades.periodAverages.P1),
      formatGrade(item.grades.periodAverages.P2),
      formatGrade(item.grades.periodAverages.P3),
      formatGrade(item.grades.periodAverages.P4),
      formatGrade(item.grades.average),
      item.attendance.attendancePct !== null ? `${item.attendance.attendancePct}%` : '—',
      String(item.attendance.absent),
      STANDING_META[item.grades.standing].shortLabel,
    ]),
    didParseCell(hookData) {
      if (hookData.section === 'body' && hookData.column.index === 11) {
        const val = String(hookData.cell.raw || '');
        if (val === 'Perdiendo') {
          hookData.cell.styles.textColor = [185, 28, 28];
          hookData.cell.styles.fontStyle = 'bold';
        } else if (val === 'Superior') {
          hookData.cell.styles.textColor = [4, 120, 87];
          hookData.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Planilla oficial generada con ${BRAND_NAME} · ${new Date().toLocaleDateString('es-CO')} · Página ${p} de ${pageCount}`,
      margin,
      doc.internal.pageSize.getHeight() - 7
    );
  }

  doc.save(`planilla-${slugifyFile(course.name)}-${slugifyFile(course.subject)}.pdf`);
}

export async function exportCourseReportToWord(params: {
  course: StudentCourse;
  students: StudentRecord[];
  teacherName: string;
  institution: string;
  periodFilter: PeriodFilter;
}): Promise<void> {
  const { course, students, teacherName, institution, periodFilter } = params;
  const stats = computeCourseStats(course, students, periodFilter);

  const cellBorder = {
    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
    right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  };

  const makeCell = (
    text: string,
    opts?: {
      bold?: boolean;
      shade?: string;
      color?: string;
      align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    }
  ) =>
    new TableCell({
      borders: cellBorder,
      verticalAlign: VerticalAlign.CENTER,
      margins: { top: 80, bottom: 80, left: 100, right: 100 },
      shading: opts?.shade
        ? { type: ShadingType.CLEAR, color: 'auto', fill: opts.shade }
        : undefined,
      children: [
        new Paragraph({
          alignment: opts?.align ?? AlignmentType.LEFT,
          widowControl: true,
          children: [
            new TextRun({
              text,
              bold: opts?.bold,
              color: opts?.color || '0F172A',
              size: 18,
              font: 'Calibri',
            }),
          ],
        }),
      ],
    });

  const doc = new Document({
    creator: BRAND_NAME,
    title: `Planilla consolidada - ${course.name}`,
    sections: [
      {
        properties: {
          page: {
            size: { width: 15840, height: 12240, orientation: PageOrientation.LANDSCAPE },
            margin: { top: 960, bottom: 960, left: 960, right: 960, header: 480, footer: 480 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' } },
                spacing: { after: 60 },
                children: [
                  new TextRun({
                    text: `${BRAND_NAME}  ·  Planilla ${course.name} (${course.subject})  ·  ${institution || 'Institución Educativa'}`,
                    size: 16,
                    color: '64748B',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                border: { top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' } },
                spacing: { before: 60 },
                children: [
                  new TextRun({
                    text: `Docente: ${teacherName}   ·   Página `,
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
          }),
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: `${BRAND_NAME} · PLANILLA CONSOLIDADA DEL CURSO`,
                bold: true,
                color: '0B1F3A',
                size: 26,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 200 },
            children: [
              new TextRun({
                text: `${course.name} · ${course.subject} (${course.level}) · ${institution || 'Institución Educativa'} · Docente: ${teacherName}`,
                color: '475569',
                size: 19,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.JUSTIFIED,
            widowControl: true,
            spacing: { after: 180, line: 264 },
            children: [
              new TextRun({
                text: `Resumen estadístico (${periodLabel(periodFilter)}): `,
                bold: true,
                font: 'Calibri',
                size: 20,
              }),
              new TextRun({
                text: `${stats.activeStudents} estudiantes activos · Promedio curso: ${formatGrade(stats.courseAverage)} · Aprobando: ${stats.passingCount} · En riesgo: ${stats.atRiskCount} · Va perdiendo: ${stats.failingCount} · Asistencia promedio: ${stats.averageAttendancePct !== null ? `${stats.averageAttendancePct}%` : '—'}`,
                font: 'Calibri',
                size: 20,
              }),
            ],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                tableHeader: true,
                cantSplit: true,
                children: [
                  makeCell('#', { bold: true, shade: '0B1F3A', color: 'FFFFFF', align: AlignmentType.CENTER }),
                  makeCell('Estudiante', { bold: true, shade: '0B1F3A', color: 'FFFFFF' }),
                  makeCell('Acudiente y Teléfono', { bold: true, shade: '0B1F3A', color: 'FFFFFF' }),
                  makeCell('Cumpleaños', { bold: true, shade: '0B1F3A', color: 'FFFFFF', align: AlignmentType.CENTER }),
                  makeCell('Promedio', { bold: true, shade: '0B1F3A', color: 'FFFFFF', align: AlignmentType.CENTER }),
                  makeCell('Asistencia', { bold: true, shade: '0B1F3A', color: 'FFFFFF', align: AlignmentType.CENTER }),
                  makeCell('Estado', { bold: true, shade: '0B1F3A', color: 'FFFFFF', align: AlignmentType.CENTER }),
                ],
              }),
              ...stats.summaries.map(
                (item, idx) =>
                  new TableRow({
                    cantSplit: true,
                    children: [
                      makeCell(String(idx + 1), { align: AlignmentType.CENTER }),
                      makeCell(item.student.fullName, { bold: true }),
                      makeCell(
                        `${item.student.guardianName || '—'}${item.student.guardianPhone ? ` · ${item.student.guardianPhone}` : ''}`
                      ),
                      makeCell(item.birthday.hasBirthDate ? item.birthday.monthDayLabel : '—', {
                        align: AlignmentType.CENTER,
                      }),
                      makeCell(formatGrade(item.grades.average), { bold: true, align: AlignmentType.CENTER }),
                      makeCell(
                        item.attendance.attendancePct !== null
                          ? `${item.attendance.attendancePct}% (${item.attendance.absent} fallas)`
                          : '—',
                        { align: AlignmentType.CENTER }
                      ),
                      makeCell(STANDING_META[item.grades.standing].shortLabel, {
                        bold: item.grades.standing === 'perdiendo',
                        color: item.grades.standing === 'perdiendo' ? 'B91C1C' : '0F172A',
                        align: AlignmentType.CENTER,
                      }),
                    ],
                  })
              ),
            ],
          }),
        ],
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, `planilla-${slugifyFile(course.name)}-${slugifyFile(course.subject)}.docx`);
}
