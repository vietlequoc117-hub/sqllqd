import React, { useState } from 'react';
import { DatabaseConfig } from '../types';
import { getSqlTrapsForDatabase } from '../data/sqlTrapsData';
import { highlightSqlToHtml } from '../lib/sqlHighlighter';

interface SqlTrapsGuideProps {
  dbConfig: DatabaseConfig;
  onApplySql: (sql: string, autoRun?: boolean) => void;
}

export const SqlTrapsGuide: React.FC<SqlTrapsGuideProps> = ({
  dbConfig,
  onApplySql,
}) => {
  const traps = getSqlTrapsForDatabase(dbConfig);
  const [selectedTrap, setSelectedTrap] = useState<number>(1);
  const [showOverviewTable, setShowOverviewTable] = useState<boolean>(true);

  const activeTrap = traps.find((t) => t.tt === selectedTrap) || traps[0];

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden flex flex-col">
      {/* Header */}
      <div className="p-3.5 bg-amber-50/70 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center text-sm shadow-xs">
            <i className="fa-solid fa-shield-halved"></i>
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              6 Lỗi Bẫy SQL Cơ Bản Trong Đề Thi HSG
            </h3>
            <p className="text-[11px] text-slate-600 mt-0.5">
              So sánh code SAI vs ĐÚNG & chạy thử trực tiếp trên <strong className="text-indigo-700">{dbConfig.name}</strong>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowOverviewTable((prev) => !prev)}
          className="px-2.5 py-1 text-[11px] font-semibold bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 rounded-md cursor-pointer transition-colors flex items-center gap-1.5"
        >
          <i className={`fa-solid ${showOverviewTable ? 'fa-chevron-up' : 'fa-table'}`}></i>
          <span>{showOverviewTable ? 'Ẩn bảng tổng hợp' : 'Xem bảng tổng hợp 6 bẫy'}</span>
        </button>
      </div>

      {/* Collapsible Master Reference Table (Exact 6 Traps from HSG Curriculum) */}
      {showOverviewTable && (
        <div className="p-3 bg-slate-50/70 border-b border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px] bg-white rounded-lg overflow-hidden border border-slate-200">
            <thead>
              <tr className="bg-slate-100 text-slate-800 border-b border-slate-200">
                <th className="py-2 px-2 text-center font-bold w-8 border-r border-slate-200">TT</th>
                <th className="py-2 px-2.5 font-bold border-r border-slate-200">Tình huống bẫy SQL</th>
                <th className="py-2 px-2.5 font-bold text-rose-700 border-r border-slate-200">Cách viết SAI phổ biến</th>
                <th className="py-2 px-2.5 font-bold text-emerald-700">Cách viết ĐÚNG chuẩn SQL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {traps.map((trap) => {
                const isActive = trap.tt === selectedTrap;
                return (
                  <tr
                    key={trap.tt}
                    onClick={() => setSelectedTrap(trap.tt)}
                    className={`cursor-pointer transition-colors ${
                      isActive ? 'bg-indigo-50/80' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 px-2 text-center font-bold border-r border-slate-100">
                      <span
                        className={`inline-flex w-5 h-5 items-center justify-center rounded-full text-[10px] ${
                          isActive ? 'bg-indigo-600 text-white' : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {trap.tt}
                      </span>
                    </td>
                    <td className="py-2 px-2.5 font-semibold text-slate-800 border-r border-slate-100">
                      {trap.situation}
                    </td>
                    <td className="py-2 px-2.5 text-rose-700 border-r border-slate-100">
                      {trap.commonMistake}
                    </td>
                    <td className="py-2 px-2.5 text-emerald-800 font-medium">
                      {trap.standardFix}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="text-[10px] text-slate-500 mt-1.5 flex items-center gap-1">
            <i className="fa-solid fa-hand-pointer text-indigo-500"></i>
            <span>Nhấp vào từng dòng (1–6) để xem ví dụ thực hành trực tiếp và chạy thử lỗi SAI vs cách sửa ĐÚNG bên dưới.</span>
          </p>
        </div>
      )}

      {/* Trap Selector Strip */}
      <div className="px-3 pt-3 pb-2 bg-white border-b border-slate-100 flex items-center gap-1.5 flex-wrap">
        {traps.map((trap) => (
          <button
            key={trap.tt}
            type="button"
            onClick={() => setSelectedTrap(trap.tt)}
            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-all cursor-pointer flex items-center gap-1.5 ${
              selectedTrap === trap.tt
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-indigo-50 hover:text-indigo-700'
            }`}
          >
            <span className="font-mono">#{trap.tt}</span>
            <span className="hidden sm:inline truncate max-w-[130px]">{trap.situation}</span>
          </button>
        ))}
      </div>

      {/* Interactive Selected Trap Lab Card */}
      <div className="p-3.5 space-y-3">
        {/* Title & Task */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
              Bẫy #{activeTrap.tt} / 6
            </span>
            <h4 className="text-xs font-bold text-slate-900">{activeTrap.situation}</h4>
          </div>
          <div className="p-2.5 bg-indigo-50/60 border border-indigo-200/80 rounded-lg text-xs text-indigo-950">
            <span className="font-bold text-indigo-700">Đề bài thực hành ({dbConfig.name}): </span>
            {activeTrap.taskPrompt}
          </div>
        </div>

        {/* Core Explanation */}
        <div className="p-2.5 bg-amber-50/70 border-l-3 border-amber-500 rounded-r-md text-xs text-slate-800 leading-relaxed">
          <strong className="text-amber-900">Bản chất cần nắm vững: </strong>
          {activeTrap.coreExplanation}
        </div>

        {/* Wrong SQL Block */}
        <div className="rounded-lg border border-rose-200 bg-rose-50/30 overflow-hidden">
          <div className="px-3 py-1.5 bg-rose-50 border-b border-rose-200 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-rose-800 flex items-center gap-1.5">
              <i className="fa-solid fa-circle-xmark text-rose-600"></i>
              <span>Cách viết SAI phổ biến của học sinh</span>
            </span>
            <button
              type="button"
              onClick={() => onApplySql(activeTrap.wrongSql, true)}
              className="px-2.5 py-1 text-[11px] font-semibold bg-rose-600 hover:bg-rose-700 text-white rounded-md cursor-pointer transition-colors flex items-center gap-1 shadow-2xs"
              title="Nạp câu lệnh sai vào Editor và chạy thử để quan sát lỗi/bẫy"
            >
              <i className="fa-solid fa-bug text-[10px]"></i>
              <span>Chạy thử lỗi SAI</span>
            </button>
          </div>
          <pre
            className="p-2.5 bg-white font-mono text-xs overflow-x-auto leading-relaxed text-slate-800"
            dangerouslySetInnerHTML={{ __html: highlightSqlToHtml(activeTrap.wrongSql) }}
          />
          <div className="px-3 py-1.5 bg-rose-50/60 border-t border-rose-100 text-[11px] text-rose-800">
            <strong>Hậu quả khi chạy:</strong> {activeTrap.wrongOutcome}
          </div>
        </div>

        {/* Correct SQL Block */}
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/30 overflow-hidden">
          <div className="px-3 py-1.5 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
              <i className="fa-solid fa-circle-check text-emerald-600"></i>
              <span>Cách viết ĐÚNG chuẩn SQL</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onApplySql(activeTrap.correctSql, false)}
                className="px-2 py-1 text-[11px] font-medium bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 rounded-md cursor-pointer transition-colors"
                title="Đưa vào trình soạn thảo SQL"
              >
                Chèn vào Editor
              </button>
              <button
                type="button"
                onClick={() => onApplySql(activeTrap.correctSql, true)}
                className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md cursor-pointer transition-colors flex items-center gap-1 shadow-2xs"
                title="Chạy ngay câu lệnh chuẩn SQL để xem kết quả đúng"
              >
                <i className="fa-solid fa-play text-[10px]"></i>
                <span>Chạy cách ĐÚNG</span>
              </button>
            </div>
          </div>
          <pre
            className="p-2.5 bg-white font-mono text-xs overflow-x-auto leading-relaxed text-slate-800"
            dangerouslySetInnerHTML={{ __html: highlightSqlToHtml(activeTrap.correctSql) }}
          />
          <div className="px-3 py-1.5 bg-emerald-50/60 border-t border-emerald-100 text-[11px] text-emerald-800">
            <strong>Kết quả chuẩn xác:</strong> {activeTrap.correctOutcome}
          </div>
        </div>
      </div>
    </div>
  );
};
