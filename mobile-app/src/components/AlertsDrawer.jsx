import React from 'react';
import {
  AlertTriangle,
  BellRing,
  CheckCheck,
  Info,
  ShieldAlert,
  X,
} from 'lucide-react';

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 16);
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
}

export default function AlertsDrawer({
  open,
  alerts,
  pushEnabled,
  onEnablePush,
  onMarkAllRead,
  onClose,
}) {
  if (!open) return null;

  return (
    <div
      className="absolute inset-0 z-50 flex flex-col justify-end bg-slate-950/45 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="animate-slide-up flex max-h-[82%] flex-col rounded-t-[28px] bg-[#f4f6f8] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Native Bottom Sheet Drag Handle */}
        <div className="flex justify-center pt-2.5 pb-1">
          <div className="h-1 w-10 rounded-full bg-slate-300" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-2.5">
          <h2 className="text-[16px] font-bold tracking-tight text-slate-900">
            Thông báo hệ thống
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              onClick={onMarkAllRead}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 active:scale-95"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Đọc hết
            </button>
            <button
              onClick={onClose}
              className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-200/80 text-slate-600 active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Push notification bar */}
        <div className="mx-4 mb-2.5 flex items-center justify-between gap-3 rounded-2xl bg-white px-3.5 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <BellRing className="h-4 w-4" />
            </div>
            <span className="text-[12px] font-medium text-slate-700">
              {pushEnabled ? 'Thông báo đẩy đang bật' : 'Bật thông báo đẩy về máy'}
            </span>
          </div>
          {!pushEnabled && (
            <button
              onClick={onEnablePush}
              className="shrink-0 rounded-full bg-emerald-600 px-3 py-1 text-[11px] font-semibold text-white active:scale-95"
            >
              Bật
            </button>
          )}
        </div>

        {/* Alert items */}
        <div className="no-scrollbar flex-1 space-y-2 overflow-y-auto px-4 pb-7">
          {alerts.length === 0 ? (
            <div className="rounded-2xl bg-white p-8 text-center text-xs text-slate-500">
              Chưa có thông báo nào.
            </div>
          ) : (
            alerts.map((a) => {
              const isCritical = a.severity === 'critical';
              const isWarning = a.severity === 'warning';
              const Icon = isCritical ? ShieldAlert : isWarning ? AlertTriangle : Info;
              const iconBg = isCritical
                ? 'bg-rose-100 text-rose-600'
                : isWarning
                ? 'bg-amber-100 text-amber-600'
                : 'bg-emerald-100 text-emerald-600';

              return (
                <div
                  key={a.id}
                  className={`rounded-2xl p-3.5 transition ${
                    a.is_read === 0
                      ? 'bg-white shadow-[0_2px_8px_rgba(15,23,42,0.06)] ring-1 ring-emerald-500/20'
                      : 'bg-white/75'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${iconBg}`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[13px] font-semibold text-slate-900">{a.title}</h3>
                        {a.is_read === 0 && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                        )}
                      </div>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-slate-600">
                        {a.message}
                      </p>
                      <span className="mt-1 block text-[10px] font-medium text-slate-400">
                        {formatTime(a.created_at)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
