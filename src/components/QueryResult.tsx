import React, { useState } from 'react';
import { QueryResult, SqlDiagnostic } from '../types';
import { highlightSqlToHtml } from '../lib/sqlHighlighter';

interface QueryResultProps {
  result: QueryResult | null;
  onAskGeminiFix: (sql: string, error: string) => void;
  onApplyFixSql: (sql: string, autoRun?: boolean) => void;
  isFixing: boolean;
}

export const QueryResultView: React.FC<QueryResultProps> = ({
  result,
  onAskGeminiFix,
  onApplyFixSql,
  isFixing,
}) => {
  const [copied, setCopied] = useState<boolean>(false);

  if (!result) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-slate-400 shadow-2xs">
        <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-slate-100 flex items-center justify-center text-slate-400 text-lg">
          <i className="fa-solid fa-play"></i>
        </div>
        <h3 className="text-sm font-semibold text-slate-700">Chưa có kết quả thực thi</h3>
        <p className="text-xs text-slate-500 mt-1">
          Nhập câu lệnh SQL phía trên hoặc chọn một câu mẫu rồi nhấn <strong>Chạy lệnh (Ctrl+Enter)</strong>.
        </p>
      </div>
    );
  }

  const renderDiagnosticCard = (diag: SqlDiagnostic, idx: number) => {
    const isErr = diag.severity === 'error';
    const isWarn = diag.severity === 'warning';
    const wrapperStyles = isErr
      ? 'bg-rose-50/90 border-rose-300 text-rose-950'
      : isWarn
      ? 'bg-amber-50/90 border-amber-300 text-amber-950'
      : 'bg-indigo-50/70 border-indigo-200 text-indigo-950';
    const badgeStyles = isErr
      ? 'bg-rose-600 text-white'
      : isWarn
      ? 'bg-amber-600 text-white'
      : 'bg-indigo-600 text-white';

    return (
      <div
        key={diag.id + '-' + idx}
        className={`rounded-xl border p-3.5 space-y-2.5 shadow-2xs ${wrapperStyles}`}
      >
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded ${badgeStyles}`}>
              {diag.trapNumber ? `Bẫy SQL #${diag.trapNumber}` : isErr ? 'Chẩn đoán lỗi' : 'Gợi ý chuẩn SQL'}
            </span>
            <h4 className="text-xs font-bold">{diag.title}</h4>
          </div>
          {diag.suggestedSql && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onApplyFixSql(diag.suggestedSql!, false)}
                className="px-2.5 py-1 text-[11px] font-medium bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-md cursor-pointer transition-colors"
              >
                Chèn vào Editor
              </button>
              <button
                type="button"
                onClick={() => onApplyFixSql(diag.suggestedSql!, true)}
                className="px-3 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md shadow-xs cursor-pointer transition-all flex items-center gap-1.5"
              >
                <i className="fa-solid fa-wrench text-[10px]"></i>
                <span>Sửa chuẩn & Chạy ngay</span>
              </button>
            </div>
          )}
        </div>

        <p className="text-xs leading-relaxed opacity-95">{diag.explanation}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
          <div className="p-2 bg-white/80 rounded-md border border-rose-200/80 text-rose-800">
            <strong className="block text-[10px] uppercase text-rose-600 mb-0.5">Cách viết dễ sai:</strong>
            <span>{diag.wrongPattern}</span>
          </div>
          <div className="p-2 bg-white/80 rounded-md border border-emerald-200/80 text-emerald-900">
            <strong className="block text-[10px] uppercase text-emerald-700 mb-0.5">Cách viết đúng chuẩn SQL:</strong>
            <span>{diag.correctPattern}</span>
          </div>
        </div>

        {diag.suggestedSql && (
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-2.5 py-1 bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1.5">
              <i className="fa-solid fa-circle-check text-emerald-600"></i>
              <span>Câu lệnh SQL đã sửa chuẩn (nhấn "Sửa chuẩn & Chạy ngay" để xem kết quả):</span>
            </div>
            <pre
              className="p-2.5 font-mono text-xs overflow-x-auto leading-relaxed text-slate-900"
              dangerouslySetInnerHTML={{ __html: highlightSqlToHtml(diag.suggestedSql) }}
            />
          </div>
        )}
      </div>
    );
  };

  // 1. Error state
  if (result.error) {
    return (
      <div className="space-y-3">
        <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 text-sm mt-0.5">
              <i className="fa-solid fa-triangle-exclamation"></i>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-rose-900 uppercase tracking-wide">
                  Lỗi cú pháp / Thực thi SQL
                </h3>
                <span className="text-[10px] text-rose-400 font-mono">
                  {result.executionTimeMs} ms • {result.timestamp}
                </span>
              </div>
              <div className="mt-1.5 p-2.5 bg-white border border-rose-200 rounded-md font-mono text-xs text-rose-700 leading-relaxed overflow-x-auto">
                {result.error}
              </div>

              <div className="mt-3 flex items-center gap-2.5 flex-wrap">
                <button
                  type="button"
                  id="btn-ask-gemini-fix"
                  onClick={() => onAskGeminiFix(result.rawQuery, result.error!)}
                  disabled={isFixing}
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 active:scale-98 rounded-lg shadow-xs cursor-pointer transition-all disabled:opacity-60"
                >
                  <i className={`fa-solid ${isFixing ? 'fa-circle-notch fa-spin' : 'fa-wand-magic-sparkles'}`}></i>
                  <span>{isFixing ? 'Trợ Lý AI đang phân tích sửa lỗi...' : 'Hỏi Trợ Lý AI phân tích & sửa lỗi'}</span>
                </button>
                <span className="text-[11px] text-rose-600 hidden sm:inline">
                  Trợ Lý AI sẽ chỉ rõ bản chất lỗi và cung cấp câu lệnh chạy được ngay.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Instant Local Pedagogical Diagnostic & 1-Click Auto-Fix */}
        {result.diagnostics && result.diagnostics.length > 0 && (
          <div className="space-y-2.5">
            {result.diagnostics.map((d, idx) => renderDiagnosticCard(d, idx))}
          </div>
        )}
      </div>
    );
  }

  const handleCopyJson = async () => {
    try {
      if (result.columns && result.values) {
        const json = result.values.map((row) => {
          const obj: Record<string, any> = {};
          result.columns.forEach((col, idx) => {
            obj[col] = row[idx];
          });
          return obj;
        });
        await navigator.clipboard.writeText(JSON.stringify(json, null, 2));
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleExportCsv = () => {
    if (!result.columns || !result.values) return;
    const header = result.columns.join(',');
    const rows = result.values.map((r) =>
      r.map((val) => (val === null ? '' : `"${String(val).replace(/"/g, '""')}"`)).join(',')
    );
    const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [header, ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `sql_result_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // 2. DML or DDL state (when no columns returned, e.g. INSERT, UPDATE, DELETE)
  if ((result.queryType === 'DML' || result.queryType === 'DDL') && result.columns.length === 0) {
    return (
      <div className="space-y-3">
        {result.diagnostics && result.diagnostics.length > 0 && (
          <div className="space-y-2.5">
            {result.diagnostics.map((d, idx) => renderDiagnosticCard(d, idx))}
          </div>
        )}
        <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 text-sm">
                <i className="fa-solid fa-circle-check"></i>
              </div>
              <div>
                <h3 className="text-xs font-bold text-emerald-900 uppercase tracking-wide">
                  Thực thi lệnh {result.queryType} thành công!
                </h3>
                <p className="text-xs text-emerald-700 mt-0.5">
                  {result.affectedRows !== undefined
                    ? `Đã cập nhật: ${result.affectedRows} bản ghi bị ảnh hưởng.`
                    : 'Câu lệnh đã thực thi thành công.'}
                </p>
              </div>
            </div>
            <div className="text-right text-[11px] text-emerald-600 font-mono shrink-0">
              <div>{result.executionTimeMs} ms</div>
              <div className="text-[10px] text-emerald-500">{result.timestamp}</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 3. Tabular result (SELECT or queries with columns)
  return (
    <div className="space-y-3">
      {/* Silent Logic Trap Diagnostics Banner (Catches Traps #2, #3, #4, #5, #6 even when SQLite runs without syntax error!) */}
      {result.diagnostics && result.diagnostics.length > 0 && (
        <div className="space-y-2.5">
          {result.diagnostics.map((d, idx) => renderDiagnosticCard(d, idx))}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl shadow-2xs overflow-hidden flex flex-col">
        {/* Top Banner: Status & Metrics */}
        <div className="p-3 bg-emerald-50/90 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center text-xs">
              <i className="fa-solid fa-circle-check"></i>
            </div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-emerald-950 uppercase tracking-wider">
                Thực thi lệnh SELECT thành công
              </h3>
              <span className="bg-emerald-600 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full shadow-2xs">
                {result.values.length} dòng
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-slate-500 font-mono text-[11px]">
            <span>{result.executionTimeMs} ms</span>
            <span>•</span>
            <span>{result.timestamp}</span>

            <div className="flex items-center gap-1.5 ml-2">
              <button
                type="button"
                onClick={handleCopyJson}
                title="Sao chép kết quả dưới dạng JSON"
                className="px-2 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-md text-slate-700 cursor-pointer text-xs flex items-center gap-1 shadow-2xs"
              >
                <i className={`fa-solid ${copied ? 'fa-check text-emerald-600' : 'fa-copy'}`}></i>
                <span className="hidden sm:inline">JSON</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                title="Tải kết quả về máy dạng CSV"
                className="px-2 py-1 bg-white hover:bg-slate-100 border border-slate-300 rounded-md text-slate-700 cursor-pointer text-xs flex items-center gap-1 shadow-2xs"
              >
                <i className="fa-solid fa-file-csv text-emerald-600"></i>
                <span className="hidden sm:inline">Xuất CSV</span>
              </button>
            </div>
          </div>
        </div>

        {/* Result Table or Zero Rows Notice */}
        {result.values.length === 0 ? (
          <div className="p-6 text-center text-slate-500 bg-slate-50/50">
            <i className="fa-solid fa-inbox text-2xl text-slate-300 mb-2 block"></i>
            <p className="text-xs font-medium">Không có dòng dữ liệu nào thỏa mãn điều kiện truy vấn (0 dòng).</p>
            <p className="text-[11px] text-slate-400 mt-1">Các cột trong truy vấn: {result.columns.join(', ')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto max-h-80">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100/90 border-b border-slate-200 text-slate-700 font-semibold sticky top-0 z-10 uppercase tracking-wider">
                  <th className="py-2.5 px-3 w-12 text-center text-slate-400 font-mono">#</th>
                  {result.columns.map((colName, idx) => (
                    <th key={idx} className="py-2.5 px-3 whitespace-nowrap text-slate-800 font-bold border-l border-slate-200 first:border-l-0">
                      {colName}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {result.values.map((row, rowIdx) => (
                  <tr key={rowIdx} className="hover:bg-indigo-50/30 transition-colors odd:bg-white even:bg-slate-50/40">
                    <td className="py-2 px-3 text-center text-slate-400 text-[11px] select-none bg-slate-100/40 font-semibold">
                      {rowIdx + 1}
                    </td>
                    {row.map((val, colIdx) => (
                      <td key={colIdx} className="py-2 px-3 whitespace-nowrap text-slate-800 border-l border-slate-100">
                        {val === null ? (
                          <span className="italic text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded text-[10px] font-sans">
                            NULL
                          </span>
                        ) : typeof val === 'number' ? (
                          <span className="text-blue-700 font-semibold">{val}</span>
                        ) : (
                          <span>{String(val)}</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
