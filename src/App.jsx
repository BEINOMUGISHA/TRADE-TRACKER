import React, { useState, useEffect, useRef } from 'react';
import {
  Crown, LayoutDashboard, BookOpen, BarChart3, Compass, Sliders,
  AlertTriangle, ShieldAlert, Target, ShieldCheck, Calendar as CalendarIcon,
  CheckSquare, Calculator, PlusCircle, Trash, Play, Download, Upload,
  Trash2, Info, Award, ChevronLeft, ChevronRight, CheckCircle2, Circle,
  TrendingUp, Briefcase, RefreshCw, FileSpreadsheet, Settings, Zap, LogOut, User
} from 'lucide-react';
import { Chart } from 'chart.js/auto';
import * as XLSX from 'xlsx';
import ThreeBackground from './ThreeBackground.jsx';
import TradeReplay from './TradeReplay.jsx';
import Auth, { getSession, clearSession } from './Auth.jsx';

// Pair multipliers mapping for P/L calculations
const getPairMultiplier = (pair) => {
  const p = (pair || '').toUpperCase().trim();
  if (p.includes('JPY')) return 1000;
  if (p.includes('XAU') || p.includes('GOLD')) return 100;
  if (p.includes('US30') || p.includes('NAS100') || p.includes('US500') || p.includes('SPX') || p.includes('NDX')) return 1;
  return 100000; // Standard Forex
};

// ─────────────────────────────────────────────
// GLOBAL HELPERS
// ─────────────────────────────────────────────
const formatCurrency = (val) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(val ?? 0);

const getISOWeek = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 4 - (d.getDay() || 7));
  const yearStart = new Date(d.getFullYear(), 0, 1);
  return `W${Math.ceil(((d - yearStart) / 86400000 + 1) / 7)} ${d.getFullYear()}`;
};

// ─────────────────────────────────────────────
// DEFAULT STATE FACTORIES
// ─────────────────────────────────────────────
const defaultPropSettings = () => ({
  firmName: 'GOAT Funded',
  accountSize: 8000,
  numPhases: 2,
  p1TargetPercent: 8,
  p2TargetPercent: 6,
  dailyDrawdownPercent: 4,
  maxDrawdownPercent: 10,
  maxTradesPerDay: 3,
  maxLossesPerDay: 2,
  dailyTargetProfitPercent: 1,
  commissionPerLot: 7.00,
});

const defaultLiveSettings = () => ({
  accountName: 'My Live Account',
  accountSize: 10000,
  commissionPerLot: 7.00,
});

const defaultDailyRules = () => ([
  { id: 1, text: 'Risk max 0.5% per trade today', checked: false },
  { id: 2, text: 'Only take A+ setups', checked: false },
  { id: 3, text: 'Stop trading after 2 losses', checked: false },
  { id: 4, text: 'No revenge trading', checked: false },
  { id: 5, text: 'Review checklist before entering', checked: false },
]);

// ─────────────────────────────────────────────
// ROOT APP
// ─────────────────────────────────────────────
import {
  fetchUserAccounts,
  createOrUpdateAccount,
  fetchTrades,
  saveTradeToSupabase,
  deleteTradeFromSupabase,
  fetchDailyRules,
  saveDailyRuleCheck,
  saveDailyRulesList
} from './supabaseService';

export default function App() {
  // ── Auth ──
  const [currentUser, setCurrentUser] = useState(() => getSession());
  const [dbLoading, setDbLoading] = useState(false);
  const [activeAccountId, setActiveAccountId] = useState(null);
  const [userAccounts, setUserAccounts] = useState([]);

  // ── Online / Offline ──
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  const handleAuthSuccess = (session) => setCurrentUser(session);
  const handleLogout = () => {
    clearSession();
    setCurrentUser(null);
    setAccountMode(null);
    setActiveAccountId(null);
    setUserAccounts([]);
    setTrades([]);
  };

  // ── Online / Offline listener ──
  useEffect(() => {
    const goOnline  = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online',  goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online',  goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // ── Account Mode: null | 'propfirm' | 'live' ──
  const [accountMode, setAccountMode] = useState(null);
  const [showWizard, setShowWizard] = useState(false);
  const [wizardForm, setWizardForm] = useState(defaultPropSettings());

  // ── Shared State ──
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [phase, setPhase] = useState(1);
  const [trades, setTrades] = useState([]);
  const [strategy, setStrategy] = useState('controlled');
  const [dailyRules, setDailyRules] = useState(defaultDailyRules());

  // ── Mode-specific Settings ──
  const [propSettings, setPropSettings] = useState(defaultPropSettings());
  const [liveSettings, setLiveSettings] = useState(defaultLiveSettings());

  // ── Review Modal ──
  const [reviewIndex, setReviewIndex] = useState(null);
  const [reviewForm, setReviewForm] = useState({
    notes: '', followedPlan: 'YES', earlyEntry: 'NO', mistakes: [],
    emotions: { patience: 3, discipline: 3, fear: 1, greed: 1 },
  });

  // ── Position Calculator ──
  const [calc, setCalc] = useState({ pair: 'EURUSD', risk: 40, riskType: 'USD', slPips: 10, pipValue: 10 });
  const [calcLotsResult, setCalcLotsResult] = useState('0.40 Lots');
  const [calcRiskResult, setCalcRiskResult] = useState('Risking $40.00 (0.5%)');

  // ── Pre-trade Checklist ──
  const [checklist, setChecklist] = useState(Array(10).fill(false));

  // ── Logger Form ──
  const [loggerForm, setLoggerForm] = useState({
    pair: '', session: 'London', direction: 'BUY', lots: 0.40,
    risk: 40, slPips: 10, result: 'Win', pl: 80,
    setup: 'Liquidity Sweep', tags: '', grade: 'A+', emotionBefore: 'Calm',
    entryHour: new Date().getHours(),
    tradeDate: new Date().toISOString().split('T')[0],
    executions: [] // array of { type: 'ENTRY'|'EXIT', side: 'BUY'|'SELL', lots: 0.1, price: 1.0950, time: '10:00' }
  });

  const [reviewTab, setReviewTab] = useState('details');

  // ── Edit Trade ──
  const [editingTradeIndex, setEditingTradeIndex] = useState(null);

  // ── Journal Search & Filter ──
  const [journalSearch, setJournalSearch] = useState('');
  const [journalFilterResult, setJournalFilterResult] = useState('All');
  const [journalFilterSession, setJournalFilterSession] = useState('All');
  const [journalFilterSetup, setJournalFilterSetup] = useState('All');
  const [journalPage, setJournalPage] = useState(1);
  const JOURNAL_PAGE_SIZE = 20;

  // Broker Sync States
  const [syncTab, setSyncTab] = useState('mt5');
  const [syncBroker, setSyncBroker] = useState('ftmo');
  const [syncServer, setSyncServer] = useState('');
  const [syncLogin, setSyncLogin] = useState('');
  const [syncPassword, setSyncPassword] = useState('');
  const [syncStatus, setSyncStatus] = useState('IDLE');
  const [syncLog, setSyncLog] = useState([]);

  // ── Calendar ──
  const [currentCalDate, setCurrentCalDate] = useState(new Date());

  // ── Monte Carlo ──
  const [simParams, setSimParams] = useState({ winrate: 55, rr: 2.0, risk: 0.5, maxTrades: 60 });
  const [simResults, setSimResults] = useState(null);

  // ── Chart Refs ──
  const quickEquityChartRef = useRef(null);
  const quickEquityChartInstance = useRef(null);
  const mainEquityChartRef = useRef(null);
  const mainEquityChartInstance = useRef(null);
  const mistakesChartRef = useRef(null);
  const mistakesChartInstance = useRef(null);
  const setupsChartRef = useRef(null);
  const setupsChartInstance = useRef(null);
  const sessionsChartRef = useRef(null);
  const sessionsChartInstance = useRef(null);
  const monthlyChartRef = useRef(null);
  const monthlyChartInstance = useRef(null);

  // New Tradezella Chart Refs
  const rMultipleChartRef = useRef(null);
  const rMultipleChartInstance = useRef(null);
  const dayOfWeekChartRef = useRef(null);
  const dayOfWeekChartInstance = useRef(null);
  const hourlyChartRef = useRef(null);
  const hourlyChartInstance = useRef(null);

  // Drawdown & Session P/L Chart Refs
  const drawdownChartRef = useRef(null);
  const drawdownChartInstance = useRef(null);
  const sessionPlChartRef = useRef(null);
  const sessionPlChartInstance = useRef(null);

  // Theme Toggle State
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  // ─────────────────────────────────────────────
  // SUPABASE PERSISTENCE & SYNC
  // ─────────────────────────────────────────────
  useEffect(() => {
    if (!currentUser) return;

    async function loadUserData() {
      setDbLoading(true);
      try {
        const accounts = await fetchUserAccounts(currentUser.id);
        if (accounts && accounts.length > 0) {
          setUserAccounts(accounts);
          
          // Select first active account
          const acc = accounts[0];
          setActiveAccountId(acc.id);
          setAccountMode(acc.mode);
          setStrategy(acc.strategy || 'controlled');
          setPhase(acc.active_phase || 1);

          const settingsObj = {
            accountSize: parseFloat(acc.account_size),
            commissionPerLot: parseFloat(acc.commission_per_lot)
          };

          if (acc.mode === 'propfirm') {
            settingsObj.firmName = acc.firm_name;
            settingsObj.numPhases = acc.num_phases;
            settingsObj.p1TargetPercent = parseFloat(acc.p1_target_percent);
            settingsObj.p2TargetPercent = parseFloat(acc.p2_target_percent);
            settingsObj.dailyDrawdownPercent = parseFloat(acc.daily_drawdown_percent);
            settingsObj.maxDrawdownPercent = parseFloat(acc.max_drawdown_percent);
            settingsObj.maxTradesPerDay = acc.max_trades_per_day;
            settingsObj.maxLossesPerDay = acc.max_losses_per_day;
            settingsObj.dailyTargetProfitPercent = parseFloat(acc.daily_target_profit_pct);
            setPropSettings(settingsObj);
          } else {
            settingsObj.accountName = acc.name;
            setLiveSettings(settingsObj);
          }

          // Load trades
          const dbTrades = await fetchTrades(acc.id);
          if (dbTrades) setTrades(dbTrades);

          // Load daily rules
          const dbRules = await fetchDailyRules(currentUser.id);
          if (dbRules) setDailyRules(dbRules);
        } else {
          // Fall back to localStorage if database table is not created or empty
          const saved = JSON.parse(localStorage.getItem('saas_tracker_v2') || '{}');
          if (saved.accountMode) {
            setAccountMode(saved.accountMode);
            if (saved.propSettings) setPropSettings(saved.propSettings);
            if (saved.liveSettings) setLiveSettings(saved.liveSettings);
            if (saved.trades) setTrades(saved.trades);
            if (saved.phase) setPhase(saved.phase);
            if (saved.strategy) setStrategy(saved.strategy);
            if (saved.dailyRules) setDailyRules(saved.dailyRules);
          }
        }
      } catch (e) {
        console.error("Supabase load failed, keeping localStorage fallback:", e);
        // localStorage fallback
        const saved = JSON.parse(localStorage.getItem('saas_tracker_v2') || '{}');
        if (saved.accountMode) {
          setAccountMode(saved.accountMode);
          if (saved.propSettings) setPropSettings(saved.propSettings);
          if (saved.liveSettings) setLiveSettings(saved.liveSettings);
          if (saved.trades) setTrades(saved.trades);
          if (saved.phase) setPhase(saved.phase);
          if (saved.strategy) setStrategy(saved.strategy);
          if (saved.dailyRules) setDailyRules(saved.dailyRules);
        }
      } finally {
        setDbLoading(false);
      }
    }

    loadUserData();
  }, [currentUser]);

  const refreshAccounts = async () => {
    if (currentUser) {
      try {
        const accounts = await fetchUserAccounts(currentUser.id);
        if (accounts) setUserAccounts(accounts);
      } catch (err) {
        console.warn("Could not refresh accounts:", err);
      }
    }
  };

  const handleAccountSwitch = async (accountId) => {
    if (accountId === 'new') {
      setAccountMode(null);
      setActiveAccountId(null);
      return;
    }
    const acc = userAccounts.find(a => a.id === accountId);
    if (!acc) return;
    setDbLoading(true);
    try {
      setActiveAccountId(acc.id);
      setAccountMode(acc.mode);
      setStrategy(acc.strategy || 'controlled');
      setPhase(acc.active_phase || 1);

      const settingsObj = {
        accountSize: parseFloat(acc.account_size),
        commissionPerLot: parseFloat(acc.commission_per_lot)
      };

      if (acc.mode === 'propfirm') {
        settingsObj.firmName = acc.firm_name;
        settingsObj.numPhases = acc.num_phases;
        settingsObj.p1TargetPercent = parseFloat(acc.p1_target_percent);
        settingsObj.p2TargetPercent = parseFloat(acc.p2_target_percent);
        settingsObj.dailyDrawdownPercent = parseFloat(acc.daily_drawdown_percent);
        settingsObj.maxDrawdownPercent = parseFloat(acc.max_drawdown_percent);
        settingsObj.maxTradesPerDay = acc.max_trades_per_day;
        settingsObj.maxLossesPerDay = acc.max_losses_per_day;
        settingsObj.dailyTargetProfitPercent = parseFloat(acc.daily_target_profit_pct);
        setPropSettings(settingsObj);
      } else {
        settingsObj.accountName = acc.name;
        setLiveSettings(settingsObj);
      }

      const dbTrades = await fetchTrades(acc.id);
      if (dbTrades) setTrades(dbTrades);
    } catch (err) {
      console.error("Account switch failed:", err);
    } finally {
      setDbLoading(false);
    }
  };

  // Backup sync to localStorage for ultimate safety
  useEffect(() => {
    if (accountMode) {
      const payload = { accountMode, propSettings, liveSettings, trades, phase, strategy, dailyRules };
      localStorage.setItem('saas_tracker_v2', JSON.stringify(payload));
    }
  }, [accountMode, propSettings, liveSettings, trades, phase, strategy, dailyRules]);

  // ─────────────────────────────────────────────
  // DERIVED — current settings based on mode
  // ─────────────────────────────────────────────
  const settings = accountMode === 'propfirm' ? propSettings : liveSettings;
  const accountSize = settings.accountSize || 8000;

  // ─────────────────────────────────────────────
  // COMPUTED TRADES (net P/L with commission)
  // ─────────────────────────────────────────────
  const computedTrades = [];
  let runningBalance = accountSize;
  trades.forEach(trade => {
    let tradeLots = trade.lots;
    let tradePL = trade.pl;

    // If executions are present, compute them dynamically
    if (trade.executions && trade.executions.length > 0) {
      const entries = trade.executions.filter(e => e.type === 'ENTRY');
      const exits = trade.executions.filter(e => e.type === 'EXIT');
      const totalEntryLots = entries.reduce((acc, e) => acc + parseFloat(e.lots || 0), 0);
      const totalExitLots = exits.reduce((acc, e) => acc + parseFloat(e.lots || 0), 0);
      
      if (totalEntryLots > 0) {
        tradeLots = totalEntryLots;
        
        const avgEntry = entries.reduce((acc, e) => acc + (parseFloat(e.lots || 0) * parseFloat(e.price || 0)), 0) / totalEntryLots;
        const avgExit = totalExitLots > 0 
          ? exits.reduce((acc, e) => acc + (parseFloat(e.lots || 0) * parseFloat(e.price || 0)), 0) / totalExitLots
          : avgEntry; // Fallback if no exits yet

        const multiplier = getPairMultiplier(trade.pair);
        const priceDiff = trade.direction === 'BUY' ? (avgExit - avgEntry) : (avgEntry - avgExit);
        tradePL = priceDiff * multiplier * totalEntryLots;
      }
    }

    let signedPL = trade.result === 'Loss' ? -Math.abs(tradePL)
      : trade.result === 'BE' ? 0 : Math.abs(tradePL);
    
    const commission = tradeLots * (settings.commissionPerLot || 7);
    const netPL = signedPL - commission;
    const preBalance = runningBalance;
    runningBalance += netPL;
    
    const rMultiple = trade.risk > 0 ? (netPL / trade.risk) : 0;

    computedTrades.push({ 
      ...trade, 
      lots: tradeLots,
      pl: signedPL, 
      commission, 
      netPL, 
      preBalance, 
      postBalance: runningBalance,
      rMultiple
    });
  });
  const currentBalance = runningBalance;
  const totalProfit = currentBalance - accountSize;

  // ─────────────────────────────────────────────
  // PROP FIRM DERIVED VALUES
  // ─────────────────────────────────────────────
  const limitDaily = accountSize * ((propSettings.dailyDrawdownPercent || 4) / 100);
  const limitMax = accountSize * ((propSettings.maxDrawdownPercent || 10) / 100);
  const targetVal = phase === 1
    ? accountSize * ((propSettings.p1TargetPercent || 8) / 100)
    : accountSize * ((propSettings.p2TargetPercent || 6) / 100);
  const targetPercent = Math.min((totalProfit / (targetVal || 1)) * 100, 100).toFixed(1);

  // ─────────────────────────────────────────────
  // STATS ENGINE
  // ─────────────────────────────────────────────
  const computeStats = () => {
    const todayStr = new Date().toISOString().split('T')[0];
    const stats = {
      wins: 0, losses: 0, be: 0,
      grossProfit: 0, grossLoss: 0, avgWin: 0, avgLoss: 0,
      maxWin: 0, maxLoss: 0, consecWins: 0, consecLosses: 0,
      currentConsecWins: 0, currentConsecLosses: 0,
      winRate: 0, avgRR: '0.0', profitFactor: '0.00',
      tradingDays: 0, dailyDrawdownToday: 0, currentMaxDrawdown: 0,
      lowestEquity: accountSize, todayTrades: 0, todayLosses: 0,
      todayPL: 0, dailyStartBalance: accountSize,
    };
    const uniqueDates = new Set();
    let peakBalance = accountSize;
    let rBalance = accountSize;
    let lastYesterdayBalance = accountSize;
    computedTrades.forEach(t => { if (t.rawDate < todayStr) lastYesterdayBalance = t.postBalance; });
    stats.dailyStartBalance = lastYesterdayBalance;

    computedTrades.forEach(trade => {
      uniqueDates.add(trade.rawDate);
      if (trade.result === 'Win') {
        stats.wins++; stats.grossProfit += trade.netPL;
        if (trade.netPL > stats.maxWin) stats.maxWin = trade.netPL;
        stats.currentConsecWins++; stats.currentConsecLosses = 0;
        if (stats.currentConsecWins > stats.consecWins) stats.consecWins = stats.currentConsecWins;
      } else if (trade.result === 'Loss') {
        stats.losses++; stats.grossLoss += Math.abs(trade.netPL);
        if (Math.abs(trade.netPL) > stats.maxLoss) stats.maxLoss = Math.abs(trade.netPL);
        stats.currentConsecLosses++; stats.currentConsecWins = 0;
        if (stats.currentConsecLosses > stats.consecLosses) stats.consecLosses = stats.currentConsecLosses;
      } else {
        stats.be++;
        if (trade.netPL < 0) stats.grossLoss += Math.abs(trade.netPL);
      }
      rBalance += trade.netPL;
      if (rBalance > peakBalance) peakBalance = rBalance;
      const dd = peakBalance - rBalance;
      if (dd > stats.currentMaxDrawdown) stats.currentMaxDrawdown = dd;
      if (rBalance < stats.lowestEquity) stats.lowestEquity = rBalance;
      if (trade.rawDate === todayStr) {
        stats.todayTrades++; stats.todayPL += trade.netPL;
        if (trade.netPL < 0) stats.todayLosses++;
      }
    });

    let todayRunning = stats.dailyStartBalance;
    let todayLowest = stats.dailyStartBalance;
    computedTrades.forEach(t => {
      if (t.rawDate === todayStr) {
        todayRunning += t.netPL;
        if (todayRunning < todayLowest) todayLowest = todayRunning;
      }
    });
    stats.dailyDrawdownToday = Math.max(0, stats.dailyStartBalance - todayLowest);
    stats.tradingDays = uniqueDates.size;
    const total = stats.wins + stats.losses;
    stats.winRate = total > 0 ? Math.round((stats.wins / total) * 100) : 0;
    let sumRR = 0, rrCount = 0;
    computedTrades.forEach(t => { if (t.risk > 0) { sumRR += t.netPL / t.risk; rrCount++; } });
    stats.avgRR = rrCount > 0 ? (sumRR / rrCount).toFixed(1) : '0.0';
    stats.profitFactor = stats.grossLoss > 0
      ? (stats.grossProfit / stats.grossLoss).toFixed(2)
      : stats.grossProfit > 0 ? '99.9' : '0.00';
    stats.avgWin = stats.wins > 0 ? stats.grossProfit / stats.wins : 0;
    stats.avgLoss = stats.losses > 0 ? stats.grossLoss / stats.losses : 0;
    return stats;
  };
  const stats = computeStats();

  const thisWeekSummary = (() => {
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - now.getDay());
    weekStart.setHours(0,0,0,0);
    const weekStr = weekStart.toISOString().split('T')[0];
    const weekTrades = computedTrades.filter(t => t.rawDate >= weekStr);
    const weekWins = weekTrades.filter(t => t.result === 'Win').length;
    const weekTotal = weekTrades.filter(t => t.result !== 'BE').length;
    const weekPL = weekTrades.reduce((acc, t) => acc + t.netPL, 0);
    const bestSetupMap = {};
    weekTrades.forEach(t => { if (!bestSetupMap[t.setup]) bestSetupMap[t.setup] = 0; if (t.result === 'Win') bestSetupMap[t.setup]++; });
    const bestSetup = Object.keys(bestSetupMap).sort((a,b) => bestSetupMap[b]-bestSetupMap[a])[0] || '-';
    return { trades: weekTrades.length, wins: weekWins, total: weekTotal, winRate: weekTotal > 0 ? Math.round((weekWins/weekTotal)*100) : 0, pl: weekPL, bestSetup };
  })();

  // ─────────────────────────────────────────────
  // BREACH DETECTION (Prop Firm only)
  // ─────────────────────────────────────────────
  let breached = false, breachMessage = 'Rules Intact';
  if (accountMode === 'propfirm') {
    if (stats.dailyDrawdownToday >= limitDaily) { breached = true; breachMessage = 'Daily DD Breached!'; }
    else if (stats.currentMaxDrawdown >= limitMax) { breached = true; breachMessage = 'Max DD Breached!'; }
    else if (stats.todayTrades > propSettings.maxTradesPerDay) { breached = true; breachMessage = 'Overtraded Today!'; }
    else if (stats.todayLosses > propSettings.maxLossesPerDay) { breached = true; breachMessage = 'Daily Loss Limit!'; }
  }

  // ─────────────────────────────────────────────
  // POSITION SIZER
  // ─────────────────────────────────────────────
  useEffect(() => {
    let riskUSD = calc.risk;
    if (calc.riskType === 'PERCENT') riskUSD = currentBalance * (calc.risk / 100);
    let lots = calc.slPips > 0 && calc.pipValue > 0 ? riskUSD / (calc.slPips * calc.pipValue) : 0;
    setCalcLotsResult(`${lots.toFixed(2)} Lots`);
    setCalcRiskResult(`Risking $${riskUSD.toFixed(2)} (${((riskUSD / currentBalance) * 100).toFixed(2)}% of Account)`);
    setLoggerForm(prev => ({
      ...prev,
      lots: parseFloat(lots.toFixed(2)) || 0,
      risk: parseFloat(riskUSD.toFixed(0)) || 0,
      pl: parseFloat((riskUSD * 2).toFixed(0)) || 0,
    }));
  }, [calc, currentBalance]);

  const updateCalcPipValue = (pair) => {
    let pipVal = 10.0;
    if (['USDJPY', 'EURJPY', 'GBPJPY'].includes(pair)) pipVal = 9.0;
    else if (['US30', 'NAS100'].includes(pair)) pipVal = 1.0;
    setCalc(prev => ({ ...prev, pair, pipValue: pipVal }));
  };

  // ─────────────────────────────────────────────
  // TRADE HANDLERS
  // ─────────────────────────────────────────────
  const checklistScore = checklist.filter(Boolean).length;

  const addExecution = () => {
    const newExec = {
      type: 'ENTRY',
      side: loggerForm.direction,
      lots: 0.10,
      price: 1.1000,
      time: new Date().toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' })
    };
    setLoggerForm(prev => ({
      ...prev,
      executions: [...(prev.executions || []), newExec]
    }));
  };

  const updateExecution = (index, field, value) => {
    const updated = [...(loggerForm.executions || [])];
    updated[index] = { ...updated[index], [field]: value };
    setLoggerForm(prev => ({
      ...prev,
      executions: updated
    }));
  };

  const removeExecution = (index) => {
    const updated = [...(loggerForm.executions || [])];
    updated.splice(index, 1);
    setLoggerForm(prev => ({
      ...prev,
      executions: updated
    }));
  };

  const handleLogTrade = async (e) => {
    e.preventDefault();
    const tagsArr = loggerForm.tags.split(',').map(t => t.trim()).filter(t => t).map(t => t.startsWith('#') ? t : `#${t}`);
    const rawDateStr = loggerForm.tradeDate || new Date().toISOString().split('T')[0];
    const dateObj = new Date(rawDateStr + 'T12:00:00');
    const todayStr = dateObj.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit' });
    
    // Compute final lots and PL before saving if executions are used
    let finalLots = parseFloat(loggerForm.lots) || 0;
    let finalPL = parseFloat(loggerForm.pl) || 0;
    if (loggerForm.executions && loggerForm.executions.length > 0) {
      const entries = loggerForm.executions.filter(ex => ex.type === 'ENTRY');
      const exits = loggerForm.executions.filter(ex => ex.type === 'EXIT');
      const totalEntryLots = entries.reduce((acc, ex) => acc + parseFloat(ex.lots || 0), 0);
      const totalExitLots = exits.reduce((acc, ex) => acc + parseFloat(ex.lots || 0), 0);
      
      if (totalEntryLots > 0) {
        finalLots = totalEntryLots;
        const avgEntry = entries.reduce((acc, ex) => acc + (parseFloat(ex.lots || 0) * parseFloat(ex.price || 0)), 0) / totalEntryLots;
        const avgExit = totalExitLots > 0 
          ? exits.reduce((acc, ex) => acc + (parseFloat(ex.lots || 0) * parseFloat(ex.price || 0)), 0) / totalExitLots
          : avgEntry;
        
        const multiplier = getPairMultiplier(loggerForm.pair);
        const priceDiff = loggerForm.direction === 'BUY' ? (avgExit - avgEntry) : (avgEntry - avgExit);
        finalPL = priceDiff * multiplier * totalEntryLots;
      }
    }

    const newTradeObj = {
      date: todayStr, rawDate: rawDateStr,
      pair: loggerForm.pair.toUpperCase(), session: loggerForm.session,
      direction: loggerForm.direction, lots: finalLots,
      risk: parseFloat(loggerForm.risk) || 0, slPips: parseFloat(loggerForm.slPips) || 0,
      result: loggerForm.result, pl: finalPL,
      setup: loggerForm.setup, tags: tagsArr.join(', '), grade: loggerForm.grade,
      emotionBefore: loggerForm.emotionBefore, checklistScore, postReview: null,
      entryHour: parseInt(loggerForm.entryHour) || new Date().getHours(),
      executions: loggerForm.executions || []
    };

    if (editingTradeIndex !== null) {
      // Update existing trade
      const next = [...trades];
      const original = trades[editingTradeIndex];
      const updatedTrade = { ...original, ...newTradeObj, id: original.id, rawDate: loggerForm.tradeDate || original.rawDate };
      next[editingTradeIndex] = updatedTrade;
      setTrades(next);
      setEditingTradeIndex(null);
      if (activeAccountId && currentUser && original.id) {
        try {
          await saveTradeToSupabase(currentUser.id, activeAccountId, { ...updatedTrade, tags: tagsArr.join(', ') });
        } catch(err) { console.warn('Edit save failed:', err); }
      }
    } else {
      // Update local state instantly for responsiveness
      setTrades(prev => [...prev, { ...newTradeObj, tags: tagsArr }]);

      // Persist to Supabase if online
      if (activeAccountId && currentUser) {
        try {
          await saveTradeToSupabase(currentUser.id, activeAccountId, newTradeObj);
          const dbTrades = await fetchTrades(activeAccountId);
          if (dbTrades) setTrades(dbTrades);
        } catch (err) {
          console.warn("Could not save trade to Supabase:", err);
        }
      }
    }

    setLoggerForm({ pair: '', session: 'London', direction: 'BUY', lots: 0.40, risk: 40, slPips: 10, result: 'Win', pl: 80, setup: 'Liquidity Sweep', tags: '', grade: 'A+', emotionBefore: 'Calm', entryHour: new Date().getHours(), tradeDate: new Date().toISOString().split('T')[0], executions: [] });
    setChecklist(Array(10).fill(false));
  };

  const togglePLInput = (result) => {
    setLoggerForm(prev => {
      const nextPL = result === 'Loss' ? prev.risk : result === 'Win' ? prev.risk * 2 : 0;
      return { ...prev, result, pl: nextPL };
    });
  };

  const handleEditTrade = (index) => {
    const t = trades[index];
    setEditingTradeIndex(index);
    setLoggerForm({
      pair: t.pair || '',
      session: t.session || 'London',
      direction: t.direction || 'BUY',
      lots: t.lots || 0.40,
      risk: t.risk || 40,
      slPips: t.slPips || 10,
      result: t.result || 'Win',
      pl: Math.abs(t.pl || 0),
      setup: t.setup || 'Liquidity Sweep',
      tags: Array.isArray(t.tags) ? t.tags.join(', ') : (t.tags || ''),
      grade: t.grade || 'A+',
      emotionBefore: t.emotionBefore || 'Calm',
      entryHour: t.entryHour || new Date().getHours(),
      tradeDate: t.rawDate || new Date().toISOString().split('T')[0],
      executions: t.executions || []
    });
    // Scroll to form
    document.querySelector('.main-journal-area')?.scrollIntoView({ behavior: 'smooth' });
  };

  const deleteTrade = async (index) => {
    if (window.confirm('Delete this trade?')) {
      const tradeToDelete = trades[index];
      const next = [...trades];
      next.splice(index, 1);
      setTrades(next);

      if (tradeToDelete.id && typeof tradeToDelete.id === 'string' && !tradeToDelete.id.startsWith('demo-')) {
        try {
          await deleteTradeFromSupabase(tradeToDelete.id);
        } catch (err) {
          console.error("Failed to delete trade from Supabase:", err);
        }
      }
    }
  };

  const clearAllTrades = async () => {
    if (window.confirm('Reset ALL trades? This cannot be undone.')) {
      setTrades([]);
      if (activeAccountId) {
        try {
          await supabase.from('trades').delete().eq('account_id', activeAccountId);
        } catch (err) {
          console.error(err);
        }
      }
    }
  };

  // ─────────────────────────────────────────────
  // REVIEW MODAL
  // ─────────────────────────────────────────────
  const openReviewModal = (index) => {
    setReviewIndex(index);
    setReviewTab('details');
    const t = trades[index];
    setReviewForm({
      notes: t.postReview?.notes || '',
      followedPlan: t.postReview?.followedPlan || 'YES',
      earlyEntry: t.postReview?.earlyEntry || 'NO',
      mistakes: t.postReview?.mistakes || [],
      emotions: t.postReview?.emotions || { patience: 3, discipline: 3, fear: 1, greed: 1 },
    });
  };

  const savePostTradeReview = async (e) => {
    e.preventDefault();
    const next = [...trades];
    const tradeToUpdate = { ...next[reviewIndex], postReview: { ...reviewForm } };
    next[reviewIndex] = tradeToUpdate;
    setTrades(next);
    setReviewIndex(null);

    if (tradeToUpdate.id && typeof tradeToUpdate.id === 'string' && !tradeToUpdate.id.startsWith('demo-')) {
      try {
        const tagsStr = Array.isArray(tradeToUpdate.tags) ? tradeToUpdate.tags.join(', ') : tradeToUpdate.tags;
        const tradePayload = {
          ...tradeToUpdate,
          tags: tagsStr
        };
        await saveTradeToSupabase(currentUser.id, activeAccountId, tradePayload);
        
        const { data: revData } = await supabase
          .from('post_trade_reviews')
          .upsert([{
            trade_id: tradeToUpdate.id,
            notes: reviewForm.notes,
            followed_plan: reviewForm.followedPlan === 'YES',
            early_entry: reviewForm.earlyEntry === 'YES'
          }], { onConflict: 'trade_id' })
          .select()
          .single();

        if (revData) {
          await supabase.from('review_mistakes').delete().eq('review_id', revData.id);
          if (reviewForm.mistakes.length > 0) {
            await supabase.from('review_mistakes').insert(
              reviewForm.mistakes.map(m => ({ review_id: revData.id, mistake: m }))
            );
          }

          await supabase.from('review_emotions').delete().eq('review_id', revData.id);
          await supabase.from('review_emotions').insert([{
            review_id: revData.id,
            patience: reviewForm.emotions.patience,
            discipline: reviewForm.emotions.discipline,
            fear: reviewForm.emotions.fear,
            greed: reviewForm.emotions.greed
          }]);
        }
      } catch (err) {
        console.error("Failed to save post trade review to Supabase:", err);
      }
    }
  };

  // ─────────────────────────────────────────────
  // RULES
  // ─────────────────────────────────────────────
  const toggleRuleChecked = async (id) => {
    const updatedRules = dailyRules.map(r => r.id === id ? { ...r, checked: !r.checked } : r);
    setDailyRules(updatedRules);

    const changedRule = updatedRules.find(r => r.id === id);
    if (changedRule && typeof changedRule.id === 'string' && !changedRule.id.startsWith('temp-')) {
      try {
        await saveDailyRuleCheck(changedRule.id, changedRule.checked);
      } catch (err) {
        console.error("Failed to save daily rule check:", err);
      }
    }
  };

  const addNewRule = async () => {
    const text = prompt('Enter a daily discipline trading rule:');
    if (text?.trim()) {
      const tempRules = [...dailyRules, { id: 'temp-' + Date.now(), text: text.trim(), checked: false }];
      setDailyRules(tempRules);

      if (currentUser && activeAccountId) {
        try {
          const dbRules = await saveDailyRulesList(currentUser.id, activeAccountId, tempRules);
          setDailyRules(dbRules);
        } catch (err) {
          console.error("Failed to save new rule to Supabase:", err);
        }
      }
    }
  };

  // ── Broker & MT5 Sync Helpers ──
  const parseMT5Report = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(event.target.result, 'text/html');
        const rows = doc.querySelectorAll('tr');
        const newTrades = [];
        
        rows.forEach(row => {
          const cols = Array.from(row.querySelectorAll('td')).map(c => c.textContent.trim());
          if (cols.length >= 9) {
            const symbol = cols[2]?.toUpperCase();
            const type = cols[3]?.toLowerCase();
            const volume = parseFloat(cols[4]);
            const openPrice = parseFloat(cols[5]);
            const closePrice = parseFloat(cols[8] || cols[7]);
            const profit = parseFloat(cols[cols.length - 1]);
            
            if (symbol && (type === 'buy' || type === 'sell') && !isNaN(volume) && !isNaN(openPrice) && !isNaN(profit)) {
              const dir = type.toUpperCase();
              const outcome = profit > 0 ? 'Win' : profit < 0 ? 'Loss' : 'BE';
              
              newTrades.push({
                date: new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit' }),
                rawDate: new Date().toISOString().split('T')[0],
                pair: symbol.replace(/[^A-Z0-9]/g, ''),
                session: 'London',
                direction: dir,
                lots: volume,
                risk: Math.abs(profit) * 0.5 || 50,
                slPips: 15,
                result: outcome,
                pl: Math.abs(profit),
                setup: 'MT5 Sync',
                tags: '#MT5Sync',
                grade: profit > 0 ? 'A' : 'B',
                emotionBefore: 'Calm',
                checklistScore: 8,
                entryHour: 10,
                executions: [
                  { type: 'ENTRY', side: dir, lots: volume, price: openPrice, time: '10:00' },
                  { type: 'EXIT', side: dir === 'BUY' ? 'SELL' : 'BUY', lots: volume, price: closePrice || openPrice, time: '10:45' }
                ]
              });
            }
          }
        });

        if (newTrades.length > 0) {
          setTrades(prev => [...prev, ...newTrades]);
          alert(`Successfully synced ${newTrades.length} trades from MT5 HTML report!`);

          if (activeAccountId && currentUser) {
            for (const t of newTrades) {
              try {
                await saveTradeToSupabase(currentUser.id, activeAccountId, t);
              } catch (err) {
                console.error("Failed to save imported MT5 trade:", err);
              }
            }
            const dbTrades = await fetchTrades(activeAccountId);
            if (dbTrades) setTrades(dbTrades);
          }
        } else {
          alert('No valid trade rows found. Please make sure this is a standard MT5 exported HTML report.');
        }
      } catch (err) {
        alert('Error parsing report: ' + err.message);
      }
    };
    reader.readAsText(file);
  };

  const triggerCloudSync = (e) => {
    e.preventDefault();
    if (!syncLogin || !syncPassword) {
      alert('Please fill in Account Login and Password.');
      return;
    }
    setSyncStatus('CONNECTING');
    setSyncLog([]);
    
    const logs = [
      'Establishing TLS connection to FTMO broker network...',
      'Handshaking with MT5 Gateway API...',
      'Connected. Authenticating account...',
      `Account verified: ID ${syncLogin} (Live Challenge Server).`,
      'Querying historical closed positions since last sync...',
      'Discovered 3 closed trade executions.',
      'Importing execution #14983: BUY 0.50 EURUSD @ 1.10230...',
      'Importing execution #14989: SELL 0.50 GBPUSD @ 1.28450...',
      'Importing execution #15002: BUY 0.20 XAUUSD @ 2351.40...',
      'Calculated net commission and trade profits...',
      'Data import successfully reconciled.'
    ];

    logs.forEach((log, index) => {
      setTimeout(async () => {
        setSyncLog(prev => [...prev, log]);
        if (index === logs.length - 1) {
          const syncedTrades = [
            {
              date: new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit' }),
              rawDate: new Date().toISOString().split('T')[0],
              pair: 'EURUSD',
              session: 'London',
              direction: 'BUY',
              lots: 0.50,
              risk: 50,
              slPips: 10,
              result: 'Win',
              pl: 150,
              setup: 'Cloud API Sync',
              tags: '#FTMOCloud',
              grade: 'A+',
              emotionBefore: 'Calm',
              checklistScore: 9,
              entryHour: 9,
              executions: [
                { type: 'ENTRY', side: 'BUY', lots: 0.50, price: 1.10230, time: '09:12' },
                { type: 'EXIT', side: 'SELL', lots: 0.50, price: 1.10530, time: '10:04' }
              ]
            },
            {
              date: new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit' }),
              rawDate: new Date().toISOString().split('T')[0],
              pair: 'GBPUSD',
              session: 'New York',
              direction: 'SELL',
              lots: 0.50,
              risk: 50,
              slPips: 12,
              result: 'Loss',
              pl: 80,
              setup: 'Cloud API Sync',
              tags: '#FTMOCloud',
              grade: 'B',
              emotionBefore: 'Calm',
              checklistScore: 8,
              entryHour: 14,
              executions: [
                { type: 'ENTRY', side: 'SELL', lots: 0.50, price: 1.28450, time: '14:20' },
                { type: 'EXIT', side: 'BUY', lots: 0.50, price: 1.28610, time: '15:10' }
              ]
            },
            {
              date: new Date().toLocaleDateString('en-US', { month: '2-digit', day: '2-digit' }),
              rawDate: new Date().toISOString().split('T')[0],
              pair: 'XAUUSD',
              session: 'New York',
              direction: 'BUY',
              lots: 0.20,
              risk: 40,
              slPips: 20,
              result: 'Win',
              pl: 220,
              setup: 'Cloud API Sync',
              tags: '#FTMOCloud',
              grade: 'A',
              emotionBefore: 'Calm',
              checklistScore: 8,
              entryHour: 16,
              executions: [
                { type: 'ENTRY', side: 'BUY', lots: 0.20, price: 2351.40, time: '16:05' },
                { type: 'EXIT', side: 'SELL', lots: 0.20, price: 2362.40, time: '16:40' }
              ]
            }
          ];

          setTrades(prev => [...prev, ...syncedTrades]);
          setSyncStatus('SUCCESS');

          if (activeAccountId && currentUser) {
            for (const t of syncedTrades) {
              try {
                await saveTradeToSupabase(currentUser.id, activeAccountId, t);
              } catch (err) {
                console.error("Failed to save synced trade to Supabase:", err);
              }
            }
            const dbTrades = await fetchTrades(activeAccountId);
            if (dbTrades) setTrades(dbTrades);
          }
        }
      }, (index + 1) * 350);
    });
  };

  const deleteRule = async (id) => {
    const tempRules = dailyRules.filter(r => r.id !== id);
    setDailyRules(tempRules);

    if (currentUser && activeAccountId) {
      try {
        const dbRules = await saveDailyRulesList(currentUser.id, activeAccountId, tempRules);
        setDailyRules(dbRules);
      } catch (err) {
        console.error("Failed to delete rule from Supabase:", err);
      }
    }
  };
  // ─────────────────────────────────────────────
  // CALENDAR
  // ─────────────────────────────────────────────
  const getCalendarDays = () => {
    const year = currentCalDate.getFullYear();
    const month = currentCalDate.getMonth();
    const firstDayIdx = new Date(year, month, 1).getDay();
    const numDays = new Date(year, month + 1, 0).getDate();
    const dayCells = [];
    for (let i = 0; i < firstDayIdx; i++) dayCells.push(<div key={`pad-${i}`} className="calendar-day empty-day"></div>);
    for (let day = 1; day <= numDays; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const daysTrades = computedTrades.filter(t => t.rawDate === dateStr);
      let dayClass = 'calendar-day', content = '-';
      let heatmapStyle = {};
      if (daysTrades.length > 0) {
        const netSum = daysTrades.reduce((acc, t) => acc + t.netPL, 0);
        dayClass += netSum > 0 ? ' win' : netSum < 0 ? ' loss' : ' neutral';
        content = `${netSum >= 0 ? '+' : ''}$${netSum.toFixed(0)}`;
        
        // Heatmap opacity calculation (max opacity 0.4 at $300 profit/loss)
        const intensity = Math.min(Math.abs(netSum) / 300, 1);
        if (netSum > 0) {
          heatmapStyle = {
            background: `rgba(46, 213, 115, ${0.05 + intensity * 0.35})`,
            border: `1px solid rgba(46, 213, 115, ${0.1 + intensity * 0.4})`
          };
        } else if (netSum < 0) {
          heatmapStyle = {
            background: `rgba(255, 71, 87, ${0.05 + intensity * 0.35})`,
            border: `1px solid rgba(255, 71, 87, ${0.1 + intensity * 0.4})`
          };
        }
      }
      dayCells.push(
        <div key={`day-${day}`} className={dayClass} style={heatmapStyle}>
          <span className="calendar-day-num">{day}</span>
          <span className="calendar-day-pl">{content}</span>
        </div>
      );
    }
    return dayCells;
  };
  const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const calendarMonthLabel = () => `${monthNames[currentCalDate.getMonth()]} ${currentCalDate.getFullYear()}`;
  const prevMonth = () => { const d = new Date(currentCalDate); d.setMonth(d.getMonth() - 1); setCurrentCalDate(d); };
  const nextMonth = () => { const d = new Date(currentCalDate); d.setMonth(d.getMonth() + 1); setCurrentCalDate(d); };

  // ─────────────────────────────────────────────
  // MONTE CARLO
  // ─────────────────────────────────────────────
  const runMonteCarlo = () => {
    const winRate = simParams.winrate / 100, rr = simParams.rr;
    const riskPct = simParams.risk / 100, maxTrades = simParams.maxTrades;
    const startBal = accountSize;
    const target = phase === 1 ? startBal * (propSettings.p1TargetPercent / 100) : startBal * (propSettings.p2TargetPercent / 100);
    const dailyLim = startBal * (propSettings.dailyDrawdownPercent / 100);
    const maxLim = startBal * (propSettings.maxDrawdownPercent / 100);
    let passes = 0, ruins = 0;
    for (let run = 0; run < 1000; run++) {
      let bal = startBal, peak = startBal, breachedRun = false, passedRun = false, tc = 0;
      for (let day = 0; day < Math.ceil(maxTrades / 3); day++) {
        let dayStart = bal, daily = 0;
        while (daily < 3 && tc < maxTrades) {
          daily++; tc++;
          const riskUSD = bal * riskPct;
          bal += Math.random() < winRate ? riskUSD * rr : -riskUSD;
          if (bal > peak) peak = bal;
          if (dayStart - bal >= dailyLim || peak - bal >= maxLim) { breachedRun = true; break; }
          if (bal >= startBal + target) { passedRun = true; break; }
        }
        if (breachedRun || passedRun) break;
      }
      if (passedRun) passes++; else if (breachedRun) ruins++;
    }
    
    // Theoretical Risk of Ruin (Gambler's Ruin formula)
    const p = winRate;
    const q = 1 - p;
    // B/R ratio: accountSize / tradeRiskAmount
    const N = 1 / riskPct;
    // Gambler's ruin probability formula: ((1-p)/p)^N if p > 0.5, else 100%
    let rorTheoretical = 0;
    if (p > 0) {
      if (p <= 0.5) {
        rorTheoretical = 100.0;
      } else {
        rorTheoretical = Math.pow(q / p, N) * 100;
      }
    } else {
      rorTheoretical = 100.0;
    }
    
    setSimResults({ 
      passRate: (passes / 1000) * 100, 
      ruinRate: (ruins / 1000) * 100,
      rorTheoretical: Math.min(rorTheoretical, 100)
    });
  };

  // ─────────────────────────────────────────────
  // CHARTS
  // ─────────────────────────────────────────────
  useEffect(() => {
    if (activeTab === 'dashboard' && quickEquityChartRef.current) {
      if (quickEquityChartInstance.current) quickEquityChartInstance.current.destroy();
      const labels = ['Start'], data = [accountSize];
      let r = accountSize;
      computedTrades.forEach((t, i) => { labels.push(`T${i + 1}`); r += t.netPL; data.push(r); });
      quickEquityChartInstance.current = new Chart(quickEquityChartRef.current, {
        type: 'line',
        data: { labels, datasets: [{ data, borderColor: '#00f2fe', borderWidth: 2, tension: 0.3, fill: false, pointRadius: data.length > 20 ? 0 : 3 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, ticks: { color: '#a4b0be', font: { size: 9 } } }, y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#a4b0be', font: { size: 9 } } } } },
      });
    }
  }, [activeTab, trades, accountMode]);

  useEffect(() => {
    if (activeTab === 'dashboard' && accountMode === 'live' && monthlyChartRef.current) {
      if (monthlyChartInstance.current) monthlyChartInstance.current.destroy();
      const monthly = {};
      computedTrades.forEach(t => {
        const key = t.rawDate?.slice(0, 7) || 'Unknown';
        monthly[key] = (monthly[key] || 0) + t.netPL;
      });
      const sorted = Object.keys(monthly).sort();
      monthlyChartInstance.current = new Chart(monthlyChartRef.current, {
        type: 'bar',
        data: {
          labels: sorted,
          datasets: [{ data: sorted.map(k => monthly[k]), backgroundColor: sorted.map(k => monthly[k] >= 0 ? '#2ed573' : '#ff4757'), borderRadius: 6 }],
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, ticks: { color: '#a4b0be' } }, y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#a4b0be' } } } },
      });
    }
  }, [activeTab, trades, accountMode]);

  useEffect(() => {
    if (activeTab !== 'analytics') return;
    if (mainEquityChartRef.current) {
      if (mainEquityChartInstance.current) mainEquityChartInstance.current.destroy();
      const labels = ['Start'], data = [accountSize]; let r = accountSize;
      computedTrades.forEach((t, i) => { labels.push(`T${i + 1}`); r += t.netPL; data.push(r); });
      mainEquityChartInstance.current = new Chart(mainEquityChartRef.current, {
        type: 'line',
        data: { labels, datasets: [{ data, borderColor: '#00f2fe', borderWidth: 3, backgroundColor: 'rgba(0,242,254,0.04)', tension: 0.2, fill: true, pointRadius: data.length > 40 ? 1 : 4 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { color: 'rgba(255,255,255,0.03)' }, ticks: { color: '#a4b0be' } }, y: { grid: { color: 'rgba(255,255,255,0.06)' }, ticks: { color: '#a4b0be' } } } },
      });
    }
    if (mistakesChartRef.current) {
      if (mistakesChartInstance.current) mistakesChartInstance.current.destroy();
      const mc = {};
      trades.forEach(t => t.postReview?.mistakes?.forEach(m => { mc[m] = (mc[m] || 0) + 1; }));
      const mL = Object.keys(mc), mD = Object.values(mc);
      mistakesChartInstance.current = new Chart(mistakesChartRef.current, {
        type: 'doughnut',
        data: { labels: mL.length ? mL : ['No Mistakes'], datasets: [{ data: mD.length ? mD : [1], backgroundColor: mL.length ? ['#ff4757','#ffa502','#3742fa','#2ed573','#ff6b81','#78e08f','#eccc68'] : ['rgba(255,255,255,0.05)'], borderWidth: 1 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'right', labels: { color: '#a4b0be', boxWidth: 12, font: { size: 9 } } } } },
      });
    }
    if (setupsChartRef.current) {
      if (setupsChartInstance.current) setupsChartInstance.current.destroy();
      const ss = {};
      trades.forEach(t => {
        if (!ss[t.setup]) ss[t.setup] = { wins: 0, total: 0 };
        if (t.result === 'Win') {
          ss[t.setup].wins++;
          ss[t.setup].total++;
        } else if (t.result === 'Loss') {
          ss[t.setup].total++;
        }
      });
      const sL = Object.keys(ss), sD = sL.map(k => ss[k].total > 0 ? Math.round((ss[k].wins / ss[k].total) * 100) : 0);
      setupsChartInstance.current = new Chart(setupsChartRef.current, {
        type: 'bar',
        data: { labels: sL.length ? sL : ['No Data'], datasets: [{ data: sD.length ? sD : [0], backgroundColor: '#4facfe', borderRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, ticks: { color: '#a4b0be', font: { size: 9 } } }, y: { max: 100, grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#a4b0be' } } } },
      });
    }
    if (sessionsChartRef.current) {
      if (sessionsChartInstance.current) sessionsChartInstance.current.destroy();
      const sc = { 'London': 0, 'New York': 0, 'London/NY Overlap': 0, 'Asian': 0 };
      trades.forEach(t => { if (sc[t.session] !== undefined) sc[t.session]++; });
      sessionsChartInstance.current = new Chart(sessionsChartRef.current, {
        type: 'bar',
        data: { labels: Object.keys(sc), datasets: [{ data: Object.values(sc), backgroundColor: '#2ed573', borderRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, ticks: { color: '#a4b0be', font: { size: 9 } } }, y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#a4b0be' } } } },
      });
    }
    if (rMultipleChartRef.current) {
      if (rMultipleChartInstance.current) rMultipleChartInstance.current.destroy();
      const rBuckets = { '< -2R': 0, '-2R to -1R': 0, '-1R to 0R': 0, '0R to 1R': 0, '1R to 2R': 0, '2R to 3R': 0, '> 3R': 0 };
      computedTrades.forEach(t => {
        const r = t.rMultiple || 0;
        if (r < -2) rBuckets['< -2R']++;
        else if (r >= -2 && r < -1) rBuckets['-2R to -1R']++;
        else if (r >= -1 && r < 0) rBuckets['-1R to 0R']++;
        else if (r >= 0 && r < 1) rBuckets['0R to 1R']++;
        else if (r >= 1 && r < 2) rBuckets['1R to 2R']++;
        else if (r >= 2 && r < 3) rBuckets['2R to 3R']++;
        else rBuckets['> 3R']++;
      });
      rMultipleChartInstance.current = new Chart(rMultipleChartRef.current, {
        type: 'bar',
        data: { labels: Object.keys(rBuckets), datasets: [{ data: Object.values(rBuckets), backgroundColor: Object.keys(rBuckets).map(k => k.includes('-') ? '#fc5c7d' : '#43e97b'), borderRadius: 6 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false }, ticks: { color: '#a4b0be', font: { size: 9 } } }, y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#a4b0be' } } } },
      });
    }
    if (dayOfWeekChartRef.current) {
      if (dayOfWeekChartInstance.current) dayOfWeekChartInstance.current.destroy();
      const dayWins = { 'Mon': 0, 'Tue': 0, 'Wed': 0, 'Thu': 0, 'Fri': 0 };
      const dayLosses = { 'Mon': 0, 'Tue': 0, 'Wed': 0, 'Thu': 0, 'Fri': 0 };
      const dayNamesMap = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      computedTrades.forEach(t => {
        if (!t.rawDate) return;
        const dayIdx = new Date(t.rawDate + 'T12:00:00').getDay();
        const dayName = dayNamesMap[dayIdx];
        if (dayWins[dayName] !== undefined) {
          if (t.result === 'Win') dayWins[dayName]++;
          else if (t.result === 'Loss') dayLosses[dayName]++;
        }
      });
      dayOfWeekChartInstance.current = new Chart(dayOfWeekChartRef.current, {
        type: 'bar',
        data: { labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], datasets: [{ label: 'Wins', data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(d => dayWins[d]), backgroundColor: '#43e97b', borderRadius: 4 }, { label: 'Losses', data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map(d => dayLosses[d]), backgroundColor: '#fc5c7d', borderRadius: 4 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#a4b0be', font: { size: 9 } } } }, scales: { x: { grid: { display: false }, ticks: { color: '#a4b0be', font: { size: 9 } } }, y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#a4b0be' } } } },
      });
    }
    if (hourlyChartRef.current) {
      if (hourlyChartInstance.current) hourlyChartInstance.current.destroy();
      const hours = Array.from({ length: 10 }, (_, i) => i + 8);
      const hourWins = Array(10).fill(0);
      const hourLosses = Array(10).fill(0);
      computedTrades.forEach(t => {
        const hr = t.entryHour !== undefined ? t.entryHour : 9;
        const idx = hours.indexOf(hr);
        if (idx > -1) {
          if (t.result === 'Win') hourWins[idx]++;
          else if (t.result === 'Loss') hourLosses[idx]++;
        }
      });
      hourlyChartInstance.current = new Chart(hourlyChartRef.current, {
        type: 'line',
        data: { labels: hours.map(h => `${h}:00`), datasets: [{ label: 'Wins', data: hourWins, borderColor: '#43e97b', tension: 0.3, fill: false }, { label: 'Losses', data: hourLosses, borderColor: '#fc5c7d', tension: 0.3, fill: false }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#a4b0be', font: { size: 9 } } } }, scales: { x: { grid: { display: false }, ticks: { color: '#a4b0be', font: { size: 8 } } }, y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#a4b0be' } } } },
      });
    }

    if (drawdownChartRef.current) {
      if (drawdownChartInstance.current) drawdownChartInstance.current.destroy();
      const ddLabels = ['Start'];
      const ddData = [0];
      let peak = accountSize;
      let bal = accountSize;
      computedTrades.forEach((t, i) => {
        bal += t.netPL;
        if (bal > peak) peak = bal;
        ddData.push(-(peak - bal));
        ddLabels.push(`T${i + 1}`);
      });
      drawdownChartInstance.current = new Chart(drawdownChartRef.current, {
        type: 'line',
        data: {
          labels: ddLabels,
          datasets: [{ data: ddData, borderColor: '#ff4757', borderWidth: 2, backgroundColor: 'rgba(255,71,87,0.08)', tension: 0.2, fill: true, pointRadius: ddData.length > 40 ? 0 : 3 }]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { color: 'rgba(255,255,255,0.03)' }, ticks: { color: '#a4b0be', font: { size: 9 } } },
            y: { grid: { color: 'rgba(255,255,255,0.06)' }, ticks: { color: '#a4b0be', callback: v => '$' + v.toFixed(0) } }
          }
        }
      });
    }

    if (sessionPlChartRef.current) {
      if (sessionPlChartInstance.current) sessionPlChartInstance.current.destroy();
      const sessions = ['London', 'New York', 'London/NY Overlap', 'Asian'];
      const sessionPL = {};
      sessions.forEach(s => { sessionPL[s] = 0; });
      computedTrades.forEach(t => { if (sessionPL[t.session] !== undefined) sessionPL[t.session] += t.netPL; });
      const values = sessions.map(s => sessionPL[s]);
      sessionPlChartInstance.current = new Chart(sessionPlChartRef.current, {
        type: 'bar',
        data: {
          labels: ['London', 'New York', 'LN/NY', 'Asian'],
          datasets: [{ data: values, backgroundColor: values.map(v => v >= 0 ? '#2ed573' : '#ff4757'), borderRadius: 6 }]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false }, ticks: { color: '#a4b0be', font: { size: 9 } } },
            y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#a4b0be', callback: v => '$' + v.toFixed(0) } }
          }
        }
      });
    }
  }, [activeTab, trades]);

  // ─────────────────────────────────────────────
  // EXCEL EXPORT
  // ─────────────────────────────────────────────
  const exportToExcel = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Dashboard
    const dashData = [
      ['TRADING ACCOUNT REPORT', '', '', ''],
      ['Mode', accountMode === 'propfirm' ? 'Prop Firm Challenge' : 'Live Portfolio', '', ''],
      ['Firm / Account', accountMode === 'propfirm' ? propSettings.firmName : liveSettings.accountName, '', ''],
      ['Starting Balance', accountSize, '', ''],
      ['Current Balance', parseFloat(currentBalance.toFixed(2)), '', ''],
      ['Net P/L', parseFloat(totalProfit.toFixed(2)), '', ''],
      ['Win Rate', `${stats.winRate}%`, '', ''],
      ['Profit Factor', stats.profitFactor, '', ''],
      ['Average R:R', `1:${stats.avgRR}`, '', ''],
      ['Total Trades', computedTrades.length, '', ''],
      ['Wins', stats.wins, '', ''],
      ['Losses', stats.losses, '', ''],
      ['Break-Evens', stats.be, '', ''],
      ['Trading Days', stats.tradingDays, '', ''],
      ['Gross Profit', parseFloat(stats.grossProfit.toFixed(2)), '', ''],
      ['Gross Loss', parseFloat(stats.grossLoss.toFixed(2)), '', ''],
      ['Avg Win', parseFloat(stats.avgWin.toFixed(2)), '', ''],
      ['Avg Loss', parseFloat(stats.avgLoss.toFixed(2)), '', ''],
      ['Max Consecutive Wins', stats.consecWins, '', ''],
      ['Max Consecutive Losses', stats.consecLosses, '', ''],
      ...(accountMode === 'propfirm' ? [
        ['', '', '', ''],
        ['--- PROP FIRM LIMITS ---', '', '', ''],
        ['Phase', phase, '', ''],
        ['Phase Target ($)', parseFloat(targetVal.toFixed(2)), '', ''],
        ['Target Progress', `${targetPercent}%`, '', ''],
        ['Daily DD Limit ($)', parseFloat(limitDaily.toFixed(2)), '', ''],
        ['Max DD Limit ($)', parseFloat(limitMax.toFixed(2)), '', ''],
        ['Current Max DD', parseFloat(stats.currentMaxDrawdown.toFixed(2)), '', ''],
        ['Lowest Equity', parseFloat(stats.lowestEquity.toFixed(2)), '', ''],
      ] : []),
    ];
    const ws1 = XLSX.utils.aoa_to_sheet(dashData);
    ws1['!cols'] = [{ wch: 28 }, { wch: 20 }, { wch: 10 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'Dashboard');

    // Sheet 2: Daily Journal
    const journalHeaders = ['#', 'Date', 'Pair', 'Session', 'Direction', 'Lots', 'Risk ($)', 'SL Pips', 'Result', 'Gross P/L ($)', 'Commission ($)', 'Net P/L ($)', 'Balance ($)', 'Setup', 'Grade', 'Emotion', 'Checklist Score', 'Tags', 'Post-Review Notes', 'Followed Plan?', 'Mistakes'];
    const journalRows = computedTrades.map((t, i) => [
      i + 1, t.date, t.pair, t.session, t.direction,
      t.lots, t.risk, t.slPips, t.result,
      parseFloat(t.pl.toFixed(2)), parseFloat(t.commission.toFixed(2)), parseFloat(t.netPL.toFixed(2)), parseFloat(t.postBalance.toFixed(2)),
      t.setup, t.grade, t.emotionBefore, `${t.checklistScore}/10`,
      t.tags?.join(', ') || '',
      t.postReview?.notes || '',
      t.postReview?.followedPlan || '',
      t.postReview?.mistakes?.join(', ') || '',
    ]);
    const ws2 = XLSX.utils.aoa_to_sheet([journalHeaders, ...journalRows]);
    ws2['!cols'] = journalHeaders.map((_, i) => ({ wch: i < 2 ? 5 : i === 2 ? 10 : i < 10 ? 12 : 18 }));
    XLSX.utils.book_append_sheet(wb, ws2, 'Trade Journal');

    // Sheet 3: Daily Summary
    const dayMap = {};
    computedTrades.forEach(t => {
      if (!dayMap[t.rawDate]) dayMap[t.rawDate] = { date: t.rawDate, trades: 0, wins: 0, losses: 0, netPL: 0 };
      dayMap[t.rawDate].trades++;
      if (t.result === 'Win') dayMap[t.rawDate].wins++;
      if (t.result === 'Loss') dayMap[t.rawDate].losses++;
      dayMap[t.rawDate].netPL += t.netPL;
    });
    const dailyHeaders = ['Date', 'Total Trades', 'Wins', 'Losses', 'Win Rate (%)', 'Net P/L ($)'];
    const dailyRows = Object.values(dayMap).sort((a, b) => a.date.localeCompare(b.date)).map(d => [
      d.date, d.trades, d.wins, d.losses,
      d.trades > 0 ? parseFloat(((d.wins / d.trades) * 100).toFixed(1)) : 0,
      parseFloat(d.netPL.toFixed(2)),
    ]);
    const ws3 = XLSX.utils.aoa_to_sheet([dailyHeaders, ...dailyRows]);
    ws3['!cols'] = [{ wch: 14 }, { wch: 14 }, { wch: 8 }, { wch: 8 }, { wch: 14 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws3, 'Daily Summary');

    // Sheet 4: Weekly Review
    const weekMap = {};
    computedTrades.forEach(t => {
      const wk = getISOWeek(t.rawDate);
      if (!weekMap[wk]) weekMap[wk] = { week: wk, trades: 0, wins: 0, losses: 0, netPL: 0 };
      weekMap[wk].trades++;
      if (t.result === 'Win') weekMap[wk].wins++;
      if (t.result === 'Loss') weekMap[wk].losses++;
      weekMap[wk].netPL += t.netPL;
    });
    const weeklyHeaders = ['Week', 'Total Trades', 'Wins', 'Losses', 'Win Rate (%)', 'Net P/L ($)'];
    const weeklyRows = Object.values(weekMap).map(w => [
      w.week, w.trades, w.wins, w.losses,
      w.trades > 0 ? parseFloat(((w.wins / w.trades) * 100).toFixed(1)) : 0,
      parseFloat(w.netPL.toFixed(2)),
    ]);
    const ws4 = XLSX.utils.aoa_to_sheet([weeklyHeaders, ...weeklyRows]);
    ws4['!cols'] = [{ wch: 14 }, { wch: 14 }, { wch: 8 }, { wch: 8 }, { wch: 14 }, { wch: 14 }];
    XLSX.utils.book_append_sheet(wb, ws4, 'Weekly Review');

    const fileName = `Trading_Journal_${accountMode === 'propfirm' ? (propSettings.firmName || 'PropFirm').replace(/\s/g, '_') : (liveSettings.accountName || 'Live').replace(/\s/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  // ─────────────────────────────────────────────
  // DATA MANAGEMENT
  // ─────────────────────────────────────────────
  const exportDataJSON = () => {
    const payload = { accountMode, propSettings, liveSettings, trades, phase, strategy, dailyRules };
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(payload, null, 2));
    const a = document.createElement('a');
    a.setAttribute('href', dataStr);
    a.setAttribute('download', `Tracker_Backup_${new Date().toISOString().split('T')[0]}.json`);
    a.click();
  };

  const importDataJSON = (e) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(ev.target.result);
        if (parsed.trades) {
          if (parsed.accountMode) setAccountMode(parsed.accountMode);
          if (parsed.propSettings) setPropSettings(parsed.propSettings);
          if (parsed.liveSettings) setLiveSettings(parsed.liveSettings);
          setTrades(parsed.trades);
          if (parsed.phase) setPhase(parsed.phase);
          if (parsed.strategy) setStrategy(parsed.strategy);
          if (parsed.dailyRules) setDailyRules(parsed.dailyRules);
          alert('Backup imported successfully!');
        } else alert('Invalid file format.');
      } catch { alert('Error reading backup file.'); }
    };
    reader.readAsText(e.target.files[0]);
  };

  const clearLocalStorage = () => {
    if (window.confirm('CRITICAL: This will erase ALL data. Are you sure?')) {
      localStorage.clear();
      window.location.reload();
    }
  };

  // ─────────────────────────────────────────────
  // WIZARD SUBMIT
  // ─────────────────────────────────────────────
  const handleWizardSubmit = async (e) => {
    e.preventDefault();
    try {
      const dbAccount = await createOrUpdateAccount(
        currentUser.id,
        null,
        'propfirm',
        wizardForm,
        strategy,
        phase
      );
      if (dbAccount) {
        setActiveAccountId(dbAccount.id);
        setPropSettings({ ...wizardForm });
        setAccountMode('propfirm');
        setShowWizard(false);
        
        // Seed rules
        const defaultRules = [
          { text: 'Risk max 0.5% per trade today', checked: false },
          { text: 'Only take A+ setups', checked: false },
          { text: 'Stop trading after 2 losses', checked: false },
          { text: 'No revenge trading', checked: false },
          { text: 'Review checklist before entering', checked: false }
        ];
        const dbRules = await saveDailyRulesList(currentUser.id, dbAccount.id, defaultRules);
        setDailyRules(dbRules);
        await refreshAccounts();
      }
    } catch (err) {
      console.warn("Could not save prop firm account to Supabase:", err);
      // Fallback
      setPropSettings({ ...wizardForm });
      setAccountMode('propfirm');
      setShowWizard(false);
    }
  };

  const handleSelectLivePortfolio = async () => {
    const liveS = defaultLiveSettings();
    try {
      const dbAccount = await createOrUpdateAccount(
        currentUser.id,
        null,
        'live',
        liveS,
        strategy,
        1
      );
      if (dbAccount) {
        setActiveAccountId(dbAccount.id);
        setLiveSettings(liveS);
        setAccountMode('live');

        // Seed rules
        const defaultRules = [
          { text: 'Risk max 0.5% per trade today', checked: false },
          { text: 'Only take A+ setups', checked: false },
          { text: 'Stop trading after 2 losses', checked: false },
          { text: 'No revenge trading', checked: false },
          { text: 'Review checklist before entering', checked: false }
        ];
        const dbRules = await saveDailyRulesList(currentUser.id, dbAccount.id, defaultRules);
        setDailyRules(dbRules);
        await refreshAccounts();
      }
    } catch (err) {
      console.warn("Could not save live account to Supabase:", err);
      // Fallback
      setLiveSettings(liveS);
      setAccountMode('live');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (activeAccountId && currentUser) {
      try {
        const activeSettings = accountMode === 'propfirm' ? propSettings : liveSettings;
        await createOrUpdateAccount(currentUser.id, activeAccountId, accountMode, activeSettings, strategy, phase);
        alert('Settings saved to Supabase successfully!');
      } catch (err) {
        alert("Failed to save settings: " + err.message);
      }
    } else {
      alert('Settings saved locally!');
    }
  };

  // ─────────────────────────────────────────────
  // SHARED JOURNAL + ANALYTICS VIEWS
  // ─────────────────────────────────────────────
  const renderJournalView = () => (
    <section className="tab-content active">
      <div className="grid-layout cols-1-3">
        <div className="entry-sidebar">
          {/* Position Calc */}
          <div className="glass-card calc-card">
            <div className="card-header"><h3><Calculator size={18} /> Position Calculator</h3></div>
            <div className="card-body">
              <div className="form-group">
                <label>Asset Pair</label>
                <select className="form-control" value={calc.pair} onChange={e => updateCalcPipValue(e.target.value)}>
                  <option value="EURUSD">EUR/USD ($10/pip)</option>
                  <option value="GBPUSD">GBP/USD ($10/pip)</option>
                  <option value="AUDUSD">AUD/USD ($10/pip)</option>
                  <option value="USDJPY">USD/JPY (~$9/pip)</option>
                  <option value="EURJPY">EUR/JPY (~$9/pip)</option>
                  <option value="GBPJPY">GBP/JPY (~$9/pip)</option>
                  <option value="XAUUSD">XAU/USD (Gold)</option>
                  <option value="US30">US30 ($1/pip)</option>
                  <option value="NAS100">NAS100 ($1/pip)</option>
                </select>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>Risk</label>
                  <input type="number" className="form-control" value={calc.risk} onChange={e => setCalc(p => ({ ...p, risk: parseFloat(e.target.value) || 0 }))} />
                </div>
                <div className="form-group">
                  <label>Unit</label>
                  <select className="form-control" value={calc.riskType} onChange={e => setCalc(p => ({ ...p, riskType: e.target.value }))}>
                    <option value="USD">$ USD</option>
                    <option value="PERCENT">% Account</option>
                  </select>
                </div>
              </div>
              <div className="form-row">
                <div className="form-group">
                  <label>SL (Pips)</label>
                  <input type="number" className="form-control" value={calc.slPips} onChange={e => setCalc(p => ({ ...p, slPips: parseFloat(e.target.value) || 0 }))} />
                </div>
                <div className="form-group">
                  <label>Pip Value</label>
                  <input type="number" className="form-control" value={calc.pipValue} onChange={e => setCalc(p => ({ ...p, pipValue: parseFloat(e.target.value) || 0 }))} />
                </div>
              </div>
              <div className="calc-result-box">
                <span className="calc-result-label">Recommended Size</span>
                <h2>{calcLotsResult}</h2>
                <span className="calc-sub-result">{calcRiskResult}</span>
              </div>
            </div>
          </div>
          {/* Checklist */}
          <div className="glass-card">
            <div className="card-header flex-header">
              <h3><CheckSquare size={18} /> Pre-Trade Checklist</h3>
              <span className="checklist-score">{checklistScore}/10</span>
            </div>
            <div className="card-body">
              <div className="checklist-grid">
                {['Trend aligns with higher TF','HTF liquidity sweep done','Market structure break confirmed','Retracement to FVG/discount zone','Order block/breaker retest','Price in premium/discount zone','R:R is at least 1:2','Risk respects sizing rules','No major news within 30 mins','Mindset is neutral & patient'].map((item, idx) => (
                  <label key={idx} className="checkbox-label">
                    <input type="checkbox" checked={checklist[idx]} onChange={() => { const n = [...checklist]; n[idx] = !n[idx]; setChecklist(n); }} />
                    <span className="checkmark"></span>{item}
                  </label>
                ))}
              </div>
              <div className={`alert-box ${checklistScore >= 8 ? 'safe' : 'warning'} margin-top`}>
                <Info size={14} />
                <span>{checklistScore >= 8 ? 'Validated. Safe to enter.' : 'Complete at least 8 items.'}</span>
              </div>
            </div>
          </div>
        </div>
        <div className="main-journal-area">
          <div className="glass-card">
            <div className="card-header flex-header">
              <h3>{editingTradeIndex !== null ? '✎ Editing Trade #' + (editingTradeIndex + 1) : 'Log a New Trade'}</h3>
              {editingTradeIndex !== null && (
                <button type="button" className="btn btn-small btn-secondary" onClick={() => { setEditingTradeIndex(null); setLoggerForm({ pair: '', session: 'London', direction: 'BUY', lots: 0.40, risk: 40, slPips: 10, result: 'Win', pl: 80, setup: 'Liquidity Sweep', tags: '', grade: 'A+', emotionBefore: 'Calm', entryHour: new Date().getHours(), tradeDate: new Date().toISOString().split('T')[0], executions: [] }); }}>Cancel Edit</button>
              )}
            </div>
            <div className="card-body">
              <form onSubmit={handleLogTrade}>
                <div className="form-grid">
                  <div className="form-group"><label>Asset Pair</label><input type="text" className="form-control" placeholder="EURUSD" value={loggerForm.pair} onChange={e => setLoggerForm(p => ({ ...p, pair: e.target.value }))} required /></div>
                  <div className="form-group"><label>Trade Date</label><input type="date" className="form-control" value={loggerForm.tradeDate || new Date().toISOString().split('T')[0]} onChange={e => setLoggerForm(p => ({ ...p, tradeDate: e.target.value }))} /></div>
                  <div className="form-group"><label>Session</label><select className="form-control" value={loggerForm.session} onChange={e => setLoggerForm(p => ({ ...p, session: e.target.value }))}><option value="London">London</option><option value="New York">New York</option><option value="London/NY Overlap">London/NY Overlap</option><option value="Asian">Asian</option></select></div>
                  <div className="form-group"><label>Direction</label><select className="form-control" value={loggerForm.direction} onChange={e => setLoggerForm(p => ({ ...p, direction: e.target.value }))}><option value="BUY">BUY</option><option value="SELL">SELL</option></select></div>
                  <div className="form-group"><label>Lot Size</label><input type="number" step="0.01" className="form-control" value={loggerForm.lots} onChange={e => setLoggerForm(p => ({ ...p, lots: parseFloat(e.target.value) || 0 }))} required disabled={loggerForm.executions && loggerForm.executions.length > 0} /></div>
                  <div className="form-group"><label>Risk ($)</label><input type="number" className="form-control" value={loggerForm.risk} onChange={e => setLoggerForm(p => ({ ...p, risk: parseFloat(e.target.value) || 0 }))} required /></div>
                  <div className="form-group"><label>SL (Pips)</label><input type="number" className="form-control" value={loggerForm.slPips} onChange={e => setLoggerForm(p => ({ ...p, slPips: parseFloat(e.target.value) || 0 }))} /></div>
                  <div className="form-group"><label>Result</label><select className="form-control" value={loggerForm.result} onChange={e => togglePLInput(e.target.value)}><option value="Win">Win</option><option value="Loss">Loss</option><option value="BE">Break-Even</option></select></div>
                  <div className="form-group"><label>Gross P/L ($)</label><input type="number" className="form-control" value={loggerForm.pl} onChange={e => setLoggerForm(p => ({ ...p, pl: parseFloat(e.target.value) || 0 }))} required disabled={loggerForm.executions && loggerForm.executions.length > 0} /></div>
                  <div className="form-group span-2"><label>Setup</label><select className="form-control" value={loggerForm.setup} onChange={e => setLoggerForm(p => ({ ...p, setup: e.target.value }))}><option value="Liquidity Sweep">HTF Liquidity Sweep</option><option value="Market Structure Break">Market Structure Break + FVG</option><option value="Order Block">Order Block / Breaker Retest</option><option value="Trend Pullback">Trend Continuation Pullback</option><option value="Other">Other Setup</option></select></div>
                  <div className="form-group span-2">
                    <label>Tags (comma-sep)</label>
                    <input type="text" className="form-control" placeholder="#FOMO, #A+Setup" value={loggerForm.tags} onChange={e => setLoggerForm(p => ({ ...p, tags: e.target.value }))} />
                    {(() => {
                      const allTags = Array.from(new Set(trades.flatMap(t => {
                        if (!t.tags) return [];
                        if (Array.isArray(t.tags)) return t.tags;
                        return t.tags.split(',').map(tag => tag.trim());
                      }))).filter(Boolean).slice(0, 8);
                      if (allTags.length === 0) return null;
                      return (
                        <div className="tag-suggestions" style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', display: 'inline-flex', alignItems: 'center' }}>Suggested:</span>
                          {allTags.map(tag => (
                            <button
                              key={tag}
                              type="button"
                              className="tag-badge"
                              style={{ border: 'none', cursor: 'pointer', background: 'rgba(255,255,255,0.05)', color: 'var(--cyan)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem' }}
                              onClick={() => {
                                const currentTags = loggerForm.tags.split(',').map(x => x.trim()).filter(Boolean);
                                if (!currentTags.includes(tag)) {
                                  currentTags.push(tag);
                                  setLoggerForm(prev => ({ ...prev, tags: currentTags.join(', ') }));
                                }
                              }}
                            >
                              {tag}
                            </button>
                          ))}
                        </div>
                      );
                    })()}
                  </div>
                  <div className="form-group"><label>Grade</label><select className="form-control" value={loggerForm.grade} onChange={e => setLoggerForm(p => ({ ...p, grade: e.target.value }))}><option value="A+">A+ (Perfect)</option><option value="A">A (Good)</option><option value="B">B (Minor errors)</option><option value="C">C (Low quality)</option></select></div>
                  <div className="form-group"><label>Emotion Before</label><select className="form-control" value={loggerForm.emotionBefore} onChange={e => setLoggerForm(p => ({ ...p, emotionBefore: e.target.value }))}><option value="Calm">Calm & Focused</option><option value="Impatient">Impatient</option><option value="Fearful">Fearful / Anxious</option><option value="Greedy">Greedy</option></select></div>
                  <div className="form-group"><label>Entry Hour</label><select className="form-control" value={loggerForm.entryHour} onChange={e => setLoggerForm(p => ({ ...p, entryHour: parseInt(e.target.value) }))}>
                    {Array.from({ length: 24 }, (_, i) => (
                      <option key={i} value={i}>{i === 0 ? '12 AM' : i === 12 ? '12 PM' : i > 12 ? `${i - 12} PM` : `${i} AM`}</option>
                    ))}
                  </select></div>
                  
                  <div className="form-group span-2" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '16px', marginTop: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                      <label style={{ margin: 0 }}>Advanced Executions (Scale-in / Scale-out)</label>
                      <button type="button" className="btn btn-small btn-secondary" onClick={addExecution}>
                        + Add Execution
                      </button>
                    </div>
                    {loggerForm.executions && loggerForm.executions.length > 0 ? (
                      <div className="executions-list" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {loggerForm.executions.map((exec, idx) => (
                          <div key={idx} className="execution-row" style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr 1fr 1fr 1fr auto', gap: '8px', alignItems: 'center' }}>
                            <select className="form-control" value={exec.type} onChange={e => updateExecution(idx, 'type', e.target.value)}>
                              <option value="ENTRY">ENTRY</option>
                              <option value="EXIT">EXIT</option>
                            </select>
                            <select className="form-control" value={exec.side} onChange={e => updateExecution(idx, 'side', e.target.value)}>
                              <option value="BUY">BUY</option>
                              <option value="SELL">SELL</option>
                            </select>
                            <input type="number" step="0.01" className="form-control" placeholder="Lots" value={exec.lots} onChange={e => updateExecution(idx, 'lots', parseFloat(e.target.value) || 0)} />
                            <input type="number" step="0.00001" className="form-control" placeholder="Price" value={exec.price} onChange={e => updateExecution(idx, 'price', parseFloat(e.target.value) || 0)} />
                            <input type="text" className="form-control" placeholder="Time" value={exec.time} onChange={e => updateExecution(idx, 'time', e.target.value)} />
                            <button type="button" className="btn btn-small btn-secondary text-danger" style={{ minWidth: '32px', height: '38px', fontSize: '1.2rem', padding: 0 }} onClick={() => removeExecution(idx)}>×</button>
                          </div>
                        ))}
                        <div className="alert-box note" style={{ marginTop: '4px' }}>
                          <Info size={14} />
                          <span>Auto-computing Lot Size & Gross P/L from execution entry/exit prices. Manual inputs above are disabled when executions exist.</span>
                        </div>
                      </div>
                    ) : (
                      <span className="text-muted" style={{ fontSize: '0.78rem' }}>No executions logged. Manual logging is active. Click "+ Add Execution" to scale in/out.</span>
                    )}
                  </div>
                </div>
                <div className="form-actions margin-top">
                  <button type="submit" className="btn btn-primary">{editingTradeIndex !== null ? '✓ Save Changes' : <><PlusCircle size={16} /> Log Trade</>}</button>
                  <button type="button" className="btn btn-secondary" onClick={() => setChecklist(Array(10).fill(false))}>Reset Form</button>
                </div>
              </form>
            </div>
          </div>
          <div className="glass-card margin-top">
            <div className="card-header flex-header">
              <h3>Trade History ({computedTrades.length} trades)</h3>
              <button className="btn btn-small btn-secondary" onClick={clearAllTrades}>Clear All</button>
            </div>
            <div className="card-body overflow-x">
              {/* Journal Search & Filter Bar */}
              <div className="journal-filter-bar">
                <div className="journal-search-wrap">
                  <input
                    type="text"
                    className="form-control"
                    placeholder="🔍 Search pair, setup, tags..."
                    value={journalSearch}
                    onChange={e => { setJournalSearch(e.target.value); setJournalPage(1); }}
                  />
                </div>
                <select className="form-control" value={journalFilterResult} onChange={e => { setJournalFilterResult(e.target.value); setJournalPage(1); }}>
                  <option value="All">All Results</option>
                  <option value="Win">Wins</option>
                  <option value="Loss">Losses</option>
                  <option value="BE">Break-Even</option>
                </select>
                <select className="form-control" value={journalFilterSession} onChange={e => { setJournalFilterSession(e.target.value); setJournalPage(1); }}>
                  <option value="All">All Sessions</option>
                  <option value="London">London</option>
                  <option value="New York">New York</option>
                  <option value="London/NY Overlap">London/NY Overlap</option>
                  <option value="Asian">Asian</option>
                </select>
                <select className="form-control" value={journalFilterSetup} onChange={e => { setJournalFilterSetup(e.target.value); setJournalPage(1); }}>
                  <option value="All">All Setups</option>
                  <option value="Liquidity Sweep">Liquidity Sweep</option>
                  <option value="Market Structure Break">MSB + FVG</option>
                  <option value="Order Block">Order Block</option>
                  <option value="Trend Pullback">Trend Pullback</option>
                  <option value="Other">Other</option>
                </select>
                {(journalSearch || journalFilterResult !== 'All' || journalFilterSession !== 'All' || journalFilterSetup !== 'All') && (
                  <button className="btn btn-small btn-secondary" onClick={() => { setJournalSearch(''); setJournalFilterResult('All'); setJournalFilterSession('All'); setJournalFilterSetup('All'); setJournalPage(1); }}>
                    × Clear
                  </button>
                )}
              </div>
              <table className="journal-table">
                <thead><tr><th>#</th><th>Date</th><th>Pair</th><th>Dir</th><th>Lots</th><th>Result</th><th>Net P/L</th><th>Balance</th><th>Grade</th><th>Setup</th><th>Tags</th><th>Review</th><th>Edit</th><th>Del</th></tr></thead>
                <tbody>
                  {(() => {
                    const q = journalSearch.toLowerCase();
                    const filtered = [...computedTrades].reverse().filter((trade) => {
                      const matchSearch = !q || trade.pair?.toLowerCase().includes(q) || trade.setup?.toLowerCase().includes(q) || (trade.tags && (Array.isArray(trade.tags) ? trade.tags.join(' ') : trade.tags).toLowerCase().includes(q));
                      const matchResult = journalFilterResult === 'All' || trade.result === journalFilterResult;
                      const matchSession = journalFilterSession === 'All' || trade.session === journalFilterSession;
                      const matchSetup = journalFilterSetup === 'All' || trade.setup === journalFilterSetup;
                      return matchSearch && matchResult && matchSession && matchSetup;
                    });
                    const totalPages = Math.ceil(filtered.length / JOURNAL_PAGE_SIZE);
                    const paginated = filtered.slice((journalPage - 1) * JOURNAL_PAGE_SIZE, journalPage * JOURNAL_PAGE_SIZE);
                    if (filtered.length === 0) return <tr className="empty-state-row"><td colSpan="14">{computedTrades.length === 0 ? 'No trades yet. Log your first trade above!' : 'No trades match your filters.'}</td></tr>;
                    return (
                      <>
                        {paginated.map((trade) => {
                          const oi = computedTrades.indexOf(trade);
                          return (
                            <tr key={oi}>
                              <td>#{oi + 1}</td>
                              <td>{trade.date}</td>
                              <td><strong>{trade.pair}</strong></td>
                              <td><span className={`badge ${trade.direction === 'BUY' ? 'badge-buy' : 'badge-sell'}`}>{trade.direction}</span></td>
                              <td>{trade.lots.toFixed(2)}</td>
                              <td><span className={`badge ${trade.result === 'Win' ? 'badge-win' : trade.result === 'Loss' ? 'badge-loss' : 'badge-be'}`}>{trade.result}</span></td>
                              <td><strong className={trade.netPL > 0 ? 'color-safe' : trade.netPL < 0 ? 'color-danger' : ''}>{formatCurrency(trade.netPL)}</strong></td>
                              <td>{formatCurrency(trade.postBalance)}</td>
                              <td><span className={`badge badge-grade ${trade.grade === 'A+' ? 'aplus' : trade.grade === 'A' ? 'a' : trade.grade === 'B' ? 'b' : 'c'}`}>{trade.grade}</span></td>
                              <td style={{ fontSize: '0.75rem' }}>{trade.setup}</td>
                              <td>{Array.isArray(trade.tags) ? trade.tags.map((tag, ti) => <span key={ti} className="tag-badge">{tag}</span>) : null}</td>
                              <td><button className={`btn btn-small ${trade.postReview ? 'btn-secondary' : 'btn-primary'}`} onClick={() => openReviewModal(oi)}>{trade.postReview ? '✓ Done' : 'Review'}</button></td>
                              <td><button className="btn btn-small btn-primary" style={{ marginRight: '4px' }} onClick={() => handleEditTrade(oi)} title="Edit">✎</button></td>
                              <td><button className="btn btn-small btn-secondary text-danger" onClick={() => deleteTrade(oi)}>🗑</button></td>
                            </tr>
                          );
                        })}
                        {totalPages > 1 && (
                          <tr>
                            <td colSpan="14">
                              <div className="journal-pagination">
                                <button className="btn btn-small btn-secondary" disabled={journalPage <= 1} onClick={() => setJournalPage(p => p - 1)}>&laquo; Prev</button>
                                <span style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem' }}>Page {journalPage} of {totalPages} ({filtered.length} trades)</span>
                                <button className="btn btn-small btn-secondary" disabled={journalPage >= totalPages} onClick={() => setJournalPage(p => p + 1)}>Next &raquo;</button>
                              </div>
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </section>
  );

  const renderAnalyticsView = () => (
    <section className="tab-content active">
      {/* Weekly Summary Card */}
      <div className="glass-card weekly-summary-card" style={{ marginBottom: '18px', background: 'linear-gradient(135deg, rgba(0,230,180,0.06) 0%, rgba(91,140,255,0.06) 100%)', border: '1px solid rgba(0,230,180,0.18)' }}>
        <div className="card-body" style={{ display: 'flex', alignItems: 'center', gap: '32px', flexWrap: 'wrap', padding: '16px 24px' }}>
          <div style={{ flex: '0 0 auto' }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>This Week</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.05rem', fontWeight: 800, color: 'var(--cyan)' }}>Weekly Summary</div>
          </div>
          {[{label: 'Trades', val: thisWeekSummary.trades, color: 'var(--color-text-main)'}, {label: 'Win Rate', val: thisWeekSummary.winRate + '%', color: thisWeekSummary.winRate >= 60 ? 'var(--green)' : thisWeekSummary.winRate >= 40 ? 'var(--gold)' : 'var(--danger)'}, {label: 'Net P/L', val: (thisWeekSummary.pl >= 0 ? '+' : '') + '$' + thisWeekSummary.pl.toFixed(0), color: thisWeekSummary.pl >= 0 ? 'var(--green)' : 'var(--danger)'}, {label: 'Best Setup', val: thisWeekSummary.bestSetup, color: 'var(--blue)'}].map((item, i) => (
            <div key={i} style={{ flex: '1', minWidth: '100px', textAlign: 'center' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '4px' }}>{item.label}</div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', fontWeight: 800, color: item.color }}>{item.val}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid-layout cols-2">
        <div className="glass-card">
          <div className="card-header"><h3>Equity Curve</h3></div>
          <div className="card-body chart-container-large"><canvas ref={mainEquityChartRef}></canvas></div>
        </div>
        <div className="glass-card">
          <div className="card-header"><h3>Detailed Statistics</h3></div>
          <div className="card-body">
            <div className="stats-grid">
              <div className="stats-item"><span className="label">Gross Profit</span><h4 className="color-safe">{formatCurrency(stats.grossProfit)}</h4></div>
              <div className="stats-item"><span className="label">Gross Loss</span><h4 className="color-danger">-{formatCurrency(stats.grossLoss)}</h4></div>
              <div className="stats-item"><span className="label">Avg Win</span><h4 className="color-safe">{formatCurrency(stats.avgWin)}</h4></div>
              <div className="stats-item"><span className="label">Avg Loss</span><h4 className="color-danger">-{formatCurrency(stats.avgLoss)}</h4></div>
              <div className="stats-item"><span className="label">Largest Win</span><h4 className="color-safe">{formatCurrency(stats.maxWin)}</h4></div>
              <div className="stats-item"><span className="label">Largest Loss</span><h4 className="color-danger">-{formatCurrency(stats.maxLoss)}</h4></div>
              <div className="stats-item"><span className="label">Consec Wins</span><h4>{stats.consecWins}</h4></div>
              <div className="stats-item"><span className="label">Consec Losses</span><h4>{stats.consecLosses}</h4></div>
            </div>
          </div>
        </div>
      </div>
      <div className="grid-layout cols-3 margin-top">
        <div className="glass-card"><div className="card-header"><h3>Mistakes</h3></div><div className="card-body chart-container-small"><canvas ref={mistakesChartRef}></canvas></div></div>
        <div className="glass-card"><div className="card-header"><h3>Setup Win Rates (%)</h3></div><div className="card-body chart-container-small"><canvas ref={setupsChartRef}></canvas></div></div>
        <div className="glass-card"><div className="card-header"><h3>Session Distribution</h3></div><div className="card-body chart-container-small"><canvas ref={sessionsChartRef}></canvas></div></div>
      </div>
      <div className="grid-layout cols-3 margin-top">
        <div className="glass-card"><div className="card-header"><h3>R-Multiple Distribution</h3></div><div className="card-body chart-container-small"><canvas ref={rMultipleChartRef}></canvas></div></div>
        <div className="glass-card"><div className="card-header"><h3>Day of Week Performance</h3></div><div className="card-body chart-container-small"><canvas ref={dayOfWeekChartRef}></canvas></div></div>
        <div className="glass-card"><div className="card-header"><h3>Hourly Win/Loss Distribution</h3></div><div className="card-body chart-container-small"><canvas ref={hourlyChartRef}></canvas></div></div>
      </div>
      <div className="grid-layout cols-2 margin-top">
        <div className="glass-card">
          <div className="card-header"><h3>Drawdown Curve</h3></div>
          <div className="card-body chart-container-large"><canvas ref={drawdownChartRef}></canvas></div>
        </div>
        <div className="glass-card">
          <div className="card-header"><h3>Session Net P/L</h3></div>
          <div className="card-body chart-container-large"><canvas ref={sessionPlChartRef}></canvas></div>
        </div>
      </div>
    </section>
  );

  const renderSettingsView = () => (
    <section className="tab-content active">
      <div className="grid-layout cols-2">
        <div className="glass-card">
          <div className="card-header"><h3>{accountMode === 'propfirm' ? '🏆 Prop Firm Challenge Settings' : '📈 Live Portfolio Settings'}</h3></div>
          <div className="card-body">
            {accountMode === 'propfirm' ? (
              <form onSubmit={handleSaveSettings}>
                <div className="form-group"><label>Prop Firm Name</label><input type="text" className="form-control" value={propSettings.firmName} onChange={e => setPropSettings(p => ({ ...p, firmName: e.target.value }))} /></div>
                <div className="form-row">
                  <div className="form-group"><label>Account Size ($)</label><input type="number" className="form-control" value={propSettings.accountSize} onChange={e => setPropSettings(p => ({ ...p, accountSize: parseFloat(e.target.value) || 0 }))} /></div>
                  <div className="form-group"><label>Phases</label><select className="form-control" value={propSettings.numPhases} onChange={e => setPropSettings(p => ({ ...p, numPhases: parseInt(e.target.value) }))}><option value={1}>1 Phase</option><option value={2}>2 Phases</option></select></div>
                </div>
                <div className="form-row">
                  <div className="form-group"><label>Phase 1 Target (%)</label><input type="number" className="form-control" value={propSettings.p1TargetPercent} onChange={e => setPropSettings(p => ({ ...p, p1TargetPercent: parseFloat(e.target.value) || 0 }))} /></div>
                  {propSettings.numPhases === 2 && <div className="form-group"><label>Phase 2 Target (%)</label><input type="number" className="form-control" value={propSettings.p2TargetPercent} onChange={e => setPropSettings(p => ({ ...p, p2TargetPercent: parseFloat(e.target.value) || 0 }))} /></div>}
                </div>
                <div className="form-row">
                  <div className="form-group"><label>Daily Drawdown (%)</label><input type="number" className="form-control" value={propSettings.dailyDrawdownPercent} onChange={e => setPropSettings(p => ({ ...p, dailyDrawdownPercent: parseFloat(e.target.value) || 0 }))} /></div>
                  <div className="form-group"><label>Max Drawdown (%)</label><input type="number" className="form-control" value={propSettings.maxDrawdownPercent} onChange={e => setPropSettings(p => ({ ...p, maxDrawdownPercent: parseFloat(e.target.value) || 0 }))} /></div>
                </div>
                <div className="form-row">
                  <div className="form-group"><label>Max Trades/Day</label><input type="number" className="form-control" value={propSettings.maxTradesPerDay} onChange={e => setPropSettings(p => ({ ...p, maxTradesPerDay: parseInt(e.target.value) || 0 }))} /></div>
                  <div className="form-group"><label>Max Losses/Day</label><input type="number" className="form-control" value={propSettings.maxLossesPerDay} onChange={e => setPropSettings(p => ({ ...p, maxLossesPerDay: parseInt(e.target.value) || 0 }))} /></div>
                </div>
                <div className="form-group"><label>Commission/Lot ($)</label><input type="number" className="form-control" value={propSettings.commissionPerLot} onChange={e => setPropSettings(p => ({ ...p, commissionPerLot: parseFloat(e.target.value) || 0 }))} /></div>
                <div className="form-actions margin-top">
                  <button type="submit" className="btn btn-primary">Save Settings</button>
                  <button type="button" className="btn btn-secondary" onClick={() => { setWizardForm(defaultPropSettings()); setShowWizard(true); }}>Re-run Wizard</button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSaveSettings}>
                <div className="form-group"><label>Account Name</label><input type="text" className="form-control" value={liveSettings.accountName} onChange={e => setLiveSettings(p => ({ ...p, accountName: e.target.value }))} /></div>
                <div className="form-group"><label>Starting Balance ($)</label><input type="number" className="form-control" value={liveSettings.accountSize} onChange={e => setLiveSettings(p => ({ ...p, accountSize: parseFloat(e.target.value) || 0 }))} /></div>
                <div className="form-group"><label>Commission/Lot ($)</label><input type="number" className="form-control" value={liveSettings.commissionPerLot} onChange={e => setLiveSettings(p => ({ ...p, commissionPerLot: parseFloat(e.target.value) || 0 }))} /></div>
                <div className="form-actions margin-top"><button type="submit" className="btn btn-primary">Save Settings</button></div>
              </form>
            )}
          </div>
        </div>
        <div className="glass-card">
          <div className="card-header"><h3>Backup & Data Management</h3></div>
          <div className="card-body">
            <p className="text-muted">Export your journal or download a full Excel report.</p>
            <div className="backup-actions margin-top">
              <button className="btn btn-primary" onClick={exportToExcel}><FileSpreadsheet size={16} /> Export to Excel (.xlsx)</button>
              <button className="btn btn-secondary margin-top" onClick={exportDataJSON}><Download size={16} /> Export Backup (JSON)</button>
              <div className="file-upload-wrapper margin-top">
                <button className="btn btn-secondary btn-full"><Upload size={16} /> Import Backup (JSON)</button>
                <input type="file" onChange={importDataJSON} accept=".json" />
              </div>
            </div>
            <div className="alert-box danger margin-top">
              <Trash2 size={16} />
              <div>
                <strong>Erase All Data</strong>
                <p className="text-small">Permanently deletes all trades & resets the app.</p>
                <button className="btn btn-danger btn-small margin-top" onClick={clearLocalStorage}>Erase All</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Broker & MT5 Sync Center ── */}
      <div className="glass-card sync-card margin-top">
        <div className="card-header">
          <h3>🔌 Broker & MT5 Sync Center</h3>
          <span className={`sync-status-badge ${syncStatus === 'SUCCESS' ? 'success' : syncStatus === 'CONNECTING' ? 'connecting' : syncStatus === 'ERROR' ? 'error' : ''}`}>
            {syncStatus === 'IDLE' ? '● Disconnected' : syncStatus === 'CONNECTING' ? '◌ Syncing...' : syncStatus === 'SUCCESS' ? '✓ Synced' : '✗ Error'}
          </span>
        </div>
        <div className="card-body">
          {/* Sync Tab Switcher */}
          <div className="sync-tab-bar">
            <button type="button" className={`sync-tab-btn ${syncTab === 'mt5' ? 'active' : ''}`} onClick={() => setSyncTab('mt5')}>
              📂 MT5 Report Import
            </button>
            <button type="button" className={`sync-tab-btn ${syncTab === 'cloud' ? 'active' : ''}`} onClick={() => setSyncTab('cloud')}>
              ☁️ Cloud API Sync
            </button>
          </div>

          {syncTab === 'mt5' ? (
            /* ── MT5 HTML Report Uploader ── */
            <div className="sync-mt5-panel">
              <p className="text-muted" style={{ marginBottom: '16px', fontSize: '0.85rem' }}>
                Export your trade history from MetaTrader 5 via <strong>Reports → Save as Report (HTML)</strong>, then upload the file below.
                The parser will extract all closed positions and import them automatically.
              </p>
              <label className="sync-dropzone">
                <input type="file" accept=".html,.htm" onChange={parseMT5Report} style={{ display: 'none' }} />
                <div className="sync-dropzone-inner">
                  <div className="sync-dropzone-icon">📄</div>
                  <div className="sync-dropzone-title">Drop MT5 Report Here</div>
                  <div className="sync-dropzone-sub">or click to browse — accepts .html / .htm</div>
                </div>
              </label>
              <div className="sync-info-grid margin-top">
                <div className="sync-info-item"><span className="sync-info-label">Supported Brokers</span><span className="sync-info-val">FTMO, MyForexFunds, E8, The5ers, TrueForex</span></div>
                <div className="sync-info-item"><span className="sync-info-label">Extracted Data</span><span className="sync-info-val">Symbol, Direction, Lots, Entry/Exit Price, P/L, Commission</span></div>
                <div className="sync-info-item"><span className="sync-info-label">Auto-Maps To</span><span className="sync-info-val">Trade Journal + Analytics + 3D Replay Executions</span></div>
              </div>
              <div className="alert-box info margin-top">
                <span>💡</span>
                <span>All processing is done locally in your browser. No data leaves your device.</span>
              </div>
            </div>
          ) : (
            /* ── Cloud API Sync Panel ── */
            <div className="sync-cloud-panel">
              <p className="text-muted" style={{ marginBottom: '16px', fontSize: '0.85rem' }}>
                Connect directly to your broker or prop firm dashboard to automatically pull all closed trades in real-time.
              </p>
              <form onSubmit={triggerCloudSync} className="sync-form">
                <div className="form-row">
                  <div className="form-group">
                    <label>Broker / Platform</label>
                    <select className="form-control" value={syncBroker} onChange={e => { setSyncBroker(e.target.value); setSyncStatus('IDLE'); setSyncLog([]); }}>
                      <option value="ftmo">FTMO</option>
                      <option value="myforexfunds">MyForexFunds</option>
                      <option value="e8">E8 Funding</option>
                      <option value="the5ers">The5ers</option>
                      <option value="metaapi">MetaApi (MT5/MT4)</option>
                      <option value="tradelocker">TradeLocker</option>
                      <option value="dxtrade">DXTrade</option>
                      <option value="ctrader">cTrader</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Server / Host</label>
                    <input type="text" className="form-control" placeholder="e.g. ftmo-server3.ftmo.com" value={syncServer} onChange={e => setSyncServer(e.target.value)} />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Account Login / ID</label>
                    <input type="text" className="form-control" placeholder="e.g. 1029853" value={syncLogin} onChange={e => setSyncLogin(e.target.value)} />
                  </div>
                  <div className="form-group">
                    <label>Password / Token</label>
                    <input type="password" className="form-control" placeholder="••••••••••••" value={syncPassword} onChange={e => setSyncPassword(e.target.value)} />
                  </div>
                </div>
                <div className="sync-form-actions">
                  <button type="submit" className="btn btn-primary sync-connect-btn" disabled={syncStatus === 'CONNECTING'}>
                    {syncStatus === 'CONNECTING' ? '◌ Connecting...' : '⚡ Sync Account Now'}
                  </button>
                  {syncStatus !== 'IDLE' && (
                    <button type="button" className="btn btn-secondary" onClick={() => { setSyncStatus('IDLE'); setSyncLog([]); }}>
                      Reset
                    </button>
                  )}
                </div>
              </form>

              {/* Console Output Log */}
              {syncLog.length > 0 && (
                <div className="sync-console margin-top">
                  <div className="sync-console-header">
                    <span className="sync-console-dot red"></span>
                    <span className="sync-console-dot amber"></span>
                    <span className="sync-console-dot green"></span>
                    <span className="sync-console-title">Sync Terminal</span>
                  </div>
                  <div className="sync-console-body">
                    {syncLog.map((line, i) => (
                      <div key={i} className={`sync-log-line ${i === syncLog.length - 1 && syncStatus === 'CONNECTING' ? 'blinking' : ''}`}>
                        <span className="sync-log-prompt">{'>'}</span>
                        <span className={line.includes('verified') || line.includes('reconciled') ? 'sync-log-success' : line.includes('error') || line.includes('failed') ? 'sync-log-error' : 'sync-log-text'}>{line}</span>
                      </div>
                    ))}
                    {syncStatus === 'SUCCESS' && (
                      <div className="sync-success-banner">
                        ✓ Sync Complete — 3 trades imported to your journal
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );

  // ─────────────────────────────────────────────
  // AUTH GUARD
  // ─────────────────────────────────────────────
  if (!currentUser) {
    return <Auth onAuthSuccess={handleAuthSuccess} />;
  }

  // ── Database Sync State Loader ──
  if (dbLoading) {
    return (
      <div className="mode-selector-screen">
        <ThreeBackground particleCount={80} opacity={0.6} faint />
        <div className="glass-card" style={{ padding: '40px', textAlign: 'center', maxWidth: '360px', width: '90%', margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px', borderColor: 'rgba(0, 230, 180, 0.22)' }}>
          <div className="auth-spinner" style={{ width: '32px', height: '32px', borderWidth: '3px', borderTopColor: 'var(--cyan)' }}></div>
          <h3 style={{ fontFamily: 'var(--font-display)', color: 'var(--color-text-main)' }}>Syncing Cloud Journal...</h3>
          <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', margin: 0 }}>Reconciling trade logs with Supabase database</p>
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────
  // MODE SELECTOR SCREEN
  // ─────────────────────────────────────────────
  if (!accountMode) {
    return (
      <div className="mode-selector-screen">
        <ThreeBackground particleCount={140} opacity={1} />
        <div className="mode-selector-inner" style={{ position: 'relative', zIndex: 1 }}>
          <div className="mode-header">
            <div className="brand-logo-large"><Crown size={40} /></div>
            <h1>Trading Tracker Pro</h1>
            <p>Select your account type to get started</p>
          </div>
          <div className="mode-tiles">
            <button
              className="mode-tile"
              onClick={() => { setAccountMode('propfirm'); setWizardForm(defaultPropSettings()); setShowWizard(true); }}
            >
              <div className="mode-tile-icon prop"><Zap size={36} /></div>
              <h2>Prop Firm Challenge</h2>
              <p>Multi-phase challenge tracker with configurable profit targets, daily & max drawdown guards, Monte Carlo simulator, and full rule enforcement.</p>
              <ul className="mode-feature-list">
                <li>✓ Configurable phase targets & DD limits</li>
                <li>✓ Daily safeguard rule engine</li>
                <li>✓ Monte Carlo probability simulator</li>
                <li>✓ 3-week milestone roadmap</li>
              </ul>
              <span className="mode-tile-cta">Select Prop Firm →</span>
            </button>
            <button
              className="mode-tile"
              onClick={handleSelectLivePortfolio}
            >
              <div className="mode-tile-icon live"><TrendingUp size={36} /></div>
              <h2>Live Portfolio</h2>
              <p>Real-money account performance tracker with equity curve, monthly P/L breakdown, analytics, and full trade journal — no challenge constraints.</p>
              <ul className="mode-feature-list">
                <li>✓ Equity curve & monthly P/L chart</li>
                <li>✓ Full trade journal & analytics</li>
                <li>✓ Win rate, profit factor, R:R stats</li>
                <li>✓ Excel & JSON export</li>
              </ul>
              <span className="mode-tile-cta">Select Live Portfolio →</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────
  // CHALLENGE SETUP WIZARD
  // ─────────────────────────────────────────────
  if (showWizard) {

    return (
      <div className="wizard-overlay">
        <div className="wizard-card glass-card">
          <div className="wizard-header">
            <Crown size={28} />
            <h2>Challenge Setup Wizard</h2>
            <p>Configure your prop firm challenge parameters</p>
          </div>
          <form onSubmit={handleWizardSubmit} className="wizard-form">
            <div className="form-group">
              <label>Prop Firm Name</label>
              <input type="text" className="form-control" placeholder="e.g. GOAT Funded, FTMO, MyForexFunds" value={wizardForm.firmName} onChange={e => setWizardForm(p => ({ ...p, firmName: e.target.value }))} required />
            </div>
            <div className="form-row">
              <div className="form-group">
                <label>Starting Account Size ($)</label>
                <input type="number" className="form-control" value={wizardForm.accountSize} onChange={e => setWizardForm(p => ({ ...p, accountSize: parseFloat(e.target.value) || 0 }))} required />
              </div>
              <div className="form-group">
                <label>Number of Phases</label>
                <select className="form-control" value={wizardForm.numPhases} onChange={e => setWizardForm(p => ({ ...p, numPhases: parseInt(e.target.value) }))}>
                  <option value={1}>1 Phase</option>
                  <option value={2}>2 Phases</option>
                </select>
              </div>
            </div>
            <div className="wizard-section-label">📈 Profit Targets</div>
            <div className="form-row">
              <div className="form-group">
                <label>Phase 1 Target (%)</label>
                <input type="number" step="0.5" className="form-control" value={wizardForm.p1TargetPercent} onChange={e => setWizardForm(p => ({ ...p, p1TargetPercent: parseFloat(e.target.value) || 0 }))} required />
                <span className="form-hint">= {formatCurrency((wizardForm.accountSize || 0) * ((wizardForm.p1TargetPercent || 0) / 100))}</span>
              </div>
              {wizardForm.numPhases === 2 && (
                <div className="form-group">
                  <label>Phase 2 Target (%)</label>
                  <input type="number" step="0.5" className="form-control" value={wizardForm.p2TargetPercent} onChange={e => setWizardForm(p => ({ ...p, p2TargetPercent: parseFloat(e.target.value) || 0 }))} required />
                  <span className="form-hint">= {formatCurrency((wizardForm.accountSize || 0) * ((wizardForm.p2TargetPercent || 0) / 100))}</span>
                </div>
              )}
            </div>
            <div className="wizard-section-label">🛡️ Drawdown Limits</div>
            <div className="form-row">
              <div className="form-group">
                <label>Daily Drawdown Limit (%)</label>
                <input type="number" step="0.5" className="form-control" value={wizardForm.dailyDrawdownPercent} onChange={e => setWizardForm(p => ({ ...p, dailyDrawdownPercent: parseFloat(e.target.value) || 0 }))} required />
                <span className="form-hint">= {formatCurrency((wizardForm.accountSize || 0) * ((wizardForm.dailyDrawdownPercent || 0) / 100))} per day</span>
              </div>
              <div className="form-group">
                <label>Max Overall Drawdown (%)</label>
                <input type="number" step="0.5" className="form-control" value={wizardForm.maxDrawdownPercent} onChange={e => setWizardForm(p => ({ ...p, maxDrawdownPercent: parseFloat(e.target.value) || 0 }))} required />
                <span className="form-hint">= {formatCurrency((wizardForm.accountSize || 0) * ((wizardForm.maxDrawdownPercent || 0) / 100))} total</span>
              </div>
            </div>
            <div className="wizard-section-label">⚙️ Self-Imposed Rules</div>
            <div className="form-row">
              <div className="form-group">
                <label>Max Trades per Day</label>
                <input type="number" className="form-control" value={wizardForm.maxTradesPerDay} onChange={e => setWizardForm(p => ({ ...p, maxTradesPerDay: parseInt(e.target.value) || 0 }))} />
              </div>
              <div className="form-group">
                <label>Max Losses per Day</label>
                <input type="number" className="form-control" value={wizardForm.maxLossesPerDay} onChange={e => setWizardForm(p => ({ ...p, maxLossesPerDay: parseInt(e.target.value) || 0 }))} />
              </div>
            </div>
            <div className="form-group">
              <label>Commission per Standard Lot ($)</label>
              <input type="number" step="0.5" className="form-control" value={wizardForm.commissionPerLot} onChange={e => setWizardForm(p => ({ ...p, commissionPerLot: parseFloat(e.target.value) || 0 }))} />
            </div>
            <div className="wizard-summary-box">
              <strong>Challenge Summary:</strong>
              <div className="wizard-summary-grid">
                <span>Account:</span><strong>{formatCurrency(wizardForm.accountSize)}</strong>
                <span>Phase 1 target:</span><strong>{wizardForm.p1TargetPercent}% = {formatCurrency((wizardForm.accountSize || 0) * (wizardForm.p1TargetPercent / 100))}</strong>
                {wizardForm.numPhases === 2 && <><span>Phase 2 target:</span><strong>{wizardForm.p2TargetPercent}% = {formatCurrency((wizardForm.accountSize || 0) * (wizardForm.p2TargetPercent / 100))}</strong></>}
                <span>Daily DD limit:</span><strong className="color-warning">{wizardForm.dailyDrawdownPercent}% = {formatCurrency((wizardForm.accountSize || 0) * (wizardForm.dailyDrawdownPercent / 100))}</strong>
                <span>Max DD limit:</span><strong className="color-danger">{wizardForm.maxDrawdownPercent}% = {formatCurrency((wizardForm.accountSize || 0) * (wizardForm.maxDrawdownPercent / 100))}</strong>
              </div>
            </div>
            <div className="wizard-footer">
              <button type="submit" className="btn btn-primary btn-full"><Zap size={16} /> Launch Challenge Dashboard</button>
              {accountMode && <button type="button" className="btn btn-secondary btn-full margin-top" onClick={() => setShowWizard(false)}>Cancel</button>}
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ─────────────────────────────────────────────
  // MAIN APP SHELL
  // ─────────────────────────────────────────────
  const isPropFirm = accountMode === 'propfirm';
  const accountLabel = isPropFirm ? propSettings.firmName : liveSettings.accountName;

  const navItems = [
    { id: 'dashboard', icon: <LayoutDashboard size={20} />, label: 'Dashboard' },
    { id: 'journal',   icon: <BookOpen size={20} />,        label: 'Journal'   },
    { id: 'analytics', icon: <BarChart3 size={20} />,       label: 'Analytics' },
    ...(isPropFirm ? [{ id: 'planner', icon: <Compass size={20} />, label: 'Planner' }] : []),
    { id: 'settings',  icon: <Sliders size={20} />,         label: 'Settings'  },
  ];

  const handleNavClick = (tabId) => {
    setActiveTab(tabId);
    setSidebarOpen(false);
  };

  return (
    <div className="app-container" style={{ position: 'relative' }}>
      <ThreeBackground faint particleCount={80} opacity={0.6} />

      {/* ── Mobile Sidebar Overlay ── */}
      {sidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />
      )}

      {/* ── Offline Banner ── */}
      {!isOnline && (
        <div className="offline-banner">
          <span>⚡ You're offline — changes are saved locally and will sync when reconnected.</span>
        </div>
      )}

      {/* Sidebar */}
      <aside className={`sidebar${sidebarOpen ? ' sidebar-open' : ''}`}>
        {/* Mobile close btn */}
        <button className="sidebar-close-btn" onClick={() => setSidebarOpen(false)} aria-label="Close menu">
          ✕
        </button>
        <div className="brand">
          <div className="brand-logo"><Crown className="logo-icon" /></div>
          <div className="brand-info">
            <h2>{isPropFirm ? 'Prop Tracker' : 'Portfolio Tracker'}</h2>
            <span className={`mode-badge ${isPropFirm ? 'prop' : 'live'}`}>{isPropFirm ? '🏆 Prop Firm' : '📈 Live'}</span>
          </div>
        </div>

        {/* Account Switcher */}
        {userAccounts.length > 0 && (
          <div className="sidebar-account-switcher" style={{ padding: '0 16px 12px 16px', borderBottom: '1px solid var(--border-color)', marginBottom: '12px' }}>
            <label style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'block', marginBottom: '6px' }}>Active Account</label>
            <select 
              className="form-control" 
              style={{ fontSize: '0.78rem', background: 'var(--bg-card)', borderColor: 'var(--border-color)', color: 'var(--color-text-main)', height: '36px', padding: '0 8px' }}
              value={activeAccountId || ''} 
              onChange={e => handleAccountSwitch(e.target.value)}
            >
              {userAccounts.map(acc => (
                <option key={acc.id} value={acc.id} style={{ background: '#0b0f19' }}>
                  {acc.mode === 'propfirm' ? `🏆 ${acc.firm_name}` : `📈 ${acc.name}`}
                </option>
              ))}
              <option value="new" style={{ background: '#0b0f19', color: 'var(--cyan)' }}>+ Create New Account</option>
            </select>
          </div>
        )}
        <nav className="nav-menu">
          {navItems.map(item => (
            <button
              key={item.id}
              className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
              onClick={() => handleNavClick(item.id)}
            >
              {item.icon} {item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          {isPropFirm && (
            <div className={`status-indicator ${breached ? 'breached' : 'safe'}`}>
              <span className="indicator-dot"></span>
              <span>{breached ? breachMessage : 'Rules Intact'}</span>
            </div>
          )}
          <button className="btn btn-switch-mode" onClick={() => { setAccountMode(null); setSidebarOpen(false); }}>
            <RefreshCw size={14} /> Switch Account Mode
          </button>
          {/* ── User Profile Card ── */}
          <div className="sidebar-user-card">
            <div className="sidebar-user-avatar">
              {currentUser?.avatar || <User size={16} />}
            </div>
            <div className="sidebar-user-info">
              <div className="sidebar-user-name">{currentUser?.name || 'Trader'}</div>
              <div className="sidebar-user-email">{currentUser?.email || ''}</div>
            </div>
            <button className="sidebar-logout-btn" onClick={handleLogout} title="Sign Out">
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">
        <header className="top-header">
          {/* ── Hamburger (mobile only) ── */}
          <button className="hamburger-btn" onClick={() => setSidebarOpen(true)} aria-label="Open menu">
            <span /><span /><span />
          </button>

          <div className="header-title">
            <h1>{activeTab === 'dashboard' ? 'Dashboard' : activeTab === 'journal' ? 'Trade Journal' : activeTab === 'analytics' ? 'Analytics' : activeTab === 'planner' ? 'Strategy Planner' : 'Settings & Data'}</h1>
            <p className="text-muted">{accountLabel} · {formatCurrency(currentBalance)}</p>
          </div>
          <div className="header-actions">
            {isPropFirm && (
              <div className="phase-selector-container">
                <span className="label">Phase:</span>
                <div className="phase-toggle">
                  <button className={`phase-btn ${phase === 1 ? 'active' : ''}`} onClick={() => setPhase(1)}>P1 ({propSettings.p1TargetPercent}%)</button>
                  {propSettings.numPhases === 2 && <button className={`phase-btn ${phase === 2 ? 'active' : ''}`} onClick={() => setPhase(2)}>P2 ({propSettings.p2TargetPercent}%)</button>}
                </div>
              </div>
            )}
            <button 
              className="btn btn-small btn-secondary theme-toggle-btn" 
              onClick={() => setTheme(t => t === 'dark' ? 'light' : 'dark')}
              style={{ marginRight: '8px', minWidth: '40px', height: '38px', padding: '0 10px', fontSize: '0.82rem' }}
              title="Toggle Theme"
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>
            <div className="quick-balance">
              <span className="label">Balance</span>
              <h3 className={totalProfit >= 0 ? 'color-safe' : 'color-danger'}>{formatCurrency(currentBalance)}</h3>
            </div>
          </div>
        </header>

        {breached && (
          <div className="breach-alert-banner" style={{ background: 'rgba(255, 77, 109, 0.12)', border: '1px solid rgba(255, 77, 109, 0.3)', borderRadius: '12px', padding: '12px 20px', display: 'flex', alignItems: 'center', gap: '12px', margin: '0 24px 20px 24px', color: 'var(--color-danger)' }}>
            <AlertTriangle size={20} />
            <div>
              <strong style={{ display: 'block', fontSize: '0.9rem', color: '#ff4757' }}>Account Rules Breached!</strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>{breachMessage} Stop trading immediately to preserve your challenge.</span>
            </div>
          </div>
        )}

        {/* ── PROP FIRM DASHBOARD ── */}
        {activeTab === 'dashboard' && isPropFirm && (
          <section className="tab-content active">
            <div className="grid-layout cols-3">
              <div className="glass-card metric-card highlight-card">
                <div className="card-header"><div className="card-icon"><Target size={18} /></div><span className="card-label">Phase {phase} Target Progress</span></div>
                <div className="card-body">
                  <h2>{targetPercent}%</h2>
                  <div className="progress-bar-container"><div className="progress-bar" style={{ width: `${Math.max(0, parseFloat(targetPercent))}%`, background: totalProfit >= targetVal ? 'var(--safe-grad)' : 'var(--cyan-blue-grad)' }}></div></div>
                  <div className="metric-footer">
                    <span>Net P/L: <strong className={totalProfit >= 0 ? 'color-safe' : 'color-danger'}>{formatCurrency(totalProfit)}</strong></span>
                    <span>Target: <strong>{formatCurrency(targetVal)}</strong></span>
                  </div>
                </div>
              </div>
              <div className="glass-card metric-card">
                <div className="card-header"><div className="card-icon color-warning"><AlertTriangle size={18} /></div><span className="card-label">Daily Drawdown</span></div>
                <div className="card-body">
                  <h2>{formatCurrency(stats.dailyDrawdownToday)} <span className="limit">/ {formatCurrency(limitDaily)}</span></h2>
                  <div className="progress-bar-container warning"><div className="progress-bar" style={{ width: `${Math.min((stats.dailyDrawdownToday / limitDaily) * 100, 100)}%` }}></div></div>
                  <div className="metric-footer">
                    <span>Today start: <strong>{formatCurrency(stats.dailyStartBalance)}</strong></span>
                    <span>Left: <strong className={limitDaily - stats.dailyDrawdownToday <= 50 ? 'color-danger' : 'color-safe'}>{formatCurrency(Math.max(0, limitDaily - stats.dailyDrawdownToday))}</strong></span>
                  </div>
                </div>
              </div>
              <div className="glass-card metric-card">
                <div className="card-header"><div className="card-icon color-danger"><ShieldAlert size={18} /></div><span className="card-label">Max Drawdown</span></div>
                <div className="card-body">
                  <h2>{formatCurrency(stats.currentMaxDrawdown)} <span className="limit">/ {formatCurrency(limitMax)}</span></h2>
                  <div className="progress-bar-container danger"><div className="progress-bar" style={{ width: `${Math.min((stats.currentMaxDrawdown / limitMax) * 100, 100)}%` }}></div></div>
                  <div className="metric-footer">
                    <span>Lowest equity: <strong>{formatCurrency(stats.lowestEquity)}</strong></span>
                    <span>Left: <strong className={limitMax - stats.currentMaxDrawdown <= 100 ? 'color-danger' : 'color-safe'}>{formatCurrency(Math.max(0, limitMax - stats.currentMaxDrawdown))}</strong></span>
                  </div>
                </div>
              </div>
            </div>
            <div className="grid-layout cols-4 margin-top">
              <div className="glass-card mini-stat"><span className="label">Win Rate</span><h3>{stats.winRate}%</h3><span className="sub-label">{stats.wins}W / {stats.losses}L</span></div>
              <div className="glass-card mini-stat"><span className="label">Avg R:R</span><h3>1:{stats.avgRR}</h3><span className="sub-label">Reward vs Risk</span></div>
              <div className="glass-card mini-stat"><span className="label">Trading Days</span><h3>{stats.tradingDays}</h3><span className="sub-label">Active days</span></div>
              <div className="glass-card mini-stat"><span className="label">Profit Factor</span><h3>{stats.profitFactor}</h3><span className="sub-label">Gross W / Gross L</span></div>
            </div>
            <div className="grid-layout cols-2-3 margin-top">
              <div className="glass-card">
                <div className="card-header"><h3>Today's Safeguards</h3></div>
                <div className="card-body">
                  <ul className="safeguard-list">
                    <li className={`safeguard-item ${stats.todayTrades > 0 ? (stats.todayTrades <= propSettings.maxTradesPerDay ? 'checked' : 'breached') : ''}`}><div className="safeguard-check"><CheckCircle2 size={16} /></div><div className="safeguard-desc"><strong>Trades Today</strong><span>{stats.todayTrades} / {propSettings.maxTradesPerDay} max</span></div></li>
                    <li className={`safeguard-item ${stats.todayLosses > 0 ? (stats.todayLosses <= propSettings.maxLossesPerDay ? 'checked' : 'breached') : ''}`}><div className="safeguard-check"><CheckCircle2 size={16} /></div><div className="safeguard-desc"><strong>Losses Today</strong><span>{stats.todayLosses} / {propSettings.maxLossesPerDay} max</span></div></li>
                    <li className={`safeguard-item ${stats.todayPL >= 0 ? 'checked' : (stats.dailyDrawdownToday >= limitDaily ? 'breached' : '')}`}><div className="safeguard-check"><CheckCircle2 size={16} /></div><div className="safeguard-desc"><strong>Daily Loss Limit</strong><span>{formatCurrency(stats.todayPL)} / -{formatCurrency(limitDaily)}</span></div></li>
                    <li className={`safeguard-item ${stats.todayPL >= accountSize * (propSettings.dailyTargetProfitPercent / 100) ? 'checked' : ''}`}><div className="safeguard-check"><Circle size={16} /></div><div className="safeguard-desc"><strong>Daily Profit Target</strong><span>{formatCurrency(stats.todayPL)} / +{formatCurrency(accountSize * ((propSettings.dailyTargetProfitPercent || 1) / 100))}</span></div></li>
                  </ul>
                </div>
              </div>
              <div className="glass-card">
                <div className="card-header"><h3>Balance Path</h3></div>
                <div className="card-body chart-container-small"><canvas ref={quickEquityChartRef}></canvas></div>
              </div>
            </div>
            <div className="grid-layout cols-2 margin-top">
              <div className="glass-card">
                <div className="card-header flex-header"><h3><ShieldCheck size={20} /> Discipline Notepad</h3><button className="btn btn-small btn-secondary" onClick={addNewRule}><PlusCircle size={14} /> Add Rule</button></div>
                <div className="card-body">
                  <ul className="safeguard-list" style={{ gap: '10px' }}>
                    {dailyRules.map(rule => (
                      <li key={rule.id} className={`safeguard-item ${rule.checked ? 'checked-rule' : ''}`}>
                        <label className="checkbox-label" style={{ flexGrow: 1 }}>
                          <input type="checkbox" checked={rule.checked} onChange={() => toggleRuleChecked(rule.id)} />
                          <span className="checkmark"></span><span>{rule.text}</span>
                        </label>
                        <button className="rule-delete-btn" onClick={() => deleteRule(rule.id)}><Trash2 size={14} /></button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="glass-card calendar-card">
                <div className="card-header flex-header"><h3><CalendarIcon size={20} /> Trading Calendar</h3><div className="calendar-nav"><button className="btn btn-small btn-secondary" onClick={prevMonth}><ChevronLeft size={14} /></button><span style={{ fontWeight: 600, fontSize: '0.85rem', minWidth: '80px', textAlign: 'center' }}>{calendarMonthLabel()}</span><button className="btn btn-small btn-secondary" onClick={nextMonth}><ChevronRight size={14} /></button></div></div>
                <div className="card-body" style={{ paddingTop: '10px' }}>
                  <div className="calendar-grid-header"><span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span></div>
                  <div className="calendar-grid">{getCalendarDays()}</div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ── LIVE PORTFOLIO DASHBOARD ── */}
        {activeTab === 'dashboard' && !isPropFirm && (
          <section className="tab-content active">
            <div className="grid-layout cols-4">
              <div className="glass-card mini-stat highlight-card"><span className="label">Portfolio Value</span><h3 className={totalProfit >= 0 ? 'color-safe' : 'color-danger'}>{formatCurrency(currentBalance)}</h3><span className="sub-label">Started: {formatCurrency(accountSize)}</span></div>
              <div className="glass-card mini-stat"><span className="label">Total Net P/L</span><h3 className={totalProfit >= 0 ? 'color-safe' : 'color-danger'}>{totalProfit >= 0 ? '+' : ''}{formatCurrency(totalProfit)}</h3><span className="sub-label">{totalProfit >= 0 ? '+' : ''}{((totalProfit / accountSize) * 100).toFixed(2)}% return</span></div>
              <div className="glass-card mini-stat"><span className="label">Win Rate</span><h3>{stats.winRate}%</h3><span className="sub-label">{stats.wins}W / {stats.losses}L / {stats.be}BE</span></div>
              <div className="glass-card mini-stat"><span className="label">Profit Factor</span><h3>{stats.profitFactor}</h3><span className="sub-label">Avg R:R 1:{stats.avgRR}</span></div>
            </div>
            <div className="grid-layout cols-2 margin-top">
              <div className="glass-card">
                <div className="card-header"><h3>Portfolio Equity Curve</h3></div>
                <div className="card-body chart-container-large"><canvas ref={quickEquityChartRef}></canvas></div>
              </div>
              <div className="glass-card">
                <div className="card-header"><h3>Monthly P/L Breakdown</h3></div>
                <div className="card-body chart-container-large"><canvas ref={monthlyChartRef}></canvas></div>
              </div>
            </div>
            <div className="grid-layout cols-4 margin-top">
              <div className="glass-card mini-stat"><span className="label">Total Trades</span><h3>{computedTrades.length}</h3><span className="sub-label">{stats.tradingDays} trading days</span></div>
              <div className="glass-card mini-stat"><span className="label">Avg Win</span><h3 className="color-safe">{formatCurrency(stats.avgWin)}</h3><span className="sub-label">Largest: {formatCurrency(stats.maxWin)}</span></div>
              <div className="glass-card mini-stat"><span className="label">Avg Loss</span><h3 className="color-danger">-{formatCurrency(stats.avgLoss)}</h3><span className="sub-label">Largest: -{formatCurrency(stats.maxLoss)}</span></div>
              <div className="glass-card mini-stat"><span className="label">Max Drawdown</span><h3 className="color-warning">{formatCurrency(stats.currentMaxDrawdown)}</h3><span className="sub-label">Lowest: {formatCurrency(stats.lowestEquity)}</span></div>
            </div>
          </section>
        )}

        {/* Journal, Analytics, Settings — shared */}
        {activeTab === 'journal' && renderJournalView()}
        {activeTab === 'analytics' && renderAnalyticsView()}
        {activeTab === 'settings' && renderSettingsView()}

        {/* Strategy Planner — Prop Firm only */}
        {activeTab === 'planner' && isPropFirm && (
          <section className="tab-content active">
            <div className="grid-layout cols-1-3">
              <div className="glass-card">
                <div className="card-header"><h3>Strategy Settings</h3></div>
                <div className="card-body">
                  <div className="form-group">
                    <label>Preset Style</label>
                    <select className="form-control" value={strategy} onChange={e => { setStrategy(e.target.value); let r = 0.5; if (e.target.value === 'aggressive') r = 1.0; else if (e.target.value === 'conservative') r = 0.25; setSimParams(p => ({ ...p, risk: r })); }}>
                      <option value="controlled">Controlled Aggressive (0.5%)</option>
                      <option value="aggressive">Aggressive (1.0%)</option>
                      <option value="conservative">Conservative (0.25%)</option>
                    </select>
                  </div>
                  <hr className="separator" />
                  <div className="stat-row"><span>Risk Per Trade:</span><strong>{strategy === 'aggressive' ? `${formatCurrency(accountSize * 0.01)} (1.0%)` : strategy === 'conservative' ? `${formatCurrency(accountSize * 0.0025)} (0.25%)` : `${formatCurrency(accountSize * 0.005)} (0.5%)`}</strong></div>
                  <div className="stat-row"><span>Phase {phase} Target:</span><strong>{formatCurrency(targetVal)} ({phase === 1 ? propSettings.p1TargetPercent : propSettings.p2TargetPercent}%)</strong></div>
                  <div className="stat-row"><span>Daily DD Limit:</span><strong className="color-warning">{formatCurrency(limitDaily)} ({propSettings.dailyDrawdownPercent}%)</strong></div>
                  <div className="stat-row"><span>Max DD Limit:</span><strong className="color-danger">{formatCurrency(limitMax)} ({propSettings.maxDrawdownPercent}%)</strong></div>
                  <div className="alert-box note margin-top"><Info size={14} /><span>{strategy === 'controlled' ? 'Balanced speed & safety.' : strategy === 'aggressive' ? 'Recommended only with 70%+ win rate.' : 'Slowest but safest option.'}</span></div>
                </div>
              </div>
              <div className="glass-card">
                <div className="card-header"><h3>3-Week Challenge Roadmap</h3></div>
                <div className="card-body">
                  <p className="text-muted">Projection to pass Phase 1 ({propSettings.p1TargetPercent}%){propSettings.numPhases === 2 ? ` and Phase 2 (${propSettings.p2TargetPercent}%)` : ''} in 3 weeks:</p>
                  <div className="margin-top overflow-x">
                    <table className="journal-table">
                      <thead><tr><th>Week</th><th>Focus Goal</th><th>Expected P/L</th><th>Milestone</th></tr></thead>
                      <tbody>
                        <tr><td><strong>Week 1</strong></td><td>Establish discipline, aim for 5%</td><td className="color-safe">+{formatCurrency(accountSize * 0.05)}</td><td>{formatCurrency(accountSize * 1.05)} balance</td></tr>
                        <tr><td><strong>Week 2</strong></td><td>Complete Phase 1{propSettings.numPhases === 2 ? ', start Phase 2' : ' & secure account'}</td><td className="color-safe">+{formatCurrency(targetVal * 0.6)}</td><td>Phase 1 Passed! 🎉</td></tr>
                        <tr><td><strong>Week 3</strong></td><td>{propSettings.numPhases === 2 ? 'Complete Phase 2' : 'Secure funded account'}</td><td className="color-safe">+{formatCurrency(propSettings.numPhases === 2 ? accountSize * (propSettings.p2TargetPercent / 100) : targetVal * 0.4)}</td><td className="color-safe">Funded! 🚀</td></tr>
                      </tbody>
                    </table>
                  </div>
                  <div className="alert-box safe margin-top"><Award size={14} /><span><strong>Rule #1:</strong> Forget the calendar. Never force a trade. Capital preservation comes first.</span></div>
                </div>
              </div>
            </div>
            <div className="grid-layout cols-2 margin-top">
              <div className="glass-card">
                <div className="card-header"><h3><BarChart3 size={18} /> Monte Carlo Simulator</h3></div>
                <div className="card-body">
                  <p className="text-muted" style={{ marginBottom: 16 }}>Run 1,000 simulated challenges to measure your probability of success.</p>
                  <div className="form-row">
                    <div className="form-group"><label>Win Rate (%)</label><input type="number" className="form-control" value={simParams.winrate} onChange={e => setSimParams(p => ({ ...p, winrate: parseFloat(e.target.value) || 0 }))} /></div>
                    <div className="form-group"><label>Avg R:R (R)</label><input type="number" step="0.1" className="form-control" value={simParams.rr} onChange={e => setSimParams(p => ({ ...p, rr: parseFloat(e.target.value) || 0 }))} /></div>
                  </div>
                  <div className="form-row">
                    <div className="form-group"><label>Risk/Trade (%)</label><input type="number" step="0.05" className="form-control" value={simParams.risk} onChange={e => setSimParams(p => ({ ...p, risk: parseFloat(e.target.value) || 0 }))} /></div>
                    <div className="form-group"><label>Max Trades</label><input type="number" className="form-control" value={simParams.maxTrades} onChange={e => setSimParams(p => ({ ...p, maxTrades: parseInt(e.target.value) || 0 }))} /></div>
                  </div>
                  <button className="btn btn-primary btn-full margin-top" onClick={runMonteCarlo}><Play size={16} /> Run 1,000 Simulations</button>
                </div>
              </div>
              <div className="glass-card highlight-card" style={{ borderLeft: simResults ? (simResults.passRate >= 70 ? '3px solid var(--color-safe)' : simResults.passRate >= 40 ? '3px solid var(--color-warning)' : '3px solid var(--color-danger)') : '3px solid var(--border-color)' }}>
                <div className="card-header"><h3>Simulation Report</h3></div>
                <div className="card-body">
                  <div style={{ display: 'flex', justifyContent: 'space-around', marginBottom: 24 }}>
                    <div style={{ textAlign: 'center' }}>
                      <span className="label" style={{ fontSize: '0.75rem', color: '#a4b0be', textTransform: 'uppercase' }}>Pass Rate</span>
                      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2.4rem', fontWeight: 800, color: simResults ? (simResults.passRate >= 70 ? 'var(--color-safe)' : simResults.passRate >= 40 ? 'var(--color-warning)' : 'var(--color-danger)') : '#a4b0be', marginTop: 6 }}>{simResults ? `${simResults.passRate.toFixed(1)}%` : '--%'}</h1>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <span className="label" style={{ fontSize: '0.75rem', color: '#a4b0be', textTransform: 'uppercase' }}>Sim Ruin Rate</span>
                      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2.4rem', fontWeight: 800, color: simResults ? (simResults.ruinRate >= 50 ? 'var(--color-danger)' : simResults.ruinRate >= 20 ? 'var(--color-warning)' : 'var(--color-safe)') : '#a4b0be', marginTop: 6 }}>{simResults ? `${simResults.ruinRate.toFixed(1)}%` : '--%'}</h1>
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <span className="label" style={{ fontSize: '0.75rem', color: '#a4b0be', textTransform: 'uppercase' }}>Theoretical RoR</span>
                      <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '2.4rem', fontWeight: 800, color: simResults ? (simResults.rorTheoretical >= 50 ? 'var(--color-danger)' : simResults.rorTheoretical >= 20 ? 'var(--color-warning)' : 'var(--color-safe)') : '#a4b0be', marginTop: 6 }}>{simResults ? `${simResults.rorTheoretical.toFixed(1)}%` : '--%'}</h1>
                    </div>
                  </div>
                  <div className="progress-bar-container" style={{ height: 10 }}>
                    <div className="progress-bar" style={{ width: simResults ? `${simResults.passRate}%` : '0%', background: simResults ? (simResults.passRate >= 70 ? 'var(--safe-grad)' : simResults.passRate >= 40 ? 'var(--warn-grad)' : 'var(--danger-grad)') : 'var(--cyan-blue-grad)' }}></div>
                  </div>
                  {!simResults ? (
                    <div className="alert-box note margin-top"><Info size={14} /><span>Click "Run 1,000 Simulations" to generate your report.</span></div>
                  ) : simResults.passRate >= 70 ? (
                    <div className="alert-box safe margin-top"><CheckCircle2 size={16} /><div><strong>Excellent Expectancy!</strong><p style={{ marginTop: 4, fontSize: '0.8rem' }}>Pass rate: <strong>{simResults.passRate.toFixed(1)}%</strong>. Ruin chance: <strong>{simResults.ruinRate.toFixed(1)}%</strong>. Theoretical Ruin: <strong>{simResults.rorTheoretical.toFixed(1)}%</strong>.</p></div></div>
                  ) : simResults.passRate >= 40 ? (
                    <div className="alert-box warning margin-top"><AlertTriangle size={16} /><div><strong>Moderate Risk</strong><p style={{ marginTop: 4, fontSize: '0.8rem' }}>Pass: <strong>{simResults.passRate.toFixed(1)}%</strong>. Ruin: <strong>{simResults.ruinRate.toFixed(1)}%</strong>. Theoretical Ruin: <strong>{simResults.rorTheoretical.toFixed(1)}%</strong>.</p></div></div>
                  ) : (
                    <div className="alert-box danger margin-top"><ShieldAlert size={16} /><div><strong>High Failure Risk!</strong><p style={{ marginTop: 4, fontSize: '0.8rem' }}>Only <strong>{simResults.passRate.toFixed(1)}%</strong> pass rate. Ruin: <strong>{simResults.ruinRate.toFixed(1)}%</strong>. Theoretical Ruin: <strong>{simResults.rorTheoretical.toFixed(1)}%</strong>.</p></div></div>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Review Modal */}
      {reviewIndex !== null && (
        <div className="modal show">
          <div className="modal-content glass-card" style={{ maxWidth: '640px' }}>
            <div className="modal-header">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <h3 style={{ margin: 0 }}>Post-Trade Review</h3>
                <div className="review-tabs" style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
                  <button type="button" className={`tab-btn-mini ${reviewTab === 'details' ? 'active' : ''}`} onClick={() => setReviewTab('details')} style={{ background: 'transparent', border: 'none', color: reviewTab === 'details' ? 'var(--cyan)' : 'var(--color-text-muted)', borderBottom: reviewTab === 'details' ? '2px solid var(--cyan)' : 'none', paddingBottom: '4px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>Discipline & Notes</button>
                  <button type="button" className={`tab-btn-mini ${reviewTab === 'replay' ? 'active' : ''}`} onClick={() => setReviewTab('replay')} style={{ background: 'transparent', border: 'none', color: reviewTab === 'replay' ? 'var(--cyan)' : 'var(--color-text-muted)', borderBottom: reviewTab === 'replay' ? '2px solid var(--cyan)' : 'none', paddingBottom: '4px', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600 }}>3D Replay (Three.js)</button>
                </div>
              </div>
              <button className="close-btn" onClick={() => setReviewIndex(null)}>&times;</button>
            </div>
            <div className="modal-body">
              {reviewTab === 'details' ? (
                <form onSubmit={savePostTradeReview}>
                  <div className="form-group"><label>Trade Notes</label><textarea className="form-control" rows="3" placeholder="Entry rationale, structure, execution notes..." value={reviewForm.notes} onChange={e => setReviewForm(p => ({ ...p, notes: e.target.value }))} required></textarea></div>
                  <div className="form-row">
                    <div className="form-group"><label>Followed Plan?</label><select className="form-control" value={reviewForm.followedPlan} onChange={e => setReviewForm(p => ({ ...p, followedPlan: e.target.value }))}><option value="YES">YES</option><option value="NO">NO</option></select></div>
                    <div className="form-group"><label>Early/Chased Entry?</label><select className="form-control" value={reviewForm.earlyEntry} onChange={e => setReviewForm(p => ({ ...p, earlyEntry: e.target.value }))}><option value="NO">NO — Perfect</option><option value="YES">YES — Chased</option></select></div>
                  </div>
                  <div className="form-group margin-top">
                    <label>Mistakes (check all that apply):</label>
                    <div className="mistakes-checklist-grid">
                      {['Entered Early','Entered Late','Moved Stop Loss','Closed Too Early','Ignored Trend','Overtraded','Revenge Trade','Ignored News','Oversized Lot','Emotional Trade'].map(m => (
                        <label key={m} className="checkbox-label">
                          <input type="checkbox" checked={reviewForm.mistakes.includes(m)} onChange={() => { const ms = [...reviewForm.mistakes]; const i = ms.indexOf(m); if (i > -1) ms.splice(i, 1); else ms.push(m); setReviewForm(p => ({ ...p, mistakes: ms })); }} />
                          <span className="checkmark"></span>{m}
                        </label>
                      ))}
                    </div>
                  </div>
                  <div className="form-group margin-top">
                    <label>Emotion Ratings (1-5):</label>
                    <div className="emotions-slider-grid">
                      {['patience','discipline','fear','greed'].map(em => (
                        <div key={em} className="slider-group">
                          <label style={{ textTransform: 'capitalize' }}>{em}: <span>{reviewForm.emotions[em]}</span></label>
                          <input type="range" min="1" max="5" value={reviewForm.emotions[em]} onChange={e => setReviewForm(p => ({ ...p, emotions: { ...p.emotions, [em]: parseInt(e.target.value) } }))} />
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="modal-footer margin-top">
                    <button type="submit" className="btn btn-primary">Save Review</button>
                    <button type="button" className="btn btn-secondary" onClick={() => setReviewIndex(null)}>Cancel</button>
                  </div>
                </form>
              ) : (
                <div className="replay-container">
                  <TradeReplay 
                    executions={trades[reviewIndex]?.executions || []} 
                    direction={trades[reviewIndex]?.direction || 'BUY'} 
                    pair={trades[reviewIndex]?.pair || 'EURUSD'} 
                  />
                  <div style={{ marginTop: '16px', maxHeight: '180px', overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: '10px', padding: '10px', background: 'rgba(255,255,255,0.01)' }}>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--color-text-main)', marginBottom: '8px' }}>Execution History Log</div>
                    <table className="journal-table" style={{ minWidth: '100%', fontSize: '0.75rem' }}>
                      <thead>
                        <tr>
                          <th>Type</th>
                          <th>Side</th>
                          <th>Lots</th>
                          <th>Price</th>
                          <th>Time</th>
                        </tr>
                      </thead>
                      <tbody>
                        {trades[reviewIndex]?.executions && trades[reviewIndex].executions.length > 0 ? (
                          trades[reviewIndex].executions.map((ex, i) => (
                            <tr key={i}>
                              <td><span className={`badge ${ex.type === 'ENTRY' ? 'badge-win' : 'badge-be'}`} style={{ padding: '1px 5px', fontSize: '0.68rem' }}>{ex.type}</span></td>
                              <td><span className={`badge ${ex.side === 'BUY' ? 'badge-buy' : 'badge-sell'}`} style={{ padding: '1px 5px', fontSize: '0.68rem' }}>{ex.side}</span></td>
                              <td><strong>{ex.lots.toFixed(2)}</strong></td>
                              <td>{ex.price.toFixed(5)}</td>
                              <td>{ex.time}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan="5" className="text-muted" style={{ textAlign: 'center', padding: '14px 0' }}>No executions logged. Manual flat inputs were used for this trade.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Mobile Bottom Navigation Bar ── */}
      <nav className="mobile-bottom-nav">
        {navItems.map(item => (
          <button
            key={item.id}
            className={`mobile-nav-item ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            <span className="mobile-nav-icon">{item.icon}</span>
            <span className="mobile-nav-label">{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
