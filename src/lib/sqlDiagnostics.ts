import { DatabaseConfig, SqlDiagnostic } from '../types';
import { formatSql } from './formatSql';

/**
 * Masks string literals ('...' and "...") and SQL comments (-- ... and /* ... *\/)
 * with spaces of identical length so regex / index scans never falsely match inside strings.
 */
function maskSqlStringsAndComments(sql: string): string {
  let result = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    // Single-line comment
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') {
        result += ' ';
        i++;
      }
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      result += '  ';
      i += 2;
      while (i < sql.length && !(sql[i] === '*' && sql[i + 1] === '/')) {
        result += sql[i] === '\n' ? '\n' : ' ';
        i++;
      }
      if (i < sql.length) {
        result += '  ';
        i += 2;
      }
      continue;
    }

    // Single-quoted string
    if (ch === "'") {
      result += ' ';
      i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          result += '  ';
          i += 2;
        } else if (sql[i] === "'") {
          result += ' ';
          i++;
          break;
        } else {
          result += ' ';
          i++;
        }
      }
      continue;
    }

    // Double-quoted identifier/string
    if (ch === '"') {
      result += ' ';
      i++;
      while (i < sql.length) {
        if (sql[i] === '"' && sql[i + 1] === '"') {
          result += '  ';
          i += 2;
        } else if (sql[i] === '"') {
          result += ' ';
          i++;
          break;
        } else {
          result += ' ';
          i++;
        }
      }
      continue;
    }

    result += ch;
    i++;
  }
  return result;
}

/**
 * Finds the top-level index (parenthesis depth === 0) of a regex keyword match in masked SQL.
 */
function findTopLevelKeyword(maskedSql: string, keywordRegex: RegExp, startFrom = 0): { index: number; length: number; match: string } | null {
  let depth = 0;
  for (let i = startFrom; i < maskedSql.length; i++) {
    const ch = maskedSql[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      const slice = maskedSql.slice(i);
      const m = slice.match(keywordRegex);
      if (m && m.index === 0) {
        // Check word boundary before i
        const prev = i > 0 ? maskedSql[i - 1] : ' ';
        if (!/[A-Za-z0-9_]/.test(prev)) {
          return { index: i, length: m[0].length, match: m[0] };
        }
      }
    }
  }
  return null;
}

/**
 * Extract top-level WHERE clause slice bounds [contentStart, contentEnd]
 */
function getTopLevelWhereRange(sql: string, maskedSql: string): { kwStart: number; contentStart: number; contentEnd: number } | null {
  const whereMatch = findTopLevelKeyword(maskedSql, /^WHERE\b/i, 0);
  if (!whereMatch) return null;

  const contentStart = whereMatch.index + whereMatch.length;
  const endMatch = findTopLevelKeyword(
    maskedSql,
    /^(?:GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT|UNION|INTERSECT|EXCEPT)\b/i,
    contentStart
  );

  let contentEnd = endMatch ? endMatch.index : sql.length;
  // Trim trailing semicolon from contentEnd
  while (contentEnd > contentStart && /[\s;]/.test(sql[contentEnd - 1])) {
    contentEnd--;
  }

  return { kwStart: whereMatch.index, contentStart, contentEnd };
}

/**
 * Split a top-level SQL boolean expression by top-level AND / OR tokens (depth === 0)
 */
function splitTopLevelBoolean(expr: string, maskedExpr: string): { parts: string[]; ops: ('AND' | 'OR')[] } {
  const parts: string[] = [];
  const ops: ('AND' | 'OR')[] = [];
  let depth = 0;
  let lastIdx = 0;

  for (let i = 0; i < maskedExpr.length; i++) {
    const ch = maskedExpr[i];
    if (ch === '(') {
      depth++;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) {
      const prev = i > 0 ? maskedExpr[i - 1] : ' ';
      if (!/[A-Za-z0-9_]/.test(prev)) {
        const rest = maskedExpr.slice(i);
        const m = rest.match(/^(AND|OR)\b/i);
        if (m) {
          // Guard against BETWEEN x AND y
          const prevPart = maskedExpr.slice(lastIdx, i);
          if (m[1].toUpperCase() === 'AND' && /\bBETWEEN\b(?![\s\S]*\bAND\b)/i.test(prevPart)) {
            continue;
          }
          parts.push(expr.slice(lastIdx, i).trim());
          ops.push(m[1].toUpperCase() as 'AND' | 'OR');
          i += m[0].length - 1;
          lastIdx = i + 1;
        }
      }
    }
  }
  parts.push(expr.slice(lastIdx).trim());
  return { parts, ops };
}

/**
 * Extract all balanced parenthesized subqueries starting with `(=|!=|<>) (SELECT ...)`
 */
function findScalarComparisonSubqueries(sql: string, maskedSql: string): Array<{
  op: string;
  opStart: number;
  opEnd: number;
  subqueryStart: number;
  subqueryEnd: number;
  subquerySql: string;
}> {
  const found: Array<{
    op: string;
    opStart: number;
    opEnd: number;
    subqueryStart: number;
    subqueryEnd: number;
    subquerySql: string;
  }> = [];

  const regex = /(!=|<>|=)\s*\(\s*SELECT\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(maskedSql)) !== null) {
    // Ensure not <= or >=
    const beforeChar = match.index > 0 ? maskedSql[match.index - 1] : '';
    if (match[1] === '=' && (beforeChar === '<' || beforeChar === '>' || beforeChar === '!')) {
      continue;
    }

    const openParenIdx = maskedSql.indexOf('(', match.index);
    if (openParenIdx === -1) continue;

    let depth = 0;
    let closeParenIdx = -1;
    for (let i = openParenIdx; i < maskedSql.length; i++) {
      if (maskedSql[i] === '(') depth++;
      else if (maskedSql[i] === ')') {
        depth--;
        if (depth === 0) {
          closeParenIdx = i;
          break;
        }
      }
    }

    if (closeParenIdx !== -1) {
      const subquerySql = sql.slice(openParenIdx + 1, closeParenIdx).trim();
      found.push({
        op: match[1],
        opStart: match.index,
        opEnd: match.index + match[1].length,
        subqueryStart: openParenIdx + 1,
        subqueryEnd: closeParenIdx,
        subquerySql,
      });
    }
  }
  return found;
}

/**
 * Checks whether a subquery is guaranteed to return at most 1 row (scalar aggregate without GROUP BY, or LIMIT 1)
 */
function isGuaranteedScalarSubquery(subquerySql: string): boolean {
  const masked = maskSqlStringsAndComments(subquerySql);
  if (/\bLIMIT\s+1\b/i.test(masked)) return true;
  if (/\bGROUP\s+BY\b/i.test(masked)) return false;

  const selectFromMatch = masked.match(/^SELECT\s+([\s\S]*?)\bFROM\b/i);
  if (selectFromMatch) {
    const selectList = selectFromMatch[1].trim();
    if (/^(?:COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(selectList)) {
      return true;
    }
  }
  return false;
}

/**
 * Extract primary/secondary table & join column info for LEFT JOIN & COUNT fix
 */
function extractJoinInfo(sql: string, maskedSql: string): {
  joinType: 'INNER' | 'LEFT' | 'PLAIN';
  joinStart: number;
  joinEnd: number;
  rightTable: string;
  rightAlias: string;
  rightJoinCol: string | null;
} | null {
  const joinRegex = /\b(LEFT\s+(?:OUTER\s+)?JOIN|INNER\s+JOIN|JOIN)\s+([A-Za-z0-9_]+)(?:\s+(?:AS\s+)?(?!ON\b|WHERE\b|GROUP\b|ORDER\b|HAVING\b|LIMIT\b|JOIN\b|LEFT\b|INNER\b)([A-Za-z0-9_]+))?\s+ON\s+([A-Za-z0-9_.]+)\s*=\s*([A-Za-z0-9_.]+)/i;
  const m = maskedSql.match(joinRegex);
  if (!m || m.index === undefined) return null;

  const rawJoinKw = m[1].toUpperCase();
  const joinType: 'INNER' | 'LEFT' | 'PLAIN' = rawJoinKw.startsWith('LEFT')
    ? 'LEFT'
    : rawJoinKw.startsWith('INNER')
    ? 'INNER'
    : 'PLAIN';

  const rightTable = sql.slice(m.index, m.index + m[0].length).match(joinRegex)?.[2] || m[2];
  const rightAlias = sql.slice(m.index, m.index + m[0].length).match(joinRegex)?.[3] || rightTable;
  const lhs = sql.slice(m.index, m.index + m[0].length).match(joinRegex)?.[4] || m[4];
  const rhs = sql.slice(m.index, m.index + m[0].length).match(joinRegex)?.[5] || m[5];

  let rightJoinCol: string | null = null;
  if (rhs.toLowerCase().startsWith(rightAlias.toLowerCase() + '.') || rhs.toLowerCase().startsWith(rightTable.toLowerCase() + '.')) {
    rightJoinCol = rhs;
  } else if (lhs.toLowerCase().startsWith(rightAlias.toLowerCase() + '.') || lhs.toLowerCase().startsWith(rightTable.toLowerCase() + '.')) {
    rightJoinCol = lhs;
  } else {
    const colPart = rhs.includes('.') ? rhs.split('.')[1] : rhs;
    rightJoinCol = `${rightAlias}.${colPart}`;
  }

  return {
    joinType,
    joinStart: m.index,
    joinEnd: m.index + m[1].length,
    rightTable,
    rightAlias,
    rightJoinCol,
  };
}

/**
 * Ensure SQL ends with semicolon and is nicely formatted
 */
function finalizeSuggestedSql(sql: string): string {
  const trimmed = sql.trim();
  const withSemi = trimmed.endsWith(';') ? trimmed : `${trimmed};`;
  return formatSql(withSemi);
}

/**
 * Comprehensive SQL Trap & Error Diagnostic Engine for Tin học 12 / HSG SQL
 * Detects all 6 classic student SQL traps + basic syntax/column errors and builds verified runnable fixes.
 */
export function analyzeSqlDiagnostics(
  sqlQuery: string,
  errorMessage: string | undefined,
  dbConfig: DatabaseConfig,
  evaluateSubqueryRowCount?: (subSql: string) => number | null
): SqlDiagnostic[] {
  const diagnostics: SqlDiagnostic[] = [];
  const sql = sqlQuery.trim();
  if (!sql) return diagnostics;

  const masked = maskSqlStringsAndComments(sql);
  const errLower = (errorMessage || '').toLowerCase();

  // =========================================================================
  // BẪY 1: Lọc theo hàm gộp COUNT, SUM, AVG, MIN, MAX trong mệnh đề WHERE
  // =========================================================================
  const whereRange = getTopLevelWhereRange(sql, masked);
  const aggRegex = /\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i;
  let hasTrap1 = false;

  if (whereRange) {
    const whereContent = sql.slice(whereRange.contentStart, whereRange.contentEnd).trim();
    const maskedWhere = masked.slice(whereRange.contentStart, whereRange.contentEnd).trim();

    // Remove parenthesized subqueries inside WHERE before checking for direct aggregate misuse
    const maskedWhereNoSub = maskedWhere.replace(/\(\s*SELECT[\s\S]*?\)/gi, '()');

    if (aggRegex.test(maskedWhereNoSub) || errLower.includes('misuse of aggregate')) {
      hasTrap1 = true;
      const { parts, ops } = splitTopLevelBoolean(whereContent, maskedWhere);
      const normalConds: string[] = [];
      const aggConds: string[] = [];

      parts.forEach((part, idx) => {
        const maskedPart = maskSqlStringsAndComments(part).replace(/\(\s*SELECT[\s\S]*?\)/gi, '()');
        if (aggRegex.test(maskedPart)) {
          aggConds.push(part);
        } else {
          if (normalConds.length > 0 && idx > 0) {
            normalConds.push(ops[idx - 1]);
          }
          normalConds.push(part);
        }
      });

      const beforeWhere = sql.slice(0, whereRange.kwStart).trimEnd();
      const afterWhere = sql.slice(whereRange.contentEnd).replace(/^\s*;?\s*$/, '').trim();
      const hasTrailingSemi = sql.trim().endsWith(';');

      let fixed = beforeWhere;
      if (normalConds.length > 0) {
        fixed += `\nWHERE ${normalConds.join(' ')}`;
      }

      const aggHavingExpr = aggConds.length > 0 ? aggConds.join(' AND ') : whereContent;

      if (afterWhere) {
        const maskedAfter = maskSqlStringsAndComments(afterWhere);
        const existingHaving = findTopLevelKeyword(maskedAfter, /^HAVING\b/i, 0);
        if (existingHaving) {
          const insertPos = existingHaving.index + existingHaving.length;
          fixed += `\n${afterWhere.slice(0, insertPos)} ${aggHavingExpr} AND ${afterWhere.slice(insertPos).trim()}`;
        } else {
          const orderOrLimit = findTopLevelKeyword(maskedAfter, /^(?:ORDER\s+BY|LIMIT)\b/i, 0);
          if (orderOrLimit) {
            const beforeOrd = afterWhere.slice(0, orderOrLimit.index).trim();
            const fromOrd = afterWhere.slice(orderOrLimit.index).trim();
            fixed += `${beforeOrd ? '\n' + beforeOrd : ''}\nHAVING ${aggHavingExpr}\n${fromOrd}`;
          } else {
            fixed += `\n${afterWhere.replace(/;\s*$/, '')}\nHAVING ${aggHavingExpr}`;
          }
        }
      } else {
        fixed += `\nHAVING ${aggHavingExpr}`;
      }

      // If no GROUP BY exists and SELECT has a regular column + aggregate, add GROUP BY automatically so it runs cleanly!
      if (!/\bGROUP\s+BY\b/i.test(maskSqlStringsAndComments(fixed))) {
        const selectMatch = fixed.match(/^SELECT\s+(?:DISTINCT\s+)?([\s\S]*?)\bFROM\b/i);
        if (selectMatch) {
          const selectItems = selectMatch[1].split(',').map(s => s.trim());
          const nonAggCols = selectItems
            .filter(item => item && item !== '*' && !aggRegex.test(item))
            .map(item => item.replace(/\s+AS\s+[A-Za-z0-9_]+$/i, '').trim());
          if (nonAggCols.length > 0) {
            fixed = fixed.replace(/\nHAVING\b/i, `\nGROUP BY ${nonAggCols.join(', ')}\nHAVING`);
          }
        }
      }

      if (hasTrailingSemi && !fixed.trim().endsWith(';')) {
        fixed += ';';
      }

      diagnostics.push({
        id: 'trap-1-where-aggregate',
        trapNumber: 1,
        severity: 'error',
        title: 'Bẫy #1: Đặt hàm gộp (COUNT, SUM, AVG...) trong mệnh đề WHERE',
        wrongPattern: 'WHERE AVG(Diem) >= 8.0 (hoặc COUNT/SUM/MAX/MIN trong WHERE)',
        explanation:
          'Mệnh đề WHERE chỉ dùng để lọc từng dòng dữ liệu TRƯỚC khi gom nhóm nên SQL cấm đặt hàm gộp (COUNT, SUM, AVG, MIN, MAX) trong WHERE. Để lọc điều kiện theo kết quả hàm gộp, bắt buộc phải đặt ở mệnh đề HAVING (sau GROUP BY).',
        correctPattern: 'Chuyển điều kiện hàm gộp sang mệnh đề HAVING (sau GROUP BY)',
        suggestedSql: finalizeSuggestedSql(fixed),
      });
    }
  } else if (errLower.includes('misuse of aggregate')) {
    hasTrap1 = true;
    diagnostics.push({
      id: 'trap-1-misuse-aggregate',
      trapNumber: 1,
      severity: 'error',
      title: 'Bẫy #1: Dùng sai vị trí hàm gộp (COUNT, SUM, AVG...)',
      wrongPattern: 'Đặt hàm gộp trong WHERE hoặc lồng hàm gộp trực tiếp',
      explanation:
        'Hệ quản trị SQLite báo lỗi "misuse of aggregate". Hàm gộp chỉ được phép đặt trong SELECT, HAVING hoặc ORDER BY (sau khi gom nhóm GROUP BY), không được đặt trong WHERE.',
      correctPattern: 'Chuyển điều kiện chứa hàm gộp xuống mệnh đề HAVING sau GROUP BY',
    });
  }

  // =========================================================================
  // BẪY 5: Kiểm tra giá trị rỗng (NULL) bằng = NULL, != NULL, <> NULL
  // =========================================================================
  const hasEqNull = /(?<![!<>])={1,2}\s*NULL\b/i.test(masked);
  const hasNeqNull = /(!=|<>)\s*NULL\b/i.test(masked);

  if (hasEqNull || hasNeqNull) {
    let fixed = sql;
    // Replace carefully outside quotes by using masked offsets from right to left
    const replacements: Array<{ start: number; end: number; rep: string }> = [];
    const nullCompareRegex = /(!=|<>|==|=)\s*NULL\b/gi;
    let m: RegExpExecArray | null;
    while ((m = nullCompareRegex.exec(masked)) !== null) {
      const op = m[1];
      replacements.push({
        start: m.index,
        end: m.index + m[0].length,
        rep: op === '=' || op === '==' ? 'IS NULL' : 'IS NOT NULL',
      });
    }
    for (let i = replacements.length - 1; i >= 0; i--) {
      const r = replacements[i];
      fixed = fixed.slice(0, r.start) + r.rep + fixed.slice(r.end);
    }

    diagnostics.push({
      id: 'trap-5-null-comparison',
      trapNumber: 5,
      severity: 'warning',
      title: 'Bẫy #5: So sánh giá trị NULL bằng dấu = hoặc != (Kết quả luôn rỗng!)',
      wrongPattern: hasEqNull ? 'WHERE TenCot = NULL' : 'WHERE TenCot != NULL hoặc <> NULL',
      explanation:
        'Trong SQL, NULL đại diện cho giá trị chưa xác định chứ không phải một con số hay chuỗi rỗng. Mọi phép so sánh "= NULL" hay "!= NULL" đều cho kết quả UNKNOWN (sai), khiến truy vấn KHÔNG báo lỗi nhưng luôn trả về 0 dòng!',
      correctPattern: hasEqNull ? 'WHERE TenCot IS NULL' : 'WHERE TenCot IS NOT NULL',
      suggestedSql: finalizeSuggestedSql(fixed),
    });
  }

  // =========================================================================
  // BẪY 3: Kết hợp AND và OR trong WHERE bị thiếu ngoặc đơn
  // =========================================================================
  if (whereRange && !hasTrap1) {
    const whereContent = sql.slice(whereRange.contentStart, whereRange.contentEnd).trim();
    const maskedWhere = masked.slice(whereRange.contentStart, whereRange.contentEnd).trim();
    const { parts, ops } = splitTopLevelBoolean(whereContent, maskedWhere);

    if (ops.includes('OR') && ops.includes('AND')) {
      // Group consecutive OR branches into parentheses so (A OR B) AND C
      // Find contiguous runs of OR-connected terms
      const groupedExprs: string[] = [];
      let i = 0;
      while (i < parts.length) {
        if (i < ops.length && ops[i] === 'OR') {
          const orGroup: string[] = [parts[i]];
          while (i < ops.length && ops[i] === 'OR') {
            i++;
            orGroup.push(parts[i]);
          }
          groupedExprs.push(`(${orGroup.join(' OR ')})`);
          if (i < ops.length) {
            groupedExprs.push(ops[i]);
          }
          i++;
        } else {
          groupedExprs.push(parts[i]);
          if (i < ops.length) {
            groupedExprs.push(ops[i]);
          }
          i++;
        }
      }

      const newWhere = groupedExprs.join(' ');
      const fixed =
        sql.slice(0, whereRange.contentStart) +
        ' ' +
        newWhere +
        sql.slice(whereRange.contentEnd);

      diagnostics.push({
        id: 'trap-3-and-or-precedence',
        trapNumber: 3,
        severity: 'warning',
        title: 'Bẫy #3: Kết hợp AND và OR trong WHERE bị thiếu dấu ngoặc đơn ()',
        wrongPattern: "Lop = '12A1' OR Lop = '12A2' AND Diem >= 8",
        explanation:
          'Trong SQL, toán tử AND có độ ưu tiên CAO HƠN toán tử OR (như phép nhân trước phép cộng). Nếu không có ngoặc, "A OR B AND C" sẽ bị SQL hiểu thành "A OR (B AND C)" làm lọt các bản ghi không thỏa mãn điều kiện sau AND!',
        correctPattern: "Dùng ngoặc đơn bao nhóm OR: (Lop = '12A1' OR Lop = '12A2') AND Diem >= 8",
        suggestedSql: finalizeSuggestedSql(fixed),
      });
    }
  }

  // =========================================================================
  // BẪY 6: Subquery trả về nhiều dòng nhưng dùng dấu = (hoặc !=, <>)
  // =========================================================================
  const scalarSubqueries = findScalarComparisonSubqueries(sql, masked);
  if (scalarSubqueries.length > 0 || errLower.includes('more than one row') || errLower.includes('subquery returns more than 1')) {
    let fixed = sql;
    let detectedMultiRow = false;
    let detectedRowCount: number | null = null;

    // Replace from right to left
    for (let i = scalarSubqueries.length - 1; i >= 0; i--) {
      const sub = scalarSubqueries[i];
      if (isGuaranteedScalarSubquery(sub.subquerySql)) {
        continue;
      }

      let rowCount: number | null = null;
      if (evaluateSubqueryRowCount) {
        rowCount = evaluateSubqueryRowCount(sub.subquerySql);
      }

      // Flag if subquery actually returns > 1 row, OR if runtime error occurred, OR if it's a non-aggregate SELECT without LIMIT 1
      if ((rowCount !== null && rowCount > 1) || rowCount === null || errLower.includes('more than')) {
        detectedMultiRow = true;
        if (rowCount !== null && rowCount > 1) {
          detectedRowCount = rowCount;
        }
        const replacementOp = sub.op === '=' ? 'IN' : 'NOT IN';
        fixed = fixed.slice(0, sub.opStart) + replacementOp + fixed.slice(sub.opEnd);
      }
    }

    if (detectedMultiRow) {
      const rowMsg =
        detectedRowCount !== null
          ? `Truy vấn con (Subquery) bên trong đang trả về tới ${detectedRowCount} dòng! Khi bạn dùng dấu "=", SQLite âm thầm chỉ lấy dòng ĐẦU TIÊN và bỏ sót ${detectedRowCount - 1} dòng còn lại (trên MySQL/SQL Server sẽ báo lỗi ngay lập tức).`
          : 'Khi Subquery có khả năng trả về nhiều dòng, tuyệt đối không dùng dấu "=" (hay "!="). Trên SQLite sẽ bị bỏ sót dữ liệu, còn trên MySQL/SQL Server sẽ báo lỗi thực thi.';

      diagnostics.push({
        id: 'trap-6-subquery-multirow',
        trapNumber: 6,
        severity: 'warning',
        title: 'Bẫy #6: Dùng dấu = với Subquery trả về nhiều dòng',
        wrongPattern: 'WHERE MaKH = (SELECT MaKH FROM ...)',
        explanation: rowMsg,
        correctPattern: 'Dùng IN / NOT IN (hoặc EXISTS) cho Subquery nhiều dòng: WHERE MaKH IN (SELECT ...)',
        suggestedSql: finalizeSuggestedSql(fixed),
      });
    }
  }

  // =========================================================================
  // BẪY 2: Thống kê cả đối tượng có số lượng = 0 (LEFT JOIN + COUNT(cot_bang_phu))
  // =========================================================================
  const joinInfo = extractJoinInfo(sql, masked);
  const hasGroupBy = /\bGROUP\s+BY\b/i.test(masked);
  const hasCountStar = /\bCOUNT\s*\(\s*\*\s*\)/i.test(masked);
  const hasAnyCount = /\bCOUNT\s*\(/i.test(masked);

  if (joinInfo && hasGroupBy && hasAnyCount && !errorMessage) {
    if (joinInfo.joinType === 'LEFT' && hasCountStar && joinInfo.rightJoinCol) {
      // Sub-trap 2A: Used LEFT JOIN correctly, but used COUNT(*) which counts NULL row as 1 instead of 0!
      const fixed = sql.replace(/\bCOUNT\s*\(\s*\*\s*\)/gi, `COUNT(${joinInfo.rightJoinCol})`);
      diagnostics.push({
        id: 'trap-2-left-join-count-star',
        trapNumber: 2,
        severity: 'warning',
        title: 'Bẫy #2: Dùng LEFT JOIN nhưng đếm bằng COUNT(*) làm dòng 0 bị đếm thành 1!',
        wrongPattern: 'LEFT JOIN ... GROUP BY ... kết hợp COUNT(*)',
        explanation:
          'Khi dùng LEFT JOIN, các đối tượng không có dữ liệu ở bảng phụ vẫn được giữ lại 1 dòng với các cột bảng phụ mang giá trị NULL. Nếu đếm bằng COUNT(*), SQL vẫn đếm dòng NULL đó thành 1! Phải dùng COUNT(cot_bang_phu) để SQL bỏ qua NULL và trả về đúng bằng 0.',
        correctPattern: `Đổi COUNT(*) thành COUNT(${joinInfo.rightJoinCol})`,
        suggestedSql: finalizeSuggestedSql(fixed),
      });
    } else if (joinInfo.joinType !== 'LEFT' && joinInfo.rightJoinCol) {
      // Sub-trap 2B: Used INNER JOIN / JOIN with COUNT + GROUP BY -> drops 0-count rows
      let fixed =
        sql.slice(0, joinInfo.joinStart) +
        'LEFT JOIN' +
        sql.slice(joinInfo.joinEnd);
      if (/\bCOUNT\s*\(\s*\*\s*\)/i.test(fixed)) {
        fixed = fixed.replace(/\bCOUNT\s*\(\s*\*\s*\)/gi, `COUNT(${joinInfo.rightJoinCol})`);
      }

      diagnostics.push({
        id: 'trap-2-inner-join-loses-zero',
        trapNumber: 2,
        severity: 'tip',
        title: 'Bẫy #2 (Lưu ý đề thi HSG): Dùng INNER JOIN sẽ làm mất đối tượng có số lượng = 0',
        wrongPattern: 'INNER JOIN (hoặc JOIN) + COUNT(*) làm rớt các đối tượng chưa phát sinh dữ liệu',
        explanation:
          'Nếu đề bài yêu cầu thống kê TẤT CẢ đối tượng (kể cả những đối tượng chưa có giao dịch / số lượng = 0), INNER JOIN sẽ loại bỏ hoàn toàn các dòng bằng 0 đó. Hãy dùng LEFT JOIN kết hợp COUNT(cot_bang_phu) để giữ lại đầy đủ!',
        correctPattern: `Đổi sang LEFT JOIN và dùng COUNT(${joinInfo.rightJoinCol})`,
        suggestedSql: finalizeSuggestedSql(fixed),
      });
    }
  }

  // =========================================================================
  // BẪY 4: Đếm mã phân biệt trong bảng chi tiết COUNT(Ma...) -> COUNT(DISTINCT Ma...)
  // =========================================================================
  const detailTableNames = [
    'HOA_DON',
    'HOADON',
    'BANG_DIEM',
    'CHITIET',
    'CTHOADON',
    'CTNX',
    'MUON_TRA',
    'BAN_THU_AM',
    'LICHTRINH',
    'DIEU_DONG_XE',
    'PHIEU_BAN',
    'NHATTRINH',
  ];

  // Match COUNT(col) where col is NOT * and NOT DISTINCT
  const countColMatches = Array.from(masked.matchAll(/\bCOUNT\s*\(\s*(?!DISTINCT\b|\*)([A-Za-z0-9_.]+)\s*\)/gi));
  if (countColMatches.length > 0 && !errorMessage) {
    // Avoid clashing with Trap 2 LEFT JOIN COUNT(rightJoinCol)
    const isLeftJoinZeroCount = joinInfo?.joinType === 'LEFT';
    const touchesDetailTable = detailTableNames.some(tbl =>
      new RegExp(`\\b${tbl}\\b`, 'i').test(masked)
    );

    const candidateMatch = countColMatches.find(m => {
      const colRaw = sql.slice(m.index!, m.index! + m[0].length).match(/\(\s*([A-Za-z0-9_.]+)\s*\)/)?.[1] || m[1];
      const baseCol = colRaw.includes('.') ? colRaw.split('.')[1] : colRaw;
      const looksLikeCodeCol = /^(ma|so|id|mid|sid|aid|to_hoc|theloai|chucdanh|diachi)/i.test(baseCol);
      return !isLeftJoinZeroCount && (touchesDetailTable || looksLikeCodeCol);
    });

    if (candidateMatch && candidateMatch.index !== undefined) {
      const fullSnippet = sql.slice(candidateMatch.index, candidateMatch.index + candidateMatch[0].length);
      const colInside = fullSnippet.match(/\(\s*([A-Za-z0-9_.]+)\s*\)/)?.[1] || candidateMatch[1];
      const fixed =
        sql.slice(0, candidateMatch.index) +
        `COUNT(DISTINCT ${colInside})` +
        sql.slice(candidateMatch.index + candidateMatch[0].length);

      diagnostics.push({
        id: 'trap-4-count-distinct',
        trapNumber: 4,
        severity: 'tip',
        title: `Bẫy #4: Đếm mã trong bảng chi tiết bằng COUNT(${colInside}) dễ bị đếm trùng`,
        wrongPattern: `COUNT(${colInside}) đếm cả các mã xuất hiện lặp lại nhiều lần`,
        explanation:
          `Trong bảng chi tiết / giao dịch, cùng một mã (${colInside}) có thể xuất hiện ở nhiều dòng khác nhau. Nếu đề bài yêu cầu đếm số lượng mã PHÂN BIỆT (khác nhau), dùng COUNT(${colInside}) sẽ bị đếm trùng — bắt buộc phải thêm từ khóa DISTINCT!`,
        correctPattern: `COUNT(DISTINCT ${colInside})`,
        suggestedSql: finalizeSuggestedSql(fixed),
      });
    }
  }

  // =========================================================================
  // LỖI CƠ BẢN KHÁC (Runtime / Syntax Errors từ SQLite)
  // =========================================================================
  if (errorMessage && diagnostics.filter(d => d.severity === 'error').length === 0) {
    // 1. Missing single quotes around string literal (no such column: XYZ)
    const noSuchCol = errorMessage.match(/no such column:\s*([A-Za-z0-9_.]+)/i);
    if (noSuchCol) {
      const col = noSuchCol[1];
      const eqRegex = new RegExp(`(=|!=|<>)\\s*${col.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
      if (eqRegex.test(sql)) {
        const fixed = sql.replace(eqRegex, `$1 '${col}'`);
        diagnostics.push({
          id: 'err-missing-quotes',
          severity: 'error',
          title: `Thiếu dấu nháy đơn bao quanh giá trị chuỗi '${col}'`,
          wrongPattern: `= ${col} (thiếu dấu nháy đơn)`,
          explanation: `SQLite báo "no such column: ${col}" vì bạn quên đặt dấu nháy đơn quanh chuỗi ký tự. Hệ thống tưởng ${col} là tên một cột trong bảng.`,
          correctPattern: `Đặt chuỗi ký tự trong cặp dấu nháy đơn: '${col}'`,
          suggestedSql: finalizeSuggestedSql(fixed),
        });
      } else {
        // Extract available columns from DDL to guide student
        const ddlCols = Array.from(dbConfig.ddl.matchAll(/CREATE\s+TABLE\s+([A-Za-z0-9_]+)\s*\(([\s\S]*?)\);/gi))
          .map(m => `${m[1]} (${m[2].split('\n').map(l => l.trim().split(/\s+/)[0]).filter(c => c && !['PRIMARY', 'FOREIGN', 'CONSTRAINT'].includes(c.toUpperCase())).join(', ')})`)
          .join(' | ');
        diagnostics.push({
          id: 'err-unknown-column',
          severity: 'error',
          title: `Không tìm thấy cột "${col}" trong CSDL ${dbConfig.name}`,
          wrongPattern: `Gõ sai tên cột "${col}"`,
          explanation: `Cột "${col}" không tồn tại trong các bảng của CSDL hiện tại. Danh sách bảng & cột chuẩn: ${ddlCols}.`,
          correctPattern: 'Kiểm tra lại chính tả tên cột trong tab Dữ liệu bên trái (nhớ giữ đúng dấu gạch dưới nếu có).',
        });
      }
    }

    // 2. Ambiguous column name
    const ambigMatch = errorMessage.match(/ambiguous column name:\s*([A-Za-z0-9_]+)/i);
    if (ambigMatch) {
      const col = ambigMatch[1];
      const fromAliasMatch = sql.match(/\bFROM\s+([A-Za-z0-9_]+)(?:\s+(?:AS\s+)?(?!JOIN\b|LEFT\b|INNER\b|WHERE\b|GROUP\b|ORDER\b)([A-Za-z0-9_]+))?/i);
      const prefix = fromAliasMatch?.[2] || fromAliasMatch?.[1] || 'BangA';
      // Qualify bare occurrences of col in SELECT / WHERE / GROUP BY / ORDER BY
      const fixed = sql.replace(new RegExp(`(?<![A-Za-z0-9_.])\\b${col}\\b`, 'g'), `${prefix}.${col}`);
      diagnostics.push({
        id: 'err-ambiguous-col',
        severity: 'error',
        title: `Lỗi cột mơ hồ (Ambiguous column): "${col}" có mặt ở nhiều bảng`,
        wrongPattern: `Viết trống tên cột ${col} khi đang JOIN nhiều bảng`,
        explanation: `Có từ 2 bảng trở lên trong lệnh JOIN cùng sở hữu cột tên "${col}", nên SQL không biết lấy từ bảng nào.`,
        correctPattern: `Ghi rõ tiền tố tên bảng hoặc bí danh trước tên cột: ${prefix}.${col}`,
        suggestedSql: finalizeSuggestedSql(fixed),
      });
    }

    // 3. Syntax error
    if (errLower.includes('syntax error') && diagnostics.length === 0) {
      diagnostics.push({
        id: 'err-syntax',
        severity: 'error',
        title: 'Lỗi cú pháp SQL (Sai thứ tự mệnh đề hoặc thiếu/thừa ký tự)',
        wrongPattern: errorMessage,
        explanation:
          'Hãy kiểm tra lại: (1) Đủ dấu phẩy giữa các cột trong SELECT và KHÔNG dư dấu phẩy trước FROM; (2) Đủ cặp dấu ngoặc đơn () và nháy đơn \'\'; (3) Đúng thứ tự chuẩn: SELECT → FROM → JOIN → WHERE → GROUP BY → HAVING → ORDER BY → LIMIT.',
        correctPattern: 'Nhấn "Hỏi Trợ Lý AI phân tích sâu" bên dưới để tự động viết lại câu lệnh chuẩn xác.',
      });
    }
  }

  return diagnostics;
}
