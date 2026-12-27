import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Cpu,
  Droplets,
  Hand,
  Power,
  Save,
  SlidersHorizontal,
  Wrench,
} from 'lucide-react';

const PRESET_DURATIONS = [15, 30, 45, 60];

export default function ControlTab({
  data,
  busy,
  onSetMode,
  onStartManualWater,
  onStopWater,
  onSaveConfig,
  onInjectScenario,
}) {
  const { config, watering, sensor_health } = data;
  const [manualSec, setManualSec] = useState(25);
  const [threshold, setThreshold] = useState(config.moisture_threshold);
  const [target, setTarget] = useState(config.target_moisture);
  const [maxSec, setMaxSec] = useState(config.max_watering_seconds);
  const [cooldown, setCooldown] = useState(config.cooldown_minutes);
  const [tankCap, setTankCap] = useState(config.tank_capacity_liters);
  const [showDiag, setShowDiag] = useState(false);

  useEffect(() => {
    setThreshold(config.moisture_threshold);
    setTarget(config.target_moisture);
    setMaxSec(config.max_watering_seconds);
    setCooldown(config.cooldown_minutes);
    setTankCap(config.tank_capacity_liters);
  }, [
    config.moisture_threshold,
    config.target_moisture,
    config.max_watering_seconds,
    config.cooldown_minutes,
    config.tank_capacity_liters,
  ]);

  const handleSave = () => {
    onSaveConfig({
      moisture_threshold: Number(threshold),
      target_moisture: Number(target),
      max_watering_seconds: Number(maxSec),
      cooldown_minutes: Number(cooldown),
      tank_capacity_liters: Number(tankCap),
    });
  };

  return (
    <div className="animate-fade-in space-y-3.5 pb-4">
      {/* Mode Switcher */}
      <div className="rounded-[22px] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
        <h2 className="text-[14px] font-bold text-slate-900">Chế độ điều khiển</h2>
        <p className="mt-0.5 text-[11.5px] text-slate-500">
          Chuyển đổi linh hoạt giữa tự động theo AI và điều khiển từ xa
        </p>

        <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-100 p-1">
          <button
            onClick={() => onSetMode('AUTO')}
            disabled={busy}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-[12.5px] font-semibold transition active:scale-95 ${
              config.mode === 'AUTO'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-500'
            }`}
          >
            <Cpu className="h-4 w-4" />
            Tự động
          </button>
          <button
            onClick={() => onSetMode('MANUAL')}
            disabled={busy}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-[12.5px] font-semibold transition active:scale-95 ${
              config.mode === 'MANUAL'
                ? 'bg-white text-emerald-700 shadow-xs'
                : 'text-slate-500'
            }`}
          >
            <Hand className="h-4 w-4" />
            Thủ công
          </button>
        </div>

        <p className="mt-3 rounded-2xl bg-slate-50 px-3 py-2.5 text-[11.5px] leading-relaxed text-slate-600">
          {config.mode === 'AUTO'
            ? 'ESP32 và mô hình AI tự động tính thời lượng tưới tối ưu và bật/tắt bơm khi độ ẩm đất thấp hơn ngưỡng.'
            : 'Hệ thống chỉ tưới khi bạn chủ động bấm Tưới ngay bên dưới. Các cảnh báo an toàn cảm biến vẫn luôn hoạt động.'}
        </p>
      </div>

      {/* Manual Watering Card */}
      <div className="rounded-[22px] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-[14px] font-bold text-slate-900">Tưới chủ động từ xa</h2>
            <p className="mt-0.5 text-[11.5px] text-slate-500">
              Chọn thời lượng mở bơm và van
            </p>
          </div>
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-[13px] font-bold tabular-nums text-emerald-700">
            {manualSec} giây
          </span>
        </div>

        <input
          type="range"
          min="5"
          max={Math.max(60, config.max_watering_seconds)}
          step="5"
          value={manualSec}
          onChange={(e) => setManualSec(Number(e.target.value))}
          className="native-slider mt-4 w-full"
        />

        <div className="mt-3.5 grid grid-cols-4 gap-2">
          {PRESET_DURATIONS.map((sec) => (
            <button
              key={sec}
              onClick={() => setManualSec(sec)}
              className={`rounded-full py-1.5 text-[12px] font-semibold transition active:scale-95 ${
                manualSec === sec
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {sec}s
            </button>
          ))}
        </div>

        <div className="mt-4 flex gap-2.5">
          {!watering.active ? (
            <button
              onClick={() => onStartManualWater(manualSec)}
              disabled={busy || sensor_health.has_error}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 py-3 text-[13px] font-bold text-white shadow-[0_6px_16px_rgba(5,150,105,0.28)] transition active:scale-[0.98] disabled:opacity-50"
            >
              <Droplets className="h-4 w-4" />
              Tưới ngay {manualSec} giây
            </button>
          ) : (
            <button
              onClick={onStopWater}
              disabled={busy}
              className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 py-3 text-[13px] font-bold text-white shadow-[0_6px_16px_rgba(225,29,72,0.28)] transition active:scale-[0.98] disabled:opacity-50"
            >
              <Power className="h-4 w-4" />
              Tắt bơm khẩn cấp • Còn {watering.remaining_seconds}s
            </button>
          )}
        </div>
      </div>

      {/* Live Threshold Configuration */}
      <div className="rounded-[22px] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-700">
            <SlidersHorizontal className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-[14px] font-bold text-slate-900">Cấu hình ngưỡng từ xa</h2>
            <p className="text-[11px] text-slate-500">
              Đồng bộ trực tiếp xuống ESP32 không cần nạp lại code
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="font-medium text-slate-700">Ngưỡng độ ẩm bật bơm</span>
              <span className="font-bold tabular-nums text-emerald-700">{threshold}%</span>
            </div>
            <input
              type="range"
              min="15"
              max="65"
              step="1"
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="native-slider mt-2 w-full"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-[12.5px]">
              <span className="font-medium text-slate-700">Độ ẩm đất mục tiêu</span>
              <span className="font-bold tabular-nums text-emerald-700">{target}%</span>
            </div>
            <input
              type="range"
              min="45"
              max="85"
              step="1"
              value={target}
              onChange={(e) => setTarget(Number(e.target.value))}
              className="native-slider mt-2 w-full"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <label className="block text-[11px] font-medium text-slate-500">Tưới tối đa</label>
              <div className="mt-1 flex items-baseline gap-1">
                <input
                  type="number"
                  min="15"
                  max="120"
                  value={maxSec}
                  onChange={(e) => setMaxSec(Number(e.target.value))}
                  className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none"
                />
                <span className="text-[11px] text-slate-400">giây</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <label className="block text-[11px] font-medium text-slate-500">Nghỉ giữa đợt</label>
              <div className="mt-1 flex items-baseline gap-1">
                <input
                  type="number"
                  min="1"
                  max="120"
                  value={cooldown}
                  onChange={(e) => setCooldown(Number(e.target.value))}
                  className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none"
                />
                <span className="text-[11px] text-slate-400">phút</span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
              <label className="block text-[11px] font-medium text-slate-500">Dung tích bình</label>
              <div className="mt-1 flex items-baseline gap-1">
                <input
                  type="number"
                  min="1"
                  max="200"
                  step="0.5"
                  value={tankCap}
                  onChange={(e) => setTankCap(Number(e.target.value))}
                  className="w-full bg-transparent text-sm font-bold text-slate-900 outline-none"
                />
                <span className="text-[11px] text-slate-400">lít</span>
              </div>
            </div>
          </div>

          <button
            onClick={handleSave}
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 active:scale-[0.98] disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            Lưu cấu hình về ESP32
          </button>
        </div>
      </div>

      {/* Hardware Diagnostics Panel (useful when running ESP32 on USB without 12V pump power) */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs">
        <button
          onClick={() => setShowDiag((v) => !v)}
          className="flex w-full items-center justify-between p-4 text-left"
        >
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-slate-500" />
            <div>
              <span className="block text-xs font-bold text-slate-800">
                Kiểm thử nhanh cảm biến và cảnh báo
              </span>
              <span className="block text-[11px] text-slate-500">
                Dùng khi chưa cấp nguồn 12V cho bơm và van
              </span>
            </div>
          </div>
          {showDiag ? (
            <ChevronUp className="h-4 w-4 text-slate-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-400" />
          )}
        </button>

        {showDiag && (
          <div className="border-t border-slate-100 p-4 pt-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => onInjectScenario('dry_soil')}
                className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 active:scale-95"
              >
                Đất khô 28% • 30°C
              </button>
              <button
                onClick={() => onInjectScenario('normal')}
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 active:scale-95"
              >
                Đất đủ ẩm 56%
              </button>
              <button
                onClick={() => onInjectScenario('sensor_fault')}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 active:scale-95"
              >
                Kiểm tra LOI CAM BIEN
              </button>
              <button
                onClick={() => onInjectScenario('clear_fault')}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 active:scale-95"
              >
                Phục hồi cảm biến
              </button>
              <button
                onClick={() => onInjectScenario('low_tank')}
                className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs font-semibold text-orange-800 active:scale-95"
              >
                Bình nước sắp cạn
              </button>
              <button
                onClick={() => onInjectScenario('wifi_drop')}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 active:scale-95"
              >
                Ngắt Wi-Fi ESP32
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
