import React, { useState } from 'react';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  Droplet,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';

function formatTime(iso) {
  if (!iso) return '--';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(5, 16).replace('T', ' ');
  return d.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  });
}

function StatusBadge({ status }) {
  if (status === 'ideal') {
    return (
      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
        Đạt chuẩn
      </span>
    );
  }
  if (status === 'too_dry') {
    return (
      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
        Vẫn khô
      </span>
    );
  }
  if (status === 'too_wet') {
    return (
      <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800">
        Quá ướt
      </span>
    );
  }
  return (
    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
      Chờ đối chiếu
    </span>
  );
}

function PendingSessionCard({ session, currentSoil, busy, onSubmit }) {
  const [afterSoil, setAfterSoil] = useState(Math.round(currentSoil));
  const [note, setNote] = useState('');

  const handleRate = (status) => {
    onSubmit(session.id, {
      feedback_status: status,
      after_soil_5m: afterSoil,
      feedback_note: note,
    });
  };

  return (
    <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
          <Clock className="h-3.5 w-3.5" />
          Đối chiếu sau 5 phút
        </div>
        <span className="text-[11px] text-slate-400">{formatTime(session.started_at)}</span>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
        <div>
          <span className="block text-[10px] text-slate-500">Trước tưới</span>
          <span className="text-sm font-bold text-slate-900">{session.before_soil}%</span>
        </div>
        <div>
          <span className="block text-[10px] text-slate-500">Đã tưới</span>
          <span className="text-sm font-bold text-emerald-700">{session.duration_seconds}s</span>
        </div>
        <div>
          <span className="block text-[10px] text-slate-500">Sau 5 phút</span>
          <span className="text-sm font-bold text-sky-700">{afterSoil}%</span>
        </div>
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-600">Độ ẩm đất đo được sau 5 phút</span>
          <span className="font-bold tabular-nums text-slate-900">{afterSoil}%</span>
        </div>
        <input
          type="range"
          min="10"
          max="95"
          value={afterSoil}
          onChange={(e) => setAfterSoil(Number(e.target.value))}
          className="mt-1.5 h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-emerald-600"
        />
      </div>

      <input
        type="text"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Ghi chú thêm cho chậu cây này..."
        className="mt-2.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-emerald-500 focus:bg-white"
      />

      <div className="mt-3 grid grid-cols-3 gap-2">
        <button
          onClick={() => handleRate('too_dry')}
          disabled={busy}
          className="flex flex-col items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50 py-2 text-xs font-semibold text-amber-800 transition active:scale-95 disabled:opacity-50"
        >
          <ThumbsDown className="h-3.5 w-3.5" />
          Vẫn khô
        </button>
        <button
          onClick={() => handleRate('ideal')}
          disabled={busy}
          className="flex flex-col items-center justify-center gap-1 rounded-xl border border-emerald-500 bg-emerald-600 py-2 text-xs font-semibold text-white transition active:scale-95 disabled:opacity-50"
        >
          <ThumbsUp className="h-3.5 w-3.5" />
          Đạt chuẩn
        </button>
        <button
          onClick={() => handleRate('too_wet')}
          disabled={busy}
          className="flex flex-col items-center justify-center gap-1 rounded-xl border border-sky-200 bg-sky-50 py-2 text-xs font-semibold text-sky-800 transition active:scale-95 disabled:opacity-50"
        >
          <Droplet className="h-3.5 w-3.5" />
          Quá ướt
        </button>
      </div>
    </div>
  );
}

export default function FeedbackTab({
  sessions,
  aiMeta,
  currentSoil,
  busy,
  onSubmitFeedback,
  onRetrain,
}) {
  const pending = sessions.filter((s) => s.feedback_status === 'pending');
  const completed = sessions.filter((s) => s.feedback_status !== 'pending');

  return (
    <div className="animate-fade-in space-y-3.5 pb-4">
      {/* AI Model Health & Retrain Card */}
      <div className="rounded-[22px] bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Mô hình AI {aiMeta.model_version}
              </h2>
              <p className="text-[11px] text-slate-500">
                Tự học từ dữ liệu thực tế của chậu cây
              </p>
            </div>
          </div>
          <button
            onClick={onRetrain}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition active:scale-95 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            Huấn luyện lại
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-slate-50 p-2.5 text-center">
            <span className="block text-[10px] text-slate-500">Mẫu thực tế</span>
            <span className="mt-0.5 block text-base font-bold text-emerald-700">
              {aiMeta.real_samples}
            </span>
          </div>
          <div className="rounded-xl bg-slate-50 p-2.5 text-center">
            <span className="block text-[10px] text-slate-500">Sai số MAE</span>
            <span className="mt-0.5 block text-base font-bold text-slate-900">
              {aiMeta.mae_seconds}s
            </span>
          </div>
          <div className="rounded-xl bg-slate-50 p-2.5 text-center">
            <span className="block text-[10px] text-slate-500">Độ phù hợp R²</span>
            <span className="mt-0.5 block text-base font-bold text-slate-900">
              {Math.round(aiMeta.r2_score * 100)}%
            </span>
          </div>
        </div>

        <div className="mt-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-600">
              Tỷ lệ dữ liệu thực tế thay thế dữ liệu khởi tạo
            </span>
            <span className="font-bold text-emerald-700">{aiMeta.real_data_ratio}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${Math.min(100, aiMeta.real_data_ratio)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Pending Feedback Section */}
      {pending.length > 0 && (
        <div className="space-y-3">
          <h3 className="px-0.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            Chờ đối chiếu sau 5 phút
          </h3>
          {pending.map((s) => (
            <PendingSessionCard
              key={s.id}
              session={s}
              currentSoil={currentSoil}
              busy={busy}
              onSubmit={onSubmitFeedback}
            />
          ))}
        </div>
      )}

      {/* Completed Sessions History */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Nhật ký huấn luyện thực tế
          </h3>
          <span className="text-[11px] text-slate-400">{completed.length} phiên</span>
        </div>

        {completed.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
            Chưa có phiên tưới nào được đối chiếu.
          </div>
        ) : (
          completed.map((s) => (
            <div
              key={s.id}
              className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-500">
                  {formatTime(s.started_at)} • {s.before_temp}°C
                </span>
                <StatusBadge status={s.feedback_status} />
              </div>

              <div className="mt-2.5 flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 block">Trước tưới</span>
                  <span className="font-bold text-slate-800">{s.before_soil}%</span>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-300" />
                <div className="text-center">
                  <span className="text-[10px] text-slate-400 block">Đã bơm</span>
                  <span className="font-bold text-emerald-700">{s.duration_seconds} giây</span>
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-slate-300" />
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 block">Sau 5 phút</span>
                  <span className="font-bold text-sky-700">
                    {s.after_soil_5m != null ? `${s.after_soil_5m}%` : '--'}
                  </span>
                </div>
              </div>

              {s.feedback_note && (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  {s.feedback_note}
                </p>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
