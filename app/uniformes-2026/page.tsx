'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { db } from '@/firebase';
import { collection, query, onSnapshot } from 'firebase/firestore';
import {
  ArrowLeft,
  Shirt,
  FileText,
  Download,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

const DEFAULT_DEVIDO = 105;

interface Athlete {
  id: string;
  name: string;
  nickname?: string;
  status?: string;
}

interface AthleteFinance {
  athleteId: string;
  devido: number;
  pago: number;
  pendente: number;
}

const getDevidoValue = (fin?: AthleteFinance): number => {
  if (!fin || fin.devido === undefined || fin.devido === null || fin.devido === 80) {
    return DEFAULT_DEVIDO;
  }
  return fin.devido;
};

const formatCurrency = (value: number) => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  }).format(value || 0);
};

export default function UniformePage() {
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [finances, setFinances] = useState<Record<string, AthleteFinance>>({});
  const [loading, setLoading] = useState(true);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let athletesLoaded = false;
    let financesLoaded = false;

    const checkDone = () => {
      if (athletesLoaded && financesLoaded) {
        setLoading(false);
      }
    };

    const unsubAthletes = onSnapshot(
      query(collection(db, 'athletes')),
      (snapshot) => {
        const data = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as Athlete[];
        setAthletes(data);
        athletesLoaded = true;
        checkDone();
      },
      (error) => {
        console.error('Erro ao carregar atletas:', error);
        athletesLoaded = true;
        checkDone();
      }
    );

    const unsubFinances = onSnapshot(
      query(collection(db, 'athleteFinances')),
      (snapshot) => {
        const data: Record<string, AthleteFinance> = {};
        snapshot.docs.forEach((d) => {
          data[d.id] = d.data() as AthleteFinance;
        });
        setFinances(data);
        financesLoaded = true;
        checkDone();
      },
      (error) => {
        console.error('Erro ao carregar dados financeiros do uniforme:', error);
        financesLoaded = true;
        checkDone();
      }
    );

    return () => {
      unsubAthletes();
      unsubFinances();
    };
  }, []);

  const activeSummaryRows = useMemo(() => {
    return athletes
      .filter((a) => a.status !== 'Afastado' && a.status !== 'Inativo')
      .map((athlete) => {
        const fin = finances[athlete.id];
        const devido = getDevidoValue(fin);
        const pago = fin?.pago || 0;
        const pendente = devido - pago;
        const nick = (athlete.nickname || '').trim();
        const full = (athlete.name || '').trim();
        const displayName =
          nick && full && nick.toLowerCase() !== full.toLowerCase()
            ? `${nick} (${full})`
            : full || nick || 'Sem nome';

        return {
          id: athlete.id,
          displayName,
          devido,
          pago,
          pendente,
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR', { sensitivity: 'base' }));
  }, [athletes, finances]);

  const handleGeneratePDF = () => {
    if (activeSummaryRows.length === 0) {
      setStatusMessage({ type: 'error', text: 'Nenhum atleta ativo encontrado para gerar o relatório.' });
      setTimeout(() => setStatusMessage(null), 3500);
      return;
    }

    const totalDevido = activeSummaryRows.reduce((acc, r) => acc + r.devido, 0);
    const totalPago = activeSummaryRows.reduce((acc, r) => acc + r.pago, 0);
    const totalPendente = activeSummaryRows.reduce((acc, r) => acc + r.pendente, 0);

    const nowStr = format(new Date(), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });
    const fileDateStr = format(new Date(), 'yyyy-MM-dd');

    const buildDoc = (fontSize: number, cellPadding: number) => {
      const doc = new jsPDF('p', 'mm', 'a4');

      // Compact Header Banner
      doc.setFillColor(0, 40, 116); // #002874
      doc.rect(0, 0, 210, 18, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(12.5);
      doc.setFont('helvetica', 'bold');
      doc.text('BABA DAS SEIS - RESUMO DO UNIFORME DOS ATLETAS', 10, 8.5);
      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'normal');
      doc.text(`Relatório Financeiro de Uniformes  •  Emitido em ${nowStr}`, 10, 14.5);

      // Compact Summary Strip
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(10, 21, 190, 9.5, 1.5, 1.5, 'FD');

      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(51, 65, 85);
      doc.text(`Atletas: ${activeSummaryRows.length}`, 14, 27);

      doc.setTextColor(0, 40, 116);
      doc.text(`Devido: ${formatCurrency(totalDevido)}`, 48, 27);

      doc.setTextColor(5, 150, 105);
      doc.text(`Pago: ${formatCurrency(totalPago)}`, 102, 27);

      doc.setTextColor(totalPendente > 0 ? 220 : 100, totalPendente > 0 ? 38 : 116, totalPendente > 0 ? 38 : 139);
      doc.text(`Pendente: ${formatCurrency(totalPendente)}`, 153, 27);

      const bodyRows = activeSummaryRows.map((row) => [
        row.displayName,
        formatCurrency(row.devido),
        formatCurrency(row.pago),
        formatCurrency(row.pendente),
      ]);

      autoTable(doc, {
        startY: 33,
        margin: { left: 10, right: 10, bottom: 8 },
        head: [['Nome do Atleta', 'Devido', 'Pago', 'Pendente']],
        body: bodyRows,
        foot: [[
          `TOTAL (${activeSummaryRows.length} atletas)`,
          formatCurrency(totalDevido),
          formatCurrency(totalPago),
          formatCurrency(totalPendente),
        ]],
        showFoot: 'lastPage',
        theme: 'grid',
        rowPageBreak: 'avoid',
        headStyles: {
          fillColor: [0, 40, 116],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: Math.min(8.5, fontSize + 0.5),
          cellPadding: Math.min(2, cellPadding + 0.3),
        },
        footStyles: {
          fillColor: [241, 245, 249],
          textColor: [15, 23, 42],
          fontStyle: 'bold',
          fontSize: Math.min(8.5, fontSize + 0.5),
          cellPadding: Math.min(2, cellPadding + 0.3),
        },
        styles: {
          fontSize,
          cellPadding,
          overflow: 'ellipsize',
          valign: 'middle',
        },
        columnStyles: {
          0: { cellWidth: 100, halign: 'left', fontStyle: 'bold' },
          1: { cellWidth: 30, halign: 'right' },
          2: { cellWidth: 30, halign: 'right' },
          3: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
        },
        didParseCell: (data) => {
          if (data.section === 'head' && data.column.index > 0) {
            data.cell.styles.halign = 'right';
          }
          if (data.section === 'foot' && data.column.index > 0) {
            data.cell.styles.halign = 'right';
          }
          if (data.section === 'body') {
            const rowItem = activeSummaryRows[data.row.index];
            if (data.column.index === 1) {
              data.cell.styles.textColor = [0, 40, 116];
            } else if (data.column.index === 2) {
              data.cell.styles.textColor = [5, 150, 105];
            } else if (data.column.index === 3 && rowItem) {
              data.cell.styles.textColor = rowItem.pendente > 0 ? [220, 38, 38] : [100, 116, 139];
            }
          }
        },
      });

      return doc;
    };

    const count = activeSummaryRows.length;
    let fontSize = count <= 32 ? 8.5 : count <= 46 ? 7.5 : count <= 60 ? 6.8 : 6.0;
    let cellPadding = count <= 32 ? 1.8 : count <= 46 ? 1.2 : count <= 60 ? 0.85 : 0.55;

    let pdfDoc = buildDoc(fontSize, cellPadding);

    // Ensure strictly 1 A4 page even for larger rosters
    while (pdfDoc.getNumberOfPages() > 1 && (fontSize > 4.5 || cellPadding > 0.25)) {
      fontSize = Math.max(4.5, +(fontSize - 0.5).toFixed(2));
      cellPadding = Math.max(0.25, +(cellPadding - 0.2).toFixed(2));
      pdfDoc = buildDoc(fontSize, cellPadding);
    }

    pdfDoc.save(`resumo-uniforme-atletas-${fileDateStr}.pdf`);
    setStatusMessage({ type: 'success', text: 'Relatório PDF gerado com sucesso!' });
    setTimeout(() => setStatusMessage(null), 3500);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#002874]"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-12">
      {/* Navbar */}
      <nav className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center">
              <Link
                href="/"
                className="mr-2 sm:mr-4 p-2 hover:bg-gray-100 rounded-full transition-colors cursor-pointer hover:scale-110 active:scale-90 duration-200"
              >
                <ArrowLeft className="h-5 w-5 sm:h-6 w-6 text-gray-600" />
              </Link>
              <h1 className="text-lg sm:text-xl font-extrabold text-[#002874] flex items-center gap-2">
                <Shirt className="h-5 w-5 text-[#ffba00]" />
                <span>Uniforme</span>
              </h1>
            </div>
          </div>
        </div>
      </nav>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 mt-12 animate-in fade-in duration-300">
        {statusMessage && (
          <div
            className={`p-4 rounded-xl mb-6 flex items-center gap-3 font-semibold text-sm border ${
              statusMessage.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}

        <div className="bg-white rounded-3xl border border-gray-200 shadow-sm p-8 sm:p-10 text-center">
          <div className="mx-auto mb-5 h-16 w-16 rounded-2xl bg-[#002874]/10 text-[#002874] flex items-center justify-center">
            <FileText className="h-8 w-8" />
          </div>

          <h2 className="text-2xl sm:text-3xl font-black text-[#002874]">
            Uniforme dos Atletas
          </h2>
          <p className="text-sm sm:text-base text-gray-500 mt-2 max-w-md mx-auto">
            Clique no botão abaixo para gerar o relatório em PDF (1 página A4) com o resumo do uniforme dos atletas: nome, devido, pago e pendente.
          </p>

          <div className="mt-8 flex justify-center">
            <button
              type="button"
              id="btn-gerar-relatorio-uniforme-pdf"
              onClick={handleGeneratePDF}
              className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#002874] hover:bg-[#001d54] text-white rounded-xl text-sm sm:text-base font-black shadow-lg shadow-blue-900/15 hover:shadow-xl transition-all cursor-pointer hover:scale-[1.02] active:scale-95 duration-200"
            >
              <Download className="h-5 w-5 text-[#ffba00]" />
              <span>Gerar Relatório em PDF</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
