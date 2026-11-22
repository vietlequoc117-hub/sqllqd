import { DatabaseConfig } from '../types';
import { formatSql } from './formatSql';
import {
  generateOfflineSql,
  explainOfflineSql,
  fixOfflineSql,
} from './offlineAssistant';
import { analyzeSqlDiagnostics } from './sqlDiagnostics';
import { evaluateSubqueryRowCount } from './sqlEngine';

export interface AiTaskResult {
  text: string;
  error?: string;
  sqlOnly?: string;
}

const SIX_SQL_TRAPS_REFERENCE = `6 TÌNH HUỐNG BẪY SQL PHỔ BIẾN TRONG ĐỀ THI HSG (PHẢI ĐẶC BIỆT CHÚ Ý KHI HƯỚNG DẪN & SỬA LỖI):
1. Lọc theo hàm gộp (COUNT, SUM, AVG, MIN, MAX):
   - SAI phổ biến: Đặt ở WHERE (VD: WHERE AVG(Diem) >= 8.0) -> Lỗi SQLite "misuse of aggregate".
   - ĐÚNG chuẩn SQL: Đặt ở HAVING sau GROUP BY (VD: GROUP BY ... HAVING AVG(Diem) >= 8.0).
2. Thống kê cả đối tượng có số lượng = 0:
   - SAI phổ biến: Dùng INNER JOIN làm mất các dòng có số lượng = 0; hoặc dùng LEFT JOIN với COUNT(*) làm dòng NULL bị đếm nhầm thành 1.
   - ĐÚNG chuẩn SQL: Dùng LEFT JOIN kết hợp COUNT(cot_bang_phu) để giữ lại đầy đủ dòng bằng 0.
3. Kết hợp AND và OR trong WHERE:
   - SAI phổ biến: Thiếu dấu ngoặc (VD: Lop='12A1' OR Lop='12A2' AND Diem>=8) -> Vì AND ưu tiên cao hơn OR nên SQL hiểu sai thành Lop='12A1' OR (Lop='12A2' AND Diem>=8).
   - ĐÚNG chuẩn SQL: Đặt ngoặc đơn bao nhóm OR: (Lop='12A1' OR Lop='12A2') AND Diem>=8.
4. Đếm mã phân biệt trong bảng chi tiết:
   - SAI phổ biến: Dùng COUNT(MaSP) bị đếm trùng nhiều lần theo từng dòng chi tiết.
   - ĐÚNG chuẩn SQL: Dùng COUNT(DISTINCT MaSP) để đếm chính xác số mã khác nhau.
5. Kiểm tra giá trị rỗng (NULL):
   - SAI phổ biến: Viết WHERE NgayTra = NULL hoặc != NULL -> Không báo lỗi nhưng kết quả LUÔN RỖNG (0 dòng).
   - ĐÚNG chuẩn SQL: Viết WHERE NgayTra IS NULL hoặc WHERE NgayTra IS NOT NULL.
6. Subquery trả về nhiều dòng:
   - SAI phổ biến: Dùng dấu = với Subquery nhiều dòng (VD: WHERE MaKH = (SELECT ...)) -> Trên MySQL/SQL Server báo lỗi, còn trên SQLite âm thầm chỉ lấy dòng đầu tiên và bỏ sót toàn bộ dòng còn lại.
   - ĐÚNG chuẩn SQL: Dùng IN / NOT IN hoặc EXISTS.`;

async function callGeminiApi(
  prompt: string,
  systemInstruction?: string
): Promise<string> {
  const res = await fetch('/api/gemini/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt,
      systemInstruction,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (res.ok && data.text) {
    return data.text;
  }

  throw new Error(data.error || `HTTP ${res.status}`);
}

function extractSqlCode(text: string): string {
  // Extract the LAST runnable ```sql ... ``` block if there is a "Wrong vs Right" comparison,
  // or the first ```sql ... ``` block otherwise.
  const blocks = Array.from(text.matchAll(/```(?:sql)?\s*([\s\S]*?)```/gi))
    .map((m) => m[1].trim())
    .filter(Boolean);

  let code = '';
  if (blocks.length > 0) {
    // Prefer the last block that looks like an executable SQL statement (usually the corrected/standard version)
    const executableBlocks = blocks.filter((b) =>
      /^(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WITH|PRAGMA)\b/i.test(b)
    );
    code = executableBlocks.length > 0
      ? executableBlocks[executableBlocks.length - 1]
      : blocks[blocks.length - 1];
  } else {
    const trimmed = text.trim();
    if (/^(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WITH|PRAGMA)\b/i.test(trimmed)) {
      code = trimmed;
    } else {
      code = text.trim();
    }
  }
  return formatSql(code);
}

/**
 * 1. Chuyển đổi ngôn ngữ tự nhiên thành câu lệnh SQL (Text-to-SQL) & Giải đáp cú pháp
 * Hoạt động tự động 100% không cần học sinh thiết lập API key.
 */
export async function generateTextToSql(
  userPrompt: string,
  dbConfig: DatabaseConfig
): Promise<AiTaskResult> {
  const systemInstruction = `Bạn là một Chuyên gia cấp cao lập trình SQL (Senior SQL Database Architect & Expert) kiêm Giảng viên sư phạm CSDL Tin học 12 & Bồi dưỡng HSG.
Nhiệm vụ của bạn là hỗ trợ học sinh THPT học tốt SQL: giải đáp cặn kẽ mọi câu hỏi về cú pháp SQL, cảnh báo và hướng dẫn sửa chuẩn các lỗi bẫy phổ biến, đưa ra ví dụ minh họa trực quan CHẠY ĐƯỢC NGAY trên SQLite, và chuyển đổi yêu cầu tiếng Việt thành câu truy vấn SQLite chuẩn xác, tối ưu.

LƯỢC ĐỒ CƠ SỞ DỮ LIỆU HIỆN TẠI (${dbConfig.name}):
\`\`\`sql
${dbConfig.ddl}
\`\`\`

DỮ LIỆU MẪU:
\`\`\`sql
${dbConfig.seed}
\`\`\`

${SIX_SQL_TRAPS_REFERENCE}

CÁCH THỨC XỬ LÝ YÊU CẦU CỦA HỌC SINH:

TRƯỜNG HỢP 1: NẾU HỌC SINH HỎI VỀ CÚ PHÁP SQL, CÁC LỖI BẪY THƯỜNG GẶP, KHÁI NIỆM, PHÂN BIỆT HOẶC YÊU CẦU VÍ DỤ MINH HỌA
Hãy trình bày theo cấu trúc chuẩn sư phạm:
1. 🎯 **Bản chất & Mục đích**: Giải thích ngắn gọn, dễ hiểu bản chất của cú pháp/lỗi bẫy.
2. 📋 **Cấu trúc cú pháp chuẩn / So sánh SAI vs ĐÚNG**: Nêu rõ cách viết SAI hay mắc và cách viết ĐÚNG chuẩn SQL.
3. 💡 **Ví dụ minh họa thực tế CHẠY ĐƯỢC NGAY trên CSDL ${dbConfig.name}**:
   - BẮT BUỘC dùng chính xác 100% tên bảng và tên cột trong lược đồ ${dbConfig.name} ở trên để khi học sinh bấm "Chạy ngay" sẽ ra kết quả đúng, KHÔNG báo lỗi cột/bảng!
   - Đặt câu lệnh SQL chuẩn ĐÚNG cuối cùng trong khối \`\`\`sql ... \`\`\`.
4. 🔍 **Giải thích từng bước của ví dụ**: Giải thích rõ cách SQLite xử lý và kết quả thu được.
5. ⚠️ **Mẹo tránh bẫy đề thi HSG**: Chỉ rõ mẹo ghi nhớ nhanh.

TRƯỜNG HỢP 2: NẾU HỌC SINH YÊU CẦU VIẾT CÂU TRUY VẤN DỮ LIỆU (Text-to-SQL)
- Viết câu truy vấn SQLite chuẩn xác 100%, tránh toàn bộ 6 bẫy trên (dùng HAVING cho hàm gộp, LEFT JOIN + COUNT(cot_bang_phu) cho thống kê có 0, ngoặc đơn khi kết hợp AND/OR, COUNT(DISTINCT ...) khi đếm mã phân biệt, IS NULL / IS NOT NULL cho NULL, IN / NOT IN / EXISTS cho Subquery nhiều dòng).
- Dùng ĐÚNG 100% tên bảng, tên cột và giá trị thực tế trong dữ liệu mẫu của ${dbConfig.name}.
- Trả về câu lệnh hoàn chỉnh trong khối \`\`\`sql ... \`\`\` kết thúc bằng dấu chấm phẩy (;).

QUY TẮC BẮT BUỘC:
- Mọi câu lệnh SQL trong khối \`\`\`sql ... \`\`\` phải CHẠY ĐƯỢC NGAY trên SQLite 3 với lược đồ ${dbConfig.name} mà không lỗi tên bảng/cột.
- Nếu trình bày cả ví dụ sai và ví dụ đúng, luôn đặt ví dụ ĐÚNG CHẠY ĐƯỢC ở khối \`\`\`sql ... \`\`\` CUỐI CÙNG để nút "Chạy ngay" thực thi đúng câu lệnh chuẩn.`;

  const prompt = `Yêu cầu hoặc câu hỏi của học sinh: "${userPrompt}"
Là chuyên gia cấp cao lập trình SQL, hãy giải đáp thật rõ ràng, chuẩn xác, đối chiếu 6 bẫy SQL nếu liên quan, và đảm bảo câu lệnh SQL đề xuất trong khối \`\`\`sql ... \`\`\` dùng đúng 100% tên bảng/cột của CSDL ${dbConfig.name} để học sinh chạy ra kết quả ngay lập tức.`;

  try {
    let rawText = await callGeminiApi(prompt, systemInstruction);
    rawText = rawText.replace(/```(?:sql)?\s*([\s\S]*?)```/gi, (_full, sqlBlock) => {
      const formatted = formatSql(sqlBlock);
      return `\`\`\`sql\n${formatted}\n\`\`\``;
    });
    const sqlOnly = extractSqlCode(rawText);
    return { text: rawText, sqlOnly };
  } catch (_error: any) {
    return generateOfflineSql(userPrompt, dbConfig);
  }
}

/**
 * 2. Giải thích cú pháp và kiểm tra bẫy logic câu lệnh SQL cho học sinh
 */
export async function explainSql(
  sqlQuery: string,
  dbConfig: DatabaseConfig
): Promise<AiTaskResult> {
  const localDiagnostics = analyzeSqlDiagnostics(sqlQuery, undefined, dbConfig, evaluateSubqueryRowCount);
  const diagHint =
    localDiagnostics.length > 0
      ? `\nLƯU Ý PHÁT HIỆN BẪY TỰ ĐỘNG:\n${localDiagnostics
          .map((d) => `- ${d.title}: ${d.explanation} | Gợi ý sửa: ${d.suggestedSql || d.correctPattern}`)
          .join('\n')}`
      : '';

  const systemInstruction = `Bạn là Chuyên gia cấp cao lập trình SQL kiêm giáo viên dạy môn Tin học 12 & Bồi dưỡng HSG.
Nhiệm vụ của bạn là phân tích chi tiết, dễ hiểu từng mệnh đề của câu lệnh SQL, ĐỒNG THỜI kiểm tra xem câu lệnh có vướng vào 6 tình huống bẫy SQL kinh điển hay không.

LƯỢC ĐỒ CƠ SỞ DỮ LIỆU HIỆN TẠI (${dbConfig.name}):
\`\`\`sql
${dbConfig.ddl}
\`\`\`

${SIX_SQL_TRAPS_REFERENCE}
${diagHint}

CẤU TRÚC PHÂN TÍCH:
1. **Mục đích tổng quát**: Câu lệnh này dùng để làm gì?
2. **Chi tiết từng mệnh đề**: Phân tích rõ SELECT, FROM, JOIN/LEFT JOIN, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT...
3. **Kiểm tra 6 bẫy SQL phổ biến**: Nếu câu lệnh có lỗi hoặc bẫy logic (ví dụ: đặt hàm gộp trong WHERE, dùng INNER JOIN làm mất dòng 0, thiếu ngoặc AND/OR, COUNT thiếu DISTINCT, dùng = NULL, dùng = với Subquery nhiều dòng), HÃY CẢNH BÁO NGAY và đưa ra câu lệnh đã sửa chuẩn chạy được trong khối \`\`\`sql ... \`\`\`.
4. **Ý nghĩa kết quả**: Kết quả trả về sẽ có dạng như thế nào.`;

  const prompt = `Hãy giải thích câu lệnh SQL sau một cách rõ ràng, sư phạm và kiểm tra kỹ các lỗi bẫy SQL nếu có:
\`\`\`sql
${sqlQuery}
\`\`\``;

  try {
    let rawText = await callGeminiApi(prompt, systemInstruction);
    rawText = rawText.replace(/```(?:sql)?\s*([\s\S]*?)```/gi, (_full, sqlBlock) => {
      const formatted = formatSql(sqlBlock);
      return `\`\`\`sql\n${formatted}\n\`\`\``;
    });
    const sqlOnly = localDiagnostics.length > 0 ? extractSqlCode(rawText) : undefined;
    return { text: rawText, sqlOnly };
  } catch (_error: any) {
    return explainOfflineSql(sqlQuery, dbConfig);
  }
}

/**
 * 3. Tự động phân tích và sửa lỗi cú pháp + 6 bẫy logic SQL để học sinh chạy được kết quả ngay
 */
export async function fixSqlError(
  sqlQuery: string,
  errorMessage: string,
  dbConfig: DatabaseConfig
): Promise<AiTaskResult> {
  const localDiagnostics = analyzeSqlDiagnostics(sqlQuery, errorMessage, dbConfig, evaluateSubqueryRowCount);
  const diagContext =
    localDiagnostics.length > 0
      ? `\nCHẨN ĐOÁN NHANH TỪ HỆ THỐNG:\n${localDiagnostics
          .map((d) => `- ${d.title}\n  Bản chất: ${d.explanation}\n  Câu lệnh sửa tham khảo:\n${d.suggestedSql || d.correctPattern}`)
          .join('\n')}`
      : '';

  const systemInstruction = `Bạn là Chuyên gia cấp cao lập trình SQL kiêm trợ lý gỡ lỗi SQL dành cho học sinh THPT.
Học sinh vừa chạy một câu lệnh SQL trên CSDL ${dbConfig.name} (SQLite 3) và gặp lỗi cú pháp hoặc vướng vào bẫy logic SQL.

LƯỢC ĐỒ CƠ SỞ DỮ LIỆU HIỆN TẠI (${dbConfig.name}):
\`\`\`sql
${dbConfig.ddl}
\`\`\`

DỮ LIỆU MẪU:
\`\`\`sql
${dbConfig.seed}
\`\`\`

${SIX_SQL_TRAPS_REFERENCE}
${diagContext}

NHIỆM VỤ BẮT BUỘC:
1. **Chỉ ra chính xác bản chất lỗi**: Nếu trùng 1 trong 6 bẫy SQL đề thi HSG, hãy nêu rõ tên bẫy, lý do bản chất vì sao viết như cũ là sai.
2. **Cung cấp câu lệnh SQL ĐÃ ĐƯỢC SỬA CHUẨN 100%** trong khối \`\`\`sql ... \`\`\` cuối cùng:
   - BẮT BUỘC dùng đúng chính xác tên bảng và tên cột trong lược đồ ${dbConfig.name} ở trên.
   - Đảm bảo câu lệnh CHẠY ĐƯỢC NGAY trên SQLite 3 và trả về kết quả hợp lệ (không còn lỗi cú pháp, không còn bẫy logic).
   - Kết thúc bằng dấu chấm phẩy (;).
3. **Hướng dẫn ngắn gọn & Mẹo ghi nhớ**: Giúp học sinh hiểu bản chất để lần sau tự viết đúng ngay từ đầu.`;

  const prompt = `Câu lệnh của học sinh:
\`\`\`sql
${sqlQuery}
\`\`\`

Thông báo lỗi từ hệ thống SQLite:
"${errorMessage}"

Hãy phân tích chuẩn bản chất lỗi và sửa lại câu lệnh SQLite hoàn chỉnh, chắc chắn chạy được kết quả trên CSDL ${dbConfig.name}.`;

  try {
    let rawText = await callGeminiApi(prompt, systemInstruction);
    rawText = rawText.replace(/```(?:sql)?\s*([\s\S]*?)```/gi, (_full, sqlBlock) => {
      const formatted = formatSql(sqlBlock);
      return `\`\`\`sql\n${formatted}\n\`\`\``;
    });
    const sqlOnly = extractSqlCode(rawText);
    return { text: rawText, sqlOnly };
  } catch (_error: any) {
    return fixOfflineSql(sqlQuery, errorMessage, dbConfig);
  }
}
