import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BatteryFull,
  Bell,
  Brain,
  Signal,
  Sliders,
  Sprout,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { api } from './api';
import OverviewTab from './components/OverviewTab';
import ControlTab from './components/ControlTab';
import FeedbackTab from './components/FeedbackTab';
import HistoryTab from './components/HistoryTab';
import AlertsDrawer from './components/AlertsDrawer';

const TABS = [
  { id: 'overview', label: 'Tổng quan', icon: Activity },
  { id: 'control', label: 'Điều khiển', icon: Sliders },
  { id: 'feedback', label: 'Phản hồi AI', icon: Brain },
  { id: 'history', label: 'Lịch sử', icon: BarChart3 },
];

function useClock() {
  const [time, setTime] = useState(() =>
    new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  );
  useEffect(() => {
    const id = window.setInterval(() => {
      setTime(new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => window.clearInterval(id);
  }, []);
  return time;
}

export default function App() {
  const [activeTab, setActiveTab] = useState('overview');
  const [stateData, setStateData] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [history, setHistory] = useState(null);
  const [historyRange, setHistoryRange] = useState('day');
  const [historyLoading, setHistoryLoading] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [predicting, setPredicting] = useState(false);
  const [toast, setToast] = useState(null);
  const [pushEnabled, setPushEnabled] = useState(
    typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );

  const clock = useClock();
  const latestAlertIdRef = useRef(null);

  const showToast = useCallback((message, tone = 'success') => {
    setToast({ message, tone });
    window.clearTimeout(window.__agroToastTimer);
    window.__agroToastTimer = window.setTimeout(() => setToast(null), 2800);
  }, []);

  const fetchState = useCallback(async () => {
    try {
      const s = await api.getState();
      setStateData(s);
    } catch {
      // keep previous state
    }
  }, []);

  const fetchSessions = useCallback(async () => {
    try {
      const res = await api.getWateringSessions(30);
      setSessions(res.sessions || []);
    } catch {
      // ignore
    }
  }, []);

  const fetchHistory = useCallback(async (range) => {
    setHistoryLoading(true);
    try {
      const res = await api.getHistory(range);
      setHistory(res);
    } catch {
      // ignore
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await api.getAlerts();
      const list = res.alerts || [];
      setAlerts(list);

      if (list.length > 0) {
        const newest = list[0];
        if (
          latestAlertIdRef.current !== null &&
          newest.id > latestAlertIdRef.current &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        ) {
          new Notification(newest.title, {
            body: newest.message,
            icon: '/icon.svg',
          });
        }
        latestAlertIdRef.current = newest.id;
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchState();
    fetchSessions();
    fetchAlerts();
    fetchHistory('day');

    const poll = window.setInterval(() => {
      fetchState();
      fetchAlerts();
    }, 1500);

    return () => window.clearInterval(poll);
  }, [fetchState, fetchSessions, fetchAlerts, fetchHistory]);

  useEffect(() => {
    if (activeTab === 'feedback') fetchSessions();
    if (activeTab === 'history') fetchHistory(historyRange);
  }, [activeTab, historyRange, fetchSessions, fetchHistory]);

  const handleEnablePush = async () => {
    if (typeof Notification === 'undefined') {
      showToast('Trình duyệt không hỗ trợ thông báo đẩy', 'error');
      return;
    }
    const perm = await Notification.requestPermission();
    setPushEnabled(perm === 'granted');
    if (perm === 'granted') {
      showToast('Đã bật thông báo đẩy trên thiết bị');
    } else {
      showToast('Bạn đã từ chối quyền thông báo', 'error');
    }
  };

  const handleRefreshPredict = async () => {
    setPredicting(true);
    try {
      const pred = await api.predict();
      setStateData((prev) => (prev ? { ...prev, prediction: pred } : prev));
      showToast('Đã cập nhật dự đoán mới nhất từ AI');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setPredicting(false);
    }
  };

  const handleTriggerAiWater = async () => {
    setBusy(true);
    try {
      await api.triggerAiWatering();
      await fetchState();
      await fetchSessions();
      showToast('Đã bật bơm và van theo dự đoán AI');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSetMode = async (mode) => {
    setBusy(true);
    try {
      await api.setMode(mode);
      await fetchState();
      showToast(mode === 'AUTO' ? 'Đã chuyển sang chế độ Tự động' : 'Đã chuyển sang chế độ Thủ công');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStartManualWater = async (durationSeconds) => {
    setBusy(true);
    try {
      await api.waterControl('START', durationSeconds);
      await fetchState();
      await fetchSessions();
      showToast(`Đang tưới thủ công ${durationSeconds} giây`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStopWater = async () => {
    setBusy(true);
    try {
      await api.waterControl('STOP');
      await fetchState();
      await fetchSessions();
      await fetchAlerts();
      showToast('Đã tắt bơm khẩn cấp', 'warning');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async (cfg) => {
    setBusy(true);
    try {
      await api.updateConfig(cfg);
      await fetchState();
      showToast('Đã lưu ngưỡng và đồng bộ xuống ESP32');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRefillTank = async () => {
    setBusy(true);
    try {
      await api.refillTank();
      await fetchState();
      await fetchAlerts();
      showToast('Đã đặt lại mực nước bình chứa 100%');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitFeedback = async (sessionId, payload) => {
    setBusy(true);
    try {
      await api.submitFeedback(sessionId, payload);
      await Promise.all([fetchState(), fetchSessions()]);
      showToast('Đã lưu phản hồi và huấn luyện lại AI');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRetrain = async () => {
    setBusy(true);
    try {
      const res = await api.retrainAi();
      await Promise.all([fetchState(), fetchSessions(), fetchAlerts()]);
      showToast(`Đã cập nhật mô hình AI ${res.ai_meta.model_version}`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleInjectScenario = async (scenario) => {
    setBusy(true);
    try {
      await api.injectScenario(scenario);
      await Promise.all([fetchState(), fetchAlerts()]);
      showToast('Đã cập nhật trạng thái cảm biến');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    await api.markAlertsRead();
    await Promise.all([fetchAlerts(), fetchState()]);
  };

  const pageTitle =
    activeTab === 'overview'
      ? 'AgroSense'
      : activeTab === 'control'
      ? 'Điều khiển'
      : activeTab === 'feedback'
      ? 'Phản hồi AI'
      : 'Lịch sử';

  return (
    <div className="flex min-h-dvh w-full items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950 sm:p-5">
      {/* Authentic Smartphone Bezel on Desktop, Edge-to-Edge Fullscreen on Real Phones */}
      <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#f4f6f8] sm:h-[812px] sm:max-h-[92vh] sm:w-[390px] sm:rounded-[48px] sm:border-[10px] sm:border-slate-950 sm:shadow-[0_30px_90px_rgba(0,0,0,0.55)] sm:ring-1 sm:ring-white/15">
        {/* Native Smartphone Status Bar (Desktop preview only; real phones have OS status bar) */}
        <div className="hidden shrink-0 items-center justify-between bg-[#f4f6f8] px-7 pt-3 pb-1 text-[12px] font-semibold text-slate-900 sm:flex">
          <span className="tabular-nums">{clock}</span>
          {/* Dynamic Island */}
          <div className="h-[22px] w-[96px] rounded-full bg-slate-950" />
          <div className="flex items-center gap-1.5 text-slate-800">
            <Signal className="h-3.5 w-3.5" />
            <Wifi className="h-3.5 w-3.5" />
            <BatteryFull className="h-4 w-4" />
          </div>
        </div>

        {/* Native App Header */}
        <header className="shrink-0 flex items-center justify-between bg-[#f4f6f8]/90 px-4 pt-2.5 pb-2.5 backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-[0_4px_12px_rgba(5,150,105,0.28)]">
              <Sprout className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-[17px] font-bold leading-tight tracking-tight text-slate-900">
                {pageTitle}
              </h1>
              <div className="mt-0.5 flex items-center gap-1 text-[11px] font-medium">
                {stateData?.wifi_connected ? (
                  <>
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse-soft" />
                    <span className="text-emerald-700">ESP32 trực tuyến</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3 text-rose-500" />
                    <span className="text-rose-600">Mất kết nối</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={() => setAlertsOpen(true)}
            className="relative flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-700 shadow-[0_2px_8px_rgba(15,23,42,0.06)] transition active:scale-90"
            aria-label="Thông báo"
          >
            <Bell className="h-[18px] w-[18px]" />
            {(stateData?.unread_alerts || 0) > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-[#f4f6f8]">
                {stateData.unread_alerts > 9 ? '9+' : stateData.unread_alerts}
              </span>
            )}
          </button>
        </header>

        {/* Scrollable Screen Body (Zero Visible Scrollbar) */}
        <main className="no-scrollbar flex-1 overflow-y-auto px-4 pt-1 pb-24">
          {!stateData ? (
            <div className="space-y-3 py-4">
              <div className="h-44 animate-pulse rounded-[26px] bg-slate-200/80" />
              <div className="grid grid-cols-2 gap-2.5">
                <div className="h-28 animate-pulse rounded-[22px] bg-slate-200/80" />
                <div className="h-28 animate-pulse rounded-[22px] bg-slate-200/80" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <OverviewTab
                  data={stateData}
                  predicting={predicting}
                  busy={busy}
                  onRefreshPredict={handleRefreshPredict}
                  onTriggerAiWater={handleTriggerAiWater}
                  onStopWater={handleStopWater}
                  onRefillTank={handleRefillTank}
                  onGoFeedback={() => setActiveTab('feedback')}
                />
              )}

              {activeTab === 'control' && (
                <ControlTab
                  data={stateData}
                  busy={busy}
                  onSetMode={handleSetMode}
                  onStartManualWater={handleStartManualWater}
                  onStopWater={handleStopWater}
                  onSaveConfig={handleSaveConfig}
                  onInjectScenario={handleInjectScenario}
                />
              )}

              {activeTab === 'feedback' && (
                <FeedbackTab
                  sessions={sessions}
                  aiMeta={stateData.ai_meta}
                  currentSoil={stateData.sensors.soil_moisture}
                  busy={busy}
                  onSubmitFeedback={handleSubmitFeedback}
                  onRetrain={handleRetrain}
                />
              )}

              {activeTab === 'history' && (
                <HistoryTab
                  history={history}
                  range={historyRange}
                  onRangeChange={(r) => setHistoryRange(r)}
                  loading={historyLoading}
                />
              )}
            </>
          )}
        </main>

        {/* Floating Native Toast Pill */}
        {toast && (
          <div className="pointer-events-none absolute bottom-[84px] left-4 right-4 z-40 flex justify-center">
            <div
              className={`rounded-full px-4 py-2 text-center text-[12px] font-semibold text-white shadow-lg backdrop-blur-md ${
                toast.tone === 'error'
                  ? 'bg-rose-600/95'
                  : toast.tone === 'warning'
                  ? 'bg-amber-600/95'
                  : 'bg-slate-900/92'
              }`}
            >
              {toast.message}
            </div>
          </div>
        )}

        {/* Native iOS-style Frosted Bottom Tab Bar */}
        <nav className="safe-bottom absolute bottom-0 left-0 right-0 z-30 border-t border-slate-200/70 bg-white/90 backdrop-blur-xl">
          <div className="grid grid-cols-4 px-2 pt-1.5 pb-1">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1 transition active:scale-90 ${
                    active ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                >
                  <div
                    className={`flex h-7 w-11 items-center justify-center rounded-full transition ${
                      active ? 'bg-emerald-50' : 'bg-transparent'
                    }`}
                  >
                    <Icon className={`h-[19px] w-[19px] ${active ? 'stroke-[2.4]' : 'stroke-[1.8]'}`} />
                  </div>
                  <span className={`text-[10.5px] ${active ? 'font-bold' : 'font-medium'}`}>
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
          {/* Home Indicator Pill (Desktop preview) */}
          <div className="hidden justify-center pb-1.5 pt-0.5 sm:flex">
            <div className="h-1 w-28 rounded-full bg-slate-900/20" />
          </div>
        </nav>

        {/* Native Bottom Sheet Alerts Drawer */}
        <AlertsDrawer
          open={alertsOpen}
          alerts={alerts}
          pushEnabled={pushEnabled}
          onEnablePush={handleEnablePush}
          onMarkAllRead={handleMarkAllRead}
          onClose={() => setAlertsOpen(false)}
        />
      </div>
    </div>
  );
}
