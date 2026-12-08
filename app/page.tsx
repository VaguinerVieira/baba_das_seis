'use client';

import React, { useEffect, useState, useRef, useMemo } from 'react';
import Image from 'next/image';
import { collection, query, onSnapshot, orderBy, limit, deleteDoc, doc, updateDoc } from 'firebase/firestore';
import { db } from '@/firebase';
import { useAuth } from '@/hooks/use-auth';
import Link from 'next/link';
import { normalizeGoogleDriveUrl } from '@/lib/utils';
import { 
  TrendingUp, 
  TrendingDown, 
  Users, 
  User,
  Home,
  Cake,
  DollarSign, 
  ArrowRight,
  LogOut,
  Settings,
  CheckCircle2,
  Search,
  FileText,
  FileSearch,
  PlusCircle,
  AlertCircle,
  Calendar,
  Check,
  X,
  Menu,
  PieChart as PieChartIcon,
  UserPlus,
  FileSpreadsheet,
  Shirt,
  ChevronDown,
  ChevronRight,
  Tag,
  Download
} from 'lucide-react';
import { format, startOfWeek, endOfWeek, addWeeks, previousSunday } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { logout } from '@/firebase';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { 
  PieChart, 
  Pie, 
  Cell, 
  ResponsiveContainer, 
  Tooltip, 
  Legend 
} from 'recharts';

const monthAbbr = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const formatEntryDate = (entryDate?: string) => {
  if (!entryDate) return 'Novo';
  const parts = entryDate.split('-');
  if (parts.length >= 2) {
    const year = parts[0];
    const monthNum = parseInt(parts[1], 10);
    if (monthNum >= 1 && monthNum <= 12) {
      const monthStr = monthAbbr[monthNum - 1];
      return `Entrou em ${monthStr}/${year}`;
    }
  }
  return 'Novo';
};

export default function Dashboard() {
  const { user, loading: authLoading, isAdmin } = useAuth();
  const [transactions, setTransactions] = useState<any[]>([]);

  const enrichedTransactions = useMemo(() => {
    const sortedAsc = [...transactions].sort((a, b) => {
      const dateA = a.date || '';
      const dateB = b.date || '';
      if (dateA !== dateB) {
        return dateA.localeCompare(dateB);
      }
      const getTimestampValue = (t: any) => {
        if (!t.createdAt) return 0;
        if (typeof t.createdAt.toMillis === 'function') return t.createdAt.toMillis();
        if (t.createdAt.seconds !== undefined) return t.createdAt.seconds * 1000 + (t.createdAt.nanoseconds || 0) / 1000000;
        if (t.createdAt instanceof Date) return t.createdAt.getTime();
        if (typeof t.createdAt === 'number') return t.createdAt;
        if (typeof t.createdAt === 'string') return new Date(t.createdAt).getTime();
        return 0;
      };
      return getTimestampValue(a) - getTimestampValue(b);
    });

    let running = 0;
    const balances: Record<string, number> = {};
    sortedAsc.forEach((t) => {
      if (t.type === 'income') {
        running += t.amount || 0;
      } else {
        running -= t.amount || 0;
      }
      balances[t.id] = running;
    });

    return transactions.map(t => ({
      ...t,
      runningBalance: balances[t.id] || 0
    }));
  }, [transactions]);
  const [athletes, setAthletes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [scrolled, setScrolled] = useState(false);
  const [isStatementModalOpen, setIsStatementModalOpen] = useState(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [statementSearchTerm, setStatementSearchTerm] = useState('');
  const [lightboxPhoto, setLightboxPhoto] = useState<{ src: string; name: string } | null>(null);
  const [attendance, setAttendance] = useState<Record<string, string[]>>({});
  const [baseDate] = useState<Date>(() => previousSunday(new Date()));
  const [selectedAthletePhoto, setSelectedAthletePhoto] = useState<{ src: string; nickname: string; name: string } | null>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const [athleteGroupModal, setAthleteGroupModal] = useState<'ativos' | 'inativos' | 'afastados' | null>(null);
  const [groupModalSearch, setGroupModalSearch] = useState('');
  const [financialModalType, setFinancialModalType] = useState<'income' | 'expense' | null>(null);
  const [financialModalSearch, setFinancialModalSearch] = useState('');
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});
  const [expandedAthletes, setExpandedAthletes] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const photosList = athletes.filter(a => a.photoUrl && a.photoUrl.trim() !== '');
    if (photosList.length === 0) return;
    const interval = setInterval(() => {
      if (carouselRef.current) {
        const container = carouselRef.current;
        const itemWidth = 112; // 96px (w-24) + 16px (gap-4)
        const maxScroll = container.scrollWidth - container.clientWidth;
        if (container.scrollLeft >= maxScroll - 5) {
          container.scrollTo({ left: 0, behavior: 'smooth' });
        } else {
          container.scrollBy({ left: itemWidth, behavior: 'smooth' });
        }
      }
    }, 2000);
    return () => clearInterval(interval);
  }, [athletes]);

  // Last 4 Sundays
  const lastFourSundays = Array.from({ length: 4 }, (_, i) => addWeeks(baseDate, i - 3));

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    const qTransactions = query(collection(db, 'transactions'), orderBy('date', 'desc'), orderBy('createdAt', 'desc'));
    const unsubscribeTransactions = onSnapshot(qTransactions, (snapshot) => {
      setTransactions(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
    });

    const qAthletes = query(collection(db, 'athletes'), orderBy('name', 'asc'));
    const unsubscribeAthletes = onSnapshot(qAthletes, (snapshot) => {
      const data = snapshot.docs.map(doc => {
        const rawData: any = { id: doc.id, ...doc.data() };
        if (rawData.photoUrl) {
          rawData.photoUrl = normalizeGoogleDriveUrl(rawData.photoUrl);
        }
        return rawData;
      });
      setAthletes(data);
      setLoading(false);
    });

    const unsubscribeAttendance = onSnapshot(collection(db, 'attendance'), (snapshot) => {
      const data: Record<string, string[]> = {};
      snapshot.docs.forEach(doc => {
        data[doc.id] = doc.data().presentAthletes || [];
      });
      setAttendance(data);
    });

    return () => {
      unsubscribeTransactions();
      unsubscribeAthletes();
      unsubscribeAttendance();
    };
  }, []);

  // Admin Auto-patcher to permanently fix photo links in Firestore
  useEffect(() => {
    if (isAdmin && athletes.length > 0) {
      const targetAthlete = athletes.find(a => a.id === 'bOo59GgrVPGfh2XwQJ7X');
      if (targetAthlete && targetAthlete.photoUrl && targetAthlete.photoUrl.includes('drive.google.com/file/d/')) {
        const parts = targetAthlete.photoUrl.split('/d/');
        if (parts.length > 1) {
          const fileId = parts[1].split('/')[0];
          const correctUrl = `https://drive.google.com/uc?id=${fileId}`;
          console.log('Admin detected. Auto-patching Alfredo photoUrl in Firestore DB...');
          updateDoc(doc(db, 'athletes', targetAthlete.id), { photoUrl: correctUrl })
            .then(() => console.log('Alfredo document updated directly in Firestore.'))
            .catch(err => console.error('Error auto-patching Alfredo document:', err));
        }
      }
    }
  }, [isAdmin, athletes]);

  const totalIncome = transactions
    .filter(t => t.type === 'income')
    .reduce((acc, t) => acc + t.amount, 0);

  const totalExpense = transactions
    .filter(t => t.type === 'expense')
    .reduce((acc, t) => acc + t.amount, 0);

  const balance = totalIncome - totalExpense;

  const today = new Date();
  const currentMonth = today.getMonth() + 1;
  const paymentDueLimit = today.getDate() <= 9 ? currentMonth - 1 : currentMonth;

  const expensesByCategory = transactions
    .filter(t => t.type === 'expense')
    .reduce((acc: any[], t) => {
      const existing = acc.find(item => item.name === (t.category || 'Outros'));
      if (existing) {
        existing.value += t.amount;
      } else {
        acc.push({ name: t.category || 'Outros', value: t.amount });
      }
      return acc;
    }, []);

  const criticalAthletes = athletes
    .filter(athlete => athlete.status !== 'Afastado' && athlete.status !== 'Inativo')
    .filter(athlete => !athlete.isExempt && !athlete.isBoardMember)
    .filter(athlete => !athlete.isNew)
    .map(athlete => {
      const pendingMonths = [];
      for (let i = 1; i <= paymentDueLimit; i++) {
        if (!athlete.paidMonths?.includes(i)) {
          pendingMonths.push(monthAbbr[i - 1]);
        }
      }
      return { ...athlete, pendingMonths };
    })
    .filter(a => a.pendingMonths.length >= 1)
    .sort((a, b) => b.pendingMonths.length - a.pendingMonths.length);

  const newAthletes = athletes
    .filter(athlete => athlete.status !== 'Afastado' && athlete.status !== 'Inativo')
    .filter(athlete => !athlete.isExempt && !athlete.isBoardMember)
    .filter(athlete => athlete.isNew)
    .map(athlete => {
      const pendingMonths = [];
      for (let i = 1; i <= paymentDueLimit; i++) {
        if (!athlete.paidMonths?.includes(i)) {
          pendingMonths.push(monthAbbr[i - 1]);
        }
      }
      return { ...athlete, pendingMonths };
    })
    .filter(a => a.pendingMonths.length >= 1)
    .sort((a, b) => b.pendingMonths.length - a.pendingMonths.length);

  const COLORS = ['#06b6d4', '#ef4444', '#f59e0b', '#10b981', '#6366f1', '#ec4899', '#8b5cf6'];

  // Weekly Birthdays (Monday to Sunday)
  const startOfThisWeek = startOfWeek(today, { weekStartsOn: 1 });
  const endOfThisWeek = endOfWeek(today, { weekStartsOn: 1 });

  const weeklyBirthdays = athletes
    .filter(athlete => {
      if (athlete.status === 'Afastado' || athlete.status === 'Inativo') return false;
      if (!athlete.birthdayDay || !athlete.birthdayMonth) return false;
      // Normalizing to current year to check if it's within this week
      const bday = new Date(today.getFullYear(), athlete.birthdayMonth - 1, athlete.birthdayDay);
      return bday >= startOfThisWeek && bday <= endOfThisWeek;
    })
    .sort((a, b) => {
      if (a.birthdayMonth !== b.birthdayMonth) return a.birthdayMonth - b.birthdayMonth;
      return a.birthdayDay - b.birthdayDay;
    });

  // Compliant Athletes (Paid until current month depending on the day of the month, excluding board members and exempt athletes)
  const compliantAthletes = athletes
    .filter(athlete => {
      if (athlete.status === 'Afastado' || athlete.status === 'Inativo') return false;
      if (athlete.isBoardMember || athlete.isExempt) return false;
      const requiredMonths = Array.from({ length: paymentDueLimit }, (_, i) => i + 1);
      const paid = athlete.paidMonths || [];
      return requiredMonths.every(m => paid.includes(m));
    })
    .map(athlete => {
      const paid = athlete.paidMonths || [];
      const paidInFormat = [...paid].sort((a, b) => a - b);
      const paidCount = paidInFormat.length;
      const paidRange = paidCount > 0 
        ? `${monthAbbr[paidInFormat[0] - 1]} - ${monthAbbr[paidInFormat[paidInFormat.length - 1] - 1]}`
        : 'Nenhum';
      return { ...athlete, paidCount, paidRange };
    })
    .sort((a, b) => (a.nickname || a.name).localeCompare(b.nickname || b.name));

  const totalInGroup = useMemo(() => {
    if (!athleteGroupModal) return 0;
    if (athleteGroupModal === 'ativos') return athletes.filter(a => a.status !== 'Afastado' && a.status !== 'Inativo').length;
    if (athleteGroupModal === 'inativos') return athletes.filter(a => a.status === 'Inativo').length;
    if (athleteGroupModal === 'afastados') return athletes.filter(a => a.status === 'Afastado').length;
    return 0;
  }, [athletes, athleteGroupModal]);

  const groupAthletes = useMemo(() => {
    if (!athleteGroupModal) return [];
    let list: any[] = [];
    if (athleteGroupModal === 'ativos') {
      list = athletes.filter(a => a.status !== 'Afastado' && a.status !== 'Inativo');
    } else if (athleteGroupModal === 'inativos') {
      list = athletes.filter(a => a.status === 'Inativo');
    } else if (athleteGroupModal === 'afastados') {
      list = athletes.filter(a => a.status === 'Afastado');
    }

    if (groupModalSearch.trim()) {
      const q = groupModalSearch.toLowerCase();
      list = list.filter(a => 
        (a.nickname || '').toLowerCase().includes(q) ||
        (a.name || '').toLowerCase().includes(q)
      );
    }

    return list.sort((a, b) => {
      const nameA = (a.nickname || a.name || '').trim();
      const nameB = (b.nickname || b.name || '').trim();
      return nameA.localeCompare(nameB, 'pt-BR', { sensitivity: 'base' });
    });
  }, [athletes, athleteGroupModal, groupModalSearch]);

  const groupConfig = {
    ativos: {
      title: 'Atletas Ativos',
      tagColor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      description: 'Atletas em atividade regular no Baba das Seis'
    },
    inativos: {
      title: 'Atletas Inativos',
      tagColor: 'bg-red-50 text-red-700 border-red-200',
      description: 'Atletas com cadastro inativo'
    },
    afastados: {
      title: 'Atletas Afastados',
      tagColor: 'bg-amber-50 text-amber-800 border-amber-200',
      description: 'Atletas temporariamente afastados'
    }
  };

  type FinancialAthleteGroup = {
    athleteKey: string;
    displayName: string;
    fullName?: string;
    photoUrl?: string;
    total: number;
    months: number[];
    items: any[];
  };

  const financialModalData = useMemo(() => {
    if (!financialModalType) {
      return {
        categories: [] as Array<{
          key: string;
          name: string;
          total: number;
          percentage: number;
          items: any[];
          athleteGroups: FinancialAthleteGroup[] | null;
        }>,
        filteredTotal: 0,
        overallTotal: 0,
        filteredCount: 0,
        overallCount: 0,
      };
    }

    const typeTransactions = transactions.filter((t) => t.type === financialModalType);
    const overallTotal = typeTransactions.reduce((acc, t) => acc + (t.amount || 0), 0);
    const overallCount = typeTransactions.length;
    const term = financialModalSearch.trim().toLowerCase();
    const fullMonths = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

    const getRawCategory = (t: any) => {
      if (financialModalType === 'income') {
        return (t.category || (t.isMonthlyFee ? 'Mensalidade' : 'Outras Entradas')).trim();
      }
      return (t.category || 'Outras Saídas').trim();
    };

    const filteredTransactions = term
      ? typeTransactions.filter((t) => {
          const desc = (t.description || '').toLowerCase();
          const cat = getRawCategory(t).toLowerCase();

          let dateStr = '';
          if (t.date) {
            try {
              dateStr = format(new Date(t.date + 'T12:00:00'), 'dd/MM/yyyy');
            } catch {
              dateStr = String(t.date);
            }
          }

          let athleteMatch = false;
          let refMonthMatch = false;

          if (t.athleteId) {
            const athlete = athletes.find((a) => a.id === t.athleteId);
            if (athlete) {
              athleteMatch =
                (athlete.name || '').toLowerCase().includes(term) ||
                (athlete.nickname || '').toLowerCase().includes(term);
            }
          }

          if (t.referenceMonth) {
            const monthIdx = parseInt(t.referenceMonth, 10) - 1;
            if (monthIdx >= 0 && monthIdx < 12) {
              refMonthMatch =
                monthAbbr[monthIdx].toLowerCase().includes(term) ||
                fullMonths[monthIdx].includes(term);
            }
          }

          return (
            desc.includes(term) ||
            cat.includes(term) ||
            dateStr.includes(term) ||
            athleteMatch ||
            refMonthMatch
          );
        })
      : typeTransactions;

    const categoryMap = new Map<
      string,
      { key: string; name: string; total: number; items: any[] }
    >();

    filteredTransactions.forEach((t) => {
      const rawCat = getRawCategory(t);
      const key = rawCat.toLowerCase();
      const formattedFallback = rawCat.charAt(0).toUpperCase() + rawCat.slice(1);
      const hasCustomCasing = rawCat !== rawCat.toLowerCase();

      const existing = categoryMap.get(key);
      if (existing) {
        if (hasCustomCasing && existing.name === existing.name.charAt(0).toUpperCase() + existing.name.slice(1).toLowerCase()) {
          existing.name = rawCat;
        }
        existing.total += t.amount || 0;
        existing.items.push(t);
      } else {
        categoryMap.set(key, {
          key,
          name: hasCustomCasing ? rawCat : formattedFallback,
          total: t.amount || 0,
          items: [t],
        });
      }
    });

    const filteredTotal = filteredTransactions.reduce((acc, t) => acc + (t.amount || 0), 0);
    const baseTotalForPct = term ? filteredTotal : overallTotal;

    const categories = Array.from(categoryMap.values())
      .map((cat) => {
        const isMonthlyCategory =
          financialModalType === 'income' &&
          (cat.key === 'mensalidade' ||
            cat.key === 'mensalidades' ||
            cat.items.some((item) => item.isMonthlyFee));

        let athleteGroups: FinancialAthleteGroup[] | null = null;

        if (isMonthlyCategory) {
          const athleteMap = new Map<string, FinancialAthleteGroup>();

          cat.items.forEach((t) => {
            const athlete = t.athleteId ? athletes.find((a) => a.id === t.athleteId) : null;
            const athleteKey = t.athleteId || '__sem_atleta__';
            const displayName = athlete
              ? (athlete.nickname || athlete.name || 'Atleta').trim()
              : t.athleteId
                ? 'Atleta não encontrado'
                : 'Sem atleta vinculado';
            const fullName =
              athlete && athlete.nickname && athlete.name && athlete.nickname.trim() !== athlete.name.trim()
                ? athlete.name.trim()
                : undefined;

            const existingGroup = athleteMap.get(athleteKey);
            const parsedMonth = t.referenceMonth ? parseInt(t.referenceMonth, 10) : NaN;
            const validMonth = !isNaN(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : null;

            if (existingGroup) {
              existingGroup.total += t.amount || 0;
              if (validMonth && !existingGroup.months.includes(validMonth)) {
                existingGroup.months.push(validMonth);
              }
              existingGroup.items.push(t);
            } else {
              athleteMap.set(athleteKey, {
                athleteKey,
                displayName,
                fullName,
                photoUrl: athlete?.photoUrl || undefined,
                total: t.amount || 0,
                months: validMonth ? [validMonth] : [],
                items: [t],
              });
            }
          });

          athleteGroups = Array.from(athleteMap.values())
            .map((group) => ({
              ...group,
              months: [...group.months].sort((a, b) => a - b),
              items: [...group.items].sort((a, b) => (b.date || '').localeCompare(a.date || '')),
            }))
            .sort((a, b) => {
              if (a.athleteKey === '__sem_atleta__') return 1;
              if (b.athleteKey === '__sem_atleta__') return -1;
              return a.displayName.localeCompare(b.displayName, 'pt-BR', { sensitivity: 'base' });
            });
        }

        return {
          ...cat,
          percentage: baseTotalForPct > 0 ? (cat.total / baseTotalForPct) * 100 : 0,
          athleteGroups,
        };
      })
      .sort((a, b) => b.total - a.total);

    return {
      categories,
      filteredTotal,
      overallTotal,
      filteredCount: filteredTransactions.length,
      overallCount,
    };
  }, [financialModalType, transactions, financialModalSearch, athletes]);

  const handleDeleteTransaction = async (id: string) => {
    if (!isAdmin) return;
    if (!window.confirm('Tem certeza que deseja excluir esta transação?')) return;
    try {
      await deleteDoc(doc(db, 'transactions', id));
    } catch (error) {
      console.error('Error deleting transaction:', error);
    }
  };

  const handleDeleteAthlete = async (id: string) => {
    if (!isAdmin) return;
    if (!window.confirm('Tem certeza que deseja excluir este atleta?')) return;
    try {
      await deleteDoc(doc(db, 'athletes', id));
    } catch (error) {
      console.error('Error deleting athlete:', error);
    }
  };

  const handleDownloadFinancialReport = () => {
    const docPdf = new jsPDF();
    const nowStr = format(new Date(), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });
    const fileDateStr = format(new Date(), 'yyyy-MM-dd');

    // Header Banner
    docPdf.setFillColor(0, 40, 116); // #002874
    docPdf.rect(0, 0, 210, 26, 'F');
    docPdf.setTextColor(255, 255, 255);
    docPdf.setFontSize(16);
    docPdf.setFont('helvetica', 'bold');
    docPdf.text('BABA DAS SEIS - RELATÓRIO FINANCEIRO', 14, 14);
    docPdf.setFontSize(9.5);
    docPdf.setFont('helvetica', 'normal');
    docPdf.text(`Resumo Geral, Categorias e Mensalidades por Atleta  •  Emitido em ${nowStr}`, 14, 21);

    // Resumo Geral
    docPdf.setTextColor(15, 23, 42);
    docPdf.setFontSize(11);
    docPdf.setFont('helvetica', 'bold');
    docPdf.text('RESUMO FINANCEIRO', 14, 35);

    autoTable(docPdf, {
      startY: 38,
      head: [['Saldo Atual', 'Situação', 'Total de Entradas', 'Total de Saídas']],
      body: [[
        `R$ ${balance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
        balance >= 0 ? 'Superávit' : 'Déficit',
        `R$ ${totalIncome.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
        `R$ ${totalExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
      ]],
      theme: 'grid',
      headStyles: { fillColor: [0, 40, 116], textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
      styles: { fontSize: 10, halign: 'center', fontStyle: 'bold', cellPadding: 3 },
      didParseCell: (data) => {
        if (data.section === 'body') {
          if (data.column.index === 0 || data.column.index === 1) {
            data.cell.styles.textColor = balance >= 0 ? [5, 150, 105] : [220, 38, 38];
          } else if (data.column.index === 2) {
            data.cell.styles.textColor = [0, 105, 211];
          } else if (data.column.index === 3) {
            data.cell.styles.textColor = [220, 38, 38];
          }
        }
      }
    });

    // Helper for grouping categories cleanly
    const groupByCat = (type: 'income' | 'expense') => {
      const map = new Map<string, { name: string; count: number; total: number }>();
      transactions
        .filter((t) => t.type === type)
        .forEach((t) => {
          const raw = (
            t.category ||
            (type === 'income' ? (t.isMonthlyFee ? 'Mensalidade' : 'Outras Entradas') : 'Outras Saídas')
          ).trim();
          const key = raw.toLowerCase();
          const formattedFallback = raw.charAt(0).toUpperCase() + raw.slice(1);
          const hasCustomCasing = raw !== raw.toLowerCase();
          const existing = map.get(key);
          if (existing) {
            existing.count += 1;
            existing.total += t.amount || 0;
          } else {
            map.set(key, {
              name: hasCustomCasing ? raw : formattedFallback,
              count: 1,
              total: t.amount || 0,
            });
          }
        });
      return Array.from(map.values()).sort((a, b) => b.total - a.total);
    };

    const incomeCats = groupByCat('income');
    const expenseCats = groupByCat('expense');

    let nextY = ((docPdf as any).lastAutoTable?.finalY || 58) + 8;

    // Entradas por Categoria
    docPdf.setTextColor(0, 40, 116);
    docPdf.setFontSize(11);
    docPdf.setFont('helvetica', 'bold');
    docPdf.text('ENTRADAS POR CATEGORIA', 14, nextY);

    autoTable(docPdf, {
      startY: nextY + 3,
      head: [['Categoria', 'Qtd.', '% do Total', 'Valor Total']],
      body: incomeCats.length > 0
        ? incomeCats.map((c) => [
            c.name,
            String(c.count),
            `${totalIncome > 0 ? ((c.total / totalIncome) * 100).toFixed(1) : '0.0'}%`,
            `R$ ${c.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
          ])
        : [['Nenhuma entrada registrada', '-', '-', 'R$ 0,00']],
      theme: 'grid',
      headStyles: { fillColor: [0, 105, 211], textColor: [255, 255, 255], fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 2.5 },
      columnStyles: {
        1: { halign: 'center', cellWidth: 20 },
        2: { halign: 'center', cellWidth: 28 },
        3: { halign: 'right', fontStyle: 'bold', cellWidth: 40 },
      },
    });

    // Mensalidades por Atleta
    const monthlyTx = transactions.filter(
      (t) =>
        t.type === 'income' &&
        (t.isMonthlyFee || (t.category || '').trim().toLowerCase().startsWith('mensalidade'))
    );

    if (monthlyTx.length > 0) {
      const athleteMap = new Map<string, { name: string; months: number[]; count: number; total: number }>();
      monthlyTx.forEach((t) => {
        const athlete = t.athleteId ? athletes.find((a) => a.id === t.athleteId) : null;
        const key = t.athleteId || '__sem_atleta__';
        const displayName = athlete
          ? (athlete.nickname || athlete.name || 'Atleta').trim()
          : t.athleteId
            ? 'Atleta não encontrado'
            : 'Sem atleta vinculado';
        const parsedMonth = t.referenceMonth ? parseInt(t.referenceMonth, 10) : NaN;
        const validMonth = !isNaN(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : null;

        const existing = athleteMap.get(key);
        if (existing) {
          existing.count += 1;
          existing.total += t.amount || 0;
          if (validMonth && !existing.months.includes(validMonth)) {
            existing.months.push(validMonth);
          }
        } else {
          athleteMap.set(key, {
            name: displayName,
            months: validMonth ? [validMonth] : [],
            count: 1,
            total: t.amount || 0,
          });
        }
      });

      const athleteRows = Array.from(athleteMap.values())
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
        .map((g) => [
          g.name,
          g.months.length > 0
            ? [...g.months].sort((a, b) => a - b).map((m) => monthAbbr[m - 1]).join(', ')
            : '-',
          String(g.count),
          `R$ ${g.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
        ]);

      nextY = ((docPdf as any).lastAutoTable?.finalY || nextY + 20) + 8;
      if (nextY > 260) {
        docPdf.addPage();
        nextY = 18;
      }

      docPdf.setTextColor(0, 40, 116);
      docPdf.setFontSize(11);
      docPdf.setFont('helvetica', 'bold');
      docPdf.text('MENSALIDADES AGRUPADAS POR ATLETA', 14, nextY);

      autoTable(docPdf, {
        startY: nextY + 3,
        head: [['Atleta', 'Meses Referência', 'Qtd.', 'Total Pago']],
        body: athleteRows,
        theme: 'grid',
        headStyles: { fillColor: [0, 40, 116], textColor: [255, 255, 255], fontStyle: 'bold' },
        styles: { fontSize: 8.5, cellPadding: 2.2 },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 52 },
          2: { halign: 'center', cellWidth: 16 },
          3: { halign: 'right', fontStyle: 'bold', cellWidth: 34 },
        },
      });
    }

    // Saídas por Categoria
    nextY = ((docPdf as any).lastAutoTable?.finalY || nextY + 20) + 8;
    if (nextY > 260) {
      docPdf.addPage();
      nextY = 18;
    }

    docPdf.setTextColor(220, 38, 38);
    docPdf.setFontSize(11);
    docPdf.setFont('helvetica', 'bold');
    docPdf.text('SAÍDAS POR CATEGORIA', 14, nextY);

    autoTable(docPdf, {
      startY: nextY + 3,
      head: [['Categoria', 'Qtd.', '% do Total', 'Valor Total']],
      body: expenseCats.length > 0
        ? expenseCats.map((c) => [
            c.name,
            String(c.count),
            `${totalExpense > 0 ? ((c.total / totalExpense) * 100).toFixed(1) : '0.0'}%`,
            `R$ ${c.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`,
          ])
        : [['Nenhuma saída registrada', '-', '-', 'R$ 0,00']],
      theme: 'grid',
      headStyles: { fillColor: [220, 38, 38], textColor: [255, 255, 255], fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 2.5 },
      columnStyles: {
        1: { halign: 'center', cellWidth: 20 },
        2: { halign: 'center', cellWidth: 28 },
        3: { halign: 'right', fontStyle: 'bold', cellWidth: 40 },
      },
    });

    docPdf.save(`relatorio-financeiro-baba-das-seis-${fileDateStr}.pdf`);
  };

  if (authLoading || loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#002874]"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-12">
      {/* Navbar */}
      <nav className={`bg-white border-b border-gray-300 sticky top-0 z-50 transition-all duration-300 ${scrolled ? 'py-1 lg:py-2' : ''}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className={`flex flex-col lg:flex-row lg:justify-between lg:items-center transition-all duration-300 ${scrolled ? 'py-1 lg:py-0 h-auto lg:h-20' : 'py-3 lg:py-0 h-auto lg:h-28'}`}>
            <div className="flex w-full lg:w-auto justify-between items-center">
              <div className="flex items-center">
                <Image 
                  src="https://lh3.googleusercontent.com/d/1sDOSLfcrEqrfhcVEMSDrQGLAnnD0p-b6" 
                  alt="Logo Baba das Seis" 
                  width={800} 
                  height={320} 
                  className={`w-auto transition-all duration-300 mr-2 lg:mr-4 ${scrolled ? 'h-10 lg:h-16' : 'h-14 lg:h-24'}`}
                  priority
                  referrerPolicy="no-referrer"
                />
                <span className="text-[#002874] font-black text-sm lg:text-2xl border-l border-gray-300 pl-2 lg:pl-4 transition-all duration-300">Gestão Financeira</span>
              </div>
              
              {/* Mobile Menu Button */}
              <button
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="p-2 text-gray-500 hover:text-[#002874] hover:bg-gray-100 rounded-xl transition-all duration-150 cursor-pointer lg:hidden border-none focus:outline-none"
                aria-label="Toggle Menu"
              >
                {isMobileMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>

            {/* Desktop Menu */}
            <div className="hidden lg:flex items-center space-x-4 transition-all duration-300">
              <a 
                href="https://babadasseis.netlify.app/" 
                className="text-xs lg:text-sm font-semibold text-gray-700 hover:text-[#0069d3] flex items-center cursor-pointer transition-all"
              >
                <Home className="h-4 w-4 mr-1 text-gray-400 group-hover:text-[#0069d3]" />
                <span>Início</span>
              </a>
              <button 
                onClick={() => setIsRulesModalOpen(true)}
                className="text-xs lg:text-sm font-semibold text-gray-700 hover:text-[#0069d3] flex items-center cursor-pointer transition-all border-none bg-transparent outline-none"
              >
                <FileText className="h-4 w-4 mr-1 text-gray-400 group-hover:text-[#0069d3]" />
                <span>Regras</span>
              </button>
              <Link 
                href="/presenca" 
                className="text-xs lg:text-sm font-semibold text-gray-700 hover:text-[#0069d3] flex items-center cursor-pointer transition-all"
              >
                <Calendar className="h-4 w-4 mr-1 text-gray-400 group-hover:text-[#0069d3]" />
                <span>Presença</span>
              </Link>
              <Link 
                href="/uniformes-2026" 
                className="text-xs lg:text-sm font-semibold text-gray-700 hover:text-[#0069d3] flex items-center cursor-pointer transition-all"
              >
                <Shirt className="h-4 w-4 mr-1 text-gray-400 group-hover:text-[#0069d3]" />
                <span>Uniformes</span>
              </Link>
              {user && isAdmin ? (
                <>
                  <Link href="/admin" className="text-xs lg:text-sm font-semibold text-gray-700 hover:text-[#0069d3] flex items-center cursor-pointer transition-all">
                    <Settings className="h-4 w-4 mr-1" />
                    <span>Painel</span>
                  </Link>
                  <button 
                    onClick={() => logout()}
                    className="text-xs lg:text-sm font-semibold text-red-600 hover:text-red-700 flex items-center cursor-pointer hover:scale-105 active:scale-95 transition-all duration-200"
                  >
                    <LogOut className="h-4 w-4 mr-1" />
                    <span>Sair</span>
                  </button>
                </>
              ) : user ? (
                <button 
                  onClick={() => logout()}
                  className="text-xs lg:text-sm font-semibold text-red-600 hover:text-red-700 flex items-center cursor-pointer hover:scale-105 active:scale-95 transition-all duration-200"
                >
                  <LogOut className="h-4 w-4 mr-1" />
                  <span>Sair</span>
                </button>
              ) : (
                <Link href="/login" className="text-xs lg:text-sm font-bold text-[#002874] hover:text-[#0069d3] flex items-center cursor-pointer transition-all">
                  <User className="h-4 w-4 mr-1" />
                  <span>Entrar</span>
                </Link>
              )}
            </div>
          </div>

          {/* Mobile Menu Panel */}
          {isMobileMenuOpen && (
            <div className="lg:hidden border-t border-gray-100 py-3 mt-1 space-y-1 animate-in fade-in slide-in-from-top-5 duration-200">
              <a 
                href="https://babadasseis.netlify.app/" 
                className="flex items-center px-3 py-2.5 rounded-xl text-sm font-semibold text-gray-700 hover:text-[#0069d3] hover:bg-gray-50 transition-all"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <Home className="h-4 w-4 mr-2 text-gray-400" />
                Início
              </a>
              <button 
                onClick={() => {
                  setIsRulesModalOpen(true);
                  setIsMobileMenuOpen(false);
                }}
                className="w-full text-left flex items-center px-3 py-2.5 rounded-xl text-sm font-semibold text-gray-700 hover:text-[#0069d3] hover:bg-gray-50 transition-all border-none bg-transparent outline-none cursor-pointer"
              >
                <FileText className="h-4 w-4 mr-2 text-gray-400" />
                Regras
              </button>
              <Link 
                href="/presenca" 
                className="flex items-center px-3 py-2.5 rounded-xl text-sm font-semibold text-gray-700 hover:text-[#0069d3] hover:bg-gray-50 transition-all"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <Calendar className="h-4 w-4 mr-2 text-gray-400" />
                Presença
              </Link>
              <Link 
                href="/uniformes-2026" 
                className="flex items-center px-3 py-2.5 rounded-xl text-sm font-semibold text-gray-700 hover:text-[#0069d3] hover:bg-gray-50 transition-all"
                onClick={() => setIsMobileMenuOpen(false)}
              >
                <Shirt className="h-4 w-4 mr-2 text-gray-400" />
                Uniformes
              </Link>
              
              {user && isAdmin ? (
                <>
                  <Link 
                    href="/admin" 
                    className="flex items-center px-3 py-2.5 rounded-xl text-sm font-semibold text-gray-700 hover:text-[#0069d3] hover:bg-gray-50 transition-all"
                    onClick={() => setIsMobileMenuOpen(false)}
                  >
                    <Settings className="h-4 w-4 mr-2 text-gray-400" />
                    Painel
                  </Link>
                  <button 
                    onClick={() => {
                      logout();
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full text-left flex items-center px-3 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:text-red-700 hover:bg-red-50 transition-all border-none bg-transparent outline-none cursor-pointer"
                  >
                    <LogOut className="h-4 w-4 mr-2" />
                    Sair
                  </button>
                </>
              ) : user ? (
                <button 
                  onClick={() => {
                    logout();
                    setIsMobileMenuOpen(false);
                  }}
                  className="w-full text-left flex items-center px-3 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:text-red-700 hover:bg-red-50 transition-all border-none bg-transparent outline-none cursor-pointer"
                >
                  <LogOut className="h-4 w-4 mr-2" />
                  Sair
                </button>
              ) : (
                <Link 
                  href="/login" 
                  className="flex items-center px-3 py-2.5 rounded-xl text-sm font-bold text-[#002874] hover:text-[#0069d3] hover:bg-[#002874]/5 transition-all"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  <User className="h-4 w-4 mr-2" />
                  Entrar
                </Link>
              )}
            </div>
          )}
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8">
        {/* Header containing action buttons */}
        <div className="mb-6 flex justify-end">
          <div className="grid grid-cols-2 sm:flex gap-3 w-full sm:w-auto">
            <Link 
              href="/atletas"
              className="flex items-center justify-center px-3 sm:px-4 py-2 bg-[#ffba00] text-[#000002] rounded-xl font-black hover:bg-[#ffba00]/90 transition-all shadow-lg shadow-amber-200/50 cursor-pointer hover:scale-105 active:scale-95 duration-200 text-xs sm:text-sm border border-[#ffba00]/30"
            >
              <Users className="h-4 w-4 sm:h-4 sm:w-4 mr-1 sm:mr-1.5 text-[#000002]" /> Atletas
            </Link>
            <Link 
              href="/uniformes-2026"
              className="flex items-center justify-center px-3 sm:px-4 py-2 bg-[#002874] text-white rounded-xl font-extrabold hover:bg-[#002874]/95 transition-all shadow-lg shadow-blue-900/10 cursor-pointer hover:scale-105 active:scale-95 duration-200 text-xs sm:text-sm border border-[#002874]/20"
            >
              <Shirt className="h-4 w-4 sm:h-4 sm:w-4 mr-1 sm:mr-1.5 text-[#ffba00]" /> Uniforme
            </Link>
          </div>
        </div>

        {/* Grid de Resumos */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          {/* Cartão Financeiro Compacto e Unificado */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-black uppercase tracking-wider text-gray-400">Resumo Financeiro</span>
                <span className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${balance >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${balance >= 0 ? 'bg-emerald-500 animate-pulse' : 'bg-red-500 animate-pulse'}`} />
                  {balance >= 0 ? 'Superávit' : 'Déficit'}
                </span>
              </div>
              
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-4 border-b border-gray-100 pb-5 mb-5">
                <div>
                  <p className="text-sm font-medium text-gray-500">Saldo Atual</p>
                  <h3 className={`text-3xl sm:text-4xl font-black tracking-tight mt-1 ${balance >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                    <span className="text-lg sm:text-xl font-bold mr-1">R$</span>
                    {balance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </h3>
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-gray-400">
                    <DollarSign className={`h-4 w-4 ${balance >= 0 ? 'text-emerald-500' : 'text-red-500'}`} />
                    <span>Atualizado em tempo real</span>
                  </div>
                </div>
                <button
                  type="button"
                  id="btn-baixar-relatorio-financeiro"
                  onClick={handleDownloadFinancialReport}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#002874] hover:bg-[#001d54] text-white rounded-xl text-xs sm:text-sm font-bold shadow-md shadow-blue-900/15 hover:shadow-lg transition-all cursor-pointer hover:scale-105 active:scale-95 duration-200 shrink-0"
                  title="Baixar relatório financeiro em PDF"
                >
                  <Download className="h-4 w-4 text-[#ffba00]" />
                  <span>Baixar Relatório</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <button
                type="button"
                id="btn-resumo-entradas"
                onClick={() => {
                  setFinancialModalType('income');
                  setFinancialModalSearch('');
                  setCollapsedCategories({});
                  setExpandedAthletes({});
                }}
                title="Clique para ver todas as entradas separadas por categoria"
                className="bg-[#0069d3]/10 hover:bg-[#0069d3]/15 active:scale-[0.98] p-4 rounded-xl border border-[#0069d3]/35 hover:border-[#0069d3]/60 shadow-md transition-all duration-200 text-left cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-[#0069d3]" />
                    <span className="text-xs font-bold text-[#0069d3] uppercase">Entradas</span>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-[#0069d3]/60 group-hover:text-[#0069d3] group-hover:translate-x-0.5 transition-all" />
                </div>
                <p className="text-lg sm:text-xl font-black text-gray-800">
                  <span className="text-xs font-bold mr-0.5 text-gray-500">R$</span>
                  {totalIncome.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </p>
                <span className="block text-[10px] font-semibold text-[#0069d3]/80 mt-1">
                  Ver por categoria
                </span>
              </button>

              <button
                type="button"
                id="btn-resumo-saidas"
                onClick={() => {
                  setFinancialModalType('expense');
                  setFinancialModalSearch('');
                  setCollapsedCategories({});
                  setExpandedAthletes({});
                }}
                title="Clique para ver todas as saídas separadas por categoria"
                className="bg-red-100 hover:bg-red-200/90 active:scale-[0.98] p-4 rounded-xl border border-red-300 hover:border-red-400 shadow-md transition-all duration-200 text-left cursor-pointer group"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <TrendingDown className="h-4 w-4 text-red-600" />
                    <span className="text-xs font-bold text-red-600 uppercase">Saídas</span>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-red-400 group-hover:text-red-600 group-hover:translate-x-0.5 transition-all" />
                </div>
                <p className="text-lg sm:text-xl font-black text-gray-800">
                  <span className="text-xs font-bold mr-0.5 text-gray-500">R$</span>
                  {totalExpense.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                </p>
                <span className="block text-[10px] font-semibold text-red-600/80 mt-1">
                  Ver por categoria
                </span>
              </button>
            </div>
          </div>

          {/* Cartão Atletas */}
          <div className="bg-amber-100/90 p-6 rounded-2xl shadow-md border border-amber-300 flex flex-col justify-between transition-all duration-300">
            <div>
              <div className="flex items-center gap-2 mb-4 pb-2 border-b border-amber-300/60">
                <div className="p-1.5 bg-amber-500 text-white rounded-lg shadow-sm">
                  <Users className="h-5 w-5" />
                </div>
                <h4 className="font-bold text-gray-800 text-lg">Atletas</h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Ativos */}
                <button
                  type="button"
                  id="btn-group-ativos"
                  onClick={() => {
                    setAthleteGroupModal('ativos');
                    setGroupModalSearch('');
                  }}
                  className="flex items-center justify-between p-3.5 bg-white hover:bg-emerald-50/60 active:scale-95 rounded-xl shadow-xs border border-amber-300/50 hover:border-emerald-400 transition-all duration-150 cursor-pointer text-left group"
                  title="Clique para ver a lista de atletas ativos"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse group-hover:scale-125 transition-transform" />
                    <span className="text-sm font-semibold text-gray-700 group-hover:text-emerald-700 transition-colors">Ativos</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-lg font-black text-gray-800 group-hover:text-emerald-700 transition-colors">
                      {athletes.filter(a => a.status !== 'Afastado' && a.status !== 'Inativo').length}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-gray-300 group-hover:text-emerald-600 transition-colors" />
                  </div>
                </button>

                {/* Inativo */}
                <button
                  type="button"
                  id="btn-group-inativos"
                  onClick={() => {
                    setAthleteGroupModal('inativos');
                    setGroupModalSearch('');
                  }}
                  className="flex items-center justify-between p-3.5 bg-white hover:bg-red-50/60 active:scale-95 rounded-xl shadow-xs border border-amber-300/50 hover:border-red-400 transition-all duration-150 cursor-pointer text-left group"
                  title="Clique para ver a lista de atletas inativos"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-red-400 group-hover:scale-125 transition-transform" />
                    <span className="text-sm font-semibold text-gray-700 group-hover:text-red-700 transition-colors">Inativo</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-lg font-black text-gray-800 group-hover:text-red-700 transition-colors">
                      {athletes.filter(a => a.status === 'Inativo').length}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-gray-300 group-hover:text-red-600 transition-colors" />
                  </div>
                </button>

                {/* Afastado */}
                <button
                  type="button"
                  id="btn-group-afastados"
                  onClick={() => {
                    setAthleteGroupModal('afastados');
                    setGroupModalSearch('');
                  }}
                  className="flex items-center justify-between p-3.5 bg-white hover:bg-amber-50 active:scale-95 rounded-xl shadow-xs border border-amber-300/50 hover:border-amber-400 transition-all duration-150 cursor-pointer text-left group"
                  title="Clique para ver a lista de atletas afastados"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-400 group-hover:scale-125 transition-transform" />
                    <span className="text-sm font-semibold text-gray-700 group-hover:text-amber-800 transition-colors">Afastado</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-lg font-black text-gray-800 group-hover:text-amber-800 transition-colors">
                      {athletes.filter(a => a.status === 'Afastado').length}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 text-gray-300 group-hover:text-amber-700 transition-colors" />
                  </div>
                </button>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-amber-300 flex items-center justify-between text-right">
              <span className="text-[10px] font-medium text-amber-900/70">
                Toque no grupo para ver a lista
              </span>
              <span className="text-[10px] font-bold text-amber-800 uppercase">
                Total: {athletes.length} cadastrados
              </span>
            </div>
          </div>
        </div>

        {/* Athlete Photos Carousel Box (without title as requested) */}
        {athletes.filter(a => a.photoUrl && a.photoUrl.trim() !== '').length > 0 && (
          <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm mb-8 overflow-hidden relative">
            <div className="relative w-full overflow-hidden">
              {/* Fade overlays for premium visual scroll effect */}
              <div className="absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-white to-transparent pointer-events-none z-10" />
              <div className="absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-white to-transparent pointer-events-none z-10" />
              
              <div 
                ref={carouselRef}
                className="flex gap-4 overflow-x-auto py-1 no-scrollbar scroll-smooth"
                style={{ scrollbarWidth: 'none' }}
              >
                {[...athletes]
                  .filter(a => a.photoUrl && a.photoUrl.trim() !== '')
                  .sort((a, b) => {
                    const nameA = (a.nickname || a.name || '').trim().toLowerCase();
                    const nameB = (b.nickname || b.name || '').trim().toLowerCase();
                    return nameA.localeCompare(nameB, 'pt-BR');
                  })
                  .map((athlete: any) => (
                  <div 
                    key={athlete.id}
                    onClick={() => setSelectedAthletePhoto({ src: athlete.photoUrl, nickname: athlete.nickname || athlete.name, name: athlete.name })}
                    className="flex-shrink-0 w-24 h-24 rounded-2xl overflow-hidden relative cursor-pointer border-2 border-amber-200 bg-amber-50 hover:border-amber-500 hover:scale-105 active:scale-95 transition-all shadow-md group"
                    title={athlete.nickname || athlete.name}
                  >
                    <Image 
                      src={athlete.photoUrl} 
                      alt={athlete.nickname || athlete.name}
                      fill
                      className="object-cover object-top group-hover:scale-110 transition-transform duration-300"
                      referrerPolicy="no-referrer"
                    />
                    {/* Badge destacado no rodapé (substituindo o degradê por um efeito que ressalta o nome) */}
                    <div className="absolute bottom-1.5 inset-x-1 flex justify-center pointer-events-none">
                      <span className="text-[9px] font-black text-[#002874] bg-[#ffba00] px-2 py-0.5 rounded-md shadow-md truncate max-w-full uppercase tracking-wider border border-amber-400">
                        {athlete.nickname || athlete.name.split(' ')[0]}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
          {/* Adimplentes */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 flex flex-col h-[480px]">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold text-gray-900 flex items-center">
                 <User className="h-5 w-5 mr-2 text-green-500" /> Adimplentes
              </h3>
              <span className="text-xs font-medium text-green-600 bg-green-50 px-2 py-1 rounded-full">
                {compliantAthletes.length} Regulares
              </span>
            </div>
            <p className="text-[11px] text-green-700/80 mb-6 -mt-4 bg-green-50/30 p-2 rounded-lg border border-green-50">
              Atletas regulares, com pagamentos em dia até o {paymentDueLimit === currentMonth ? 'mês atual' : 'mês anterior (limite dia 09)'}.
            </p>
            <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar space-y-4">
              {compliantAthletes.length > 0 ? (
                compliantAthletes.map((athlete: any) => (
                  <div key={athlete.id} className="flex items-center justify-between p-3 bg-green-50/5 rounded-xl border border-green-200 hover:border-green-300 transition-colors">
                    <div className="flex items-center gap-3">
                      <div 
                        onClick={() => {
                          if (athlete.photoUrl) {
                            setLightboxPhoto({ src: athlete.photoUrl, name: athlete.nickname || athlete.name });
                          }
                        }}
                        className={`h-10 w-10 rounded-xl border border-gray-150 overflow-hidden bg-white shadow-sm flex-shrink-0 flex items-center justify-center ${athlete.photoUrl ? 'cursor-pointer hover:scale-[1.08] hover:shadow-md hover:border-[#0069d3]/40 active:scale-95 transition-all duration-200' : ''}`}
                        title={athlete.photoUrl ? "Visualizar foto" : undefined}
                      >
                        {athlete.photoUrl ? (
                          <div className="relative h-full w-full">
                            <Image 
                              src={athlete.photoUrl} 
                              alt={athlete.name}
                              fill
                              className="object-cover object-top"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                        ) : (
                          <div className="h-full w-full flex items-center justify-center bg-blue-50 text-[#002874] font-bold text-sm">
                            {athlete.name?.charAt(0) || 'A'}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col">
                        <span className="font-bold text-gray-800">{athlete.nickname || athlete.name}</span>
                        <span className="text-[10px] font-bold text-green-600/70 uppercase">
                          {athlete.paidRange}
                        </span>
                      </div>
                    </div>
                    <div className="text-right">
                       <CheckCircle2 className="h-5 w-5 text-green-500" />
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-gray-400 text-sm italic py-8">
                  <DollarSign className="h-8 w-8 mb-2 opacity-20" />
                  Nenhum atleta regular até {monthAbbr[paymentDueLimit - 1] || 'mês anterior'}.
                </div>
              )}
            </div>
          </div>

          {/* Inadimplentes */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 flex flex-col h-[480px]">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold text-gray-900 flex items-center">
                <User className="h-5 w-5 mr-2 text-red-500" /> Inadimplentes
              </h3>
              <span className="text-xs font-medium text-red-600 bg-red-50 px-2 py-1 rounded-full">
                {criticalAthletes.length} Pendentes
              </span>
            </div>
            <p className="text-[11px] text-gray-400 mb-6 -mt-4 bg-red-50/30 p-2 rounded-lg border border-red-50">
              Atletas irregulares com qualquer pendência até o {paymentDueLimit === currentMonth ? 'mês atual' : 'mês anterior (limite dia 09)'}.
            </p>
            <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar space-y-4">
              {criticalAthletes.length > 0 ? (
                criticalAthletes.map((athlete: any) => (
                  <div key={athlete.id} className="flex items-center justify-between p-3 bg-red-50/5 rounded-xl border border-red-200 hover:border-red-300 transition-colors">
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-gray-800">{athlete.nickname || athlete.name}</span>
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {athlete.pendingMonths.map((month: string) => (
                          <span key={month} className="text-[10px] font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded uppercase">
                            {month}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-gray-400 font-bold uppercase block">Total</span>
                      <span className="text-sm font-bold text-red-600">{athlete.pendingMonths.length}</span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex-1 flex items-center justify-center text-gray-400 text-sm italic">
                  Nenhum atleta com pendências críticas.
                </div>
              )}
            </div>
          </div>

          {/* Novatos */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 flex flex-col h-[480px]">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold text-gray-900 flex items-center">
                <UserPlus className="h-5 w-5 mr-2 text-[#0069d3]" /> Novatos
              </h3>
              <span className="text-xs font-medium text-[#0069d3] bg-blue-50 px-2 py-1 rounded-full">
                {newAthletes.length} Novos
              </span>
            </div>
            <p className="text-[11px] text-gray-400 mb-6 -mt-4 bg-blue-50/30 p-2 rounded-lg border border-blue-50">
              Atletas novatos com qualquer pendência até o {paymentDueLimit === currentMonth ? 'mês atual' : 'mês anterior (limite dia 09)'}.
            </p>
            <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar space-y-4">
              {newAthletes.length > 0 ? (
                newAthletes.map((athlete: any) => (
                  <div key={athlete.id} className="flex items-center justify-between p-3 bg-blue-50/5 rounded-xl border border-blue-200 hover:border-blue-300 transition-colors">
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-gray-800">{athlete.nickname || athlete.name}</span>
                        <span className="text-[10px] font-bold text-[#0069d3] bg-amber-50 px-2 py-0.5 rounded-md border border-amber-200">
                          {formatEntryDate(athlete.entryDate)}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {athlete.pendingMonths.map((month: string) => (
                          <span key={month} className="text-[10px] font-bold text-[#0069d3] bg-blue-50 px-1.5 py-0.5 rounded uppercase">
                            {month}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] text-gray-400 font-bold uppercase block">Total</span>
                      <span className="text-sm font-bold text-[#0069d3]">{athlete.pendingMonths.length}</span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex-1 flex items-center justify-center text-gray-400 text-sm italic">
                  Nenhum novato com pendências.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-8">
          {/* Presença (Relatório de Presença) */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 flex flex-col h-[480px]">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold text-gray-900 flex items-center">
                <Users className="h-5 w-5 mr-2 text-amber-500" /> Presença
              </h3>
              <span className="text-xs font-medium text-amber-600 bg-amber-50 px-2 py-1 rounded-full text-center">
                Últimos 4 Domingos
              </span>
            </div>
            <p className="text-[11px] text-gray-400 mb-6 -mt-4 bg-amber-50/30 p-2 rounded-lg border border-amber-100/50">
              Confira a frequência dos atletas nos últimos 4 babas.
            </p>
            <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                    <th className="pb-3 px-2">Atleta</th>
                    {lastFourSundays.map(s => (
                      <th key={s.toISOString()} className="pb-3 text-center px-1 font-black">{format(s, 'dd/MM')}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {[...athletes]
                    .filter(a => a.status !== 'Afastado' && a.status !== 'Inativo')
                    .sort((a, b) => (a.nickname || a.name).localeCompare(b.nickname || b.name))
                    .map(athlete => (
                    <tr key={athlete.id} className="hover:bg-gray-50 group">
                      <td className="py-2.5 px-2">
                        <span className="text-sm font-bold text-gray-800 line-clamp-1 group-hover:text-[#0069d3] transition-colors">
                          {athlete.nickname || athlete.name}
                        </span>
                      </td>
                      {lastFourSundays.map(sunday => {
                        const dateId = format(sunday, 'yyyy-MM-dd');
                        const isPresent = (attendance[dateId] || []).includes(athlete.id);
                        return (
                          <td key={dateId} className="py-2.5 text-center px-1">
                            {isPresent ? (
                              <div className="inline-flex items-center justify-center h-6 w-6 rounded-lg bg-green-100 text-green-600 border border-green-200">
                                <Check className="h-3 w-3 stroke-[4px]" />
                              </div>
                            ) : (
                              <div className="inline-flex items-center justify-center h-6 w-6 rounded-lg bg-red-50 text-red-300 border border-red-100 opacity-60">
                                <X className="h-3 w-3 stroke-[4px]" />
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>


          {/* Niver da Semana */}
          <div className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 h-[480px] flex flex-col">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold text-gray-900 flex items-center">
                <Cake className="h-5 w-5 mr-2 text-[#ffba00]" /> Niver da Semana
              </h3>
            </div>
            <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar">
              {weeklyBirthdays.length > 0 ? (
                <div className="grid grid-cols-2 gap-4 pb-2">
                  {weeklyBirthdays.map((athlete: any) => (
                    <div key={athlete.id} className="flex flex-col items-center p-4 bg-gradient-to-br from-amber-100 via-rose-50/70 to-orange-100/40 rounded-xl border border-amber-300/80 text-center relative">
                      {/* Festive balloons/confetti icon */}
                      <div className="absolute top-2.5 right-2.5 text-sm select-none">🎉</div>
                      <div className="absolute top-2.5 left-2.5 text-sm select-none">🎈</div>

                      {/* Photo in Top Center */}
                      <div 
                        onClick={() => {
                          if (athlete.photoUrl) {
                            setLightboxPhoto({ src: athlete.photoUrl, name: athlete.nickname || athlete.name });
                          }
                        }}
                        className={`h-16 w-16 rounded-xl border border-[#ffba00] overflow-hidden bg-white shadow-sm flex-shrink-0 mb-3 flex items-center justify-center ${athlete.photoUrl ? 'cursor-pointer hover:scale-[1.08] hover:shadow-md hover:border-[#ffba00]/80 active:scale-95 transition-all duration-200' : ''}`}
                        title={athlete.photoUrl ? "Visualizar foto" : undefined}
                      >
                        {athlete.photoUrl ? (
                          <div className="relative h-full w-full">
                            <Image 
                              src={athlete.photoUrl} 
                              alt={athlete.nickname || athlete.name}
                              fill
                              className="object-cover object-top"
                              referrerPolicy="no-referrer"
                            />
                          </div>
                        ) : (
                          <div className="h-full w-full flex items-center justify-center bg-blue-50 text-[#002874] font-bold text-xl">
                            {athlete.nickname?.charAt(0) || athlete.name.charAt(0)}
                          </div>
                        )}
                      </div>

                      <p className="font-black text-amber-950 leading-tight text-sm sm:text-base mb-3 truncate max-w-full drop-shadow-[0_0.5px_0.5px_rgba(255,255,255,0.8)]">
                        {athlete.nickname || athlete.name.split(' ')[0]}
                      </p>

                      {/* Birthday date at the bottom - Enlarged */}
                      <div className="mt-auto bg-[#0069d3] text-white px-3 py-1 rounded-full border border-blue-400 text-xs sm:text-sm font-black shadow-sm flex items-center gap-1">
                        <Cake className="h-3.5 w-3.5" />
                        <span>{String(athlete.birthdayDay).padStart(2, '0')}/{String(athlete.birthdayMonth).padStart(2, '0')}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-gray-400 text-sm italic h-full">
                  <Calendar className="h-8 w-8 mb-2 opacity-20" />
                  Nenhum aniversariante nesta semana.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Recent Transactions */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="p-6 border-b border-gray-200 flex justify-between items-center">
            <h3 className="text-lg font-bold text-gray-900">Transações Recentes</h3>
            <button 
              onClick={() => setIsStatementModalOpen(true)}
              className="px-4 py-2 bg-blue-50 text-[#002874] hover:bg-blue-100 rounded-xl text-sm font-bold transition-all flex items-center border border-blue-100 shadow-sm cursor-pointer hover:scale-105 active:scale-95 duration-200"
            >
              Extrato <ArrowRight className="h-4 w-4 ml-2" />
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-gray-50 text-gray-500 text-xs uppercase tracking-wider border-b border-gray-200">
                  <th className="px-6 py-4 font-medium">Data</th>
                  <th className="px-6 py-4 font-medium">Descrição</th>
                  <th className="px-6 py-4 font-medium text-right">Valor</th>
                  <th className="px-6 py-4 font-medium text-right">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {enrichedTransactions.slice(0, 5).map((t) => (
                  <tr key={t.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 text-sm text-gray-600">{format(new Date(t.date + 'T12:00:00'), 'dd/MM/yyyy')}</td>
                    <td className="px-6 py-4 text-sm text-gray-800">
                      <div className="flex flex-col">
                        <span>{t.description || '-'}</span>
                        {t.isMonthlyFee && t.athleteId && (
                          <span className="text-[10px] text-[#002874] font-bold uppercase">
                            Atleta: {athletes.find(a => a.id === t.athleteId)?.nickname || athletes.find(a => a.id === t.athleteId)?.name || 'Desconhecido'}
                            {t.referenceMonth && ` • Ref: ${monthAbbr[parseInt(t.referenceMonth) - 1]}`}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className={`px-6 py-4 text-sm font-bold text-right ${
                      t.type === 'income' ? 'text-[#002874]' : 'text-red-600'
                    }`}>
                      {t.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </td>
                    <td className={`px-6 py-4 text-sm font-bold text-right ${
                      t.runningBalance >= 0 ? 'text-emerald-600' : 'text-red-600'
                    }`}>
                      {t.runningBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
                {transactions.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-12 text-center text-gray-500">Nenhuma transação encontrada.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </main>

      {/* Transaction Statement Modal */}
      {isStatementModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-3xl w-full max-w-4xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col border border-gray-300">
            <div className="p-6 border-b border-gray-200 flex flex-col sm:flex-row justify-between items-start sm:items-center bg-gray-50 gap-4">
              <div>
                <h3 className="text-xl font-bold text-gray-800">Extrato</h3>
                <p className="text-sm text-gray-500">Histórico completo de entradas e saídas</p>
              </div>
              <div className="flex items-center gap-4 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input 
                    type="text"
                    placeholder="Filtrar transações..."
                    value={statementSearchTerm}
                    onChange={(e) => setStatementSearchTerm(e.target.value)}
                    className="w-full pl-10 pr-4 py-2 bg-white border-2 border-[#002874] rounded-xl text-sm focus:ring-2 focus:ring-[#0069d3] outline-none transition-all"
                  />
                </div>
                <button onClick={() => { setIsStatementModalOpen(false); setStatementSearchTerm(''); }} className="text-gray-400 hover:text-gray-600 p-2 cursor-pointer hover:scale-110 active:scale-90 transition-all duration-200">
                  <X className="h-6 w-6" />
                </button>
              </div>
            </div>
            
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-300">
                <thead className="bg-gray-50">
                  <tr className="border-b border-gray-200">
                    <th className="px-4 sm:px-6 py-4 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Data</th>
                    <th className="px-2 py-4 text-center text-xs font-bold text-gray-500 uppercase tracking-wider w-16">CP</th>
                    <th className="px-4 sm:px-6 py-4 text-left text-xs font-bold text-gray-500 uppercase tracking-wider">Descrição</th>
                    <th className="px-4 sm:px-6 py-4 text-right text-xs font-bold text-gray-500 uppercase tracking-wider">Valor</th>
                    <th className="px-4 sm:px-6 py-4 text-right text-xs font-bold text-gray-500 uppercase tracking-wider">Saldo</th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-gray-300">
                  {enrichedTransactions
                    .filter(t => {
                      const term = statementSearchTerm.toLowerCase();
                      const desc = (t.description || '').toLowerCase();
                      const cat = (t.category || '').toLowerCase();
                      
                      let athleteMatch = false;
                      let refMonthMatch = false;
                      
                      if (t.isMonthlyFee && t.athleteId) {
                        const athlete = athletes.find(a => a.id === t.athleteId);
                        if (athlete) {
                          const name = (athlete.name || '').toLowerCase();
                          const nickname = (athlete.nickname || '').toLowerCase();
                          athleteMatch = name.includes(term) || nickname.includes(term);
                        }
                        
                        if (t.referenceMonth) {
                          const monthIdx = parseInt(t.referenceMonth) - 1;
                          if (monthIdx >= 0 && monthIdx < 12) {
                            const abbr = monthAbbr[monthIdx].toLowerCase();
                            const fullMonths = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
                            const full = fullMonths[monthIdx];
                            refMonthMatch = abbr.includes(term) || full.includes(term);
                          }
                        }
                      }
                      
                      return desc.includes(term) || cat.includes(term) || athleteMatch || refMonthMatch;
                    })
                    .map(t => (
                      <tr key={t.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 sm:px-6 py-4 whitespace-nowrap text-sm text-gray-600">{format(new Date(t.date + 'T12:00:00'), 'dd/MM/yyyy')}</td>
                        <td className="px-2 py-4 text-center">
                          {t.externalLink ? (
                            <a 
                              href={t.externalLink} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center p-1.5 bg-blue-50 text-[#002874] rounded-lg hover:bg-blue-100 transition-colors border border-blue-100"
                              title="Ver Comprovante"
                            >
                              <FileSearch className="h-4 w-4" />
                            </a>
                          ) : (
                            <span className="text-gray-200">-</span>
                          )}
                        </td>
                        <td className="px-4 sm:px-6 py-4 text-sm text-gray-800">
                          <div className="flex flex-col">
                            <span>{t.description || '-'}</span>
                            {t.isMonthlyFee && t.athleteId && (
                              <span className="text-[10px] text-[#002874] font-bold uppercase">
                                Atleta: {athletes.find(a => a.id === t.athleteId)?.nickname || athletes.find(a => a.id === t.athleteId)?.name || 'Desconhecido'}
                                {t.referenceMonth && ` • Ref: ${monthAbbr[parseInt(t.referenceMonth) - 1]}`}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={`px-4 sm:px-6 py-4 whitespace-nowrap text-sm font-bold text-right ${
                          t.type === 'income' ? 'text-[#002874]' : 'text-red-600'
                        }`}>
                          {t.amount.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </td>
                        <td className={`px-4 sm:px-6 py-4 whitespace-nowrap text-sm font-bold text-right ${
                          t.runningBalance >= 0 ? 'text-emerald-600' : 'text-red-600'
                        }`}>
                          {t.runningBalance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            
            <div className="p-6 bg-gray-50 border-t border-gray-200 flex justify-end">
              <button 
                onClick={() => setIsStatementModalOpen(false)}
                className="px-6 py-2 bg-black text-white rounded-xl font-bold hover:bg-gray-800 transition-all cursor-pointer hover:scale-105 active:scale-95 duration-200"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rules Modal */}
      {isRulesModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div 
            onClick={(e) => e.stopPropagation()} 
            className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col border border-gray-300 animate-in zoom-in-95 duration-200"
          >
            {/* Modal Header */}
            <div className="p-6 border-b border-gray-200 flex justify-between items-center bg-gray-50">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-[#002874]/10 text-[#002874] rounded-xl">
                  <FileText className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900">Regras do Baba</h3>
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Regulamento Interno - Baba das Seis</p>
                </div>
              </div>
              <button 
                onClick={() => setIsRulesModalOpen(false)} 
                className="text-gray-400 hover:text-gray-600 p-2 cursor-pointer hover:scale-110 active:scale-90 transition-all duration-200"
                title="Fechar"
              >
                <X className="h-6 w-6" />
              </button>
            </div>
            
            {/* Modal Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar text-sm text-gray-700 leading-relaxed">
              <div className="space-y-3.5">
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 1º</strong>
                  Só poderá jogar atletas escritos no Grupo Baba das Seis.
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 2º</strong>
                  Não é permitido, participar de qualquer baba, o atleta que apresentar qualquer indício de embriaguez.
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 3º</strong>
                  Estará sujeito a punições, o atleta que fizer críticas a diretoria do grupo ou ao presente regulamento.
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 4º</strong>
                  Cada atleta, com exceção da diretoria, deverá contribuir mensalmente, com um valor ora acordado, tendo como base o dia 10 (dez) de cada mês. O mesmo poderá ser automaticamente desligado caso apresente 2 (dois) meses de inadimplência.
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 5º</strong>
                  O atleta poderá ser automaticamente desligado caso apresente ausência em quatro babas consecutivos.
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 6º</strong>
                  Para participar de cada baba, é obrigatório colocar o nome na relação de presença do dia, até as <span className="font-extrabold text-[#002874]">06:15h (Seis horas e quinze minutos) em ponto!</span>
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 7º</strong>
                  O atleta que agredir moralmente o companheiro, será julgado e punido.
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 8º</strong>
                  O atleta que agredir fisicamente o companheiro, será automaticamente desligado.
                </div>
                
                <div className="p-3 bg-amber-50/50 rounded-xl border border-amber-100">
                  <strong className="text-amber-900 font-bold block mb-1.5">Art. 9º</strong>
                  O atleta que receber cartão amarelo:
                  <ul className="list-disc pl-5 mt-1.5 space-y-1 text-gray-700">
                    <li><span className="font-semibold text-gray-900">1º Cartão Amarelo:</span> Descansa 5 (cinco) minutos</li>
                    <li><span className="font-semibold text-gray-900">2º Cartão Amarelo:</span> Descansa 10 (dez) minutos</li>
                    <li><span className="font-semibold text-gray-900">3º Cartão Amarelo:</span> Descansa 15 (quinze) minutos</li>
                  </ul>
                  <p className="mt-2 text-xs italic text-amber-800 font-semibold bg-white p-2 rounded border border-amber-100">
                    Obs.: Caso o árbitro julgue o lance procedente a vermelho, assim será feito!
                  </p>
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 10º</strong>
                  O atleta que receber cartão vermelho, cumprirá suspensão automática de 1 (um) baba. O mesmo será julgado se necessário.
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 11º</strong>
                  O atleta que entrar na partida até 10 (dez) minutos do primeiro tempo, entrará no sorteio do segundo tempo.
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 12º</strong>
                  Só poderá jogar o atleta que estiver devidamente uniformizado.
                </div>
                
                <div className="p-3 bg-gray-50 rounded-xl border border-gray-100">
                  <strong className="text-gray-900 font-bold block mb-1">Art. 13º</strong>
                  O baba deverá ser dividido pelos responsáveis do dia e entregue até as 5:50h. A escolha dos reservas acontece no intervalo entre os tempos!
                </div>
              </div>
              
              <div className="mt-6 pt-4 border-t border-gray-100 flex flex-col gap-2">
                <div className="p-3 bg-blue-50 text-blue-800 rounded-xl text-xs font-semibold text-center border border-blue-100">
                  Qualquer alteração no regulamento interno será imediatamente informada!!
                </div>
                <div className="text-right text-[11px] text-gray-400 font-medium">
                  Última alteração: 13/07/2026 às 17:55
                </div>
              </div>
            </div>
            
            {/* Modal Footer */}
            <div className="p-6 bg-gray-50 border-t border-gray-200 flex justify-end">
              <button 
                onClick={() => setIsRulesModalOpen(false)}
                className="px-6 py-2 bg-black text-white rounded-xl font-bold hover:bg-gray-800 transition-all cursor-pointer hover:scale-105 active:scale-95 duration-200"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox Modal */}
      {lightboxPhoto && (
        <div 
          onClick={() => setLightboxPhoto(null)} 
          className="fixed inset-0 bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center z-[100] p-4 cursor-zoom-out animate-in fade-in duration-200"
        >
          <div className="absolute top-4 right-4 z-[110]">
            <button 
              onClick={() => setLightboxPhoto(null)} 
              className="p-3 bg-white/10 hover:bg-white/20 active:scale-90 text-white rounded-full transition-all duration-150 cursor-pointer shadow-lg backdrop-blur-sm border border-white/10"
              title="Fechar"
            >
              <X className="h-6 w-6" />
            </button>
          </div>
          
          <div 
            onClick={(e) => e.stopPropagation()} 
            className="relative max-w-sm w-full bg-white rounded-3xl overflow-hidden shadow-2xl border border-gray-200 p-3.5 flex flex-col cursor-default animate-in zoom-in-95 duration-200"
          >
            <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-gray-950 border border-gray-100">
              <Image 
                src={lightboxPhoto.src} 
                alt={lightboxPhoto.name}
                fill
                className="object-cover object-top"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="pt-4 pb-2 px-3 flex flex-col items-center text-center">
              <h4 className="text-xl font-black text-gray-900">{lightboxPhoto.name}</h4>
              <p className="text-xs text-gray-400 font-bold uppercase tracking-wider mt-1">Atleta Adimplente</p>
            </div>
          </div>
        </div>
      )}

      {/* Selected Athlete Photo Modal */}
      {selectedAthletePhoto && (
        <div 
          onClick={() => setSelectedAthletePhoto(null)} 
          className="fixed inset-0 bg-black/75 backdrop-blur-sm flex flex-col items-center justify-center z-[110] p-4 cursor-zoom-out animate-in fade-in duration-200"
        >
          <div className="absolute top-4 right-4 z-[120]">
            <button 
              onClick={() => setSelectedAthletePhoto(null)} 
              className="p-3 bg-white/10 hover:bg-white/20 active:scale-90 text-white rounded-full transition-all duration-150 cursor-pointer shadow-lg backdrop-blur-sm border border-white/10"
              title="Fechar"
            >
              <X className="h-6 w-6" />
            </button>
          </div>
          
          <div 
            onClick={(e) => e.stopPropagation()} 
            className="relative max-w-sm w-full bg-white rounded-3xl overflow-hidden shadow-2xl border border-gray-200 p-4 flex flex-col cursor-default animate-in zoom-in-95 duration-200"
          >
            <div className="relative aspect-square w-full rounded-2xl overflow-hidden bg-gray-950 border border-gray-100 shadow-inner">
              <Image 
                src={selectedAthletePhoto.src} 
                alt={selectedAthletePhoto.nickname || selectedAthletePhoto.name}
                fill
                className="object-cover object-top"
                referrerPolicy="no-referrer"
              />
            </div>
            <div className="pt-4 pb-2 px-3 flex flex-col items-center text-center">
              <h4 className="text-2xl font-black text-[#002874]">{selectedAthletePhoto.nickname || selectedAthletePhoto.name}</h4>
              {selectedAthletePhoto.nickname && selectedAthletePhoto.nickname !== selectedAthletePhoto.name && (
                <p className="text-xs text-gray-400 font-bold uppercase tracking-wider mt-1">{selectedAthletePhoto.name}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Athlete Group List Modal (Popup dos Atletas por Grupo) */}
      {athleteGroupModal && (
        <div 
          onClick={() => setAthleteGroupModal(null)}
          className="fixed inset-0 bg-black/70 backdrop-blur-xs flex items-center justify-center z-[100] p-4 animate-in fade-in duration-200"
          id="modal-athlete-group"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[85vh] animate-in zoom-in-95 duration-200"
          >
            {/* Modal Header */}
            <div className="p-5 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-[#002874] text-[#ffba00] rounded-xl shadow-xs">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-black text-gray-900">
                      {groupConfig[athleteGroupModal].title}
                    </h3>
                    <span className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full border ${groupConfig[athleteGroupModal].tagColor}`}>
                      {totalInGroup}
                    </span>
                  </div>
                </div>
              </div>

              <button 
                type="button"
                onClick={() => setAthleteGroupModal(null)}
                className="text-gray-400 hover:text-gray-700 p-2 rounded-xl hover:bg-gray-200/60 transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Quick Search */}
            {totalInGroup > 5 && (
              <div className="p-3 border-b border-gray-100 bg-white">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                  <input 
                    type="text"
                    value={groupModalSearch}
                    onChange={(e) => setGroupModalSearch(e.target.value)}
                    placeholder="Filtrar por nome..."
                    className="w-full pl-9 pr-8 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs sm:text-sm focus:ring-2 focus:ring-[#0069d3] focus:bg-white outline-none transition-all"
                  />
                  {groupModalSearch && (
                    <button 
                      type="button"
                      onClick={() => setGroupModalSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Athlete Names List */}
            <div className="p-4 overflow-y-auto max-h-[60vh] space-y-1.5 divide-y divide-gray-50">
              {groupAthletes.length > 0 ? (
                groupAthletes.map((athlete: any, idx: number) => {
                  const athleteDisplayName = (athlete.nickname || athlete.name || 'Sem nome').trim();
                  const athleteFullName = athlete.name && athlete.name.trim();
                  const hasFullName = athlete.nickname && athleteFullName && athlete.nickname !== athleteFullName;

                  return (
                    <div 
                      key={athlete.id || idx}
                      className="flex items-center gap-3 py-2 px-2.5 rounded-xl hover:bg-gray-50 transition-colors"
                    >
                      <span className="flex-shrink-0 w-6 h-6 rounded-full bg-gray-100 text-gray-500 font-bold text-xs flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-bold text-gray-800 text-sm sm:text-base truncate">
                          {athleteDisplayName}
                        </p>
                        {hasFullName && (
                          <p className="text-xs text-gray-400 truncate">
                            {athleteFullName}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-8 text-gray-400">
                  <User className="h-8 w-8 mx-auto mb-2 opacity-40" />
                  <p className="text-xs sm:text-sm">
                    {groupModalSearch ? 'Nenhum atleta encontrado.' : 'Nenhum atleta neste grupo.'}
                  </p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 bg-gray-50 border-t border-gray-100 flex items-center justify-between">
              <span className="text-xs text-gray-400 font-medium">
                {groupAthletes.length} {groupAthletes.length === 1 ? 'atleta' : 'atletas'}
              </span>
              <button 
                type="button"
                onClick={() => setAthleteGroupModal(null)}
                className="px-4 py-1.5 bg-[#002874] hover:bg-[#002874]/90 text-white rounded-xl text-xs font-bold transition-all cursor-pointer shadow-xs active:scale-95"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Financial Breakdown Modal (Entradas / Saídas por Categoria) */}
      {financialModalType && (
        <div
          onClick={() => setFinancialModalType(null)}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[100] p-4 animate-in fade-in duration-200"
          id="modal-financial-breakdown"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-3xl rounded-3xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200"
          >
            {/* Modal Header */}
            <div className={`p-5 sm:p-6 border-b flex items-start sm:items-center justify-between gap-4 ${
              financialModalType === 'income'
                ? 'bg-gradient-to-r from-[#002874]/5 via-[#0069d3]/10 to-white border-blue-100'
                : 'bg-gradient-to-r from-red-50 via-red-50/70 to-white border-red-100'
            }`}>
              <div className="flex items-center gap-3">
                <div className={`p-2.5 rounded-2xl shadow-sm ${
                  financialModalType === 'income'
                    ? 'bg-[#0069d3] text-white'
                    : 'bg-red-600 text-white'
                }`}>
                  {financialModalType === 'income' ? (
                    <TrendingUp className="h-6 w-6" />
                  ) : (
                    <TrendingDown className="h-6 w-6" />
                  )}
                </div>
                <div>
                  <h3 className="text-lg sm:text-xl font-black text-gray-900">
                    {financialModalType === 'income' ? 'Entradas por Categoria' : 'Saídas por Categoria'}
                  </h3>
                  <p className="text-xs sm:text-sm text-gray-500">
                    {financialModalType === 'income'
                      ? 'Detalhamento completo de tudo que entrou, separado por categoria'
                      : 'Detalhamento completo de tudo que saiu, separado por categoria'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setFinancialModalType(null)}
                className="text-gray-400 hover:text-gray-700 p-2 rounded-xl hover:bg-gray-200/60 transition-colors cursor-pointer"
                title="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Summary Strip & Search */}
            <div className="p-4 sm:px-6 bg-gray-50/70 border-b border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-4">
                <div>
                  <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                    {financialModalSearch.trim() ? 'Total Filtrado' : (financialModalType === 'income' ? 'Total de Entradas' : 'Total de Saídas')}
                  </span>
                  <span className={`text-xl sm:text-2xl font-black tabular-nums ${
                    financialModalType === 'income' ? 'text-[#002874]' : 'text-red-600'
                  }`}>
                    R$ {financialModalData.filteredTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="h-8 w-px bg-gray-200" />
                <div className="text-xs text-gray-500">
                  <p className="font-bold text-gray-700">
                    {financialModalData.categories.length} {financialModalData.categories.length === 1 ? 'categoria' : 'categorias'}
                  </p>
                  <p>
                    {financialModalData.filteredCount} {financialModalData.filteredCount === 1 ? 'lançamento' : 'lançamentos'}
                  </p>
                </div>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
                <input
                  type="text"
                  value={financialModalSearch}
                  onChange={(e) => setFinancialModalSearch(e.target.value)}
                  placeholder="Filtrar categoria, descrição..."
                  className="w-full pl-9 pr-8 py-2 bg-white border border-gray-300 rounded-xl text-xs sm:text-sm focus:ring-2 focus:ring-[#0069d3] focus:border-transparent outline-none transition-all"
                />
                {financialModalSearch && (
                  <button
                    type="button"
                    onClick={() => setFinancialModalSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1 cursor-pointer"
                    title="Limpar busca"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Category Sections */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 custom-scrollbar bg-gray-50/40">
              {financialModalData.categories.length > 0 ? (
                financialModalData.categories.map((cat) => {
                  const isCollapsed = !!collapsedCategories[cat.key];
                  return (
                    <div
                      key={cat.key}
                      className="bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden"
                    >
                      {/* Category Header */}
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedCategories((prev) => ({
                            ...prev,
                            [cat.key]: !prev[cat.key],
                          }))
                        }
                        className="w-full p-4 flex flex-col gap-2 hover:bg-gray-50/80 transition-colors text-left cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-3 w-full">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={`p-1.5 rounded-lg shrink-0 ${
                              financialModalType === 'income'
                                ? 'bg-[#0069d3]/10 text-[#0069d3]'
                                : 'bg-red-100 text-red-600'
                            }`}>
                              <Tag className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black text-gray-900 text-sm sm:text-base truncate">
                                  {cat.name}
                                </span>
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                                  {cat.athleteGroups
                                    ? `${cat.athleteGroups.length} ${cat.athleteGroups.length === 1 ? 'atleta' : 'atletas'} • ${cat.items.length} ${cat.items.length === 1 ? 'lançamento' : 'lançamentos'}`
                                    : `${cat.items.length} ${cat.items.length === 1 ? 'item' : 'itens'}`}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <div className="text-right">
                              <span className={`block text-sm sm:text-base font-black tabular-nums ${
                                financialModalType === 'income' ? 'text-[#002874]' : 'text-red-600'
                              }`}>
                                R$ {cat.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                              </span>
                              <span className="block text-[10px] font-bold text-gray-400">
                                {cat.percentage.toFixed(1)}% do total
                              </span>
                            </div>
                            {isCollapsed ? (
                              <ChevronRight className="h-4 w-4 text-gray-400" />
                            ) : (
                              <ChevronDown className="h-4 w-4 text-gray-400" />
                            )}
                          </div>
                        </div>

                        {/* Share progress bar */}
                        <div className="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              financialModalType === 'income' ? 'bg-[#0069d3]' : 'bg-red-500'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(2, cat.percentage))}%` }}
                          />
                        </div>
                      </button>

                      {/* Category Items List */}
                      {!isCollapsed && (
                        <div className="border-t border-gray-100 divide-y divide-gray-100">
                          {cat.athleteGroups ? (
                            cat.athleteGroups.map((group) => {
                              const athleteExpandKey = `${cat.key}:${group.athleteKey}`;
                              const isAthleteExpanded = !!expandedAthletes[athleteExpandKey];

                              return (
                                <div key={group.athleteKey} className="bg-white">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedAthletes((prev) => ({
                                        ...prev,
                                        [athleteExpandKey]: !prev[athleteExpandKey],
                                      }))
                                    }
                                    className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-blue-50/40 transition-colors text-left cursor-pointer"
                                  >
                                    <div className="flex items-center gap-3 min-w-0 flex-1">
                                      <div className="h-9 w-9 rounded-xl border border-gray-200 overflow-hidden bg-blue-50 text-[#002874] shrink-0 flex items-center justify-center font-black text-xs">
                                        {group.photoUrl ? (
                                          <div className="relative h-full w-full">
                                            <Image
                                              src={group.photoUrl}
                                              alt={group.displayName}
                                              fill
                                              className="object-cover object-top"
                                              referrerPolicy="no-referrer"
                                            />
                                          </div>
                                        ) : group.athleteKey === '__sem_atleta__' ? (
                                          <User className="h-4 w-4 text-gray-400" />
                                        ) : (
                                          group.displayName.charAt(0).toUpperCase()
                                        )}
                                      </div>

                                      <div className="min-w-0 flex-1">
                                        <div className="flex items-center gap-2 flex-wrap">
                                          <span className="text-sm font-bold text-gray-900 truncate">
                                            {group.displayName}
                                          </span>
                                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                                            {group.items.length} {group.items.length === 1 ? 'mensalidade' : 'mensalidades'}
                                          </span>
                                        </div>
                                        {group.fullName && (
                                          <p className="text-[11px] text-gray-400 truncate">
                                            {group.fullName}
                                          </p>
                                        )}
                                        {group.months.length > 0 && (
                                          <div className="flex flex-wrap gap-1 mt-1.5">
                                            {group.months.map((m) => (
                                              <span
                                                key={m}
                                                className="text-[10px] font-bold text-[#0069d3] bg-[#0069d3]/10 px-1.5 py-0.5 rounded uppercase"
                                              >
                                                {monthAbbr[m - 1]}
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    </div>

                                    <div className="flex items-center gap-2.5 shrink-0">
                                      <span className="text-sm font-black tabular-nums text-[#002874]">
                                        R$ {group.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                      </span>
                                      {isAthleteExpanded ? (
                                        <ChevronDown className="h-4 w-4 text-gray-400" />
                                      ) : (
                                        <ChevronRight className="h-4 w-4 text-gray-400" />
                                      )}
                                    </div>
                                  </button>

                                  {isAthleteExpanded && (
                                    <div className="bg-blue-50/25 border-t border-gray-100 divide-y divide-gray-100/80 pl-6 sm:pl-14 pr-4">
                                      {group.items.map((t: any) => {
                                        let formattedDate = '-';
                                        if (t.date) {
                                          try {
                                            formattedDate = format(new Date(t.date + 'T12:00:00'), 'dd/MM/yyyy');
                                          } catch {
                                            formattedDate = String(t.date);
                                          }
                                        }
                                        const refMonthIdx = t.referenceMonth ? parseInt(t.referenceMonth, 10) - 1 : -1;
                                        const refMonthLabel = refMonthIdx >= 0 && refMonthIdx < 12 ? monthAbbr[refMonthIdx] : null;

                                        return (
                                          <div
                                            key={t.id}
                                            className="py-2.5 flex items-center justify-between gap-3 text-xs"
                                          >
                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                              <span className="font-mono font-semibold text-gray-500 bg-white border border-gray-200 px-2 py-0.5 rounded shrink-0">
                                                {formattedDate}
                                              </span>
                                              {refMonthLabel && (
                                                <span className="text-[10px] font-black text-[#002874] bg-blue-100 px-1.5 py-0.5 rounded uppercase shrink-0">
                                                  Ref: {refMonthLabel}
                                                </span>
                                              )}
                                              <span className="text-gray-700 font-medium truncate">
                                                {t.description || cat.name}
                                              </span>
                                            </div>

                                            <div className="flex items-center gap-2 shrink-0">
                                              {t.externalLink && (
                                                <a
                                                  href={t.externalLink}
                                                  target="_blank"
                                                  rel="noopener noreferrer"
                                                  className="inline-flex items-center justify-center p-1 bg-white text-[#002874] rounded-md hover:bg-blue-100 transition-colors border border-blue-200"
                                                  title="Ver Comprovante"
                                                >
                                                  <FileSearch className="h-3.5 w-3.5" />
                                                </a>
                                              )}
                                              <span className="font-bold tabular-nums text-[#002874]">
                                                R$ {(t.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                              </span>
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          ) : (
                            cat.items.map((t: any) => {
                              const athlete = t.athleteId ? athletes.find((a) => a.id === t.athleteId) : null;
                              let formattedDate = '-';
                              if (t.date) {
                                try {
                                  formattedDate = format(new Date(t.date + 'T12:00:00'), 'dd/MM/yyyy');
                                } catch {
                                  formattedDate = String(t.date);
                                }
                              }

                              return (
                                <div
                                  key={t.id}
                                  className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-gray-50/70 transition-colors"
                                >
                                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                                    <span className="text-xs font-mono font-semibold text-gray-500 bg-gray-100 px-2 py-1 rounded-md shrink-0">
                                      {formattedDate}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <p className="text-sm font-semibold text-gray-800 break-words">
                                        {t.description || cat.name}
                                      </p>
                                      {(athlete || t.referenceMonth) && (
                                        <p className="text-[11px] text-[#002874] font-bold uppercase mt-0.5">
                                          {athlete ? `Atleta: ${athlete.nickname || athlete.name}` : ''}
                                          {athlete && t.referenceMonth ? ' • ' : ''}
                                          {t.referenceMonth && monthAbbr[parseInt(t.referenceMonth, 10) - 1]
                                            ? `Ref: ${monthAbbr[parseInt(t.referenceMonth, 10) - 1]}`
                                            : ''}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2.5 shrink-0">
                                    {t.externalLink && (
                                      <a
                                        href={t.externalLink}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center justify-center p-1.5 bg-blue-50 text-[#002874] rounded-lg hover:bg-blue-100 transition-colors border border-blue-100"
                                        title="Ver Comprovante"
                                      >
                                        <FileSearch className="h-3.5 w-3.5" />
                                      </a>
                                    )}
                                    <span className={`text-sm font-black tabular-nums ${
                                      financialModalType === 'income' ? 'text-[#002874]' : 'text-red-600'
                                    }`}>
                                      R$ {(t.amount || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                                    </span>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="bg-white rounded-2xl border border-gray-200 p-10 text-center text-gray-400">
                  <DollarSign className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm font-medium">
                    {financialModalSearch.trim()
                      ? 'Nenhum lançamento encontrado para este filtro.'
                      : financialModalType === 'income'
                        ? 'Nenhuma entrada registrada até o momento.'
                        : 'Nenhuma saída registrada até o momento.'}
                  </p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 sm:px-6 bg-gray-50 border-t border-gray-200 flex items-center justify-between">
              <span className="text-xs text-gray-400 font-medium">
                Toque em uma categoria para recolher ou expandir os itens
              </span>
              <button
                type="button"
                onClick={() => setFinancialModalType(null)}
                className="px-5 py-2 bg-[#002874] hover:bg-[#002874]/90 text-white rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer shadow-xs active:scale-95"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Athletes Modal */}
      {/* Removed as per request */}

    </div>
  );
}
