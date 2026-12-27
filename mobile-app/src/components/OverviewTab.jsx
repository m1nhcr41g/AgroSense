import React from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Cpu,
  Droplets,
  Gauge,
  Power,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Sun,
  Thermometer,
  Waves,
  Wifi,
  WifiOff,
  Wind,
} from 'lucide-react';

function CircularGauge({ value, max = 100, label, sublabel, isError, isCountdown }) {
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const offset = circumference * (1 - pct);

  return (
    <div className="relative flex h-[108px] w-[108px] shrink-0 items-center justify-center">
      <svg className="h-[108px] w-[108px] -rotate-90" viewBox="0 0 108 108">
        <circle
          cx="54"
          cy="54"
          r={radius}
          stroke="rgba(255,255,255,0.2)"
          strokeWidth="8"
          fill="none"
        />
        <circle
          cx="54"
          cy="54"
          r={radius}
          stroke={isError ? '#fda4af' : isCountdown ? '#a7f3d0' : '#ffffff'}
          strokeWidth="8"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-white">
        <span className="text-[24px] font-bold leading-none tabular-nums tracking-tight">
          {label}
        </span>
        <span className="mt-1 text-[10px] font-medium text-emerald-100/90">{sublabel}</span>
      </div>
    </div>
  );
}

export default function OverviewTab({
  data,
  predicting,
  busy,
  onRefreshPredict,
  onTriggerAiWater,
  onStopWater,
  onRefillTank,
  onGoFeedback,
}) {
  const { sensors, sensor_health, hardware, watering, tank, config, prediction } = data;
  const soilPct = sensors.soil_moisture;

  return (
    <div className="animate-fade-in space-y-3.5 pb-4">
      {/* Critical Sensor Fault Banner */}
      {sensor_health.has_error && (
        <div className="rounded-[22px] bg-rose-600 p-4 text-white shadow-[0_6px_20px_rgba(225,29,72,0.28)]">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-bold tracking-tight">LOI CAM BIEN</h2>
                <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold">
                  Raw {sensors.soil_raw}
                </span>
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-rose-50">
                Cảm biến độ ẩm đất báo giá trị bất thường. Bơm và van điện từ đã tự động khóa an toàn.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Hero Smart-Home Card (Morphs cleanly between Live Soil Gauge & Active Watering Countdown) */}
      <div
        className={`relative overflow-hidden rounded-[26px] p-4 text-white shadow-[0_10px_28px_rgba(5,150,105,0.24)] transition-all ${
          watering.active
            ? 'bg-gradient-to-br from-teal-600 via-emerald-600 to-emerald-700'
            : sensor_health.has_error
            ? 'bg-gradient-to-br from-slate-700 to-slate-800'
            : 'bg-gradient-to-br from-emerald-600 via-emerald-600 to-teal-700'
        }`}
      >
        {/* Subtle ambient circles */}
        <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-white/10 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-12 -left-8 h-32 w-32 rounded-full bg-teal-300/15 blur-2xl" />

        <div className="relative flex items-center gap-4">
          {watering.active ? (
            <CircularGauge
              value={watering.remaining_seconds}
              max={watering.total_seconds}
              label={`${watering.remaining_seconds}s`}
              sublabel="còn lại"
              isCountdown
            />
          ) : (
            <CircularGauge
              value={sensor_health.has_error ? 0 : soilPct}
              max={100}
              label={sensor_health.has_error ? '--' : `${Math.round(soilPct)}%`}
              sublabel="Độ ẩm đất"
              isError={sensor_health.has_error}
            />
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/18 px-2.5 py-0.5 text-[10px] font-semibold backdrop-blur-xs">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    watering.active ? 'bg-emerald-200 animate-pulse-soft' : 'bg-white'
                  }`}
                />
                {watering.active
                  ? watering.source === 'AUTO'
                    ? 'Đang tưới tự động'
                    : 'Đang tưới thủ công'
                  : config.mode === 'AUTO'
                  ? 'Tự động AI'
                  : 'Chế độ thủ công'}
              </span>
              <button
                onClick={onRefreshPredict}
                disabled={predicting}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-white/15 text-white transition active:scale-90 disabled:opacity-50"
                title="Cập nhật dự đoán AI"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${predicting ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {watering.active ? (
              <>
                <h2 className="mt-2 text-[15px] font-bold leading-snug">
                  Bơm và van đang mở
                </h2>
                <p className="mt-0.5 text-[11px] text-emerald-100">
                  Tổng thời lượng {watering.total_seconds} giây • Đất hiện tại {soilPct}%
                </p>
              </>
            ) : (
              <>
                <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-emerald-100">
                  <Sparkles className="h-3.5 w-3.5" />
                  AI {prediction.model_version} • Tin cậy {Math.round(prediction.confidence * 100)}%
                </div>
                <p className="mt-1 text-[12.5px] font-semibold leading-snug text-white">
                  {prediction.summary_text}
                </p>
              </>
            )}
          </div>
        </div>

        {/* Hero Primary Action Button */}
        <div className="relative mt-4">
          {watering.active ? (
            <button
              onClick={onStopWater}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-rose-500 py-2.5 text-[13px] font-bold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50"
            >
              <Power className="h-4 w-4" />
              Tắt bơm khẩn cấp
            </button>
          ) : !sensor_health.has_error && prediction.predicted_seconds >= 5 ? (
            <button
              onClick={onTriggerAiWater}
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-white py-2.5 text-[13px] font-bold text-emerald-700 shadow-sm transition active:scale-[0.98] disabled:opacity-50"
            >
              <Droplets className="h-4 w-4" />
              Tưới ngay {prediction.predicted_seconds} giây theo AI
            </button>
          ) : (
            <div className="rounded-2xl bg-white/14 px-3.5 py-2 text-center text-[11.5px] font-medium text-emerald-50">
              {prediction.recommendation}
            </div>
          )}
        </div>
      </div>

      {/* Pending 5-minute Feedback Callout */}
      {watering.pending_check_session_id && !watering.active && (
        <button
          onClick={onGoFeedback}
          className="flex w-full items-center justify-between gap-2 rounded-[20px] bg-amber-50 px-4 py-3 text-left ring-1 ring-amber-200/90 transition active:scale-[0.98]"
        >
          <div className="min-w-0">
            <span className="block text-[12px] font-bold text-amber-900">
              Đối chiếu độ ẩm sau 5 phút
            </span>
            <span className="block text-[11px] text-amber-700">
              Đánh giá đợt tưới vừa xong để huấn luyện AI chính xác hơn
            </span>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-amber-600" />
        </button>
      )}

      {/* 4 Environmental Sensors Grid (2x2 Apple Home style tiles) */}
      <div>
        <div className="mb-2 flex items-center justify-between px-1">
          <h3 className="text-[12px] font-bold text-slate-500">Môi trường chậu cây</h3>
          <span className="text-[11px] font-medium text-slate-400">
            Ngưỡng tưới {config.moisture_threshold}%
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {/* 1. Soil Moisture */}
          <div className="rounded-[22px] bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                <Droplets className="h-4 w-4" />
              </div>
              <span className="text-[10px] font-semibold tabular-nums text-slate-400">
                Raw {sensors.soil_raw}
              </span>
            </div>
            <div className="mt-2.5">
              <div className="text-[22px] font-bold leading-none tabular-nums text-slate-900">
                {sensor_health.has_error ? '--' : `${sensors.soil_moisture}%`}
              </div>
              <div className="mt-1 text-[11.5px] font-medium text-slate-500">Độ ẩm đất</div>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  sensor_health.has_error
                    ? 'bg-rose-500'
                    : soilPct < config.moisture_threshold
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${sensor_health.has_error ? 0 : Math.min(100, soilPct)}%` }}
              />
            </div>
          </div>

          {/* 2. Temperature */}
          <div className="rounded-[22px] bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-orange-50 text-orange-500">
                <Thermometer className="h-4 w-4" />
              </div>
              <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[10px] font-semibold text-orange-600">
                {sensors.temperature >= 32 ? 'Nóng' : 'Ổn định'}
              </span>
            </div>
            <div className="mt-2.5">
              <div className="text-[22px] font-bold leading-none tabular-nums text-slate-900">
                {sensors.temperature}°C
              </div>
              <div className="mt-1 text-[11.5px] font-medium text-slate-500">Nhiệt độ</div>
            </div>
            <p className="mt-2 text-[10.5px] text-slate-400">Cảm biến DHT22</p>
          </div>

          {/* 3. Air Humidity */}
          <div className="rounded-[22px] bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-50 text-sky-500">
                <Wind className="h-4 w-4" />
              </div>
              <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-600">
                {sensors.air_humidity < 50 ? 'Khô' : 'Cân bằng'}
              </span>
            </div>
            <div className="mt-2.5">
              <div className="text-[22px] font-bold leading-none tabular-nums text-slate-900">
                {sensors.air_humidity}%
              </div>
              <div className="mt-1 text-[11.5px] font-medium text-slate-500">Độ ẩm không khí</div>
            </div>
            <p className="mt-2 text-[10.5px] text-slate-400">Cảm biến DHT22</p>
          </div>

          {/* 4. Light Intensity */}
          <div className="rounded-[22px] bg-white p-3.5 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
            <div className="flex items-center justify-between">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-50 text-amber-500">
                <Sun className="h-4 w-4" />
              </div>
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-600">
                {sensors.light_lux >= 18000 ? 'Nắng gắt' : 'Dịu'}
              </span>
            </div>
            <div className="mt-2.5">
              <div className="text-[22px] font-bold leading-none tabular-nums text-slate-900">
                {sensors.light_lux >= 1000
                  ? `${(sensors.light_lux / 1000).toFixed(1)}k`
                  : Math.round(sensors.light_lux)}
                <span className="ml-1 text-[11px] font-semibold text-slate-400">Lux</span>
              </div>
              <div className="mt-1 text-[11.5px] font-medium text-slate-500">Ánh sáng</div>
            </div>
            <p className="mt-2 text-[10.5px] text-slate-400">Cảm biến BH1750</p>
          </div>
        </div>
      </div>

      {/* Hardware & Tank Native Grouped List */}
      <div className="rounded-[22px] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
        <h3 className="text-[12px] font-bold text-slate-500">Thiết bị & Bình chứa</h3>

        <div className="mt-2.5 divide-y divide-slate-100">
          <div className="flex items-center justify-between py-2.5 first:pt-0">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                <Gauge className="h-3.5 w-3.5" />
              </div>
              <span className="text-[13px] font-medium text-slate-800">Máy bơm nước 12V</span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                hardware.pump_on
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {hardware.pump_on ? 'Đang bật' : 'Đang tắt'}
            </span>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                <Waves className="h-3.5 w-3.5" />
              </div>
              <span className="text-[13px] font-medium text-slate-800">Van điện từ</span>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                hardware.valve_on
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-slate-100 text-slate-500'
              }`}
            >
              {hardware.valve_on ? 'Đang mở' : 'Đang đóng'}
            </span>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-7 w-7 items-center justify-center rounded-full ${
                  data.wifi_connected
                    ? 'bg-emerald-50 text-emerald-600'
                    : 'bg-rose-50 text-rose-500'
                }`}
              >
                {data.wifi_connected ? (
                  <Wifi className="h-3.5 w-3.5" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" />
                )}
              </div>
              <span className="text-[13px] font-medium text-slate-800">ESP32 Wi-Fi</span>
            </div>
            <span
              className={`text-[12px] font-semibold ${
                data.wifi_connected ? 'text-emerald-600' : 'text-rose-600'
              }`}
            >
              {data.wifi_connected ? `Trực tuyến • ${data.wifi_rssi} dBm` : 'Mất kết nối'}
            </span>
          </div>

          <div className="flex items-center justify-between py-2.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                <Cpu className="h-3.5 w-3.5" />
              </div>
              <span className="text-[13px] font-medium text-slate-800">Chế độ hiện tại</span>
            </div>
            <span className="text-[12px] font-semibold text-slate-600">
              {config.mode === 'AUTO' ? 'Tự động AI' : 'Thủ công'}
            </span>
          </div>

          {/* Tank water level estimate */}
          <div className="pt-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                {tank.is_low && <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />}
                <span className="text-[12.5px] font-medium text-slate-700">
                  Mực nước bình chứa
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`text-[12px] font-bold tabular-nums ${
                    tank.is_low ? 'text-amber-600' : 'text-slate-900'
                  }`}
                >
                  {tank.percent}% • {tank.remaining_liters}L
                </span>
                <button
                  onClick={onRefillTank}
                  disabled={busy}
                  className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 active:scale-95"
                >
                  Châm đầy
                </button>
              </div>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  tank.is_low ? 'bg-amber-500' : 'bg-sky-500'
                }`}
                style={{ width: `${Math.min(100, tank.percent)}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
