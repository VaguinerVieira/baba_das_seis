'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { 
  collection, 
  onSnapshot, 
  query, 
  orderBy, 
  doc, 
  setDoc, 
  serverTimestamp 
} from 'firebase/firestore';
import { db } from '@/firebase';
import { useAuth } from '@/hooks/use-auth';
import { normalizeGoogleDriveUrl } from '@/lib/utils';
import { 
  ArrowLeft, 
  Check, 
  Calendar, 
  Users,
  ChevronLeft,
  ChevronRight,
  FileText,
  Download,
  Printer,
  Copy,
  CheckCircle2,
  AlertCircle,
  Share2,
  Search,
  Trophy,
  Sparkles,
  UserCheck,
  UserX,
  FileCheck
} from 'lucide-react';
import { 
  format, 
  addWeeks, 
  previousSunday,
  subWeeks,
  parseISO
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface Athlete {
  id: string;
  name: string;
  nickname?: string;
  number?: number;
  photoUrl?: string;
  status?: string;
  uniformSize?: string;
  isBoardMember?: boolean;
  isExempt?: boolean;
  isNew?: boolean;
  whatsapp?: string;
}

export default function AttendancePage() {
  const { user, isAdmin, loading: authLoading } = useAuth();
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [attendance, setAttendance] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [baseDate, setBaseDate] = useState<Date>(() => previousSunday(new Date()));

  // 4 Sundays ending at baseDate for the interactive table
  const tableSundays = Array.from({ length: 4 }, (_, i) => addWeeks(baseDate, i - 3));

  // Report States
  const defaultSundayStr = useMemo(() => format(previousSunday(new Date()), 'yyyy-MM-dd'), []);
  const [selectedSunday, setSelectedSunday] = useState<string>(defaultSundayStr);
  const [isReportGenerated, setIsReportGenerated] = useState<boolean>(false);
  const [reportTab, setReportTab] = useState<'presentes' | 'ausentes' | 'todos'>('presentes');
  const [reportSearch, setReportSearch] = useState<string>('');
  const [copyFeedback, setCopyFeedback] = useState<boolean>(false);
  const reportSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const qAthletes = query(collection(db, 'athletes'), orderBy('nickname', 'asc'));
    const unsubAthletes = onSnapshot(qAthletes, (snapshot) => {
      const data = snapshot.docs.map(doc => {
        const rawData: any = { id: doc.id, ...doc.data() };
        if (rawData.photoUrl) {
          rawData.photoUrl = normalizeGoogleDriveUrl(rawData.photoUrl);
        }
        return rawData as Athlete;
      });
      setAthletes(data);
      setLoading(false);
    });

    const unsubAttendance = onSnapshot(collection(db, 'attendance'), (snapshot) => {
      const data: Record<string, string[]> = {};
      snapshot.docs.forEach(doc => {
        data[doc.id] = doc.data().presentAthletes || [];
      });
      setAttendance(data);
    });

    return () => {
      unsubAthletes();
      unsubAttendance();
    };
  }, []);

  const activeAthletes = useMemo(() => {
    return athletes.filter(a => a.status !== 'Afastado' && a.status !== 'Inativo');
  }, [athletes]);

  // Generate list of available Sundays for report selection
  const availableSundays = useMemo(() => {
    const datesMap = new Map<string, Date>();

    // 1. All dates present in attendance database
    Object.keys(attendance).forEach(dateStr => {
      try {
        const d = parseISO(dateStr);
        if (!isNaN(d.getTime())) {
          datesMap.set(dateStr, d);
        }
      } catch {
        // ignore invalid dates
      }
    });

    // 2. Add past 20 Sundays and next 2 Sundays
    const currSun = previousSunday(new Date());
    for (let i = -2; i <= 20; i++) {
      const d = subWeeks(currSun, i);
      const str = format(d, 'yyyy-MM-dd');
      if (!datesMap.has(str)) {
        datesMap.set(str, d);
      }
    }

    return Array.from(datesMap.entries())
      .map(([dateStr, dateObj]) => {
        const count = (attendance[dateStr] || []).length;
        let formattedLabel = dateStr;
        try {
          formattedLabel = format(dateObj, 'dd/MM/yyyy');
        } catch {
          formattedLabel = dateStr;
        }
        return {
          dateStr,
          dateObj,
          label: `${formattedLabel} - Domingo${count > 0 ? ` (${count} presentes)` : ''}`,
          presentCount: count
        };
      })
      .sort((a, b) => b.dateStr.localeCompare(a.dateStr));
  }, [attendance]);

  // Compute report data for currently selected Sunday
  const reportData = useMemo(() => {
    const presentIds = attendance[selectedSunday] || [];
    
    // Sort present athletes by number then nickname
    const presentAthletes = athletes
      .filter(a => presentIds.includes(a.id))
      .sort((a, b) => (a.number || 999) - (b.number || 999) || (a.nickname || a.name).localeCompare(b.nickname || b.name));

    // Sort absent athletes
    const absentAthletes = activeAthletes
      .filter(a => !presentIds.includes(a.id))
      .sort((a, b) => (a.number || 999) - (b.number || 999) || (a.nickname || a.name).localeCompare(b.nickname || b.name));

    let dateFormatted = selectedSunday;
    try {
      const d = parseISO(selectedSunday);
      const rawFormatted = format(d, "EEEE, dd 'de' MMMM 'de' yyyy", { locale: ptBR });
      dateFormatted = rawFormatted.charAt(0).toUpperCase() + rawFormatted.slice(1);
    } catch {
      dateFormatted = selectedSunday;
    }

    const presentCount = presentAthletes.length;
    const absentCount = absentAthletes.length;
    const totalActive = activeAthletes.length;
    const attendanceRate = totalActive > 0 ? Math.round((presentCount / totalActive) * 100) : 0;

    return {
      selectedSunday,
      dateFormatted,
      presentAthletes,
      absentAthletes,
      presentCount,
      absentCount,
      totalActive,
      attendanceRate
    };
  }, [attendance, selectedSunday, athletes, activeAthletes]);

  // Trigger report generation
  const handleGenerateReport = () => {
    setIsReportGenerated(true);
    setTimeout(() => {
      reportSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  };

  // Toggle athlete attendance in database
  const toggleAttendance = async (athleteId: string, date: Date) => {
    if (!isAdmin) return;

    const dateId = format(date, 'yyyy-MM-dd');
    const currentPresent = attendance[dateId] || [];
    let newPresent: string[];

    if (currentPresent.includes(athleteId)) {
      newPresent = currentPresent.filter(id => id !== athleteId);
    } else {
      newPresent = [...currentPresent, athleteId];
    }

    try {
      await setDoc(doc(db, 'attendance', dateId), {
        date: dateId,
        presentAthletes: newPresent,
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (error) {
      console.error('Error updating attendance:', error);
    }
  };

  // Export report to WhatsApp
  const handleCopyWhatsApp = () => {
    let dateDisplay = reportData.selectedSunday;
    try {
      dateDisplay = format(parseISO(reportData.selectedSunday), 'dd/MM/yyyy');
    } catch {
      dateDisplay = reportData.selectedSunday;
    }

    let text = `⚽ *BABA DAS SEIS - RELATÓRIO DE PRESENÇA*\n`;
    text += `📅 *Data:* Domingo, ${dateDisplay}\n`;
    text += `🏆 *TOTAL DE PARTICIPANTES DO DIA:* ${reportData.presentCount} atleta(s)\n`;
    text += `📊 *Presença Geral:* ${reportData.attendanceRate}% (${reportData.presentCount} de ${reportData.totalActive} atletas ativos)\n\n`;

    if (reportData.presentCount === 0) {
      text += `_Nenhum atleta registrado como presente nesta data._\n`;
    } else {
      text += `📋 *LISTA DE ATLETAS PRESENTES:*\n`;
      reportData.presentAthletes.forEach((athlete, index) => {
        const directorTag = athlete.isBoardMember ? ' (Diretoria)' : '';
        text += `${String(index + 1).padStart(2, '0')}. ${athlete.nickname || athlete.name}${directorTag}\n`;
      });
    }

    if (reportData.absentCount > 0) {
      text += `\n❌ *AUSENTES (${reportData.absentCount}):*\n`;
      const absentNames = reportData.absentAthletes.map(a => a.nickname || a.name).join(', ');
      text += `${absentNames}\n`;
    }

    navigator.clipboard.writeText(text).then(() => {
      setCopyFeedback(true);
      setTimeout(() => setCopyFeedback(false), 3000);
    });
  };

  // Export report to PDF
  const handleExportPDF = () => {
    const doc = new jsPDF();
    let dateDisplay = reportData.selectedSunday;
    try {
      dateDisplay = format(parseISO(reportData.selectedSunday), 'dd/MM/yyyy');
    } catch {
      dateDisplay = reportData.selectedSunday;
    }

    // Header banner
    doc.setFillColor(0, 40, 116); // #002874
    doc.rect(0, 0, 210, 26, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('BABA DAS SEIS - RELATÓRIO DE PRESENÇA', 14, 15);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.text(`Data do Baba: Domingo, ${dateDisplay}`, 14, 21);

    // Summary Card
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(`TOTAL DE PARTICIPANTES DO DIA: ${reportData.presentCount} ATLETAS`, 14, 37);

    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Atletas Ativos no Baba: ${reportData.totalActive}  |  Ausentes: ${reportData.absentCount}  |  Taxa de Presença: ${reportData.attendanceRate}%`,
      14,
      43
    );
    doc.text(`Relatório emitido em: ${format(new Date(), 'dd/MM/yyyy HH:mm')}`, 14, 48);

    const head = [['#', 'Nº', 'Apelido', 'Nome Completo', 'Uniforme', 'Diretoria']];
    const tableData = reportData.presentAthletes.map((a, idx) => [
      String(idx + 1),
      String(a.number || '-'),
      a.nickname || a.name,
      a.name,
      a.uniformSize || 'M',
      a.isBoardMember ? 'Sim' : 'Não'
    ]);

    autoTable(doc, {
      startY: 52,
      head: head,
      body: tableData,
      theme: 'grid',
      headStyles: { 
        fillColor: [0, 105, 211], // #0069d3
        textColor: [255, 255, 255], 
        fontStyle: 'bold',
        halign: 'center'
      },
      styles: { fontSize: 9, halign: 'center', cellPadding: 2.5 },
      columnStyles: {
        0: { halign: 'center', cellWidth: 12 },
        1: { halign: 'center', fontStyle: 'bold', cellWidth: 16 },
        2: { halign: 'left', fontStyle: 'bold', cellWidth: 45 },
        3: { halign: 'left', cellWidth: 65 },
        4: { halign: 'center', cellWidth: 25 },
        5: { halign: 'center', cellWidth: 25 }
      }
    });

    doc.save(`relatorio-presenca-baba-${reportData.selectedSunday}.pdf`);
  };

  // Filter athletes shown in the report list by search term
  const filteredReportAthletes = useMemo(() => {
    let list: Athlete[] = [];
    if (reportTab === 'presentes') {
      list = reportData.presentAthletes;
    } else if (reportTab === 'ausentes') {
      list = reportData.absentAthletes;
    } else {
      list = [...reportData.presentAthletes, ...reportData.absentAthletes];
    }

    if (!reportSearch.trim()) return list;
    const term = reportSearch.toLowerCase().trim();
    return list.filter(a => 
      a.name.toLowerCase().includes(term) || 
      (a.nickname && a.nickname.toLowerCase().includes(term)) ||
      (a.number !== undefined && a.number.toString().includes(term))
    );
  }, [reportTab, reportData, reportSearch]);

  if (loading || authLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#002874]"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-16">
      {/* Navbar */}
      <nav className="bg-white border-b border-gray-200 sticky top-0 z-50 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center">
              <Link 
                href="/" 
                className="mr-3 sm:mr-4 p-2 hover:bg-gray-100 rounded-full transition-colors cursor-pointer hover:scale-110 active:scale-90 duration-200"
              >
                <ArrowLeft className="h-5 w-5 sm:h-6 w-6 text-gray-700" />
              </Link>
              <div>
                <h1 className="text-lg sm:text-xl font-black text-[#002874]">Presença do Baba</h1>
                <p className="text-xs text-gray-500 hidden sm:block">Controle e Relatório de Participantes aos Domingos</p>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <Link
                href="/admin"
                className="px-3 sm:px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs sm:text-sm font-bold rounded-xl transition-all cursor-pointer hover:scale-105 active:scale-95 duration-200"
              >
                Painel Admin
              </Link>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 space-y-8">
        
        {/* ========================================================= */}
        {/* ESPAÇO: GERAR RELATÓRIO DE PRESENÇA DO BABA AOS DOMINGOS */}
        {/* ========================================================= */}
        <section className="bg-gradient-to-br from-white via-white to-blue-50/40 rounded-3xl shadow-xl border border-blue-100/80 overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-gray-100">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider bg-blue-100 text-[#002874] mb-2">
                  <FileText className="h-3.5 w-3.5 mr-1.5" /> Relatório aos Domingos
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
                  Relatório de Presença do Baba aos Domingos
                </h2>
                <p className="text-sm text-gray-600 mt-1">
                  Selecione o domingo desejado e clique no botão para gerar o relatório com o total de participantes do dia.
                </p>
              </div>
            </div>

            {/* SELETOR DE DOMINGO E BOTÃO GERAR */}
            <div className="mt-6 p-4 sm:p-6 bg-slate-50/80 rounded-2xl border border-gray-200/80">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                {/* Select Sunday Dropdown */}
                <div className="md:col-span-6 lg:col-span-5">
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                    <Calendar className="inline-block h-3.5 w-3.5 mr-1 text-[#002874]" />
                    Selecione o Domingo
                  </label>
                  <select
                    value={selectedSunday}
                    onChange={(e) => {
                      setSelectedSunday(e.target.value);
                      setIsReportGenerated(false); // Reset to highlight clicking the button
                    }}
                    className="w-full px-4 py-3 bg-white rounded-xl border border-gray-300 text-sm font-semibold text-gray-800 focus:ring-2 focus:ring-[#0069d3] focus:border-transparent outline-none transition-all shadow-sm"
                  >
                    {availableSundays.map(item => (
                      <option key={item.dateStr} value={item.dateStr}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Date Picker Input (Alternative / Free choice) */}
                <div className="md:col-span-3 lg:col-span-3">
                  <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">
                    Outra Data (Calendário)
                  </label>
                  <input
                    type="date"
                    value={selectedSunday}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSelectedSunday(e.target.value);
                        setIsReportGenerated(false);
                      }
                    }}
                    className="w-full px-4 py-3 bg-white rounded-xl border border-gray-300 text-sm font-semibold text-gray-800 focus:ring-2 focus:ring-[#0069d3] focus:border-transparent outline-none transition-all shadow-sm"
                  />
                </div>

                {/* Gerar Relatório CTA Button */}
                <div className="md:col-span-3 lg:col-span-4 flex flex-col sm:flex-row gap-2">
                  <button
                    onClick={handleGenerateReport}
                    className="flex-1 px-6 py-3 bg-[#002874] hover:bg-[#001d54] text-white font-black text-sm rounded-xl shadow-lg shadow-blue-900/20 hover:shadow-xl transition-all flex items-center justify-center cursor-pointer hover:scale-[1.02] active:scale-95 duration-200"
                  >
                    <FileCheck className="h-5 w-5 mr-2 text-[#ffba00]" />
                    Gerar Relatório
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSunday(defaultSundayStr);
                      setIsReportGenerated(false);
                    }}
                    className="px-3 py-3 bg-white hover:bg-gray-100 text-gray-700 text-xs font-bold rounded-xl border border-gray-200 transition-all cursor-pointer hover:scale-105 active:scale-95 duration-200"
                    title="Selecionar o domingo mais recente"
                  >
                    Último
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================= */}
          {/* VISUALIZAÇÃO DO RELATÓRIO GERADO */}
          {/* ========================================================= */}
          {isReportGenerated ? (
            <div ref={reportSectionRef} className="p-6 sm:p-8 space-y-6 animate-in fade-in slide-in-from-top-4 duration-300">
              
              {/* Header do Relatório */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-gray-100">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800">
                      Relatório Pronto
                    </span>
                    <span className="text-xs text-gray-400 font-medium">
                      Atualizado em tempo real
                    </span>
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black text-gray-900 mt-1">
                    {reportData.dateFormatted}
                  </h3>
                </div>

                {/* Ações de Exportação */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleCopyWhatsApp}
                    className={`px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center transition-all cursor-pointer hover:scale-105 active:scale-95 duration-200 ${
                      copyFeedback 
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-200' 
                        : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                    }`}
                  >
                    {copyFeedback ? (
                      <>
                        <Check className="h-4 w-4 mr-1.5" /> Copiado!
                      </>
                    ) : (
                      <>
                        <Share2 className="h-4 w-4 mr-1.5" /> WhatsApp
                      </>
                    )}
                  </button>

                  <button
                    onClick={handleExportPDF}
                    className="px-4 py-2.5 bg-blue-50 hover:bg-blue-100 text-[#002874] border border-blue-200 rounded-xl font-bold text-xs sm:text-sm flex items-center transition-all cursor-pointer hover:scale-105 active:scale-95 duration-200"
                  >
                    <Download className="h-4 w-4 mr-1.5" /> Baixar PDF
                  </button>

                  <button
                    onClick={() => window.print()}
                    className="px-4 py-2.5 bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-xl font-bold text-xs sm:text-sm flex items-center transition-all cursor-pointer hover:scale-105 active:scale-95 duration-200"
                  >
                    <Printer className="h-4 w-4 mr-1.5" /> Imprimir
                  </button>
                </div>
              </div>

              {/* CARD DE DESTAQUE: TOTAL DE PARTICIPANTES DO DIA */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {/* DESTAQUE PRINCIPAL: TOTAL DE PARTICIPANTES DO DIA */}
                <div className="md:col-span-2 bg-gradient-to-br from-[#002874] to-[#0051ba] text-white rounded-3xl p-6 sm:p-7 shadow-xl shadow-blue-950/20 relative overflow-hidden flex flex-col justify-between">
                  <div className="absolute -right-6 -bottom-6 opacity-10 pointer-events-none">
                    <Trophy className="h-44 w-44" />
                  </div>
                  <div>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-white/20 text-[#ffba00] mb-2 backdrop-blur-sm">
                      <Sparkles className="h-3 w-3 mr-1" /> Destaque do Baba
                    </span>
                    <h4 className="text-xs sm:text-sm font-bold text-blue-200 uppercase tracking-wider">
                      Total de Participantes do Dia
                    </h4>
                  </div>

                  <div className="my-4 flex items-baseline gap-3">
                    <span className="text-5xl sm:text-6xl font-black text-white tracking-tight">
                      {reportData.presentCount}
                    </span>
                    <span className="text-xl sm:text-2xl font-bold text-blue-200">
                      {reportData.presentCount === 1 ? 'atleta presente' : 'atletas presentes'}
                    </span>
                  </div>

                  <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs text-blue-100">
                    <span>Taxa de presença: <strong>{reportData.attendanceRate}%</strong></span>
                    <span>Domingo: <strong>{format(parseISO(reportData.selectedSunday), 'dd/MM/yyyy')}</strong></span>
                  </div>
                </div>

                {/* Card Ausentes */}
                <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Atletas Ausentes</span>
                    <div className="h-9 w-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                      <UserX className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="my-3">
                    <span className="text-4xl font-black text-gray-800">{reportData.absentCount}</span>
                    <span className="text-sm text-gray-500 ml-2">atletas</span>
                  </div>
                  <p className="text-xs text-gray-400">
                    Atletas ativos que não compareceram
                  </p>
                </div>

                {/* Card Total Atletas Ativos */}
                <div className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-sm flex flex-col justify-between">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Total do Baba</span>
                    <div className="h-9 w-9 rounded-xl bg-blue-50 text-[#002874] flex items-center justify-center">
                      <Users className="h-5 w-5" />
                    </div>
                  </div>
                  <div className="my-3">
                    <span className="text-4xl font-black text-gray-800">{reportData.totalActive}</span>
                    <span className="text-sm text-gray-500 ml-2">ativos</span>
                  </div>
                  <p className="text-xs text-gray-400">
                    Atletas cadastrados aptos a jogar
                  </p>
                </div>
              </div>

              {/* LISTA DE ATLETAS DO RELATÓRIO */}
              <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
                {/* Filtro e Abas */}
                <div className="p-4 bg-gray-50/70 border-b border-gray-200 flex flex-col sm:flex-row justify-between items-center gap-3">
                  <div className="flex space-x-1 w-full sm:w-auto">
                    <button
                      onClick={() => setReportTab('presentes')}
                      className={`flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        reportTab === 'presentes'
                          ? 'bg-[#002874] text-white shadow-sm'
                          : 'text-gray-600 hover:bg-gray-200/60'
                      }`}
                    >
                      <UserCheck className="inline-block h-3.5 w-3.5 mr-1" />
                      Presentes ({reportData.presentCount})
                    </button>
                    <button
                      onClick={() => setReportTab('ausentes')}
                      className={`flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        reportTab === 'ausentes'
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'text-gray-600 hover:bg-gray-200/60'
                      }`}
                    >
                      <UserX className="inline-block h-3.5 w-3.5 mr-1" />
                      Ausentes ({reportData.absentCount})
                    </button>
                    <button
                      onClick={() => setReportTab('todos')}
                      className={`flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                        reportTab === 'todos'
                          ? 'bg-gray-800 text-white shadow-sm'
                          : 'text-gray-600 hover:bg-gray-200/60'
                      }`}
                    >
                      Todos ({reportData.totalActive})
                    </button>
                  </div>

                  {/* Busca no Relatório */}
                  <div className="relative w-full sm:w-64">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                    <input
                      type="text"
                      placeholder="Buscar atleta no relatório..."
                      value={reportSearch}
                      onChange={(e) => setReportSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 bg-white border border-gray-300 rounded-xl text-xs outline-none focus:ring-2 focus:ring-[#0069d3]"
                    />
                  </div>
                </div>

                {/* Tabela ou Mensagem de Vazio */}
                {filteredReportAthletes.length === 0 ? (
                  <div className="p-12 text-center text-gray-400">
                    <AlertCircle className="h-8 w-8 mx-auto text-gray-300 mb-2" />
                    <p className="text-sm font-medium">Nenhum atleta encontrado nesta lista para o domingo selecionado.</p>
                    {reportData.presentCount === 0 && reportTab === 'presentes' && (
                      <p className="text-xs text-gray-400 mt-1">
                        Você pode marcar as presenças dos atletas na tabela de controle abaixo.
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-gray-50/80 text-gray-500 text-[11px] font-bold uppercase tracking-wider border-b border-gray-200">
                          <th className="px-4 py-3 text-center w-12">#</th>
                          <th className="px-4 py-3 text-center w-14">Nº</th>
                          <th className="px-4 py-3">Atleta</th>
                          <th className="px-4 py-3">Nome Completo</th>
                          <th className="px-4 py-3 text-center">Tamanho</th>
                          <th className="px-4 py-3 text-center">Status no Dia</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredReportAthletes.map((athlete, idx) => {
                          const isPresent = (attendance[reportData.selectedSunday] || []).includes(athlete.id);
                          return (
                            <tr key={athlete.id} className="hover:bg-blue-50/30 transition-colors">
                              <td className="px-4 py-3 text-xs text-gray-400 text-center font-mono">
                                {idx + 1}
                              </td>
                              <td className="px-4 py-3 text-center">
                                <span className="inline-flex items-center justify-center h-7 w-7 rounded-lg bg-blue-100 text-[#002874] text-xs font-black">
                                  {athlete.number || '-'}
                                </span>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-3">
                                  {athlete.photoUrl ? (
                                    <div className="relative h-8 w-8 rounded-full overflow-hidden border border-gray-200 shrink-0">
                                      <Image
                                        src={athlete.photoUrl}
                                        alt={athlete.nickname || athlete.name}
                                        fill
                                        className="object-cover"
                                        referrerPolicy="no-referrer"
                                      />
                                    </div>
                                  ) : (
                                    <div className="h-8 w-8 rounded-full bg-cyan-100 text-cyan-800 flex items-center justify-center font-bold text-xs shrink-0">
                                      {(athlete.nickname || athlete.name).charAt(0)}
                                    </div>
                                  )}
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-sm font-bold text-gray-900">
                                      {athlete.nickname || athlete.name}
                                    </span>
                                    {athlete.isBoardMember && (
                                      <span className="px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-blue-100 text-[#002874]">
                                        Diretoria
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="px-4 py-3 text-xs text-gray-600">
                                {athlete.name}
                              </td>
                              <td className="px-4 py-3 text-xs text-gray-600 text-center font-semibold">
                                {athlete.uniformSize || 'M'}
                              </td>
                              <td className="px-4 py-3 text-center">
                                {isPresent ? (
                                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-black bg-emerald-100 text-emerald-800">
                                    <Check className="h-3.5 w-3.5 mr-1 stroke-[3px]" /> Presente
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-500">
                                    Ausente
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-8 text-center text-gray-500 bg-white">
              <div className="h-14 w-14 rounded-2xl bg-blue-50 text-[#002874] flex items-center justify-center mx-auto mb-3">
                <FileText className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-gray-800">Pronto para gerar o relatório</h3>
              <p className="text-xs text-gray-500 max-w-md mx-auto mt-1">
                Selecione o domingo no campo acima e clique em <strong>&quot;Gerar Relatório&quot;</strong> para ver o total de participantes e a lista completa do dia.
              </p>
            </div>
          )}
        </section>

        {/* ========================================================= */}
        {/* TABELA DE CONTROLE E MARCAÇÃO DE PRESENÇA */}
        {/* ========================================================= */}
        <section className="bg-white rounded-3xl shadow-xl border border-gray-100 overflow-hidden">
          <div className="p-6 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-gray-900">Tabela de Chamada e Controle</h2>
              <p className="text-sm text-gray-500 mt-1">
                {isAdmin ? 'Clique nos botões para marcar ou desmarcar a presença dos atletas' : 'Visualização das presenças registradas nos domingos'}
              </p>
            </div>
            
            <div className="flex items-center space-x-2 bg-gray-50 p-1 rounded-xl border border-gray-200">
              <button 
                onClick={() => setBaseDate(addWeeks(baseDate, -4))}
                className="p-2 hover:bg-white hover:shadow-sm rounded-lg transition-all text-gray-600 cursor-pointer"
                title="Semanas anteriores"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <div className="px-4 py-1 flex flex-col items-center">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Período</span>
                <span className="text-xs font-bold text-gray-700">
                  {format(tableSundays[0], 'dd/MM')} - {format(tableSundays[3], 'dd/MM')}
                </span>
              </div>
              <button 
                onClick={() => setBaseDate(addWeeks(baseDate, 4))}
                className="p-2 hover:bg-white hover:shadow-sm rounded-lg transition-all text-gray-600 cursor-pointer"
                title="Próximas semanas"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50">
                  <th className="p-4 text-xs font-bold text-gray-400 uppercase tracking-wider border-b border-gray-100 sticky left-0 bg-gray-50 z-10 shadow-[2px_0_5px_rgba(0,0,0,0.02)]">
                    Atleta
                  </th>
                  {tableSundays.map(sunday => {
                    const dateId = format(sunday, 'yyyy-MM-dd');
                    const dayCount = (attendance[dateId] || []).length;
                    return (
                      <th key={sunday.toISOString()} className="p-4 text-xs font-bold text-gray-400 uppercase tracking-wider border-b border-gray-100 text-center min-w-[120px]">
                        <div className="flex flex-col items-center">
                          <span className="text-[#002874] text-sm font-black">{format(sunday, 'dd/MM')}</span>
                          <span className="text-[10px] font-medium text-gray-400">{format(sunday, 'EEE', { locale: ptBR })}</span>
                          <span className="text-[10px] font-bold text-emerald-600 mt-0.5">
                            {dayCount} {dayCount === 1 ? 'presente' : 'presentes'}
                          </span>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {activeAthletes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-12 text-center text-gray-400 italic">
                      Nenhum atleta cadastrado.
                    </td>
                  </tr>
                ) : (
                  [...activeAthletes]
                    .sort((a, b) => (a.number || 999) - (b.number || 999) || (a.nickname || a.name).localeCompare(b.nickname || b.name))
                    .map((athlete, idx) => (
                    <tr key={athlete.id} className={`${idx % 2 === 0 ? 'bg-white' : 'bg-gray-50/30'} hover:bg-blue-50/30 transition-colors group`}>
                      <td className="p-4 border-b border-gray-100 sticky left-0 bg-inherit z-10 shadow-[2px_0_5px_rgba(0,0,0,0.02)]">
                        <div className="flex items-center">
                          <div className="h-8 w-8 rounded-lg bg-blue-100 flex items-center justify-center text-[#002874] font-black text-xs mr-3 shrink-0 group-hover:scale-110 transition-transform">
                            {athlete.number !== undefined && athlete.number !== null ? athlete.number : (athlete.nickname?.charAt(0) || athlete.name.charAt(0))}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-gray-800 truncate max-w-[140px]">{athlete.nickname || athlete.name}</p>
                            <p className="text-[10px] text-gray-400 truncate max-w-[140px]">{athlete.name}</p>
                          </div>
                        </div>
                      </td>
                      {tableSundays.map(sunday => {
                        const dateId = format(sunday, 'yyyy-MM-dd');
                        const isPresent = (attendance[dateId] || []).includes(athlete.id);
                        return (
                          <td key={dateId} className="p-4 border-b border-gray-100 text-center">
                            <button
                              onClick={() => toggleAttendance(athlete.id, sunday)}
                              disabled={!isAdmin}
                              className={`h-9 w-9 rounded-xl flex items-center justify-center transition-all mx-auto ${
                                isPresent 
                                  ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-100 scale-110' 
                                  : 'bg-gray-100 text-gray-300 hover:bg-gray-200'
                              } ${!isAdmin ? 'cursor-default' : 'cursor-pointer hover:scale-110 active:scale-90'}`}
                              title={isAdmin ? (isPresent ? 'Desmarcar presença' : 'Marcar presença') : (isPresent ? 'Presente' : 'Ausente')}
                            >
                              {isPresent ? <Check className="h-5 w-5 stroke-[3px]" /> : <Users className="h-4 w-4" />}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

      </main>
    </div>
  );
}
