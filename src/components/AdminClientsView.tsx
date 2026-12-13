import React, { useMemo, useState } from 'react';
import ExcelJS from 'exceljs';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  MessageSquare,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  Search,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  BRAND_NAME,
  buildWhatsAppLink,
  formatCop,
  getCurrentCycleKey,
  PAYMENT_METHODS,
} from '../constants/education';
import { adminDeleteClient, adminUpsertClient } from '../services/firestoreService';
import type {
  AdminClientRecord,
  PaymentMethod,
  ServerTimeInfo,
  SystemConfig,
  UserProfile,
} from '../types';

interface AdminClientsViewProps {
  adminUid: string;
  users: UserProfile[];
  clients: AdminClientRecord[];
  systemConfig: SystemConfig;
  serverTime?: ServerTimeInfo | null;
  onRefreshData: () => Promise<void>;
}

interface UnifiedClientItem {
  key: string;
  clientRecord: AdminClientRecord | null;
  userProfile: UserProfile | null;
  linkedUid: string;
  fullName: string;
  email: string;
  phone: string;
  institution: string;
  active: boolean;
  isTrialOnly: boolean;
  monthlyFeeCop: number;
  paymentMethod: PaymentMethod;
  paidMonths: string[];
  notes: string;
}

const MONTH_DEFS = [
  { num: '01', short: 'Ene', full: 'Enero' },
  { num: '02', short: 'Feb', full: 'Febrero' },
  { num: '03', short: 'Mar', full: 'Marzo' },
  { num: '04', short: 'Abr', full: 'Abril' },
  { num: '05', short: 'May', full: 'Mayo' },
  { num: '06', short: 'Jun', full: 'Junio' },
  { num: '07', short: 'Jul', full: 'Julio' },
  { num: '08', short: 'Ago', full: 'Agosto' },
  { num: '09', short: 'Sep', full: 'Septiembre' },
  { num: '10', short: 'Oct', full: 'Octubre' },
  { num: '11', short: 'Nov', full: 'Noviembre' },
  { num: '12', short: 'Dic', full: 'Diciembre' },
] as const;

function buildDirectPhoneWhatsApp(phone: string | undefined, message: string): string {
  const digits = (phone || '').replace(/[^0-9]/g, '');
  if (digits.length === 10 && digits.startsWith('3')) {
    return `https://wa.me/57${digits}?text=${encodeURIComponent(message)}`;
  }
  if (digits.length >= 11) {
    return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
  }
  return buildWhatsAppLink(message);
}

function getMonthNameEs(cycleKey: string): string {
  const parts = cycleKey.split('-');
  const m = MONTH_DEFS.find((d) => d.num === parts[1]);
  return m ? `${m.full} ${parts[0]}` : cycleKey;
}

export const AdminClientsView: React.FC<AdminClientsViewProps> = ({
  adminUid,
  users,
  clients,
  systemConfig,
  serverTime,
  onRefreshData,
}) => {
  const currentCycleKey = serverTime?.currentCycleKey || getCurrentCycleKey();
  const currentYear = Number(currentCycleKey.slice(0, 4)) || new Date().getFullYear();

  const [selectedYear, setSelectedYear] = useState<number>(currentYear);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'unpaid_month'>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add / Edit Modal Form
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<UnifiedClientItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formInstitution, setFormInstitution] = useState('');
  const [formFee, setFormFee] = useState(systemConfig.lifetimePriceCop || 20000);
  const [formMethod, setFormMethod] = useState<PaymentMethod>('Nequi');
  const [formActive, setFormActive] = useState(true);
  const [formPaidCurrent, setFormPaidCurrent] = useState(true);
  const [formNotes, setFormNotes] = useState('');
  const [savingForm, setSavingForm] = useState(false);

  // Merge Firestore /adminClients with registered non-admin /users seamlessly
  const unifiedClients = useMemo<UnifiedClientItem[]>(() => {
    const teacherUsers = users.filter((u) => u.role !== 'admin');
    const byUid = new Map<string, UserProfile>();
    const byEmail = new Map<string, UserProfile>();
    teacherUsers.forEach((u) => {
      byUid.set(u.uid, u);
      if (u.email) byEmail.set(u.email.trim().toLowerCase(), u);
    });

    const matchedUserUids = new Set<string>();
    const list: UnifiedClientItem[] = [];

    clients.forEach((c) => {
      const matchedUser =
        (c.linkedUid ? byUid.get(c.linkedUid) : undefined) ||
        (c.email ? byEmail.get(c.email.trim().toLowerCase()) : undefined) ||
        null;
      if (matchedUser) {
        matchedUserUids.add(matchedUser.uid);
      }
      // Effective active state honors live user account status when linked
      const effectiveActive = matchedUser
        ? matchedUser.licenseStatus === 'lifetime'
        : c.active;

      list.push({
        key: `cli_${c.id}`,
        clientRecord: c,
        userProfile: matchedUser,
        linkedUid: matchedUser?.uid || c.linkedUid || '',
        fullName: c.fullName || matchedUser?.displayName || 'Docente',
        email: c.email || matchedUser?.email || '',
        phone: c.phone || '',
        institution: c.institution || matchedUser?.institution || '',
        active: effectiveActive,
        isTrialOnly: Boolean(matchedUser && matchedUser.licenseStatus === 'trial'),
        monthlyFeeCop: c.monthlyFeeCop ?? systemConfig.lifetimePriceCop,
        paymentMethod: c.paymentMethod || 'Nequi',
        paidMonths: c.paidMonths || [],
        notes: c.notes || '',
      });
    });

    teacherUsers.forEach((u) => {
      if (matchedUserUids.has(u.uid)) return;
      list.push({
        key: `usr_${u.uid}`,
        clientRecord: null,
        userProfile: u,
        linkedUid: u.uid,
        fullName: u.displayName || u.email.split('@')[0] || 'Docente',
        email: u.email,
        phone: '',
        institution: u.institution || '',
        active: u.licenseStatus === 'lifetime',
        isTrialOnly: u.licenseStatus === 'trial',
        monthlyFeeCop: systemConfig.lifetimePriceCop || 20000,
        paymentMethod: 'Nequi',
        paidMonths: [],
        notes: '',
      });
    });

    return list.sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
  }, [users, clients, systemConfig.lifetimePriceCop]);

  const kpis = useMemo(() => {
    const total = unifiedClients.length;
    const activeCount = unifiedClients.filter((c) => c.active).length;
    const pausedCount = unifiedClients.filter((c) => !c.active).length;
    const paidThisMonthItems = unifiedClients.filter((c) =>
      c.paidMonths.includes(currentCycleKey)
    );
    const unpaidThisMonthCount = total - paidThisMonthItems.length;
    const monthRevenueCop = paidThisMonthItems.reduce((acc, c) => acc + (c.monthlyFeeCop || 0), 0);
    return {
      total,
      activeCount,
      pausedCount,
      paidThisMonthCount: paidThisMonthItems.length,
      unpaidThisMonthCount,
      monthRevenueCop,
    };
  }, [unifiedClients, currentCycleKey]);

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedClients.filter((c) => {
      if (statusFilter === 'active' && !c.active) return false;
      if (statusFilter === 'paused' && c.active) return false;
      if (statusFilter === 'unpaid_month' && c.paidMonths.includes(currentCycleKey)) return false;
      if (!q) return true;
      return (
        c.fullName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.institution.toLowerCase().includes(q) ||
        c.notes.toLowerCase().includes(q)
      );
    });
  }, [unifiedClients, searchQuery, statusFilter, currentCycleKey]);

  const openNewForm = () => {
    setEditingItem(null);
    setFormName('');
    setFormEmail('');
    setFormPhone('');
    setFormInstitution('');
    setFormFee(systemConfig.lifetimePriceCop || 20000);
    setFormMethod('Nequi');
    setFormActive(true);
    setFormPaidCurrent(true);
    setFormNotes('');
    setFormOpen(true);
  };

  const openEditForm = (item: UnifiedClientItem) => {
    setEditingItem(item);
    setFormName(item.fullName);
    setFormEmail(item.email);
    setFormPhone(item.phone);
    setFormInstitution(item.institution);
    setFormFee(item.monthlyFeeCop);
    setFormMethod(item.paymentMethod);
    setFormActive(item.active);
    setFormPaidCurrent(item.paidMonths.includes(currentCycleKey));
    setFormNotes(item.notes);
    setFormOpen(true);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    setSavingForm(true);
    setError(null);
    setNotice(null);
    try {
      const normalizedEmail = formEmail.trim().toLowerCase();
      const autoMatchedUser =
        editingItem?.userProfile ||
        users.find((u) => u.role !== 'admin' && u.email.trim().toLowerCase() === normalizedEmail) ||
        null;

      const baseMonths = editingItem ? [...editingItem.paidMonths] : [];
      const nextPaidMonths = formPaidCurrent
        ? Array.from(new Set([...baseMonths, currentCycleKey]))
        : baseMonths.filter((m) => m !== currentCycleKey);

      await adminUpsertClient(adminUid, {
        id: editingItem?.clientRecord?.id,
        linkedUid: autoMatchedUser?.uid || editingItem?.linkedUid || '',
        fullName: formName.trim(),
        email: normalizedEmail,
        phone: formPhone.trim(),
        institution: formInstitution.trim(),
        active: formActive,
        monthlyFeeCop: formFee,
        paymentMethod: formMethod,
        paidMonths: nextPaidMonths,
        notes: formNotes.trim(),
        syncUserAccount: Boolean(autoMatchedUser?.uid || editingItem?.linkedUid),
        existingUserMonthlyLimit: autoMatchedUser?.aiMonthlyLimit,
        defaultMonthlyLimit: systemConfig.lifetimeMonthlyLimit,
        serverCycleKey: currentCycleKey,
      });

      setFormOpen(false);
      setEditingItem(null);
      await onRefreshData();
      setNotice(
        editingItem
          ? `Datos del cliente ${formName.trim()} actualizados.`
          : `Cliente ${formName.trim()} agregado a tu base de datos.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el cliente.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleToggleActive = async (item: UnifiedClientItem) => {
    const nextActive = !item.active;
    setBusyKey(item.key);
    setError(null);
    setNotice(null);
    try {
      await adminUpsertClient(adminUid, {
        id: item.clientRecord?.id,
        linkedUid: item.linkedUid,
        fullName: item.fullName,
        email: item.email,
        phone: item.phone,
        institution: item.institution,
        active: nextActive,
        monthlyFeeCop: item.monthlyFeeCop,
        paymentMethod: item.paymentMethod,
        paidMonths: item.paidMonths,
        notes: item.notes,
        syncUserAccount: Boolean(item.linkedUid),
        existingUserMonthlyLimit: item.userProfile?.aiMonthlyLimit,
        defaultMonthlyLimit: systemConfig.lifetimeMonthlyLimit,
        serverCycleKey: currentCycleKey,
      });
      await onRefreshData();
      setNotice(
        nextActive
          ? `${item.fullName} quedó ACTIVADO: ya tiene acceso completo a Clases, Talleres, Evaluaciones, Guías y Calificador IA.`
          : `${item.fullName} quedó DESACTIVADO: se pausaron los módulos de creación IA, pero conserva acceso a Mis Estudiantes y su Biblioteca.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar el estado del cliente.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTogglePaidMonth = async (item: UnifiedClientItem, monthKey: string) => {
    const alreadyPaid = item.paidMonths.includes(monthKey);
    const nextPaidMonths = alreadyPaid
      ? item.paidMonths.filter((m) => m !== monthKey)
      : [...item.paidMonths, monthKey];
    // If marking the current month as paid and client is paused, automatically reactivate!
    const shouldActivate = !alreadyPaid && monthKey === currentCycleKey ? true : item.active;

    setBusyKey(`${item.key}_${monthKey}`);
    setError(null);
    setNotice(null);
    try {
      await adminUpsertClient(adminUid, {
        id: item.clientRecord?.id,
        linkedUid: item.linkedUid,
        fullName: item.fullName,
        email: item.email,
        phone: item.phone,
        institution: item.institution,
        active: shouldActivate,
        monthlyFeeCop: item.monthlyFeeCop,
        paymentMethod: item.paymentMethod,
        paidMonths: nextPaidMonths,
        notes: item.notes,
        syncUserAccount: Boolean(item.linkedUid) && shouldActivate !== item.active,
        existingUserMonthlyLimit: item.userProfile?.aiMonthlyLimit,
        defaultMonthlyLimit: systemConfig.lifetimeMonthlyLimit,
        serverCycleKey: currentCycleKey,
      });
      await onRefreshData();
      setNotice(
        alreadyPaid
          ? `Se marcó ${getMonthNameEs(monthKey)} como pendiente para ${item.fullName}.`
          : `Pago de ${getMonthNameEs(monthKey)} registrado para ${item.fullName}${
              shouldActivate && !item.active ? ' y suscripción reactivada automáticamente.' : '.'
            }`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el pago del mes.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteClientRecord = async (item: UnifiedClientItem) => {
    if (!item.clientRecord) return;
    setBusyKey(item.key);
    setError(null);
    setNotice(null);
    try {
      await adminDeleteClient(item.clientRecord.id);
      await onRefreshData();
      setNotice(`Registro de ${item.fullName} eliminado de la base de clientes.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el registro.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleExportClientsExcel = async () => {
    setExportingExcel(true);
    try {
      const wb = new ExcelJS.Workbook();
      wb.creator = BRAND_NAME;
      wb.created = new Date();
      const ws = wb.addWorksheet(`Clientes ${selectedYear}`, {
        properties: { tabColor: { argb: 'FF0B1F3A' } },
      });

      const totalCols = 19;
      ws.columns = [
        { width: 5 },  // #
        { width: 26 }, // Cliente
        { width: 28 }, // Correo
        { width: 16 }, // WhatsApp
        { width: 22 }, // Institución
        { width: 14 }, // Estado
        { width: 13 }, // Tarifa COP
        ...MONTH_DEFS.map(() => ({ width: 7.5 })),
      ];

      // Title banner
      ws.mergeCells(1, 1, 1, totalCols);
      ws.getRow(1).height = 30;
      const t1 = ws.getCell(1, 1);
      t1.value = `${BRAND_NAME} · BASE DE DATOS DE CLIENTES Y CONTROL DE PAGOS (${selectedYear})`;
      t1.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
      t1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1F3A' } };
      t1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      ws.mergeCells(2, 1, 2, totalCols);
      ws.getRow(2).height = 20;
      const t2 = ws.getCell(2, 1);
      t2.value = `Corte: ${new Date().toLocaleDateString('es-CO')} · Total clientes: ${kpis.total} · Activos: ${kpis.activeCount} · Pausados: ${kpis.pausedCount} · Recaudo ${getMonthNameEs(currentCycleKey)}: ${formatCop(kpis.monthRevenueCop)}`;
      t2.font = { name: 'Calibri', size: 10, color: { argb: 'FFE2E8F0' } };
      t2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16325B' } };
      t2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

      ws.mergeCells(3, 1, 3, totalCols);
      ws.getRow(3).height = 5;
      ws.getCell(3, 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC89B3C' } };

      const headerRow = ws.getRow(5);
      headerRow.height = 24;
      headerRow.values = [
        '#',
        'Cliente / Docente',
        'Correo Google',
        'WhatsApp',
        'Institución',
        'Estado IA',
        'Mensualidad',
        ...MONTH_DEFS.map((m) => m.short),
      ];
      for (let c = 1; c <= totalCols; c++) {
        const cell = headerRow.getCell(c);
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B1F3A' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FF0B1F3A' } },
          bottom: { style: 'medium', color: { argb: 'FFC89B3C' } },
          left: { style: 'thin', color: { argb: 'FF334155' } },
          right: { style: 'thin', color: { argb: 'FF334155' } },
        };
      }

      filteredClients.forEach((item, idx) => {
        const row = ws.getRow(6 + idx);
        row.height = 22;
        row.values = [
          idx + 1,
          item.fullName,
          item.email || '—',
          item.phone || '—',
          item.institution || '—',
          item.active ? 'ACTIVO' : 'PAUSADO',
          item.monthlyFeeCop,
          ...MONTH_DEFS.map((m) =>
            item.paidMonths.includes(`${selectedYear}-${m.num}`) ? 'PAGÓ' : '—'
          ),
        ];
        const zebraBg = idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
        for (let c = 1; c <= totalCols; c++) {
          const cell = row.getCell(c);
          cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebraBg } };
          cell.alignment = {
            vertical: 'middle',
            horizontal: c === 2 || c === 3 || c === 5 ? 'left' : 'center',
            wrapText: true,
          };
          cell.border = {
            top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
            right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          };
        }
        row.getCell(2).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0B1F3A' } };
        row.getCell(7).numFmt = '$#,##0';

        // Status highlight
        const stCell = row.getCell(6);
        stCell.font = {
          name: 'Calibri',
          size: 9.5,
          bold: true,
          color: { argb: item.active ? 'FF047857' : 'FFB91C1C' },
        };
        stCell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: item.active ? 'FFD1FAE5' : 'FFFEE2E2' },
        };

        // Month cells
        MONTH_DEFS.forEach((m, mIdx) => {
          const mc = row.getCell(8 + mIdx);
          if (item.paidMonths.includes(`${selectedYear}-${m.num}`)) {
            mc.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF047857' } };
            mc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
          } else {
            mc.font = { name: 'Calibri', size: 9, color: { argb: 'FF94A3B8' } };
          }
        });
      });

      ws.views = [{ state: 'frozen', ySplit: 5, showGridLines: true }];
      ws.pageSetup = {
        paperSize: 9,
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        horizontalCentered: true,
        printTitlesRow: '1:5',
        margins: { left: 0.35, right: 0.35, top: 0.45, bottom: 0.45, header: 0.2, footer: 0.2 },
      };
      ws.headerFooter = {
        oddFooter: `&L${BRAND_NAME} · Base de Datos de Clientes ${selectedYear}&RPágina &P de &N`,
      };

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `AULALISTA_Clientes_Pagos_${selectedYear}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Executive Explanation Banner */}
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-5 sm:p-6 border-b-2 border-[#C89B3C] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#DFB75B] text-xs font-semibold mb-1">
            <Users className="w-4 h-4" />
            <span>Base de Datos de Clientes · Control Mensual Inteligente</span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-bold">
            Activa o desactiva cada docente según su pago mensual
          </h2>
          <p className="text-xs text-blue-100 mt-1 max-w-2xl leading-relaxed">
            Al oprimir <strong className="text-white">Desactivar</strong>, se pausan de inmediato los módulos de creación (Clases, Talleres, Evaluaciones, Presentaciones, Guías, Asistente y Calificador IA), pero el docente conserva siempre acceso a <strong className="text-[#DFB75B]">Mis Estudiantes y Notas</strong> y a su biblioteca guardada.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#C89B3C] text-[#061325] text-xs font-bold hover:bg-[#DFB75B] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Agregar cliente</span>
          </button>
          <button
            type="button"
            disabled={exportingExcel}
            onClick={() => void handleExportClientsExcel()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/20 text-white text-xs font-semibold hover:bg-white/15 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#06B6D4]" />
            <span>{exportingExcel ? 'Generando...' : 'Excel clientes'}</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-slate-500">Clientes en base</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-[#0B1F3A] mt-1">
            {kpis.total}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-slate-500">Activos (IA habilitada)</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1">
            {kpis.activeCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-slate-500">Pausados / sin pago</p>
          <p className="font-mono tabular-nums text-2xl font-bold text-red-700 mt-1">
            {kpis.pausedCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-slate-500">Recaudo {getMonthNameEs(currentCycleKey)}</p>
          <p className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#1D63FF] mt-1">
            {formatCop(kpis.monthRevenueCop)}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {kpis.paidThisMonthCount} pagos · {kpis.unpaidThisMonthCount} pendientes
          </p>
        </div>
      </section>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Search, Year & Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar cliente por nombre, correo, WhatsApp o colegio..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs sm:text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D63FF]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            aria-label="Año de control de pagos"
            className="px-3 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-xs font-semibold text-[#0B1F3A]"
          >
            {[currentYear - 1, currentYear, currentYear + 1].map((yr) => (
              <option key={yr} value={yr}>
                Año {yr}
              </option>
            ))}
          </select>

          {(
            [
              { id: 'all', label: `Todos (${kpis.total})` },
              { id: 'active', label: `Activos (${kpis.activeCount})` },
              { id: 'paused', label: `Pausados (${kpis.pausedCount})` },
              { id: 'unpaid_month', label: `Sin pago mes (${kpis.unpaidThisMonthCount})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === f.id
                  ? 'bg-[#0B1F3A] text-white'
                  : 'bg-[#F7F9FC] text-slate-600 hover:bg-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Client Cards List */}
      {filteredClients.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Users className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-[#0B1F3A]">
            No hay clientes que coincidan con este filtro
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Agrega tus clientes manualmente o espera a que los docentes inicien sesión con Google para administrarlos desde aquí.
          </p>
          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar primer cliente</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredClients.map((item) => {
            const isToggling = busyKey === item.key;
            const paidCurrentMonth = item.paidMonths.includes(currentCycleKey);
            const waReminder = buildDirectPhoneWhatsApp(
              item.phone,
              item.active
                ? `¡Hola ${item.fullName}! Te saludamos de AULALISTA. Te recordamos que tu mensualidad de ${getMonthNameEs(
                    currentCycleKey
                  )} (${formatCop(
                    item.monthlyFeeCop
                  )} COP) está pendiente para mantener activos tus generadores de clases, talleres y evaluaciones. ¡Quedamos atentos!`
                : `¡Hola ${item.fullName}! Te saludamos de AULALISTA. Tu suscripción mensual (${formatCop(
                    item.monthlyFeeCop
                  )} COP) se encuentra pausada temporalmente (tu registro de Estudiantes y Notas sigue 100% seguro y disponible). Apenas realices tu pago de ${getMonthNameEs(
                    currentCycleKey
                  )}, te reactivamos de inmediato.`
            );

            return (
              <div
                key={item.key}
                className={`bg-white border rounded-2xl p-5 transition-colors space-y-4 ${
                  item.active
                    ? 'border-slate-200'
                    : 'border-amber-300 bg-amber-50/20'
                }`}
              >
                {/* Top Row: Identity + Primary Activar/Desactivar Control */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-[#0B1F3A] truncate">
                        {item.fullName}
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold ${
                          item.active
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            item.active ? 'bg-emerald-600' : 'bg-red-600'
                          }`}
                        />
                        {item.active
                          ? 'ACTIVO · Acceso total'
                          : item.isTrialOnly
                          ? 'PRUEBA / SIN ACTIVAR'
                          : 'PAUSADO · Solo Estudiantes'}
                      </span>
                      {item.userProfile ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#0891B2] font-medium">
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Cuenta sincronizada</span>
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          Sin inicio de sesión aún
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span>{item.email || 'Sin correo'}</span>
                      {item.phone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-slate-700">
                            <Phone className="w-3 h-3 text-slate-400" />
                            {item.phone}
                          </span>
                        </>
                      )}
                      {item.institution && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.institution}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono font-semibold text-[#0B1F3A]">
                        {formatCop(item.monthlyFeeCop)}/mes ({item.paymentMethod})
                      </span>
                    </div>

                    {item.notes && (
                      <p className="text-xs text-slate-500 italic">{item.notes}</p>
                    )}
                  </div>

                  {/* Primary Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isToggling}
                      onClick={() => void handleToggleActive(item)}
                      className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
                        item.active
                          ? 'bg-red-50 border border-red-300 text-red-700 hover:bg-red-100'
                          : 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs'
                      }`}
                    >
                      {item.active ? (
                        <>
                          <PauseCircle className="w-4 h-4" />
                          <span>{isToggling ? 'Pausando...' : 'Desactivar'}</span>
                        </>
                      ) : (
                        <>
                          <PlayCircle className="w-4 h-4" />
                          <span>{isToggling ? 'Activando...' : 'Activar'}</span>
                        </>
                      )}
                    </button>

                    <a
                      href={waReminder}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#112C52] whitespace-nowrap"
                      title="Enviar recordatorio o confirmación por WhatsApp"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-[#06B6D4]" />
                      <span>{paidCurrentMonth ? 'WhatsApp' : 'Cobrar WA'}</span>
                    </a>

                    <button
                      type="button"
                      onClick={() => openEditForm(item)}
                      className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      title="Editar datos del cliente"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Editar</span>
                    </button>

                    {item.clientRecord && !item.userProfile && (
                      <button
                        type="button"
                        disabled={isToggling}
                        onClick={() => void handleDeleteClientRecord(item)}
                        className="p-2.5 rounded-xl border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200 cursor-pointer"
                        aria-label="Eliminar cliente"
                        title="Eliminar de la base de datos"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* 12-Month Payment Grid (Tap any month to toggle Paid/Unpaid) */}
                <div className="pt-3 border-t border-slate-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <p className="text-[11px] font-semibold text-slate-500">
                      Control de mensualidades {selectedYear} (toca un mes para marcar o quitar pago):
                    </p>
                    <span className="text-[11px] font-mono text-slate-500">
                      {item.paidMonths.filter((m) => m.startsWith(`${selectedYear}-`)).length} / 12 meses pagados
                    </span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
                    {MONTH_DEFS.map((m) => {
                      const monthKey = `${selectedYear}-${m.num}`;
                      const isPaid = item.paidMonths.includes(monthKey);
                      const isCurrent = monthKey === currentCycleKey;
                      const isMonthBusy = busyKey === `${item.key}_${monthKey}`;

                      return (
                        <button
                          key={monthKey}
                          type="button"
                          disabled={isMonthBusy}
                          onClick={() => void handleTogglePaidMonth(item, monthKey)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50 border ${
                            isPaid
                              ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                              : isCurrent
                              ? 'bg-amber-50 text-amber-900 border-amber-400 hover:bg-amber-100'
                              : 'bg-[#F7F9FC] text-slate-500 border-slate-200 hover:border-slate-400 hover:text-[#0B1F3A]'
                          } ${isCurrent ? 'ring-2 ring-[#0B1F3A]/20' : ''}`}
                          title={`${m.full} ${selectedYear}: ${isPaid ? 'Pagado (clic para desmarcar)' : 'Pendiente (clic para marcar pagado)'}`}
                        >
                          {isPaid && <Check className="w-3 h-3 shrink-0" />}
                          <span>{m.short}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Client Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 bg-[#061325]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
            <div className="bg-[#0B1F3A] text-white px-6 py-4 border-b-2 border-[#C89B3C] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold">
                  {editingItem ? 'Editar datos del cliente' : 'Registrar nuevo cliente'}
                </h3>
                <p className="text-xs text-blue-200 mt-0.5">
                  Si el correo coincide con su cuenta Google, el botón Activar/Desactivar se sincroniza al instante.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="p-1.5 rounded-lg text-blue-200 hover:bg-white/10 cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-6 space-y-4 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Nombre completo del docente *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Ej: Carlos Andrés Gómez"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Correo Google del docente
                  </label>
                  <input
                    type="email"
                    maxLength={200}
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="carlos@gmail.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    WhatsApp / Teléfono
                  </label>
                  <input
                    type="tel"
                    maxLength={40}
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="310 000 0000"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Institución / Colegio / Universidad
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={formInstitution}
                    onChange={(e) => setFormInstitution(e.target.value)}
                    placeholder="Ej: I.E. Simón Bolívar"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Mensualidad (COP)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50000000}
                    value={formFee}
                    onChange={(e) => setFormFee(Number(e.target.value) || 0)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Medio de pago habitual
                  </label>
                  <select
                    value={formMethod}
                    onChange={(e) => setFormMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#0B1F3A] mb-1">
                    Notas internas (solo visibles para ti)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Ej: Paga los días 5 de cada mes por Nequi."
                    className="w-full px-3.5 py-2 rounded-xl bg-[#F7F9FC] border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-[#0B1F3A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formActive}
                    onChange={(e) => setFormActive(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                  />
                  <span>Suscripción ACTIVA (habilitar Clases, Talleres, Evaluaciones y herramientas IA)</span>
                </label>

                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formPaidCurrent}
                    onChange={(e) => setFormPaidCurrent(e.target.checked)}
                    className="rounded border-slate-300 text-[#1D63FF] focus:ring-[#1D63FF]"
                  />
                  <span>Marcar {getMonthNameEs(currentCycleKey)} como pagado</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="px-5 py-2.5 rounded-xl bg-[#1D63FF] text-white text-xs font-semibold hover:bg-[#154ED6] disabled:opacity-50 cursor-pointer"
                >
                  {savingForm ? 'Guardando...' : 'Guardar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
