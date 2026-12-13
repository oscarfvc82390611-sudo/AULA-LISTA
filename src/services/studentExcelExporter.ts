import ExcelJS from 'exceljs';
import { BRAND_NAME } from '../constants/education';
import type { AcademicStanding, AttendanceStatus, StudentCourse, StudentRecord } from '../types';
import {
  ACADEMIC_PERIODS,
  ATTENDANCE_STATUS_LABELS,
  computeCourseStats,
  computeStudentSummary,
  GRADE_CATEGORY_LABELS,
  OBSERVATION_TYPE_LABELS,
  STANDING_META,
  type PeriodFilter,
} from './studentAnalytics';

const COLORS = {
  navy: 'FF0B1F3A',
  navyMid: 'FF16325B',
  blue: 'FF1D63FF',
  cyan: 'FF0891B2',
  gold: 'FFC89B3C',
  goldSoft: 'FFFEF9E7',
  white: 'FFFFFFFF',
  slateText: 'FF0F172A',
  mutedText: 'FF475569',
  zebra: 'FFF8FAFC',
  surface: 'FFF1F5F9',
  border: 'FFCBD5E1',
  redBg: 'FFFEE2E2',
  redText: 'FFB91C1C',
  amberBg: 'FFFEF3C7',
  amberText: 'FF92400E',
  emeraldBg: 'FFD1FAE5',
  emeraldText: 'FF047857',
  blueBg: 'FFDBEAFE',
  blueText: 'FF1E40AF',
  grayBg: 'FFF1F5F9',
  grayText: 'FF475569',
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.border } },
  bottom: { style: 'thin', color: { argb: COLORS.border } },
  left: { style: 'thin', color: { argb: COLORS.border } },
  right: { style: 'thin', color: { argb: COLORS.border } },
};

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

function triggerExcelDownload(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function standingPalette(standing: AcademicStanding): { bg: string; fg: string } {
  switch (standing) {
    case 'superior':
      return { bg: COLORS.emeraldBg, fg: COLORS.emeraldText };
    case 'aprobado':
      return { bg: COLORS.blueBg, fg: COLORS.blueText };
    case 'riesgo':
      return { bg: COLORS.amberBg, fg: COLORS.amberText };
    case 'perdiendo':
      return { bg: COLORS.redBg, fg: COLORS.redText };
    default:
      return { bg: COLORS.grayBg, fg: COLORS.grayText };
  }
}

function attendancePalette(status: AttendanceStatus): { bg: string; fg: string } {
  switch (status) {
    case 'presente':
      return { bg: COLORS.emeraldBg, fg: COLORS.emeraldText };
    case 'ausente':
      return { bg: COLORS.redBg, fg: COLORS.redText };
    case 'tardanza':
      return { bg: COLORS.amberBg, fg: COLORS.amberText };
    case 'excusa':
      return { bg: COLORS.blueBg, fg: COLORS.blueText };
  }
}

function applyInstitutionalBanner(
  sheet: ExcelJS.Worksheet,
  colCount: number,
  title: string,
  subtitle: string
): number {
  // Row 1: Deep Navy Title
  sheet.mergeCells(1, 1, 1, colCount);
  const r1 = sheet.getRow(1);
  r1.height = 30;
  const c1 = sheet.getCell(1, 1);
  c1.value = title;
  c1.font = { name: 'Calibri', size: 14, bold: true, color: { argb: COLORS.white } };
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navy } };
  c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 2: Institutional Subtitle
  sheet.mergeCells(2, 1, 2, colCount);
  const r2 = sheet.getRow(2);
  r2.height = 20;
  const c2 = sheet.getCell(2, 1);
  c2.value = subtitle;
  c2.font = { name: 'Calibri', size: 10, italic: false, color: { argb: 'FFE2E8F0' } };
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navyMid } };
  c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  // Row 3: Gold Accent Bar
  sheet.mergeCells(3, 1, 3, colCount);
  const r3 = sheet.getRow(3);
  r3.height = 5;
  sheet.getCell(3, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.gold } };

  // Row 4: Clean breathing spacer
  sheet.getRow(4).height = 8;

  return 5;
}

function styleTableHeaderRow(row: ExcelJS.Row, colCount: number, bgArgb = COLORS.navy) {
  row.height = 26;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.white } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgArgb } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: bgArgb } },
      bottom: { style: 'medium', color: { argb: COLORS.gold } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } },
    };
  }
}

function estimateRowHeight(textsWithWidths: { text: string; width: number }[], minHeight = 22): number {
  let maxLines = 1;
  for (const item of textsWithWidths) {
    const clean = String(item.text || '');
    if (!clean) continue;
    const charsPerLine = Math.max(10, Math.floor(item.width * 0.92));
    const segments = clean.split('\n');
    let lines = 0;
    for (const seg of segments) {
      lines += Math.max(1, Math.ceil(seg.length / charsPerLine));
    }
    if (lines > maxLines) maxLines = lines;
  }
  return Math.max(minHeight, maxLines * 15 + 8);
}

function styleDataRow(
  row: ExcelJS.Row,
  colCount: number,
  rowIndexInTable: number,
  leftAlignCols: number[] = [],
  justifyAlignCols: number[] = []
) {
  row.height = 22;
  const bg = rowIndexInTable % 2 === 1 ? COLORS.zebra : COLORS.white;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = { name: 'Calibri', size: 10, color: { argb: COLORS.slateText } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: justifyAlignCols.includes(c)
        ? 'justify'
        : leftAlignCols.includes(c)
          ? 'left'
          : 'center',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  }
}

function configurePrintSheet(
  sheet: ExcelJS.Worksheet,
  orientation: 'portrait' | 'landscape',
  freezeRow?: number,
  printTitlesRow?: string
) {
  sheet.views = [
    freezeRow
      ? { state: 'frozen', ySplit: freezeRow, showGridLines: true }
      : { showGridLines: true },
  ];
  sheet.pageSetup = {
    paperSize: 9, // A4
    orientation,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printTitlesRow,
    margins: {
      left: 0.4,
      right: 0.4,
      top: 0.5,
      bottom: 0.5,
      header: 0.25,
      footer: 0.25,
    },
  };
  sheet.headerFooter = {
    oddFooter: `&LGenerado con ${BRAND_NAME} · &D&RPágina &P de &N`,
  };
}

// ============================================================
// 1. INDIVIDUAL STUDENT STYLED EXCEL REPORT (.xlsx)
// ============================================================

export async function exportStudentReportToExcel(params: {
  student: StudentRecord;
  course: StudentCourse;
  teacherName?: string;
  institution?: string;
  periodFilter: PeriodFilter;
}): Promise<void> {
  const { student, course, teacherName = '', institution = '', periodFilter } = params;
  const summary = computeStudentSummary(student, course.passingGrade, periodFilter);
  const filteredGrades =
    periodFilter === 'ALL'
      ? student.grades || []
      : (student.grades || []).filter((g) => g.period === periodFilter);

  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND_NAME;
  wb.created = new Date();

  const subtitle = `${institution || 'Institución Educativa'} · ${course.name} (${course.subject}) · ${periodLabel(periodFilter)}${teacherName ? ` · Docente: ${teacherName}` : ''}`;

  // ---------- SHEET 1: FICHA Y RESUMEN ----------
  const wsSummary = wb.addWorksheet('Ficha y Resumen', {
    properties: { tabColor: { argb: COLORS.navy } },
  });
  wsSummary.columns = [
    { width: 24 },
    { width: 32 },
    { width: 24 },
    { width: 32 },
  ];

  let r = applyInstitutionalBanner(
    wsSummary,
    4,
    `${BRAND_NAME} · INFORME ACADÉMICO INTEGRAL — ${student.fullName.toUpperCase()}`,
    subtitle
  );

  // Executive KPI Strip (Rows 5-6)
  const standingColors = standingPalette(summary.grades.standing);
  const kpiLabels = wsSummary.getRow(r);
  kpiLabels.values = ['PROMEDIO ACTUAL', 'ESTADO ACADÉMICO', 'ASISTENCIA EFECTIVA', 'FALLAS / TARDANZAS'];
  kpiLabels.height = 20;
  for (let c = 1; c <= 4; c++) {
    const cell = kpiLabels.getCell(c);
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: COLORS.mutedText } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.surface } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = THIN_BORDER;
  }
  r += 1;

  const kpiVals = wsSummary.getRow(r);
  kpiVals.height = 28;
  kpiVals.getCell(1).value = summary.grades.average !== null ? summary.grades.average : 'Sin notas';
  if (summary.grades.average !== null) kpiVals.getCell(1).numFmt = '0.00';
  kpiVals.getCell(2).value = STANDING_META[summary.grades.standing].label;
  kpiVals.getCell(3).value =
    summary.attendance.attendancePct !== null ? summary.attendance.attendancePct / 100 : 'Sin datos';
  if (summary.attendance.attendancePct !== null) kpiVals.getCell(3).numFmt = '0.0%';
  kpiVals.getCell(4).value = `${summary.attendance.absent} fallas · ${summary.attendance.late} tard.`;

  for (let c = 1; c <= 4; c++) {
    const cell = kpiVals.getCell(c);
    const isStatus = c === 1 || c === 2;
    cell.font = {
      name: 'Calibri',
      size: 13,
      bold: true,
      color: { argb: isStatus ? standingColors.fg : COLORS.navy },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isStatus ? standingColors.bg : COLORS.white },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = THIN_BORDER;
  }
  r += 2;

  // Section: Datos Personales y Acudiente
  wsSummary.mergeCells(r, 1, r, 4);
  const sec1 = wsSummary.getRow(r);
  sec1.height = 22;
  sec1.getCell(1).value = 'DATOS DEL ESTUDIANTE Y ACUDIENTE RESPONSABLE';
  sec1.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.white } };
  sec1.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.blue } };
  sec1.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  r += 1;

  const profilePairs: [string, string, string, string][] = [
    [
      'Estudiante',
      student.fullName,
      'Acudiente',
      `${student.guardianName || 'No registrado'}${student.guardianRelation ? ` (${student.guardianRelation})` : ''}`,
    ],
    [
      'Documento / Código',
      student.documentId || 'No registrado',
      'Teléfono / WhatsApp',
      student.guardianPhone || 'No registrado',
    ],
    [
      'Cumpleaños / Edad',
      `${summary.birthday.formattedDate}${summary.birthday.age !== null ? ` (${summary.birthday.age} años)` : ''}`,
      'Correo Acudiente',
      student.guardianEmail || 'No registrado',
    ],
    [
      'Correo Estudiante',
      student.email || 'No registrado',
      'Nota aprobatoria',
      `${course.passingGrade.toFixed(1)} / 5.00`,
    ],
    [
      'Teléfono Estudiante',
      student.phone || 'No registrado',
      '% Evaluado actual',
      summary.grades.evaluatedWeight > 0
        ? `${summary.grades.evaluatedWeight}%`
        : `${summary.grades.gradeCount} notas`,
    ],
  ];

  profilePairs.forEach((pair, idx) => {
    const row = wsSummary.getRow(r);
    row.height = 22;
    row.values = pair;
    for (let c = 1; c <= 4; c++) {
      const cell = row.getCell(c);
      const isLabel = c === 1 || c === 3;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: isLabel,
        color: { argb: isLabel ? COLORS.navy : COLORS.slateText },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isLabel ? COLORS.surface : idx % 2 === 1 ? COLORS.zebra : COLORS.white },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      cell.border = THIN_BORDER;
    }
    r += 1;
  });

  r += 1;

  // Section: Resumen por Períodos
  wsSummary.mergeCells(r, 1, r, 4);
  const sec2 = wsSummary.getRow(r);
  sec2.height = 22;
  sec2.getCell(1).value = 'PROMEDIO POR PERÍODO ACADÉMICO';
  sec2.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.white } };
  sec2.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.navy } };
  sec2.getCell(1).alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  r += 1;

  const pHead = wsSummary.getRow(r);
  pHead.values = ['Período 1', 'Período 2', 'Período 3', 'Período 4'];
  styleTableHeaderRow(pHead, 4, COLORS.navyMid);
  r += 1;

  const pVals = wsSummary.getRow(r);
  pVals.height = 26;
  const periods = [
    summary.grades.periodAverages.P1,
    summary.grades.periodAverages.P2,
    summary.grades.periodAverages.P3,
    summary.grades.periodAverages.P4,
  ];
  periods.forEach((val, idx) => {
    const cell = pVals.getCell(idx + 1);
    cell.value = val !== null ? val : '—';
    if (val !== null) cell.numFmt = '0.00';
    const failing = val !== null && val < course.passingGrade;
    cell.font = {
      name: 'Calibri',
      size: 12,
      bold: true,
      color: { argb: failing ? COLORS.redText : val !== null ? COLORS.navy : COLORS.mutedText },
    };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: failing ? COLORS.redBg : COLORS.white },
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = THIN_BORDER;
  });
  r += 2;

  if (student.notes) {
    wsSummary.mergeCells(r, 1, r, 4);
    const noteRow = wsSummary.getRow(r);
    const noteText = `Observación general: ${student.notes}`;
    noteRow.height = estimateRowHeight([{ text: noteText, width: 108 }], 32);
    noteRow.getCell(1).value = noteText;
    noteRow.getCell(1).font = { name: 'Calibri', size: 10, color: { argb: COLORS.amberText } };
    noteRow.getCell(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: COLORS.goldSoft },
    };
    noteRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'justify', wrapText: true };
    noteRow.getCell(1).border = THIN_BORDER;
    r += 2;
  }

  // Signature block
  wsSummary.mergeCells(r, 1, r, 2);
  wsSummary.mergeCells(r, 3, r, 4);
  const sigRow = wsSummary.getRow(r);
  sigRow.height = 24;
  sigRow.getCell(1).value = `Firma Docente: ${teacherName || '_______________________'}`;
  sigRow.getCell(3).value = `Firma Acudiente: ${student.guardianName || '_______________________'}`;
  [1, 3].forEach((col) => {
    sigRow.getCell(col).font = { name: 'Calibri', size: 10, italic: true, color: { argb: COLORS.mutedText } };
    sigRow.getCell(col).alignment = { vertical: 'bottom', horizontal: 'left' };
  });

  configurePrintSheet(wsSummary, 'portrait');

  // ---------- SHEET 2: NOTAS ----------
  const wsGrades = wb.addWorksheet('Calificaciones', {
    properties: { tabColor: { argb: COLORS.blue } },
  });
  wsGrades.columns = [
    { width: 13 },
    { width: 10 },
    { width: 16 },
    { width: 34 },
    { width: 12 },
    { width: 12 },
    { width: 36 },
  ];
  const gStart = applyInstitutionalBanner(
    wsGrades,
    7,
    `REGISTRO DE CALIFICACIONES — ${student.fullName.toUpperCase()}`,
    subtitle
  );
  const gHeader = wsGrades.getRow(gStart);
  gHeader.values = ['Fecha', 'Período', 'Tipo', 'Actividad / Evaluación', 'Peso (%)', 'Nota (0-5)', 'Observación'];
  styleTableHeaderRow(gHeader, 7, COLORS.navy);

  filteredGrades.forEach((g, idx) => {
    const row = wsGrades.getRow(gStart + 1 + idx);
    row.values = [
      g.date || '—',
      g.period,
      GRADE_CATEGORY_LABELS[g.category],
      g.title,
      g.weight > 0 ? g.weight / 100 : 'Libre',
      g.score,
      g.comment || '—',
    ];
    styleDataRow(row, 7, idx, [4], [7]);
    row.height = estimateRowHeight(
      [
        { text: g.title, width: 34 },
        { text: g.comment || '', width: 36 },
      ],
      22
    );
    if (g.weight > 0) row.getCell(5).numFmt = '0%';
    row.getCell(6).numFmt = '0.00';
    const failing = g.score < course.passingGrade;
    row.getCell(6).font = {
      name: 'Calibri',
      size: 10,
      bold: true,
      color: { argb: failing ? COLORS.redText : COLORS.emeraldText },
    };
    row.getCell(6).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: failing ? COLORS.redBg : COLORS.emeraldBg },
    };
  });

  if (filteredGrades.length === 0) {
    wsGrades.mergeCells(gStart + 1, 1, gStart + 1, 7);
    const emptyRow = wsGrades.getRow(gStart + 1);
    emptyRow.height = 24;
    emptyRow.getCell(1).value = 'Aún no hay calificaciones registradas en este período.';
    emptyRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    emptyRow.getCell(1).font = { name: 'Calibri', size: 10, italic: true, color: { argb: COLORS.mutedText } };
    emptyRow.getCell(1).border = THIN_BORDER;
  } else {
    wsGrades.autoFilter = {
      from: { row: gStart, column: 1 },
      to: { row: gStart + filteredGrades.length, column: 7 },
    };
  }
  configurePrintSheet(wsGrades, 'landscape', gStart, `${gStart}:${gStart}`);

  // ---------- SHEET 3: ASISTENCIA ----------
  const wsAtt = wb.addWorksheet('Asistencia', {
    properties: { tabColor: { argb: COLORS.cyan } },
  });
  wsAtt.columns = [{ width: 15 }, { width: 28 }, { width: 48 }];
  const aStart = applyInstitutionalBanner(
    wsAtt,
    3,
    `HISTORIAL DE ASISTENCIA — ${student.fullName.toUpperCase()}`,
    subtitle
  );
  const aHeader = wsAtt.getRow(aStart);
  aHeader.values = ['Fecha', 'Estado', 'Observación'];
  styleTableHeaderRow(aHeader, 3, COLORS.navy);

  (student.attendance || []).forEach((a, idx) => {
    const row = wsAtt.getRow(aStart + 1 + idx);
    row.values = [a.date, ATTENDANCE_STATUS_LABELS[a.status], a.note || '—'];
    styleDataRow(row, 3, idx, [], [3]);
    row.height = estimateRowHeight([{ text: a.note || '', width: 48 }], 22);
    const pal = attendancePalette(a.status);
    row.getCell(2).font = { name: 'Calibri', size: 10, bold: true, color: { argb: pal.fg } };
    row.getCell(2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pal.bg } };
  });
  configurePrintSheet(wsAtt, 'portrait', aStart, `${aStart}:${aStart}`);

  // ---------- SHEET 4: OBSERVADOR ----------
  const wsObs = wb.addWorksheet('Observador', {
    properties: { tabColor: { argb: COLORS.gold } },
  });
  wsObs.columns = [{ width: 15 }, { width: 26 }, { width: 58 }];
  const oStart = applyInstitutionalBanner(
    wsObs,
    3,
    `OBSERVADOR PEDAGÓGICO — ${student.fullName.toUpperCase()}`,
    subtitle
  );
  const oHeader = wsObs.getRow(oStart);
  oHeader.values = ['Fecha', 'Categoría', 'Descripción / Seguimiento'];
  styleTableHeaderRow(oHeader, 3, COLORS.navy);

  (student.observations || []).forEach((o, idx) => {
    const row = wsObs.getRow(oStart + 1 + idx);
    row.values = [o.date, OBSERVATION_TYPE_LABELS[o.type], o.text];
    styleDataRow(row, 3, idx, [], [3]);
    row.height = estimateRowHeight([{ text: o.text, width: 58 }], 28);
  });
  configurePrintSheet(wsObs, 'portrait', oStart, `${oStart}:${oStart}`);

  const rawBuffer = await wb.xlsx.writeBuffer();
  triggerExcelDownload(
    rawBuffer as ArrayBuffer,
    `informe-${slugifyFile(student.fullName)}-${slugifyFile(course.name)}.xlsx`
  );
}

// ============================================================
// 2. CONSOLIDATED COURSE PLANILLA STYLED EXCEL (.xlsx)
// ============================================================

export async function exportCourseReportToExcel(params: {
  course: StudentCourse;
  students: StudentRecord[];
  teacherName?: string;
  institution?: string;
  periodFilter: PeriodFilter;
}): Promise<void> {
  const { course, students, teacherName = '', institution = '', periodFilter } = params;
  const stats = computeCourseStats(course, students, periodFilter);

  const wb = new ExcelJS.Workbook();
  wb.creator = BRAND_NAME;
  wb.created = new Date();

  const subtitle = `${institution || 'Institución Educativa'} · ${course.name} — ${course.subject} (${course.level} · ${course.academicYear}) · ${periodLabel(periodFilter)}${teacherName ? ` · Docente: ${teacherName}` : ''}`;

  // ---------- SHEET 1: RESUMEN DEL CURSO ----------
  const wsSummary = wb.addWorksheet('Resumen del Curso', {
    properties: { tabColor: { argb: COLORS.navy } },
  });
  wsSummary.columns = [
    { width: 6 },  // #
    { width: 28 }, // Estudiante
    { width: 16 }, // Documento
    { width: 9 },  // P1
    { width: 9 },  // P2
    { width: 9 },  // P3
    { width: 9 },  // P4
    { width: 13 }, // Promedio
    { width: 12 }, // % Eval
    { width: 20 }, // Estado Académico
    { width: 14 }, // Asistencia %
    { width: 9 },  // Fallas
    { width: 26 }, // Acudiente
    { width: 16 }, // Tel Acudiente
  ];

  let r = applyInstitutionalBanner(
    wsSummary,
    14,
    `${BRAND_NAME} · PLANILLA CONSOLIDADA — ${course.name.toUpperCase()} (${course.subject.toUpperCase()})`,
    subtitle
  );

  // Executive Course KPI Strip across 14 columns (7 blocks of 2 columns)
  const kpiBlocks: { label: string; value: string | number; fmt?: string; bg?: string; fg?: string }[] = [
    { label: 'ESTUDIANTES ACTIVOS', value: stats.activeStudents },
    { label: 'PROMEDIO CURSO', value: stats.courseAverage ?? '—', fmt: stats.courseAverage !== null ? '0.00' : undefined, bg: COLORS.blueBg, fg: COLORS.blueText },
    { label: '% APROBACIÓN', value: stats.passingRatePct !== null ? stats.passingRatePct / 100 : '—', fmt: stats.passingRatePct !== null ? '0.0%' : undefined, bg: COLORS.emeraldBg, fg: COLORS.emeraldText },
    { label: 'APROBANDO', value: stats.passingCount, bg: COLORS.emeraldBg, fg: COLORS.emeraldText },
    { label: 'EN RIESGO', value: stats.atRiskCount, bg: COLORS.amberBg, fg: COLORS.amberText },
    { label: 'VA PERDIENDO', value: stats.failingCount, bg: stats.failingCount > 0 ? COLORS.redBg : COLORS.emeraldBg, fg: stats.failingCount > 0 ? COLORS.redText : COLORS.emeraldText },
    { label: 'ASISTENCIA PROM.', value: stats.averageAttendancePct !== null ? stats.averageAttendancePct / 100 : '—', fmt: stats.averageAttendancePct !== null ? '0.0%' : undefined, bg: COLORS.surface, fg: COLORS.navy },
  ];

  const kLabelRow = wsSummary.getRow(r);
  kLabelRow.height = 19;
  const kValRow = wsSummary.getRow(r + 1);
  kValRow.height = 26;

  kpiBlocks.forEach((b, i) => {
    const cStart = i * 2 + 1;
    const cEnd = cStart + 1;
    wsSummary.mergeCells(r, cStart, r, cEnd);
    wsSummary.mergeCells(r + 1, cStart, r + 1, cEnd);

    const lc = wsSummary.getCell(r, cStart);
    lc.value = b.label;
    lc.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: COLORS.mutedText } };
    lc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.surface } };
    lc.alignment = { vertical: 'middle', horizontal: 'center' };
    lc.border = THIN_BORDER;

    const vc = wsSummary.getCell(r + 1, cStart);
    vc.value = b.value;
    if (b.fmt) vc.numFmt = b.fmt;
    vc.font = { name: 'Calibri', size: 12, bold: true, color: { argb: b.fg || COLORS.navy } };
    vc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: b.bg || COLORS.white } };
    vc.alignment = { vertical: 'middle', horizontal: 'center' };
    vc.border = THIN_BORDER;
  });

  r += 3;
  const tableHeaderRowIdx = r;
  const headerRow = wsSummary.getRow(tableHeaderRowIdx);
  headerRow.values = [
    '#',
    'Estudiante',
    'Documento',
    'P1',
    'P2',
    'P3',
    'P4',
    'Promedio',
    '% Evaluado',
    'Estado Académico',
    'Asistencia %',
    'Fallas',
    'Acudiente',
    'Tel. Acudiente',
  ];
  styleTableHeaderRow(headerRow, 14, COLORS.navy);

  stats.summaries.forEach((item, idx) => {
    const row = wsSummary.getRow(tableHeaderRowIdx + 1 + idx);
    row.values = [
      idx + 1,
      item.student.fullName,
      item.student.documentId || '—',
      item.grades.periodAverages.P1 ?? '—',
      item.grades.periodAverages.P2 ?? '—',
      item.grades.periodAverages.P3 ?? '—',
      item.grades.periodAverages.P4 ?? '—',
      item.grades.average ?? '—',
      item.grades.evaluatedWeight > 0 ? item.grades.evaluatedWeight / 100 : '—',
      STANDING_META[item.grades.standing].label,
      item.attendance.attendancePct !== null ? item.attendance.attendancePct / 100 : '—',
      item.attendance.absent,
      item.student.guardianName || '—',
      item.student.guardianPhone || '—',
    ];
    styleDataRow(row, 14, idx, [2, 13]);
    row.getCell(2).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.navy } };

    // Format grade numbers
    [4, 5, 6, 7, 8].forEach((colIdx) => {
      const cell = row.getCell(colIdx);
      if (typeof cell.value === 'number') {
        cell.numFmt = '0.00';
        if (cell.value < course.passingGrade) {
          cell.font = { name: 'Calibri', size: 10, bold: colIdx === 8, color: { argb: COLORS.redText } };
        }
      }
    });
    if (typeof row.getCell(9).value === 'number') row.getCell(9).numFmt = '0%';
    if (typeof row.getCell(11).value === 'number') row.getCell(11).numFmt = '0.0%';

    // Traffic light on Promedio & Estado Académico
    const pal = standingPalette(item.grades.standing);
    [8, 10].forEach((colIdx) => {
      row.getCell(colIdx).font = { name: 'Calibri', size: 10, bold: true, color: { argb: pal.fg } };
      row.getCell(colIdx).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pal.bg } };
    });

    if (item.attendance.absent >= 3) {
      row.getCell(12).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.redText } };
      row.getCell(12).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.redBg } };
    }
  });

  if (stats.summaries.length > 0) {
    wsSummary.autoFilter = {
      from: { row: tableHeaderRowIdx, column: 1 },
      to: { row: tableHeaderRowIdx + stats.summaries.length, column: 14 },
    };
  }
  configurePrintSheet(wsSummary, 'landscape', tableHeaderRowIdx, `${tableHeaderRowIdx}:${tableHeaderRowIdx}`);

  // ---------- SHEET 2: DETALLE DE NOTAS ----------
  const wsGrades = wb.addWorksheet('Detalle de Notas', {
    properties: { tabColor: { argb: COLORS.blue } },
  });
  wsGrades.columns = [
    { width: 28 },
    { width: 10 },
    { width: 13 },
    { width: 16 },
    { width: 32 },
    { width: 12 },
    { width: 12 },
    { width: 34 },
  ];
  const gStart = applyInstitutionalBanner(
    wsGrades,
    8,
    `DETALLE COMPLETO DE CALIFICACIONES — ${course.name.toUpperCase()}`,
    subtitle
  );
  const gHead = wsGrades.getRow(gStart);
  gHead.values = ['Estudiante', 'Período', 'Fecha', 'Tipo', 'Actividad / Evaluación', 'Peso %', 'Nota', 'Comentario'];
  styleTableHeaderRow(gHead, 8, COLORS.navy);

  let gRowIdx = 0;
  for (const s of students) {
    const list =
      periodFilter === 'ALL'
        ? s.grades || []
        : (s.grades || []).filter((g) => g.period === periodFilter);
    for (const g of list) {
      const row = wsGrades.getRow(gStart + 1 + gRowIdx);
      row.values = [
        s.fullName,
        g.period,
        g.date || '—',
        GRADE_CATEGORY_LABELS[g.category],
        g.title,
        g.weight > 0 ? g.weight / 100 : 'Libre',
        g.score,
        g.comment || '—',
      ];
      styleDataRow(row, 8, gRowIdx, [1, 5], [8]);
      row.height = estimateRowHeight(
        [
          { text: g.title, width: 32 },
          { text: g.comment || '', width: 34 },
        ],
        22
      );
      if (g.weight > 0) row.getCell(6).numFmt = '0%';
      row.getCell(7).numFmt = '0.00';
      const failing = g.score < course.passingGrade;
      row.getCell(7).font = {
        name: 'Calibri',
        size: 10,
        bold: true,
        color: { argb: failing ? COLORS.redText : COLORS.emeraldText },
      };
      row.getCell(7).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: failing ? COLORS.redBg : COLORS.emeraldBg },
      };
      gRowIdx += 1;
    }
  }
  if (gRowIdx > 0) {
    wsGrades.autoFilter = {
      from: { row: gStart, column: 1 },
      to: { row: gStart + gRowIdx, column: 8 },
    };
  }
  configurePrintSheet(wsGrades, 'landscape', gStart, `${gStart}:${gStart}`);

  // ---------- SHEET 3: ASISTENCIA ----------
  const wsAtt = wb.addWorksheet('Asistencia', {
    properties: { tabColor: { argb: COLORS.cyan } },
  });
  wsAtt.columns = [{ width: 28 }, { width: 14 }, { width: 26 }, { width: 42 }];
  const aStart = applyInstitutionalBanner(
    wsAtt,
    4,
    `CONTROL DE ASISTENCIA — ${course.name.toUpperCase()}`,
    subtitle
  );
  const aHead = wsAtt.getRow(aStart);
  aHead.values = ['Estudiante', 'Fecha', 'Estado', 'Observación'];
  styleTableHeaderRow(aHead, 4, COLORS.navy);

  let aRowIdx = 0;
  for (const s of students) {
    for (const a of s.attendance || []) {
      const row = wsAtt.getRow(aStart + 1 + aRowIdx);
      row.values = [s.fullName, a.date, ATTENDANCE_STATUS_LABELS[a.status], a.note || '—'];
      styleDataRow(row, 4, aRowIdx, [1], [4]);
      row.height = estimateRowHeight([{ text: a.note || '', width: 42 }], 22);
      const pal = attendancePalette(a.status);
      row.getCell(3).font = { name: 'Calibri', size: 10, bold: true, color: { argb: pal.fg } };
      row.getCell(3).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: pal.bg } };
      aRowIdx += 1;
    }
  }
  if (aRowIdx > 0) {
    wsAtt.autoFilter = {
      from: { row: aStart, column: 1 },
      to: { row: aStart + aRowIdx, column: 4 },
    };
  }
  configurePrintSheet(wsAtt, 'landscape', aStart, `${aStart}:${aStart}`);

  // ---------- SHEET 4: ACUDIENTES Y CUMPLEAÑOS ----------
  const wsDir = wb.addWorksheet('Acudientes y Cumpleaños', {
    properties: { tabColor: { argb: COLORS.gold } },
  });
  wsDir.columns = [
    { width: 26 }, // Estudiante
    { width: 16 }, // Documento
    { width: 15 }, // Fecha Nac
    { width: 8 },  // Edad
    { width: 18 }, // Cumpleaños
    { width: 26 }, // Correo Est
    { width: 16 }, // Tel Est
    { width: 26 }, // Acudiente
    { width: 14 }, // Parentesco
    { width: 16 }, // Tel Acud
    { width: 26 }, // Correo Acud
    { width: 32 }, // Observación
  ];
  const dStart = applyInstitutionalBanner(
    wsDir,
    12,
    `DIRECTORIO DE ACUDIENTES Y CUMPLEAÑOS — ${course.name.toUpperCase()}`,
    subtitle
  );
  const dHead = wsDir.getRow(dStart);
  dHead.values = [
    'Estudiante',
    'Documento',
    'Fecha Nac.',
    'Edad',
    'Cumpleaños',
    'Correo Estudiante',
    'Tel. Estudiante',
    'Acudiente',
    'Parentesco',
    'Tel. Acudiente',
    'Correo Acudiente',
    'Observación General',
  ];
  styleTableHeaderRow(dHead, 12, COLORS.navy);

  stats.summaries.forEach((item, idx) => {
    const row = wsDir.getRow(dStart + 1 + idx);
    row.values = [
      item.student.fullName,
      item.student.documentId || '—',
      item.student.birthDate || '—',
      item.birthday.age ?? '—',
      item.birthday.hasBirthDate ? item.birthday.monthDayLabel : '—',
      item.student.email || '—',
      item.student.phone || '—',
      item.student.guardianName || '—',
      item.student.guardianRelation || '—',
      item.student.guardianPhone || '—',
      item.student.guardianEmail || '—',
      item.student.notes || '—',
    ];
    styleDataRow(row, 12, idx, [1, 6, 8, 11], [12]);
    row.height = estimateRowHeight([{ text: item.student.notes || '', width: 32 }], 22);
    row.getCell(1).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.navy } };
    if (item.birthday.isWithin15Days) {
      row.getCell(5).font = { name: 'Calibri', size: 10, bold: true, color: { argb: COLORS.amberText } };
      row.getCell(5).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COLORS.amberBg } };
    }
  });

  if (stats.summaries.length > 0) {
    wsDir.autoFilter = {
      from: { row: dStart, column: 1 },
      to: { row: dStart + stats.summaries.length, column: 12 },
    };
  }
  configurePrintSheet(wsDir, 'landscape', dStart, `${dStart}:${dStart}`);

  const rawBuffer = await wb.xlsx.writeBuffer();
  triggerExcelDownload(
    rawBuffer as ArrayBuffer,
    `planilla-${slugifyFile(course.name)}-${slugifyFile(course.subject)}.xlsx`
  );
}
