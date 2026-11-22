import { DatabaseConfig } from '../types';
import { formatSql } from './formatSql';
import { analyzeSqlDiagnostics } from './sqlDiagnostics';
import { evaluateSubqueryRowCount } from './sqlEngine';
import { getSqlTrapsForDatabase } from '../data/sqlTrapsData';

export interface OfflineAiResult {
  text: string;
  sqlOnly?: string;
}

/**
 * Knowledge Base of Senior SQL Programming Expert for High School Students (Tin học 12 & HSG)
 * Provides comprehensive explanations, syntax structure, 6 HSG SQL traps, and 100% schema-verified runnable examples.
 */
function getOfflineSyntaxAnswer(
  prompt: string,
  dbConfig: DatabaseConfig
): OfflineAiResult | null {
  const p = prompt.toLowerCase().trim();
  const traps = getSqlTrapsForDatabase(dbConfig);

  // 0. Overview of all 6 classic HSG SQL traps
  if (
    p.includes('6 lỗi') ||
    p.includes('6 loi') ||
    p.includes('6 bẫy') ||
    p.includes('6 bay') ||
    p.includes('lỗi hay gặp') ||
    p.includes('loi hay gap') ||
    p.includes('bẫy sql') ||
    p.includes('bay sql')
  ) {
    const sampleTrap = traps[0];
    const formatted = formatSql(sampleTrap.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: 6 Tình Huống Bẫy SQL Phổ Biến Trong Đề Thi HSG

| TT | Tình huống bẫy SQL | Cách viết SAI phổ biến | Cách viết ĐÚNG chuẩn SQL |
| :--- | :--- | :--- | :--- |
| **1** | Lọc theo hàm gộp COUNT, SUM, AVG | Đặt ở WHERE: \`WHERE AVG(Diem) >= 8.0\` | Đặt ở HAVING: \`HAVING AVG(Diem) >= 8.0\` |
| **2** | Thống kê cả đối tượng có số lượng = 0 | Dùng \`INNER JOIN\` làm mất dòng = 0 | Dùng \`LEFT JOIN\` + \`COUNT(cot_bang_phu)\` |
| **3** | Kết hợp AND và OR trong WHERE | Thiếu ngoặc: \`A OR B AND C\` | Có ngoặc: \`(A OR B) AND C\` |
| **4** | Đếm mã phân biệt trong bảng chi tiết | Dùng \`COUNT(MaSP)\` bị đếm trùng | Dùng \`COUNT(DISTINCT MaSP)\` |
| **5** | Kiểm tra giá trị rỗng (NULL) | Viết \`WHERE NgayTra = NULL\` (luôn rỗng) | Viết \`WHERE NgayTra IS NULL / IS NOT NULL\` |
| **6** | Subquery trả về nhiều dòng | Dùng dấu \`=\` với Subquery nhiều dòng | Dùng \`IN / NOT IN\` hoặc \`EXISTS\` |

---

> 💡 **Mẹo thực hành trực tiếp:** Bạn có thể mở tab **"6 Bẫy SQL"** ở khung bên trái để chạy thử trực tiếp cả **Code SAI** và **Code ĐÚNG** ngay trên CSDL **${dbConfig.name}**!

#### 💡 Ví dụ chuẩn cho Bẫy #1 trên CSDL ${dbConfig.name}:
\`\`\`sql
${formatted}
\`\`\``;
    return { text, sqlOnly: formatted };
  }

  // Trap #2: LEFT JOIN & counting 0-quantity objects
  if (
    p.includes('số lượng = 0') ||
    p.includes('so luong = 0') ||
    p.includes('dòng bằng 0') ||
    p.includes('dong bang 0') ||
    p.includes('left join') ||
    (p.includes('bẫy 2') || p.includes('bay 2') || p.includes('bẫy #2'))
  ) {
    const t2 = traps[1];
    const formatted = formatSql(t2.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #2 — Thống kê cả đối tượng có số lượng = 0 (LEFT JOIN + COUNT)

#### 1. 🎯 Bản chất lỗi hay gặp
- ❌ **Cách viết SAI phổ biến:** Dùng \`INNER JOIN\` (hoặc \`JOIN\`) sẽ **loại bỏ hoàn toàn** các đối tượng chưa phát sinh dữ liệu ở bảng phụ (số lượng = 0).
- ❌ **Lỗi phụ cực kỳ nguy hiểm:** Dùng \`LEFT JOIN\` nhưng lại đếm bằng \`COUNT(*)\`! Vì \`LEFT JOIN\` giữ lại 1 dòng chứa giá trị \`NULL\` ở bảng phụ, nên \`COUNT(*)\` đếm luôn dòng \`NULL\` đó thành **1** thay vì **0**!
- ✅ **Cách viết ĐÚNG chuẩn SQL:** Dùng **\`LEFT JOIN\`** kết hợp **\`COUNT(cot_bang_phu)\`** (hàm \`COUNT(ten_cot)\` sẽ bỏ qua \`NULL\` và trả về đúng bằng **0**).

---

#### 2. 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t2.taskPrompt}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Kết quả đạt được
- ${t2.correctOutcome}
- Nhấn **"Chạy ngay"** ở trên để thấy ngay các dòng có số lượng = 0 được giữ lại chính xác!`;
    return { text, sqlOnly: formatted };
  }

  // Trap #3: Combining AND and OR in WHERE (Operator Precedence)
  if (
    (p.includes('and') && p.includes('or')) ||
    p.includes('thiếu ngoặc') ||
    p.includes('thieu ngoac') ||
    p.includes('ưu tiên') ||
    p.includes('uu tien') ||
    p.includes('bẫy 3') ||
    p.includes('bay 3') ||
    p.includes('bẫy #3')
  ) {
    const t3 = traps[2];
    const formatted = formatSql(t3.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #3 — Kết hợp AND và OR trong WHERE (Thiếu dấu ngoặc)

#### 1. 🎯 Bản chất lỗi hay gặp
Trong SQL, toán tử **\`AND\` có độ ưu tiên CAO HƠN toán tử \`OR\`** (tương tự nhân chia trước, cộng trừ sau trong Toán học).
- ❌ **Cách viết SAI:** \`WHERE Lop = '12A1' OR Lop = '12A2' AND Diem >= 8\`
  - SQL sẽ tự hiểu là: \`Lop = '12A1' OR (Lop = '12A2' AND Diem >= 8)\`
  - Hậu quả: Lấy **tất cả** học sinh lớp 12A1 dù điểm dưới 8!
- ✅ **Cách viết ĐÚNG:** \`WHERE (Lop = '12A1' OR Lop = '12A2') AND Diem >= 8\`
  - Có thể viết gọn hơn nữa bằng \`IN\`: \`WHERE Lop IN ('12A1', '12A2') AND Diem >= 8\`.

---

#### 2. 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t3.taskPrompt}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Kết quả đạt được
- ${t3.correctOutcome}`;
    return { text, sqlOnly: formatted };
  }

  // Trap #4: COUNT(DISTINCT ...) in detail tables
  if (
    p.includes('distinct') ||
    p.includes('đếm mã phân biệt') ||
    p.includes('dem ma phan biet') ||
    p.includes('đếm trùng') ||
    p.includes('dem trung') ||
    p.includes('bẫy 4') ||
    p.includes('bay 4') ||
    p.includes('bẫy #4')
  ) {
    const t4 = traps[3];
    const formatted = formatSql(t4.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #4 — Đếm mã phân biệt trong bảng chi tiết với COUNT(DISTINCT ...)

#### 1. 🎯 Bản chất lỗi hay gặp
Trong bảng chi tiết (hóa đơn, mượn trả, bảng điểm, lịch trình...), cùng một mã đối tượng (VD: \`MaSP\`, \`MAKH\`, \`MaSach\`) thường xuất hiện **lặp lại ở nhiều dòng**.
- ❌ **Cách viết SAI:** \`COUNT(MaSP)\` → Đếm **tổng số dòng** có mã (bị đếm trùng nhiều lần).
- ✅ **Cách viết ĐÚNG:** \`COUNT(DISTINCT MaSP)\` → Loại bỏ các mã trùng lặp trước khi đếm, trả về đúng **số lượng mã khác nhau**.

---

#### 2. 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t4.taskPrompt}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Kết quả đạt được
- ${t4.correctOutcome}`;
    return { text, sqlOnly: formatted };
  }

  // Trap #6: Multi-row Subquery (= vs IN / NOT IN / EXISTS)
  if (
    p.includes('subquery') ||
    p.includes('truy vấn con') ||
    p.includes('truy van con') ||
    p.includes('nhiều dòng') ||
    p.includes('nhieu dong') ||
    p.includes('exists') ||
    p.includes('not in') ||
    p.includes('bẫy 6') ||
    p.includes('bay 6') ||
    p.includes('bẫy #6')
  ) {
    const t6 = traps[5];
    const formatted = formatSql(t6.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #6 — Subquery trả về nhiều dòng (Dùng IN / NOT IN / EXISTS)

#### 1. 🎯 Bản chất lỗi hay gặp
Phép so sánh bằng (\`=\`) chỉ dùng khi Subquery chắc chắn trả về **đúng 1 giá trị duy nhất** (như \`MAX()\`, \`MIN()\`, \`AVG()\` không có \`GROUP BY\`).
- ❌ **Cách viết SAI:** \`WHERE MaKH = (SELECT MaKH FROM ...)\` khi Subquery trả về nhiều dòng!
  - Trên MySQL / SQL Server: Báo lỗi thực thi *"Subquery returns more than 1 row"*.
  - Trên SQLite: **Cực kỳ nguy hiểm** vì không báo lỗi mà âm thầm chỉ lấy dòng ĐẦU TIÊN, bỏ sót toàn bộ các dòng còn lại!
- ✅ **Cách viết ĐÚNG:** Thay \`=\` bằng **\`IN\`** (hoặc \`!=\` bằng **\`NOT IN\`**, hoặc dùng **\`EXISTS\`**).

---

#### 2. 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t6.taskPrompt}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Kết quả đạt được
- ${t6.correctOutcome}`;
    return { text, sqlOnly: formatted };
  }

  // 1. GROUP BY and/or HAVING (Trap #1)
  if (
    p.includes('group by') ||
    p.includes('having') ||
    p.includes('bẫy 1') ||
    p.includes('bay 1') ||
    p.includes('bẫy #1') ||
    (p.includes('nhóm') && p.includes('cú pháp')) ||
    (p.includes('gom') && p.includes('nhóm'))
  ) {
    const t1 = traps[0];
    const formattedSql = formatSql(t1.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #1 & Cú pháp chuẩn GROUP BY – HAVING

#### 1. 🎯 Bản chất & Mục đích
- **GROUP BY**: Gom các dòng có giá trị giống nhau ở một hoặc nhiều cột thành từng nhóm để tính toán bằng các hàm gộp (\`COUNT\`, \`SUM\`, \`AVG\`, \`MIN\`, \`MAX\`).
- **HAVING**: Lọc các **nhóm** sau khi đã gom nhóm.

> 💡 **Phân biệt then chốt (Bẫy #1 đề thi HSG):** \`WHERE\` lọc từng dòng **TRƯỚC** khi gom nhóm nên **CẤM chứa hàm gộp**. Muốn lọc theo \`COUNT\`, \`SUM\`, \`AVG\` bắt buộc đặt ở **\`HAVING\`**!

---

#### 2. 📋 Cấu trúc cú pháp chuẩn
\`\`\`sql
SELECT Cot_Gom_Nhom, HAM_GOP(Cot_Tinh_Toan)
FROM Ten_Bang
[WHERE Dieu_Kien_Loc_Dong]
GROUP BY Cot_Gom_Nhom
[HAVING Dieu_Kien_Loc_Nhom]
[ORDER BY Cot_Sap_Xep];
\`\`\`

---

#### 3. 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t1.taskPrompt}
\`\`\`sql
${formattedSql}
\`\`\`

#### 4. ⚠️ Lỗi kinh điển cần tránh:
- ❌ **VIẾT SAI:** \`WHERE AVG(Diem) >= 8.0\` → SQLite báo lỗi \`misuse of aggregate\`.
- ✅ **VIẾT ĐÚNG:** \`GROUP BY ... HAVING AVG(Diem) >= 8.0\`.
- **Quy tắc vàng:** Mọi cột trong \`SELECT\` không nằm trong hàm gộp phải xuất hiện trong \`GROUP BY\`.`;

    return { text, sqlOnly: formattedSql };
  }

  // 2. WHERE vs HAVING comparison
  if (
    (p.includes('phân biệt') || p.includes('phan biet') || p.includes('khác nhau') || p.includes('khac nhau')) &&
    (p.includes('where') || p.includes('having'))
  ) {
    const t1 = traps[0];
    const formatted = formatSql(t1.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Phân biệt Mệnh đề WHERE và HAVING

#### 1. 🎯 Điểm khác biệt cốt lõi
| Tiêu chí so sánh | Mệnh đề \`WHERE\` | Mệnh đề \`HAVING\` |
| :--- | :--- | :--- |
| **Đối tượng áp dụng** | Lọc từng **hàng dữ liệu riêng lẻ** | Lọc trên từng **nhóm dữ liệu** sau khi gom nhóm |
| **Thời điểm thực thi** | Chạy **TRƯỚC** \`GROUP BY\` | Chạy **SAU** \`GROUP BY\` |
| **Sử dụng hàm gộp** | **KHÔNG ĐƯỢC PHÉP** (\`COUNT\`, \`SUM\`, \`AVG\`...) | **ĐƯỢC PHÉP** và chuyên dùng với hàm gộp |
| **Bắt buộc có GROUP BY?**| Không bắt buộc | Đi kèm với \`GROUP BY\` |

---

#### 2. 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t1.taskPrompt}
\`\`\`sql
${formatted}
\`\`\`

#### 3. ⚠️ Mẹo ghi nhớ khi thi Tin học 12 & HSG
- Đề bài hỏi lọc từng bản ghi riêng lẻ ➡️ Dùng \`WHERE\`.
- Đề bài hỏi lọc theo *tổng, trung bình, số lượng* của từng nhóm ➡️ Bắt buộc dùng \`HAVING\`.`;

    return { text, sqlOnly: formatted };
  }

  // 3. JOIN (INNER JOIN, LEFT JOIN)
  if (
    p.includes('join') ||
    p.includes('kết nối bảng') ||
    p.includes('ket noi bang') ||
    p.includes('liên kết bảng') ||
    p.includes('lien ket bang')
  ) {
    const t2 = traps[1];
    const formatted = formatSql(t2.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn Cú pháp Lệnh JOIN & LEFT JOIN

#### 1. 🎯 Bản chất & Mục đích
Lệnh **JOIN** dùng để ghép các dòng từ 2 hay nhiều bảng lại với nhau dựa trên cặp **Khóa chính – Khóa ngoại**.
- **INNER JOIN (hoặc JOIN)**: Chỉ giữ các dòng khớp nhau ở **cả hai bảng**.
- **LEFT JOIN**: Giữ **toàn bộ dòng bảng bên trái**, dòng nào không khớp ở bảng phải sẽ điền \`NULL\` (cực kỳ quan trọng khi thống kê cả đối tượng có số lượng = 0 — Bẫy #2!).

---

#### 2. 💡 Ví dụ chuẩn LEFT JOIN + COUNT(cot_bang_phu) chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t2.taskPrompt}
\`\`\`sql
${formatted}
\`\`\`

#### 3. ⚠️ Lưu ý tránh lỗi:
- **Lỗi cột mơ hồ (Ambiguous column name):** Khi 2 bảng có cùng tên cột khóa, luôn ghi rõ bí danh phía trước (VD: \`a.MaKH\`).
- **Lỗi đếm 0 thành 1:** Khi dùng \`LEFT JOIN\`, luôn dùng \`COUNT(cot_bang_phu)\`, không dùng \`COUNT(*)\`!`;

    return { text, sqlOnly: formatted };
  }

  // 4. LIKE operator and wildcards (% and _)
  if (
    p.includes('like') ||
    p.includes('tìm kiếm chuỗi') ||
    p.includes('tim kiem chuoi') ||
    p.includes('ký tự đại diện') ||
    p.includes('ky tu dai dien') ||
    p.includes('dấu %') ||
    p.includes('dấu _')
  ) {
    let exampleSql = '';
    let likeExplain = '';

    if (dbConfig.id === 'HOC_SINH') {
      exampleSql = `SELECT MaSo, HoDem, Ten, To_hoc\nFROM HOC_SINH\nWHERE HoDem LIKE 'Nguyễn%';`;
      likeExplain = `Tìm tất cả học sinh có họ đệm bắt đầu bằng chữ "Nguyễn".`;
    } else if (dbConfig.id === 'QL_TV') {
      exampleSql = `SELECT MaSach, TenSach, TheLoai, NamXB\nFROM SACH\nWHERE TenSach LIKE '%Mắt%';`;
      likeExplain = `Tìm những cuốn sách có chứa cụm từ "Mắt" trong tên sách.`;
    } else if (dbConfig.id === 'CSDL_QLDIEN') {
      exampleSql = `SELECT MAKH, TENKHACH, DIACHI\nFROM KHACHHANG\nWHERE DIACHI LIKE '%PHÚ CƯỜNG%';`;
      likeExplain = `Tìm tất cả khách hàng có địa chỉ ở khu vực "PHÚ CƯỜNG".`;
    } else if (dbConfig.id === 'CSDL_QLLUONG') {
      exampleSql = `SELECT MANV, HOTEN, DIACHI, MADV, HSLUONG, NGAYCONG\nFROM BANGLUONG\nWHERE MANV LIKE 'KT%';`;
      likeExplain = `Tìm tất cả nhân viên bộ phận Kế toán có mã MANV bắt đầu bằng "KT".`;
    } else if (dbConfig.id === 'CSDL_VANTAI') {
      exampleSql = `SELECT MATUYEN, TENTUYEN, SOKM, GIAVE\nFROM TUYENDUONG\nWHERE TENTUYEN LIKE '%TPHCM%';`;
      likeExplain = `Tìm tuyến đường có tên chứa "TPHCM".`;
    } else if (dbConfig.id === 'CSDL_QLKHO') {
      exampleSql = `SELECT MAHH, TENHH, DONGIA\nFROM DMHH\nWHERE TENHH LIKE 'Quạt điện%';`;
      likeExplain = `Tìm tất cả mặt hàng có tên bắt đầu bằng "Quạt điện".`;
    } else if (dbConfig.id === 'CSDL_KDSACH') {
      exampleSql = `SELECT MASACH, TENSACH, DONGIA\nFROM DMSACH\nWHERE TENSACH LIKE 'VẬT LÝ%';`;
      likeExplain = `Tìm tất cả các cuốn sách có tên bắt đầu bằng "VẬT LÝ".`;
    } else if (dbConfig.id === 'CSDL_QLTAU') {
      exampleSql = `SELECT MaThuyenVien, TenThuyenVien, ChucDanh, MucLuong\nFROM THUYENVIEN\nWHERE ChucDanh LIKE 'Thuyền%';`;
      likeExplain = `Tìm tất cả thuyền viên có chức danh bắt đầu bằng "Thuyền".`;
    } else if (dbConfig.id === 'CSDL_CUUHOA') {
      exampleSql = `SELECT MaXe, BienSo, DungTichNuoc\nFROM XE_CHUA_CHAY\nWHERE BienSo LIKE '51A%';`;
      likeExplain = `Tìm tất cả các xe chữa cháy mang biển số bắt đầu bằng "51A".`;
    } else {
      exampleSql = dbConfig.sampleQueries[0]?.sql || `SELECT * FROM ${dbConfig.name};`;
      likeExplain = `Ví dụ truy vấn mẫu sẵn sàng chạy trên CSDL ${dbConfig.name}.`;
    }

    const formatted = formatSql(exampleSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn Toán tử LIKE & Ký tự đại diện

#### 1. 🎯 Bản chất & Ký tự đại diện
- **Dấu phần trăm (\`%\`)**: Đại diện cho **0, 1 hoặc nhiều ký tự bất kỳ**.
- **Dấu gạch dưới (\`_\`)**: Đại diện cho **đúng duy nhất 1 ký tự bất kỳ**.

| Cú pháp mẫu | Ý nghĩa tìm kiếm | Ví dụ |
| :--- | :--- | :--- |
| \`LIKE 'Nguyễn%'\` | Bắt đầu bằng "Nguyễn" | Nguyễn Văn A |
| \`LIKE '%Hà Nội'\` | Kết thúc bằng "Hà Nội" | Cầu Giấy Hà Nội |
| \`LIKE '%Toán%'\` | Chứa từ "Toán" ở bất kỳ vị trí nào | Sách Toán 12 |
| \`LIKE '___'\` | Độ dài đúng 3 ký tự | 12A, Nam |

---

#### 2. 💡 Ví dụ chạy ngay trên CSDL ${dbConfig.name}
\`\`\`sql
${formatted}
\`\`\`
- ${likeExplain}`;

    return { text, sqlOnly: formatted };
  }

  // 5. UPDATE syntax
  if (
    p.includes('update') ||
    p.includes('cập nhật') ||
    p.includes('cap nhat') ||
    p.includes('sửa dữ liệu') ||
    p.includes('sua du lieu')
  ) {
    let exampleSql = '';
    if (dbConfig.id === 'HOC_SINH') {
      exampleSql = `UPDATE HOC_SINH\nSET Toan = 9.5\nWHERE MaSo = 1;`;
    } else if (dbConfig.id === 'QL_TV') {
      exampleSql = `UPDATE MUON_TRA\nSET TrangThai = 'Đã trả', NgayTra = '2024-05-20'\nWHERE MaPhieu = 'PM01';`;
    } else if (dbConfig.id === 'CSDL_QLDIEN') {
      exampleSql = `UPDATE CHITIET\nSET THANHTIEN = SOKW * (\n  SELECT DONGIA\n  FROM SUDUNG\n  WHERE SUDUNG.MASD = CHITIET.MASD\n);`;
    } else if (dbConfig.id === 'CSDL_QLLUONG') {
      exampleSql = `UPDATE BANGLUONG\nSET HSLUONG = ROUND(HSLUONG + 0.2, 2)\nWHERE NGAYCONG >= 27;`;
    } else if (dbConfig.id === 'CSDL_VANTAI') {
      exampleSql = `UPDATE TUYENDUONG\nSET GIAVE = GIAVE + 1000\nWHERE MATUYEN = 'BD01';`;
    } else if (dbConfig.id === 'CSDL_QLKHO') {
      exampleSql = `UPDATE DMHH\nSET DONGIA = DONGIA * 1.1\nWHERE MAHH = 'A001';`;
    } else if (dbConfig.id === 'CSDL_KDSACH') {
      exampleSql = `UPDATE DMSACH\nSET DONGIA = DONGIA + 2000\nWHERE MASACH = 'ACC001';`;
    } else if (dbConfig.id === 'CSDL_QLTAU') {
      exampleSql = `UPDATE THUYENVIEN\nSET MucLuong = MucLuong + 2000000\nWHERE ChucDanh = 'Thuyền trưởng';`;
    } else if (dbConfig.id === 'CSDL_CUUHOA') {
      exampleSql = `UPDATE TRU_NUOC\nSET ApLucChuan = 5.2\nWHERE MaTru = 'TN01';`;
    } else {
      exampleSql = dbConfig.sampleQueries[0]?.sql || `SELECT 1;`;
    }

    const formatted = formatSql(exampleSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn Cú pháp Lệnh UPDATE (Cập nhật dữ liệu)

#### 1. 📋 Cấu trúc cú pháp chuẩn
\`\`\`sql
UPDATE Ten_Bang
SET Cot_1 = Gia_Tri_Moi_1, Cot_2 = Gia_Tri_Moi_2
WHERE Dieu_Kien_Loc;
\`\`\`

#### 2. 💡 Ví dụ chạy ngay trên CSDL ${dbConfig.name}
\`\`\`sql
${formatted}
\`\`\`

#### 3. ⚠️ CẢNH BÁO:
- Nếu quên mệnh đề \`WHERE\`, SQL sẽ cập nhật **TOÀN BỘ các dòng** trong bảng!`;

    return { text, sqlOnly: formatted };
  }

  // 6. DELETE syntax
  if (
    p.includes('delete') ||
    p.includes('xóa bản ghi') ||
    p.includes('xoa ban ghi') ||
    p.includes('xóa dữ liệu') ||
    p.includes('xoa du lieu') ||
    p.includes('lệnh delete')
  ) {
    let exampleSql = '';
    if (dbConfig.id === 'HOC_SINH') {
      exampleSql = `DELETE FROM HOC_SINH\nWHERE MaSo = 10;`;
    } else if (dbConfig.id === 'QL_TV') {
      exampleSql = `DELETE FROM MUON_TRA\nWHERE MaPhieu = 'PM05';`;
    } else {
      exampleSql = `DELETE FROM TenBang\nWHERE DieuKien;`;
    }

    const formatted = formatSql(exampleSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn Cú pháp Lệnh DELETE (Xóa dữ liệu)

#### 1. 📋 Cấu trúc cú pháp chuẩn
\`\`\`sql
DELETE FROM Ten_Bang
WHERE Dieu_Kien_Xoa;
\`\`\`

#### 2. 💡 Ví dụ minh họa (${dbConfig.name})
\`\`\`sql
${formatted}
\`\`\`

#### 3. ⚠️ CẢNH BÁO:
- Luôn kèm \`WHERE\` nếu không muốn xóa sạch toàn bộ bảng!`;

    return { text, sqlOnly: formatted };
  }

  // 7. Aggregate functions (COUNT, SUM, AVG, MIN, MAX)
  if (
    p.includes('hàm gộp') ||
    p.includes('ham gop') ||
    p.includes('hàm tổng hợp') ||
    p.includes('count') ||
    p.includes('sum') ||
    p.includes('avg') ||
    p.includes('min') ||
    p.includes('max')
  ) {
    const t1 = traps[0];
    const exampleSql =
      dbConfig.id === 'HOC_SINH'
        ? `SELECT\n  COUNT(*) AS TongSoHocSinh,\n  ROUND(AVG(Toan), 2) AS DiemTB_Toan,\n  MAX(Toan) AS ToanCaoNhat,\n  MIN(Van) AS VanThapNhat\nFROM HOC_SINH;`
        : t1.correctSql;

    const formatted = formatSql(exampleSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: 5 Hàm Gộp Tổng Hợp Chuẩn (Aggregate Functions)

#### 1. 🎯 5 hàm gộp cốt lõi
1. **\`COUNT(*)\` / \`COUNT(Cot)\` / \`COUNT(DISTINCT Cot)\`**: Đếm dòng / đếm giá trị khác NULL / đếm giá trị phân biệt (tránh Bẫy #4!).
2. **\`SUM(Cot)\`**: Tính tổng cột số.
3. **\`AVG(Cot)\`**: Tính trung bình cộng.
4. **\`MAX(Cot)\`**: Giá trị lớn nhất.
5. **\`MIN(Cot)\`**: Giá trị nhỏ nhất.

---

#### 2. 💡 Ví dụ chạy ngay trên CSDL ${dbConfig.name}
\`\`\`sql
${formatted}
\`\`\`

#### 3. ⚠️ Lưu ý tránh bẫy đề thi HSG:
- Lọc điều kiện theo hàm gộp bắt buộc dùng **\`HAVING\`**, tuyệt đối không đặt trong \`WHERE\` (Bẫy #1).
- Khi đếm mã không trùng trong bảng chi tiết, dùng **\`COUNT(DISTINCT Cot)\`** (Bẫy #4).`;

    return { text, sqlOnly: formatted };
  }

  // 8. NULL and IS NULL (Trap #5)
  if (
    p.includes('null') ||
    p.includes('is null') ||
    p.includes('is not null') ||
    p.includes('giá trị rỗng') ||
    p.includes('gia tri rong') ||
    p.includes('bẫy 5') ||
    p.includes('bay 5') ||
    p.includes('bẫy #5')
  ) {
    const t5 = traps[4];
    const formatted = formatSql(t5.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #5 — Kiểm tra Giá trị Rỗng (NULL) & Toán tử IS NULL

#### 1. 🎯 Bản chất của NULL trong SQL
- **NULL không phải là số 0, cũng không phải là chuỗi rỗng ('')**.
- NULL đại diện cho trạng thái **chưa có dữ liệu / chưa xác định**.

---

#### 2. ⚠️ Bẫy kinh điển #5 trong đề thi HSG:
- ❌ **VIẾT SAI:** \`WHERE NgayTra = NULL;\` hoặc \`WHERE NgayTra != NULL;\` → SQLite không báo lỗi nhưng **luôn trả về 0 dòng**!
- ✅ **VIẾT ĐÚNG:** \`WHERE NgayTra IS NULL;\` hoặc \`WHERE NgayTra IS NOT NULL;\`.

---

#### 3. 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t5.taskPrompt}
\`\`\`sql
${formatted}
\`\`\`
- ${t5.correctOutcome}`;

    return { text, sqlOnly: formatted };
  }

  // 9. PRIMARY KEY & FOREIGN KEY
  if (
    p.includes('khóa chính') ||
    p.includes('khoa chinh') ||
    p.includes('khóa ngoại') ||
    p.includes('khoa ngoai') ||
    p.includes('primary key') ||
    p.includes('foreign key')
  ) {
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Phân biệt Khóa chính (Primary Key) & Khóa ngoại (Foreign Key)

#### 1. 🎯 Khóa chính (PRIMARY KEY - PK)
- Định danh **duy nhất** mỗi bản ghi trong bảng (**Duy nhất** & **Không rỗng NOT NULL**).

#### 2. 🎯 Khóa ngoại (FOREIGN KEY - FK)
- Là cột tham chiếu đến Khóa chính của bảng khác để đảm bảo **toàn vẹn tham chiếu** giữa các bảng.`;

    return { text };
  }

  // 10. General SELECT query structure & syntax
  if (
    p.includes('cú pháp select') ||
    p.includes('cấu trúc select') ||
    p.includes('thứ tự mệnh đề') ||
    p.includes('cấu trúc câu lệnh sql') ||
    p.includes('cú pháp câu lệnh sql')
  ) {
    const t1 = traps[0];
    const formatted = formatSql(t1.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Cấu trúc & Thứ tự chuẩn của Câu lệnh SELECT

#### 1. 📋 Thứ tự viết lệnh chuẩn (Syntax Order):
\`\`\`sql
SELECT [DISTINCT] Danh_Sach_Cot
FROM Ten_Bang
[LEFT / INNER JOIN Bang_Khac ON Dieu_Kien_Join]
[WHERE Dieu_Kien_Loc_Dong]
[GROUP BY Cot_Gom_Nhom]
[HAVING Dieu_Kien_Loc_Nhom]
[ORDER BY Cot_Sap_Xep ASC|DESC]
[LIMIT So_Dong];
\`\`\`

#### 2. 🧠 Thứ tự hệ thống SQL thực sự thực thi (Execution Order):
1. \`FROM & JOIN\` → 2. \`WHERE\` → 3. \`GROUP BY\` → 4. \`HAVING\` → 5. \`SELECT\` → 6. \`DISTINCT\` → 7. \`ORDER BY\` → 8. \`LIMIT\`.

#### 3. 💡 Ví dụ chuẩn chạy ngay trên CSDL ${dbConfig.name}:
\`\`\`sql
${formatted}
\`\`\``;

    return { text, sqlOnly: formatted };
  }

  return null;
}

/**
 * Intelligent pedagogical SQL generation for high school curriculum (Tin học 12)
 * when Gemini API is unavailable or offline.
 */
export function generateOfflineSql(
  prompt: string,
  dbConfig: DatabaseConfig
): OfflineAiResult {
  const pLower = prompt.toLowerCase().trim();

  // 1. Check if student is asking about SQL syntax, concepts, or the 6 HSG traps
  const syntaxAnswer = getOfflineSyntaxAnswer(prompt, dbConfig);
  if (syntaxAnswer) {
    return syntaxAnswer;
  }

  // 2. Try matching predefined sample queries for this database
  for (const sample of dbConfig.sampleQueries) {
    const titleLower = sample.title.toLowerCase();
    const words = pLower.split(/\s+/).filter(w => w.length > 2);
    const matchCount = words.filter(w => titleLower.includes(w)).length;
    if (matchCount >= 2 || titleLower.includes(pLower) || pLower.includes(titleLower.slice(0, 15))) {
      const formatted = formatSql(sample.sql);
      const text = `### 🎓 [Chuyên gia cấp cao SQL]: Lời giải câu lệnh SQL

**Yêu cầu:** "${prompt}"

\`\`\`sql
${formatted}
\`\`\`

#### 🔍 Giải thích logic thực thi:
- **Mục đích:** ${sample.explanation}
- **Độ khó:** Mức độ **${sample.difficulty}** theo chuẩn chương trình Tin học 12.
- **Cách áp dụng:** Bạn có thể nhấn nút **"Chèn vào Editor"** hoặc **"Chạy ngay"** để kiểm tra bảng kết quả lập tức!`;
      return { text, sqlOnly: formatted };
    }
  }

  // 3. Extract available tables and columns from DDL
  const tableMatches = Array.from(dbConfig.ddl.matchAll(/CREATE\s+TABLE\s+([A-Za-z0-9_]+)\s*\(([\s\S]*?)\);/gi));
  const tables = tableMatches.map(m => ({
    name: m[1],
    columns: m[2]
      .split('\n')
      .map(line => line.trim().split(/\s+/)[0])
      .filter(col => col && !['PRIMARY', 'FOREIGN', 'CONSTRAINT', ')'].includes(col.toUpperCase())),
  }));

  const mainTable = tables[0]?.name || 'DATA';

  // 4. Heuristic generation based on high school query patterns
  let generatedSql = '';
  let rationale = '';

  if (pLower.includes('đếm') || pLower.includes('bao nhiêu') || pLower.includes('thống kê số')) {
    generatedSql = `SELECT COUNT(*) AS Tong_So\nFROM ${mainTable};`;
    rationale = `Sử dụng hàm gộp COUNT(*) từ bảng ${mainTable} để đếm tổng số lượng bản ghi thỏa mãn.`;
  } else if (pLower.includes('nữ') && dbConfig.id === 'HOC_SINH') {
    generatedSql = `SELECT *\nFROM HOC_SINH\nWHERE GT = 'Nữ';`;
    rationale = `Lọc danh sách học sinh mang giới tính 'Nữ' từ bảng HOC_SINH.`;
  } else if (pLower.includes('nam') && dbConfig.id === 'HOC_SINH') {
    generatedSql = `SELECT *\nFROM HOC_SINH\nWHERE GT = 'Nam';`;
    rationale = `Lọc danh sách học sinh mang giới tính 'Nam' từ bảng HOC_SINH.`;
  } else if ((pLower.includes('chưa trả') || pLower.includes('đang mượn')) && dbConfig.id === 'QL_TV') {
    generatedSql = `SELECT s.TenSach, dg.TenDG, mt.NgayMuon, mt.NgayTra, mt.TrangThai\nFROM MUON_TRA mt\nJOIN SACH s ON mt.MaSach = s.MaSach\nJOIN DOCGIA dg ON mt.MaDG = dg.MaDG\nWHERE mt.NgayTra IS NULL;`;
    rationale = `Kết hợp bảng MUON_TRA, SACH và DOCGIA, lọc điều kiện chuẩn NgayTra IS NULL (tránh Bẫy #5).`;
  } else if (pLower.includes('cao nhất') || pLower.includes('lớn nhất') || pLower.includes('top')) {
    const colName = tables[0]?.columns[1] || tables[0]?.columns[0] || '*';
    generatedSql = `SELECT *\nFROM ${mainTable}\nORDER BY ${colName} DESC\nLIMIT 1;`;
    rationale = `Sắp xếp giảm dần (DESC) và giới hạn 1 kết quả cao nhất bằng LIMIT 1.`;
  } else {
    generatedSql = `SELECT *\nFROM ${mainTable}\nLIMIT 10;`;
    rationale = `Truy vấn hiển thị thông tin tổng quan từ bảng ${mainTable}.`;
  }

  const formatted = formatSql(generatedSql);
  const text = `### 🎓 [Chuyên gia cấp cao SQL]: Đề xuất câu lệnh SQL

\`\`\`sql
${formatted}
\`\`\`

#### 🔍 Giải thích sư phạm:
- ${rationale}
- Dữ liệu được truy vấn trực tiếp từ cơ sở dữ liệu **${dbConfig.name}**.
- Bạn có thể bấm **"Chèn vào Editor"** hoặc **"Chạy ngay"** để thực hành trên bảng dữ liệu thật.`;

  return { text, sqlOnly: formatted };
}

/**
 * Intelligent pedagogical SQL query explainer for high school students
 * Also automatically checks for all 6 classic HSG SQL traps!
 */
export function explainOfflineSql(
  sqlQuery: string,
  dbConfig: DatabaseConfig
): OfflineAiResult {
  const cleanSql = sqlQuery.trim();
  const selectMatch = cleanSql.match(/SELECT\s+([\s\S]*?)\s+FROM/i);
  const fromMatch = cleanSql.match(/FROM\s+([A-Za-z0-9_]+)/i);
  const whereMatch = cleanSql.match(/WHERE\s+([\s\S]*?)(?:GROUP|HAVING|ORDER|LIMIT|;|$)/i);
  const joinMatches = Array.from(cleanSql.matchAll(/(?:LEFT\s+|INNER\s+)?JOIN\s+([A-Za-z0-9_]+)/gi)).map(m => m[0]);
  const groupMatch = cleanSql.match(/GROUP\s+BY\s+([\s\S]*?)(?:HAVING|ORDER|LIMIT|;|$)/i);
  const havingMatch = cleanSql.match(/HAVING\s+([\s\S]*?)(?:ORDER|LIMIT|;|$)/i);
  const orderMatch = cleanSql.match(/ORDER\s+BY\s+([\s\S]*?)(?:LIMIT|;|$)/i);
  const limitMatch = cleanSql.match(/LIMIT\s+([0-9]+)/i);

  const diagnostics = analyzeSqlDiagnostics(cleanSql, undefined, dbConfig, evaluateSubqueryRowCount);

  let explanation = `### 🎓 [Chuyên gia cấp cao SQL]: Phân tích chi tiết câu lệnh (${dbConfig.name})\n\n`;
  explanation += `#### 1. 🎯 Mục đích tổng quát:\n`;
  explanation += `- Truy vấn và xử lý dữ liệu từ bảng **${fromMatch ? fromMatch[1] : 'CSDL'}** trong cơ sở dữ liệu.\n\n`;

  explanation += `#### 2. 📋 Chi tiết từng mệnh đề:\n`;
  if (selectMatch) {
    const cols = selectMatch[1].trim();
    explanation += cols === '*'
      ? `- **Mệnh đề SELECT *:** Lấy toàn bộ các cột có trong bảng.\n`
      : `- **Mệnh đề SELECT ${cols}:** Chỉ định rõ các cột / biểu thức cần hiển thị.\n`;
  }
  if (fromMatch) {
    explanation += `- **Mệnh đề FROM ${fromMatch[1]}:** Xác định bảng nguồn dữ liệu chính.\n`;
  }
  if (joinMatches.length > 0) {
    explanation += `- **Kết nối bảng (${joinMatches.join(', ')}):** Ghép nối dữ liệu giữa các bảng qua cặp khóa.\n`;
  }
  if (whereMatch) {
    explanation += `- **Mệnh đề WHERE ${whereMatch[1].trim()}:** Lọc từng bản ghi trước khi gom nhóm.\n`;
  }
  if (groupMatch) {
    explanation += `- **Mệnh đề GROUP BY ${groupMatch[1].trim()}:** Gom nhóm các bản ghi có cùng giá trị.\n`;
  }
  if (havingMatch) {
    explanation += `- **Mệnh đề HAVING ${havingMatch[1].trim()}:** Lọc các nhóm theo điều kiện hàm gộp.\n`;
  }
  if (orderMatch) {
    const isDesc = /DESC/i.test(orderMatch[1]);
    explanation += `- **Mệnh đề ORDER BY ${orderMatch[1].trim()}:** Sắp xếp kết quả theo chiều ${isDesc ? 'giảm dần' : 'tăng dần'}.\n`;
  }
  if (limitMatch) {
    explanation += `- **Mệnh đề LIMIT ${limitMatch[1]}:** Giới hạn lấy tối đa ${limitMatch[1]} dòng đầu tiên.\n`;
  }

  let suggestedSql: string | undefined;
  if (diagnostics.length > 0) {
    explanation += `\n#### 3. ⚠️ Cảnh báo Bẫy SQL phát hiện trong câu lệnh:\n`;
    for (const d of diagnostics) {
      explanation += `- **${d.title}:** ${d.explanation}\n`;
      if (d.suggestedSql && !suggestedSql) {
        suggestedSql = d.suggestedSql;
      }
    }
    if (suggestedSql) {
      explanation += `\n**Câu lệnh khuyến nghị chuẩn SQL:**\n\`\`\`sql\n${suggestedSql}\n\`\`\`\n`;
    }
  } else {
    explanation += `\n#### 3. ✅ Kiểm tra 6 Bẫy SQL phổ biến:\n- Câu lệnh hiện tại không có dấu hiệu vi phạm 6 bẫy SQL kinh điển.\n`;
  }

  return { text: explanation, sqlOnly: suggestedSql };
}

/**
 * Intelligent pedagogical SQL error fixer powered by our deterministic 6-Trap Diagnostic Engine
 */
export function fixOfflineSql(
  sqlQuery: string,
  errorMessage: string,
  dbConfig: DatabaseConfig
): OfflineAiResult {
  const diagnostics = analyzeSqlDiagnostics(sqlQuery, errorMessage, dbConfig, evaluateSubqueryRowCount);

  if (diagnostics.length > 0) {
    const primary = diagnostics[0];
    const fixedSql = primary.suggestedSql || formatSql(sqlQuery.trim().endsWith(';') ? sqlQuery.trim() : `${sqlQuery.trim()};`);

    let text = `### 🛠️ [Chuyên gia cấp cao SQL]: Chẩn đoán & Sửa lỗi chuẩn SQL\n\n`;
    text += `#### 1. 🎯 ${primary.title}\n`;
    text += `- **Cách viết dễ sai:** ${primary.wrongPattern}\n`;
    text += `- **Bản chất lỗi:** ${primary.explanation}\n`;
    text += `- **Cách viết chuẩn SQL:** ${primary.correctPattern}\n\n`;

    if (diagnostics.length > 1) {
      text += `#### ⚠️ Lưu ý thêm các bẫy khác được phát hiện:\n`;
      for (const extra of diagnostics.slice(1)) {
        text += `- **${extra.title}:** ${extra.explanation}\n`;
      }
      text += `\n`;
    }

    text += `#### 2. ✅ Câu lệnh SQL đã được sửa chuẩn (Chạy ngay để xem kết quả):\n`;
    text += `\`\`\`sql\n${fixedSql}\n\`\`\`\n\n`;
    text += `> 💡 **Mẹo ghi nhớ:** Nhấn nút **"Chạy ngay"** ở khung trên để kiểm chứng bảng kết quả sau khi sửa!`;

    return { text, sqlOnly: fixedSql };
  }

  // Fallback general syntax guidance
  let fixedSql = sqlQuery.trim();
  if (!fixedSql.endsWith(';')) {
    fixedSql += ';';
  }
  const formatted = formatSql(fixedSql);
  const text = `### 🛠️ [Chuyên gia cấp cao SQL]: Chẩn đoán & Sửa lỗi câu lệnh

**Nguyên nhân gây lỗi:**
- Hệ thống SQLite báo: "${errorMessage}".

**Câu lệnh kiểm tra lại:**
\`\`\`sql
${formatted}
\`\`\`

💡 **Mẹo sư phạm dành cho học sinh:**
- Kiểm tra chính xác tên bảng và tên cột ở tab **Dữ liệu** bên trái.
- Đảm bảo đúng thứ tự chuẩn: \`SELECT → FROM → JOIN → WHERE → GROUP BY → HAVING → ORDER BY → LIMIT\`.
- Kiểm tra lại 6 bẫy SQL phổ biến trong tab **6 Bẫy SQL**.`;

  return { text, sqlOnly: formatted };
}
