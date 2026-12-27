import React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Clock, Flame, Timer } from 'lucide-react';

function formatDuration(totalSec) {
  if (!totalSec) return '0 giây';
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${secs} giây`;
  return `${mins}p ${secs}s`;
}

export default function HistoryTab({ history, range, onRangeChange, loading }) {
  const series = history?.series || [];

  return (
    <div className="animate-fade-in space-y-3.5 pb-4">
      {/* Range Switcher */}
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/80 p-1">
        <button
          onClick={() => onRangeChange('day')}
          className={`rounded-xl py-2 text-xs font-semibold transition ${
            range === 'day'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          24 giờ qua
        </button>
        <button
          onClick={() => onRangeChange('week')}
          className={`rounded-xl py-2 text-xs font-semibold transition ${
            range === 'week'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          7 ngày qua
        </button>
      </div>

      {/* Insight Summary Cards */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700">
            <Flame className="h-3.5 w-3.5" />
            Tụt ẩm nhanh nhất
          </div>
          <div className="mt-2 text-base font-bold text-slate-900">
            {history?.fastest_drop_window || '--'}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            Giảm khoảng {history?.fastest_drop_rate ?? 0}% mỗi giờ
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <Timer className="h-3.5 w-3.5" />
            Tổng thời gian bơm
          </div>
          <div className="mt-2 text-base font-bold text-slate-900">
            {formatDuration(history?.total_pump_seconds || 0)}
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {history?.total_sessions || 0} đợt tưới đã thực hiện
          </p>
        </div>
      </div>

      {/* Soil Moisture & Temperature Chart */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Biến thiên độ ẩm đất</h3>
            <p className="text-[11px] text-slate-500">
              Theo dõi mức giảm độ ẩm theo khung giờ
            </p>
          </div>
          <span className="rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
            %
          </span>
        </div>

        <div className="h-52 w-full">
          {loading ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              Đang tải biểu đồ...
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={series} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="soilGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                  formatter={(value, name) =>
                    name === 'soil_moisture'
                      ? [`${value}%`, 'Độ ẩm đất']
                      : [`${value}°C`, 'Nhiệt độ']
                  }
                />
                <Area
                  type="monotone"
                  dataKey="soil_moisture"
                  stroke="#059669"
                  strokeWidth={2.2}
                  fill="url(#soilGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Pump Runtime Chart */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Tổng thời gian đã bơm</h3>
            <p className="text-[11px] text-slate-500">
              Thống kê số giây vận hành bơm theo mốc thời gian
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-sky-50 px-2 py-0.5 text-[11px] font-semibold text-sky-700">
            <Clock className="h-3 w-3" />
            giây
          </div>
        </div>

        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 10, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  borderRadius: '12px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                }}
                formatter={(value) => [`${value} giây`, 'Thời gian bơm']}
              />
              <Bar dataKey="pump_seconds" fill="#0284c7" radius={[6, 6, 0, 0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
