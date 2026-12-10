import { DatabaseConfig, DatabaseId } from '../types';
import { formatSql } from './formatSql';
import { analyzeSqlDiagnostics } from './sqlDiagnostics';
import { evaluateSubqueryRowCount } from './sqlEngine';
import { getSqlTrapsForDatabase } from '../data/sqlTrapsData';

export interface OfflineAiResult {
  text: string;
  sqlOnly?: string;
}

interface DbKeywordExamples {
  exists: { task: string; sql: string; explain: string };
  notExists: { task: string; sql: string; explain: string };
  notIn: { task: string; sql: string; explain: string };
  caseWhen: { task: string; sql: string; explain: string };
  between: { task: string; sql: string; explain: string };
  union: { task: string; sql: string; explain: string };
  cteWith: { task: string; sql: string; explain: string };
  orderLimit: { task: string; sql: string; explain: string };
}

const DB_KEYWORD_EXAMPLES: Record<DatabaseId, DbKeywordExamples> = {
  HOC_SINH: {
    exists: {
      task: 'Tìm tất cả học sinh thuộc các tổ CÓ ÍT NHẤT 1 bạn đạt điểm Toán >= 9.0 (dùng EXISTS).',
      sql: `SELECT h1.MaSo, h1.HoDem, h1.Ten, h1.To_hoc, h1.Toan\nFROM HOC_SINH h1\nWHERE EXISTS (\n  SELECT 1\n  FROM HOC_SINH h2\n  WHERE h2.To_hoc = h1.To_hoc\n    AND h2.Toan >= 9.0\n)\nORDER BY h1.To_hoc, h1.Toan DESC;`,
      explain: 'Với từng học sinh `h1`, truy vấn con `EXISTS` kiểm tra xem trong cùng tổ (`h2.To_hoc = h1.To_hoc`) có tồn tại ít nhất 1 học sinh `h2` đạt `Toan >= 9.0` hay không. Nếu tồn tại, trả về TRUE và giữ lại `h1`.',
    },
    notExists: {
      task: 'Tìm học sinh có điểm Toán CAO NHẤT trong từng tổ (không có bạn nào cùng tổ cao điểm hơn — dùng NOT EXISTS).',
      sql: `SELECT h1.MaSo, h1.HoDem, h1.Ten, h1.To_hoc, h1.Toan\nFROM HOC_SINH h1\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM HOC_SINH h2\n  WHERE h2.To_hoc = h1.To_hoc\n    AND h2.Toan > h1.Toan\n)\nORDER BY h1.To_hoc;`,
      explain: 'Học sinh `h1` được giữ lại khi **KHÔNG TỒN TẠI** (`NOT EXISTS`) bạn `h2` nào trong cùng tổ có điểm Toán lớn hơn `h1.Toan`. Đây là kỹ thuật kinh điển dùng `NOT EXISTS` để tìm giá trị lớn nhất theo từng nhóm!',
    },
    notIn: {
      task: 'Tìm các học sinh KHÔNG thuộc các tổ có bạn đạt điểm Toán >= 9.5 (dùng NOT IN).',
      sql: `SELECT MaSo, HoDem, Ten, To_hoc, Toan\nFROM HOC_SINH\nWHERE To_hoc NOT IN (\n  SELECT DISTINCT To_hoc\n  FROM HOC_SINH\n  WHERE Toan >= 9.5\n    AND To_hoc IS NOT NULL\n);`,
      explain: 'Truy vấn con lấy danh sách `To_hoc` có học sinh đạt Toán >= 9.5 (kèm `IS NOT NULL` để tránh bẫy NULL với `NOT IN`), sau đó `NOT IN` lọc ra các học sinh thuộc các tổ còn lại.',
    },
    caseWhen: {
      task: 'Xếp loại học lực môn Toán cho từng học sinh (Giỏi / Khá / Trung bình) bằng CASE WHEN.',
      sql: `SELECT MaSo, HoDem, Ten, Toan,\n  CASE\n    WHEN Toan >= 8.0 THEN 'Giỏi'\n    WHEN Toan >= 6.5 THEN 'Khá'\n    ELSE 'Trung bình'\n  END AS XepLoai_Toan\nFROM HOC_SINH\nORDER BY Toan DESC;`,
      explain: '`CASE WHEN ... THEN ... ELSE ... END` kiểm tra lần lượt từng điều kiện từ trên xuống dưới để phân loại điểm Toán thành cột mới `XepLoai_Toan`.',
    },
    between: {
      task: 'Tìm học sinh có điểm Toán nằm trong đoạn từ 7.5 đến 9.0 (bao gồm cả hai đầu mút) bằng BETWEEN.',
      sql: `SELECT MaSo, HoDem, Ten, To_hoc, Toan\nFROM HOC_SINH\nWHERE Toan BETWEEN 7.5 AND 9.0\nORDER BY Toan DESC;`,
      explain: 'Toán tử `BETWEEN 7.5 AND 9.0` tương đương `Toan >= 7.5 AND Toan <= 9.0` (lấy cả hai giá trị biên 7.5 và 9.0).',
    },
    union: {
      task: 'Gộp danh sách học sinh đạt Toán >= 9.0 và học sinh đạt Văn >= 9.0 (khử trùng lặp bằng UNION).',
      sql: `SELECT MaSo, HoDem, Ten, Toan, Van, 'Giỏi Toán' AS ThanhTich\nFROM HOC_SINH\nWHERE Toan >= 9.0\nUNION\nSELECT MaSo, HoDem, Ten, Toan, Van, 'Giỏi Văn' AS ThanhTich\nFROM HOC_SINH\nWHERE Van >= 9.0;`,
      explain: '`UNION` ghép kết quả của 2 câu `SELECT` có cùng số cột và tự động loại bỏ dòng trùng lặp (nếu muốn giữ cả dòng trùng thì dùng `UNION ALL`).',
    },
    cteWith: {
      task: 'Dùng bảng tạm WITH (CTE) tính điểm trung bình Toán của từng tổ rồi lọc các tổ trên 8.0.',
      sql: `WITH ThongKeTo AS (\n  SELECT To_hoc, COUNT(*) AS SoHS, ROUND(AVG(Toan), 2) AS TB_Toan\n  FROM HOC_SINH\n  GROUP BY To_hoc\n)\nSELECT *\nFROM ThongKeTo\nWHERE TB_Toan >= 8.0\nORDER BY TB_Toan DESC;`,
      explain: 'Mệnh đề `WITH ThongKeTo AS (...)` tạo bảng tạm CTE rõ ràng, dễ đọc như một bước trung gian trước khi truy vấn và lọc kết quả ở câu `SELECT` chính.',
    },
    orderLimit: {
      task: 'Liệt kê Top 3 học sinh có điểm Toán cao nhất (dùng ORDER BY DESC kết hợp LIMIT).',
      sql: `SELECT MaSo, HoDem, Ten, To_hoc, Toan, Van\nFROM HOC_SINH\nORDER BY Toan DESC, Van DESC\nLIMIT 3;`,
      explain: '`ORDER BY Toan DESC, Van DESC` sắp xếp giảm dần theo Toán (nếu bằng Toán thì xét tiếp Văn), sau đó `LIMIT 3` chỉ lấy 3 học sinh đứng đầu.',
    },
  },

  CSDL_QLLUONG: {
    exists: {
      task: 'Tìm các đơn vị ĐÃ CÓ nhân viên đạt NGAYCONG >= 27 (dùng EXISTS).',
      sql: `SELECT dv.MADV, dv.TENDV, dv.DIACHI\nFROM DMDV dv\nWHERE EXISTS (\n  SELECT 1\n  FROM BANGLUONG bl\n  WHERE bl.MADV = dv.MADV\n    AND bl.NGAYCONG >= 27\n);`,
      explain: 'Với từng đơn vị `dv`, `EXISTS` kiểm tra xem trong bảng `BANGLUONG` có tồn tại ít nhất 1 nhân viên thuộc đơn vị đó có `NGAYCONG >= 27` hay không.',
    },
    notExists: {
      task: 'Tìm các đơn vị KHÔNG CÓ nhân viên nào đạt NGAYCONG >= 27 (dùng NOT EXISTS).',
      sql: `SELECT dv.MADV, dv.TENDV, dv.DIACHI\nFROM DMDV dv\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM BANGLUONG bl\n  WHERE bl.MADV = dv.MADV\n    AND bl.NGAYCONG >= 27\n);`,
      explain: '`NOT EXISTS` giữ lại các đơn vị mà không tồn tại dòng nhân viên nào thỏa `NGAYCONG >= 27` trong `BANGLUONG`.',
    },
    notIn: {
      task: 'Tìm các đơn vị KHÔNG có nhân viên nào đạt NGAYCONG >= 27 (dùng NOT IN).',
      sql: `SELECT MADV, TENDV, DIACHI\nFROM DMDV\nWHERE MADV NOT IN (\n  SELECT DISTINCT MADV\n  FROM BANGLUONG\n  WHERE NGAYCONG >= 27\n);`,
      explain: 'Truy vấn con lấy các mã đơn vị có nhân viên làm >= 27 công, sau đó `NOT IN` lọc ra các đơn vị còn lại.',
    },
    caseWhen: {
      task: 'Phân loại mức chuyên cần của nhân viên dựa vào NGAYCONG bằng CASE WHEN.',
      sql: `SELECT MANV, HOTEN, NGAYCONG,\n  CASE\n    WHEN NGAYCONG >= 27 THEN 'Xuất sắc'\n    WHEN NGAYCONG >= 24 THEN 'Tốt'\n    ELSE 'Cần cố gắng'\n  END AS XepLoai\nFROM BANGLUONG\nORDER BY NGAYCONG DESC;`,
      explain: 'Dùng `CASE WHEN` phân loại chuyên cần cho từng nhân viên theo số ngày công thực tế.',
    },
    between: {
      task: 'Tìm nhân viên có hệ số lương trong khoảng từ 3.6 đến 4.5 (dùng BETWEEN).',
      sql: `SELECT MANV, HOTEN, MADV, HSLUONG, NGAYCONG\nFROM BANGLUONG\nWHERE HSLUONG BETWEEN 3.6 AND 4.5\nORDER BY HSLUONG DESC;`,
      explain: '`BETWEEN 3.6 AND 4.5` lọc chính xác nhân viên có `3.6 <= HSLUONG <= 4.5`.',
    },
    union: {
      task: 'Gộp danh sách nhân viên có HSLUONG >= 4.5 và nhân viên có NGAYCONG >= 27 bằng UNION.',
      sql: `SELECT MANV, HOTEN, HSLUONG, NGAYCONG\nFROM BANGLUONG\nWHERE HSLUONG >= 4.5\nUNION\nSELECT MANV, HOTEN, HSLUONG, NGAYCONG\nFROM BANGLUONG\nWHERE NGAYCONG >= 27;`,
      explain: '`UNION` hợp nhất 2 tập nhân viên và tự động loại bỏ các nhân viên trùng nhau.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) tính hệ số lương trung bình toàn công ty rồi lọc nhân viên vượt mức trung bình.',
      sql: `WITH MucTB AS (\n  SELECT AVG(HSLUONG) AS HSL_TB\n  FROM BANGLUONG\n)\nSELECT b.MANV, b.HOTEN, b.HSLUONG, ROUND(m.HSL_TB, 2) AS TB_CongTy\nFROM BANGLUONG b, MucTB m\nWHERE b.HSLUONG > m.HSL_TB\nORDER BY b.HSLUONG DESC;`,
      explain: 'CTE `MucTB` tính sẵn hệ số lương trung bình một lần, sau đó câu `SELECT` chính so sánh từng nhân viên với mức trung bình đó.',
    },
    orderLimit: {
      task: 'Liệt kê Top 3 nhân viên có hệ số lương cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT MANV, HOTEN, MADV, HSLUONG, NGAYCONG\nFROM BANGLUONG\nORDER BY HSLUONG DESC, NGAYCONG DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo hệ số lương và ngày công, lấy 3 dòng đầu tiên.',
    },
  },

  KINH_DOANH: {
    exists: {
      task: 'Tìm các khách hàng ĐÃ TỪNG MUA HÀNG (tồn tại ít nhất 1 hóa đơn trong HOA_DON — dùng EXISTS).',
      sql: `SELECT kh.Ma_khach_hang, kh.Ho_ten, kh.Dia_chi\nFROM KHACH_HANG kh\nWHERE EXISTS (\n  SELECT 1\n  FROM HOA_DON hd\n  WHERE hd.Ma_khach_hang = kh.Ma_khach_hang\n);`,
      explain: 'Với từng khách hàng `kh`, `EXISTS` kiểm tra bảng `HOA_DON`: chỉ cần tìm thấy 1 hóa đơn trùng `Ma_khach_hang`, SQL dừng tìm ngay và đưa khách hàng vào kết quả.',
    },
    notExists: {
      task: 'Tìm các khách hàng CHƯA TỪNG MUA mặt hàng MH01 (dùng NOT EXISTS).',
      sql: `SELECT kh.Ma_khach_hang, kh.Ho_ten, kh.Dia_chi\nFROM KHACH_HANG kh\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM HOA_DON hd\n  WHERE hd.Ma_khach_hang = kh.Ma_khach_hang\n    AND hd.Ma_mat_hang = 'MH01'\n);`,
      explain: '`NOT EXISTS` lọc ra những khách hàng mà trong `HOA_DON` không tồn tại dòng giao dịch nào của mặt hàng `MH01`.',
    },
    notIn: {
      task: 'Tìm các mặt hàng KHÔNG xuất hiện trong đơn hàng của khách KH01 (dùng NOT IN).',
      sql: `SELECT Ma_mat_hang, Ten_mat_hang, Don_gia\nFROM MAT_HANG\nWHERE Ma_mat_hang NOT IN (\n  SELECT DISTINCT Ma_mat_hang\n  FROM HOA_DON\n  WHERE Ma_khach_hang = 'KH01'\n);`,
      explain: 'Lọc ra các mặt hàng không nằm trong danh sách mã mặt hàng mà khách `KH01` đã mua.',
    },
    caseWhen: {
      task: 'Phân loại mặt hàng theo phân khúc giá (Cao cấp / Phổ thông / Tiết kiệm) bằng CASE WHEN.',
      sql: `SELECT Ma_mat_hang, Ten_mat_hang, Don_gia,\n  CASE\n    WHEN Don_gia >= 100000 THEN 'Cao cấp'\n    WHEN Don_gia >= 50000 THEN 'Phổ thông'\n    ELSE 'Tiết kiệm'\n  END AS PhanKhuc\nFROM MAT_HANG\nORDER BY Don_gia DESC;`,
      explain: 'Phân loại từng mặt hàng theo mức `Don_gia` bằng biểu thức `CASE WHEN`.',
    },
    between: {
      task: 'Tìm các mặt hàng có đơn giá từ 50.000 đến 150.000 VNĐ bằng BETWEEN.',
      sql: `SELECT Ma_mat_hang, Ten_mat_hang, Don_gia\nFROM MAT_HANG\nWHERE Don_gia BETWEEN 50000 AND 150000\nORDER BY Don_gia;`,
      explain: '`BETWEEN 50000 AND 150000` chọn các mặt hàng có giá nằm trong đoạn [50.000, 150.000].',
    },
    union: {
      task: 'Gộp khách hàng ở Hà Nội và khách hàng ở Đà Nẵng bằng UNION.',
      sql: `SELECT Ma_khach_hang, Ho_ten, Dia_chi\nFROM KHACH_HANG\nWHERE Dia_chi = 'Hà Nội'\nUNION\nSELECT Ma_khach_hang, Ho_ten, Dia_chi\nFROM KHACH_HANG\nWHERE Dia_chi = 'Đà Nẵng';`,
      explain: '`UNION` ghép 2 tập khách hàng lại thành một danh sách duy nhất không trùng lặp.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) tính tổng tiền từng hóa đơn rồi lọc hóa đơn lớn hơn 200.000 VNĐ.',
      sql: `WITH GiaTriDon AS (\n  SELECT hd.So_don, kh.Ho_ten, mh.Ten_mat_hang, (hd.So_luong * mh.Don_gia) AS ThanhTien\n  FROM HOA_DON hd\n  JOIN KHACH_HANG kh ON hd.Ma_khach_hang = kh.Ma_khach_hang\n  JOIN MAT_HANG mh ON hd.Ma_mat_hang = mh.Ma_mat_hang\n)\nSELECT *\nFROM GiaTriDon\nWHERE ThanhTien >= 200000\nORDER BY ThanhTien DESC;`,
      explain: 'CTE `GiaTriDon` tính sẵn cột `ThanhTien`, giúp mệnh đề `WHERE` và `ORDER BY` phía dưới cực kỳ gọn gàng.',
    },
    orderLimit: {
      task: 'Tìm Top 3 mặt hàng có đơn giá cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT Ma_mat_hang, Ten_mat_hang, Don_gia\nFROM MAT_HANG\nORDER BY Don_gia DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `Don_gia` và lấy 3 mặt hàng đắt nhất.',
    },
  },

  HOC_TAP: {
    exists: {
      task: 'Tìm các học sinh CÓ ÍT NHẤT 1 bài kiểm tra đạt điểm >= 9.0 (dùng EXISTS).',
      sql: `SELECT hs.Ma_hoc_sinh, hs.Ho_dem, hs.Ten\nFROM HOC_SINH hs\nWHERE EXISTS (\n  SELECT 1\n  FROM BANG_DIEM bd\n  WHERE bd.Ma_hoc_sinh = hs.Ma_hoc_sinh\n    AND bd.Diem_so >= 9.0\n);`,
      explain: '`EXISTS` kiểm tra từng học sinh xem có tồn tại dòng điểm nào >= 9.0 trong `BANG_DIEM` hay không.',
    },
    notExists: {
      task: 'Tìm các học sinh CHƯA CÓ bài kiểm tra nào dưới 7.0 điểm (dùng NOT EXISTS).',
      sql: `SELECT hs.Ma_hoc_sinh, hs.Ho_dem, hs.Ten\nFROM HOC_SINH hs\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM BANG_DIEM bd\n  WHERE bd.Ma_hoc_sinh = hs.Ma_hoc_sinh\n    AND bd.Diem_so < 7.0\n);`,
      explain: '`NOT EXISTS` giữ lại các học sinh mà không tồn tại bài kiểm tra nào có `Diem_so < 7.0`.',
    },
    notIn: {
      task: 'Tìm các học sinh KHÔNG có điểm dưới 7.0 (dùng NOT IN).',
      sql: `SELECT Ma_hoc_sinh, Ho_dem, Ten\nFROM HOC_SINH\nWHERE Ma_hoc_sinh NOT IN (\n  SELECT DISTINCT Ma_hoc_sinh\n  FROM BANG_DIEM\n  WHERE Diem_so < 7.0\n);`,
      explain: 'Loại trừ danh sách mã học sinh từng có điểm dưới 7.0 bằng `NOT IN`.',
    },
    caseWhen: {
      task: 'Phân loại điểm kiểm tra (Xuất sắc / Giỏi / Khá / Đạt) bằng CASE WHEN.',
      sql: `SELECT Ma_hoc_sinh, Ma_mon_hoc, Diem_so,\n  CASE\n    WHEN Diem_so >= 9.0 THEN 'Xuất sắc'\n    WHEN Diem_so >= 8.0 THEN 'Giỏi'\n    WHEN Diem_so >= 6.5 THEN 'Khá'\n    ELSE 'Đạt'\n  END AS XepLoai\nFROM BANG_DIEM\nORDER BY Diem_so DESC;`,
      explain: 'Phân loại từng bài kiểm tra theo thang điểm chuẩn.',
    },
    between: {
      task: 'Tìm các bài kiểm tra có điểm từ 8.0 đến 9.5 bằng BETWEEN.',
      sql: `SELECT Ma_hoc_sinh, Ma_mon_hoc, Ngay_kiem_tra, Diem_so\nFROM BANG_DIEM\nWHERE Diem_so BETWEEN 8.0 AND 9.5\nORDER BY Diem_so DESC;`,
      explain: 'Lọc các bài kiểm tra có `8.0 <= Diem_so <= 9.5`.',
    },
    union: {
      task: 'Gộp danh sách điểm môn TOAN và môn TIN có điểm >= 8.5 bằng UNION.',
      sql: `SELECT Ma_hoc_sinh, Ma_mon_hoc, Diem_so\nFROM BANG_DIEM\nWHERE Ma_mon_hoc = 'TOAN' AND Diem_so >= 8.5\nUNION\nSELECT Ma_hoc_sinh, Ma_mon_hoc, Diem_so\nFROM BANG_DIEM\nWHERE Ma_mon_hoc = 'TIN' AND Diem_so >= 8.5;`,
      explain: 'Hợp nhất kết quả điểm giỏi của hai môn Toán và Tin.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) tính điểm trung bình từng học sinh rồi xếp hạng giảm dần.',
      sql: `WITH DiemTB AS (\n  SELECT Ma_hoc_sinh, COUNT(*) AS SoBai, ROUND(AVG(Diem_so), 2) AS TB\n  FROM BANG_DIEM\n  GROUP BY Ma_hoc_sinh\n)\nSELECT hs.Ma_hoc_sinh, hs.Ho_dem, hs.Ten, d.SoBai, d.TB\nFROM HOC_SINH hs\nJOIN DiemTB d ON hs.Ma_hoc_sinh = d.Ma_hoc_sinh\nORDER BY d.TB DESC;`,
      explain: 'Tạo CTE `DiemTB` tổng hợp điểm rồi nối với bảng `HOC_SINH` để hiển thị tên học sinh.',
    },
    orderLimit: {
      task: 'Liệt kê Top 5 bài kiểm tra đạt điểm cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT Ma_hoc_sinh, Ma_mon_hoc, Ngay_kiem_tra, Diem_so\nFROM BANG_DIEM\nORDER BY Diem_so DESC\nLIMIT 5;`,
      explain: 'Sắp xếp giảm dần theo `Diem_so` và lấy 5 kết quả cao nhất.',
    },
  },

  QL_XE: {
    exists: {
      task: 'Tìm các mẫu xe ĐÃ TỪNG ĐƯỢC BÁN trong bảng HOA_DON (dùng EXISTS).',
      sql: `SELECT x.MaXe, x.TenXe, x.MaLoai\nFROM DANH_MUC_XE x\nWHERE EXISTS (\n  SELECT 1\n  FROM HOA_DON hd\n  WHERE hd.MaXe = x.MaXe\n);`,
      explain: 'Với từng mẫu xe `x`, `EXISTS` kiểm tra xem có tồn tại hóa đơn nào bán mã xe đó trong `HOA_DON` hay không.',
    },
    notExists: {
      task: 'Tìm các mẫu xe CHƯA TỪNG BÁN ĐƯỢC hóa đơn nào (dùng NOT EXISTS).',
      sql: `SELECT x.MaXe, x.TenXe, x.MaLoai\nFROM DANH_MUC_XE x\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM HOA_DON hd\n  WHERE hd.MaXe = x.MaXe\n);`,
      explain: '`NOT EXISTS` giữ lại các xe không xuất hiện trong bảng `HOA_DON` (nếu tất cả đều đã bán, kết quả sẽ cho thấy không có xe tồn ế).',
    },
    notIn: {
      task: 'Tìm các loại xe KHÔNG có xe nào thuộc hóa đơn số lượng >= 3 (dùng NOT IN).',
      sql: `SELECT MaXe, TenXe, MaLoai\nFROM DANH_MUC_XE\nWHERE MaXe NOT IN (\n  SELECT DISTINCT MaXe\n  FROM HOA_DON\n  WHERE SoLuong >= 3\n);`,
      explain: 'Loại trừ các mẫu xe đã có hóa đơn bán >= 3 chiếc bằng `NOT IN`.',
    },
    caseWhen: {
      task: 'Phân loại hóa đơn xe theo quy mô đơn hàng bằng CASE WHEN.',
      sql: `SELECT SoHD, MaXe, SoLuong, DonGia,\n  CASE\n    WHEN SoLuong >= 3 THEN 'Đơn lớn'\n    WHEN SoLuong = 2 THEN 'Đơn vừa'\n    ELSE 'Đơn lẻ'\n  END AS PhanLoaiDon\nFROM HOA_DON;`,
      explain: 'Dùng `CASE WHEN` phân loại quy mô từng hóa đơn bán xe.',
    },
    between: {
      task: 'Tìm các hóa đơn có đơn giá từ 20.000.000 đến 50.000.000 VNĐ bằng BETWEEN.',
      sql: `SELECT SoHD, MaXe, SoLuong, DonGia\nFROM HOA_DON\nWHERE DonGia BETWEEN 20000000 AND 50000000\nORDER BY DonGia DESC;`,
      explain: 'Lọc hóa đơn có `DonGia` nằm trong đoạn [20 triệu, 50 triệu].',
    },
    union: {
      task: 'Gộp danh sách xe thuộc loại L01 và L02 bằng UNION.',
      sql: `SELECT MaXe, TenXe, MaLoai FROM DANH_MUC_XE WHERE MaLoai = 'L01'\nUNION\nSELECT MaXe, TenXe, MaLoai FROM DANH_MUC_XE WHERE MaLoai = 'L02';`,
      explain: 'Ghép 2 danh sách xe thành 1 tập kết quả chung.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) tính tổng doanh thu từng mẫu xe.',
      sql: `WITH DoanhThuXe AS (\n  SELECT MaXe, SUM(SoLuong) AS TongSL, SUM(SoLuong * DonGia) AS DoanhThu\n  FROM HOA_DON\n  GROUP BY MaXe\n)\nSELECT x.MaXe, x.TenXe, d.TongSL, d.DoanhThu\nFROM DANH_MUC_XE x\nJOIN DoanhThuXe d ON x.MaXe = d.MaXe\nORDER BY d.DoanhThu DESC;`,
      explain: 'Tính tổng doanh thu trong CTE `DoanhThuXe` rồi ghép với `DANH_MUC_XE` để hiện tên xe.',
    },
    orderLimit: {
      task: 'Tìm Top 3 hóa đơn có tổng giá trị cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT SoHD, MaXe, SoLuong, DonGia, (SoLuong * DonGia) AS ThanhTien\nFROM HOA_DON\nORDER BY ThanhTien DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `ThanhTien` và lấy 3 hóa đơn giá trị lớn nhất.',
    },
  },

  QL_VANG: {
    exists: {
      task: 'Tìm các sản phẩm vàng ĐÃ TỪNG ĐƯỢC BÁN trong bảng PHIEU_BAN (dùng EXISTS).',
      sql: `SELECT sp.MaSP, sp.TenSP, sp.MaLoai, sp.TrongLuong\nFROM SAN_PHAM sp\nWHERE EXISTS (\n  SELECT 1\n  FROM PHIEU_BAN pb\n  WHERE pb.MaSP = sp.MaSP\n);`,
      explain: '`EXISTS` kiểm tra từng sản phẩm `sp` xem có tồn tại phiếu bán tương ứng trong `PHIEU_BAN` hay không.',
    },
    notExists: {
      task: 'Tìm các sản phẩm vàng CHƯA TỪNG bán phiếu nào có SoLuong >= 2 (dùng NOT EXISTS).',
      sql: `SELECT sp.MaSP, sp.TenSP, sp.MaLoai\nFROM SAN_PHAM sp\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM PHIEU_BAN pb\n  WHERE pb.MaSP = sp.MaSP\n    AND pb.SoLuong >= 2\n);`,
      explain: '`NOT EXISTS` giữ lại các sản phẩm chưa có phiếu bán số lượng >= 2.',
    },
    notIn: {
      task: 'Tìm các sản phẩm KHÔNG nằm trong các phiếu bán có SoLuong >= 2 (dùng NOT IN).',
      sql: `SELECT MaSP, TenSP, MaLoai\nFROM SAN_PHAM\nWHERE MaSP NOT IN (\n  SELECT DISTINCT MaSP\n  FROM PHIEU_BAN\n  WHERE SoLuong >= 2\n);`,
      explain: 'Dùng `NOT IN` loại trừ các mã sản phẩm đã bán >= 2 sản phẩm/phiếu.',
    },
    caseWhen: {
      task: 'Phân loại sản phẩm vàng theo trọng lượng bằng CASE WHEN.',
      sql: `SELECT MaSP, TenSP, TrongLuong,\n  CASE\n    WHEN TrongLuong >= 2.0 THEN 'Trọng lượng lớn'\n    WHEN TrongLuong >= 1.0 THEN 'Trọng lượng vừa'\n    ELSE 'Trọng lượng nhỏ'\n  END AS PhanLoai\nFROM SAN_PHAM;`,
      explain: 'Phân nhóm sản phẩm vàng dựa trên cột `TrongLuong`.',
    },
    between: {
      task: 'Tìm sản phẩm vàng có trọng lượng từ 1.0 đến 3.0 chỉ bằng BETWEEN.',
      sql: `SELECT MaSP, TenSP, MaLoai, TrongLuong, TienCong\nFROM SAN_PHAM\nWHERE TrongLuong BETWEEN 1.0 AND 3.0\nORDER BY TrongLuong DESC;`,
      explain: 'Lọc các sản phẩm trong khoảng trọng lượng [1.0, 3.0].',
    },
    union: {
      task: 'Gộp sản phẩm thuộc loại LV01 và LV02 bằng UNION.',
      sql: `SELECT MaSP, TenSP, MaLoai FROM SAN_PHAM WHERE MaLoai = 'LV01'\nUNION\nSELECT MaSP, TenSP, MaLoai FROM SAN_PHAM WHERE MaLoai = 'LV02';`,
      explain: 'Hợp nhất 2 danh sách sản phẩm thuộc loại LV01 và LV02.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) thống kê doanh thu bán ra của từng sản phẩm vàng.',
      sql: `WITH DoanhThuSP AS (\n  SELECT MaSP, SUM(SoLuong) AS TongSL, SUM(SoLuong * DonGiaBan) AS TongTien\n  FROM PHIEU_BAN\n  GROUP BY MaSP\n)\nSELECT sp.MaSP, sp.TenSP, d.TongSL, d.TongTien\nFROM SAN_PHAM sp\nJOIN DoanhThuSP d ON sp.MaSP = d.MaSP\nORDER BY d.TongTien DESC;`,
      explain: 'Tính tổng doanh thu từng sản phẩm trong CTE rồi ghép bảng `SAN_PHAM` để hiển thị tên.',
    },
    orderLimit: {
      task: 'Tìm Top 3 sản phẩm có tiền công cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT MaSP, TenSP, TrongLuong, TienCong\nFROM SAN_PHAM\nORDER BY TienCong DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `TienCong` và giới hạn 3 dòng.',
    },
  },

  QL_CANBO: {
    exists: {
      task: 'Tìm các phòng ban ĐÃ CÓ CÁN BỘ đang công tác (dùng EXISTS).',
      sql: `SELECT p.MaPh, p.TenPh, p.DiaChi\nFROM PHONG p\nWHERE EXISTS (\n  SELECT 1\n  FROM CANBO cb\n  WHERE cb.MaPh = p.MaPh\n);`,
      explain: '`EXISTS` kiểm tra từng phòng ban `p` xem có ít nhất 1 cán bộ thuộc phòng đó trong bảng `CANBO` hay không.',
    },
    notExists: {
      task: 'Tìm các phòng ban CHƯA CÓ cán bộ nào có mức lương >= 18.000.000 (dùng NOT EXISTS).',
      sql: `SELECT p.MaPh, p.TenPh, p.DiaChi\nFROM PHONG p\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM CANBO cb\n  WHERE cb.MaPh = p.MaPh\n    AND cb.Luong >= 18000000\n);`,
      explain: '`NOT EXISTS` lọc ra các phòng ban không tồn tại cán bộ nào đạt lương >= 18 triệu.',
    },
    notIn: {
      task: 'Tìm các phòng ban KHÔNG có cán bộ nào lương >= 18.000.000 (dùng NOT IN).',
      sql: `SELECT MaPh, TenPh, DiaChi\nFROM PHONG\nWHERE MaPh NOT IN (\n  SELECT DISTINCT MaPh\n  FROM CANBO\n  WHERE Luong >= 18000000\n);`,
      explain: 'Loại trừ các phòng có cán bộ lương >= 18 triệu bằng `NOT IN`.',
    },
    caseWhen: {
      task: 'Phân bậc thu nhập của cán bộ bằng CASE WHEN.',
      sql: `SELECT MaCB, Ten, Luong,\n  CASE\n    WHEN Luong >= 18000000 THEN 'Bậc Cao'\n    WHEN Luong >= 14000000 THEN 'Bậc Khá'\n    ELSE 'Bậc Cơ bản'\n  END AS BacLuong\nFROM CANBO\nORDER BY Luong DESC;`,
      explain: 'Dùng `CASE WHEN` xếp bậc thu nhập cho từng cán bộ.',
    },
    between: {
      task: 'Tìm các cán bộ có mức lương từ 14.000.000 đến 19.000.000 VNĐ bằng BETWEEN.',
      sql: `SELECT MaCB, Ten, MaPh, Luong\nFROM CANBO\nWHERE Luong BETWEEN 14000000 AND 19000000\nORDER BY Luong DESC;`,
      explain: 'Lọc cán bộ có mức lương nằm trong đoạn [14 triệu, 19 triệu].',
    },
    union: {
      task: 'Gộp cán bộ phòng PH01 và phòng PH02 bằng UNION.',
      sql: `SELECT MaCB, Ten, MaPh, Luong FROM CANBO WHERE MaPh = 'PH01'\nUNION\nSELECT MaCB, Ten, MaPh, Luong FROM CANBO WHERE MaPh = 'PH02';`,
      explain: 'Ghép 2 danh sách cán bộ thuộc 2 phòng ban lại với nhau.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) tính lương trung bình từng phòng ban.',
      sql: `WITH LuongPhong AS (\n  SELECT MaPh, COUNT(*) AS SoCB, ROUND(AVG(Luong), 0) AS LuongTB\n  FROM CANBO\n  GROUP BY MaPh\n)\nSELECT p.MaPh, p.TenPh, lp.SoCB, lp.LuongTB\nFROM PHONG p\nJOIN LuongPhong lp ON p.MaPh = lp.MaPh\nORDER BY lp.LuongTB DESC;`,
      explain: 'CTE `LuongPhong` gom nhóm tính lương TB trước khi ghép tên phòng ban.',
    },
    orderLimit: {
      task: 'Liệt kê Top 3 cán bộ có mức lương cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT MaCB, Ten, MaPh, Luong\nFROM CANBO\nORDER BY Luong DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `Luong` và lấy 3 người đứng đầu.',
    },
  },

  CSDL_QLDIEN: {
    exists: {
      task: 'Tìm các khách hàng ĐÃ PHÁT SINH sử dụng điện trong bảng CHITIET (dùng EXISTS).',
      sql: `SELECT kh.MAKH, kh.TENKHACH, kh.DIACHI\nFROM KHACHHANG kh\nWHERE EXISTS (\n  SELECT 1\n  FROM CHITIET ct\n  WHERE ct.MAKH = kh.MAKH\n);`,
      explain: 'Với từng khách hàng `kh`, `EXISTS` kiểm tra bảng `CHITIET`: trả về 5 khách hàng KH01 → KH05 đã dùng điện (loại KH06 chưa có dữ liệu).',
    },
    notExists: {
      task: 'Tìm khách hàng CHƯA PHÁT SINH bất kỳ lượt sử dụng điện nào trong CHITIET (dùng NOT EXISTS).',
      sql: `SELECT kh.MAKH, kh.TENKHACH, kh.DIACHI\nFROM KHACHHANG kh\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM CHITIET ct\n  WHERE ct.MAKH = kh.MAKH\n);`,
      explain: '`NOT EXISTS` tìm chính xác khách hàng `KH06` (VÂN) chưa có dòng nào trong bảng `CHITIET`!',
    },
    notIn: {
      task: 'Tìm khách hàng CHƯA TỪNG dùng điện Kinh doanh (MASD = \'KD\') bằng NOT IN.',
      sql: `SELECT MAKH, TENKHACH, DIACHI\nFROM KHACHHANG\nWHERE MAKH NOT IN (\n  SELECT DISTINCT MAKH\n  FROM CHITIET\n  WHERE MASD = 'KD'\n);`,
      explain: 'Loại trừ các khách hàng đã dùng điện KD, trả về KH03 và KH06.',
    },
    caseWhen: {
      task: 'Phân loại mức tiêu thụ điện (Cao / Trung bình / Thấp) theo SOKW bằng CASE WHEN.',
      sql: `SELECT MASD, MAKH, SOKW,\n  CASE\n    WHEN SOKW >= 300 THEN 'Tiêu thụ cao'\n    WHEN SOKW >= 150 THEN 'Tiêu thụ trung bình'\n    ELSE 'Tiêu thụ thấp'\n  END AS MucTieuThu\nFROM CHITIET\nORDER BY SOKW DESC;`,
      explain: 'Dùng `CASE WHEN` gắn nhãn mức độ tiêu thụ điện cho từng dòng chi tiết.',
    },
    between: {
      task: 'Tìm các dòng chi tiết có số KW từ 150 đến 300 bằng BETWEEN.',
      sql: `SELECT MASD, MAKH, SOKW\nFROM CHITIET\nWHERE SOKW BETWEEN 150 AND 300\nORDER BY SOKW DESC;`,
      explain: 'Lọc các bản ghi có `150 <= SOKW <= 300`.',
    },
    union: {
      task: 'Gộp khách hàng ở PHÚ CƯỜNG và PHÚ HÒA bằng UNION.',
      sql: `SELECT MAKH, TENKHACH, DIACHI FROM KHACHHANG WHERE DIACHI LIKE '%PHÚ CƯỜNG%'\nUNION\nSELECT MAKH, TENKHACH, DIACHI FROM KHACHHANG WHERE DIACHI LIKE '%PHÚ HÒA%';`,
      explain: 'Hợp nhất 2 tập khách hàng theo khu vực địa lý.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) tính tiền điện cho từng lượt sử dụng rồi tổng hợp theo khách hàng.',
      sql: `WITH TienDien AS (\n  SELECT ct.MAKH, ct.SOKW, (ct.SOKW * sd.DONGIA) AS ThanhTien\n  FROM CHITIET ct\n  JOIN SUDUNG sd ON ct.MASD = sd.MASD\n)\nSELECT kh.MAKH, kh.TENKHACH, SUM(t.SOKW) AS TongKW, SUM(t.ThanhTien) AS TongTien\nFROM KHACHHANG kh\nJOIN TienDien t ON kh.MAKH = t.MAKH\nGROUP BY kh.MAKH, kh.TENKHACH\nORDER BY TongTien DESC;`,
      explain: 'CTE `TienDien` tính sẵn thành tiền từng dòng, giúp bước gom nhóm `SUM` cực kỳ sáng rõ.',
    },
    orderLimit: {
      task: 'Tìm Top 3 lượt tiêu thụ có SOKW lớn nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT MASD, MAKH, SOKW\nFROM CHITIET\nORDER BY SOKW DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `SOKW` và lấy 3 dòng cao nhất.',
    },
  },

  AM_NHAC: {
    exists: {
      task: 'Tìm các bản nhạc ĐÃ TỪNG ĐƯỢC THU ÂM trong bảng BAN_THU_AM (dùng EXISTS).',
      sql: `SELECT bn.Mid, bn.TenBN, bn.Aid\nFROM BAN_NHAC bn\nWHERE EXISTS (\n  SELECT 1\n  FROM BAN_THU_AM bta\n  WHERE bta.Mid = bn.Mid\n);`,
      explain: '`EXISTS` kiểm tra xem từng bản nhạc `bn` đã có ít nhất 1 bản thu âm trong `BAN_THU_AM` hay chưa.',
    },
    notExists: {
      task: 'Tìm các nhạc sĩ CHƯA CÓ bản nhạc nào của họ được ca sĩ Trần Khánh (Sid = \'TK\') thu âm (dùng NOT EXISTS).',
      sql: `SELECT ns.Aid, ns.TenNS\nFROM NHAC_SI ns\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM BAN_NHAC bn\n  JOIN BAN_THU_AM bta ON bn.Mid = bta.Mid\n  WHERE bn.Aid = ns.Aid\n    AND bta.Sid = 'TK'\n);`,
      explain: '`NOT EXISTS` lọc ra nhạc sĩ mà không tồn tại bản thu âm nào do ca sĩ `TK` thể hiện.',
    },
    notIn: {
      task: 'Tìm các bản nhạc KHÔNG do nhạc sĩ Đỗ Nhuận (Aid = 1) sáng tác bằng NOT IN.',
      sql: `SELECT Mid, TenBN, Aid\nFROM BAN_NHAC\nWHERE Aid NOT IN (1);`,
      explain: 'Loại trừ các bản nhạc của nhạc sĩ có mã `Aid = 1`.',
    },
    caseWhen: {
      task: 'Gắn nhãn nhóm nhạc sĩ bằng CASE WHEN.',
      sql: `SELECT bn.Mid, bn.TenBN, ns.TenNS,\n  CASE\n    WHEN ns.Aid IN (1, 2) THEN 'Nhóm Nhạc sĩ Tiền chiến'\n    ELSE 'Nhóm Nhạc sĩ Cách mạng'\n  END AS PhanNhom\nFROM BAN_NHAC bn\nJOIN NHAC_SI ns ON bn.Aid = ns.Aid;`,
      explain: 'Dùng `CASE WHEN` gắn nhãn phân loại cho các bản nhạc.',
    },
    between: {
      task: 'Tìm các nhạc sĩ có mã Aid từ 1 đến 3 bằng BETWEEN.',
      sql: `SELECT Aid, TenNS\nFROM NHAC_SI\nWHERE Aid BETWEEN 1 AND 3;`,
      explain: 'Lọc các nhạc sĩ có `1 <= Aid <= 3`.',
    },
    union: {
      task: 'Gộp tên nhạc sĩ và tên ca sĩ thành một danh sách nghệ sĩ chung bằng UNION.',
      sql: `SELECT TenNS AS HoTen, 'Nhạc sĩ' AS VaiTro FROM NHAC_SI\nUNION\nSELECT TenCS AS HoTen, 'Ca sĩ' AS VaiTro FROM CA_SI;`,
      explain: 'Dùng `UNION` hợp nhất 2 bảng `NHAC_SI` và `CA_SI` thành một danh sách nghệ sĩ thống nhất.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) đếm số lượt thu âm của từng bản nhạc.',
      sql: `WITH LuotThu AS (\n  SELECT Mid, COUNT(*) AS SoLuotThu\n  FROM BAN_THU_AM\n  GROUP BY Mid\n)\nSELECT bn.Mid, bn.TenBN, lt.SoLuotThu\nFROM BAN_NHAC bn\nJOIN LuotThu lt ON bn.Mid = lt.Mid\nORDER BY lt.SoLuotThu DESC;`,
      explain: 'CTE `LuotThu` đếm số ca sĩ thu âm từng bài trước khi nối tên bản nhạc.',
    },
    orderLimit: {
      task: 'Liệt kê 3 bản nhạc đầu tiên sắp theo tên A→Z bằng ORDER BY và LIMIT.',
      sql: `SELECT Mid, TenBN, Aid\nFROM BAN_NHAC\nORDER BY TenBN ASC\nLIMIT 3;`,
      explain: 'Sắp xếp tăng dần theo `TenBN` và lấy 3 dòng đầu.',
    },
  },

  QL_TV: {
    exists: {
      task: 'Tìm các cuốn sách HIỆN ĐANG ĐƯỢC MƯỢN (tồn tại phiếu có NgayTra IS NULL — dùng EXISTS).',
      sql: `SELECT s.MaSach, s.TenSach, s.TheLoai\nFROM SACH s\nWHERE EXISTS (\n  SELECT 1\n  FROM MUON_TRA mt\n  WHERE mt.MaSach = s.MaSach\n    AND mt.NgayTra IS NULL\n);`,
      explain: '`EXISTS` kiểm tra từng cuốn sách `s` xem có tồn tại phiếu mượn chưa trả (`NgayTra IS NULL`) trong bảng `MUON_TRA` hay không.',
    },
    notExists: {
      task: 'Tìm các cuốn sách HIỆN KHÔNG CÓ AI ĐANG MƯỢN (dùng NOT EXISTS).',
      sql: `SELECT s.MaSach, s.TenSach, s.TheLoai\nFROM SACH s\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM MUON_TRA mt\n  WHERE mt.MaSach = s.MaSach\n    AND mt.NgayTra IS NULL\n);`,
      explain: '`NOT EXISTS` trả về tất cả các cuốn sách hiện đang sẵn có trong kho thư viện (không có phiếu nào đang mượn).',
    },
    notIn: {
      task: 'Tìm các độc giả KHÔNG có phiếu mượn nào đang giữ chưa trả (dùng NOT IN).',
      sql: `SELECT MaDG, TenDG, DiaChi\nFROM DOCGIA\nWHERE MaDG NOT IN (\n  SELECT DISTINCT MaDG\n  FROM MUON_TRA\n  WHERE NgayTra IS NULL\n    AND MaDG IS NOT NULL\n);`,
      explain: 'Lọc ra những độc giả không nằm trong danh sách người đang mượn sách chưa trả.',
    },
    caseWhen: {
      task: 'Hiển thị tình trạng trả sách rõ ràng cho từng phiếu mượn bằng CASE WHEN.',
      sql: `SELECT MaPhieu, MaDG, MaSach, NgayMuon, NgayTra,\n  CASE\n    WHEN NgayTra IS NULL THEN 'Chưa trả sách'\n    ELSE 'Đã hoàn trả'\n  END AS TinhTrang\nFROM MUON_TRA;`,
      explain: 'Kết hợp `CASE WHEN` và `IS NULL` để diễn giải trạng thái trả sách dễ đọc.',
    },
    between: {
      task: 'Tìm các cuốn sách xuất bản trong giai đoạn từ năm 1940 đến năm 2000 bằng BETWEEN.',
      sql: `SELECT MaSach, TenSach, TheLoai, NamXB\nFROM SACH\nWHERE NamXB BETWEEN 1940 AND 2000\nORDER BY NamXB;`,
      explain: 'Lọc sách có `1940 <= NamXB <= 2000`.',
    },
    union: {
      task: 'Gộp danh sách tác giả và độc giả thành danh bạ liên hệ chung bằng UNION.',
      sql: `SELECT TenTG AS HoTen, DiaChi, 'Tác giả' AS Nhom FROM TACGIA\nUNION\nSELECT TenDG AS HoTen, DiaChi, 'Độc giả' AS Nhom FROM DOCGIA;`,
      explain: '`UNION` gộp chung danh bạ tác giả và độc giả vào một bảng duy nhất.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) thống kê số lượt mượn của từng đầu sách.',
      sql: `WITH LuotMuon AS (\n  SELECT MaSach, COUNT(*) AS SoLuot\n  FROM MUON_TRA\n  GROUP BY MaSach\n)\nSELECT s.MaSach, s.TenSach, COALESCE(l.SoLuot, 0) AS SoLuotMuon\nFROM SACH s\nLEFT JOIN LuotMuon l ON s.MaSach = l.MaSach\nORDER BY SoLuotMuon DESC;`,
      explain: 'CTE `LuotMuon` kết hợp `LEFT JOIN` và `COALESCE(..., 0)` hiển thị cả những cuốn sách có 0 lượt mượn.',
    },
    orderLimit: {
      task: 'Liệt kê Top 3 cuốn sách xuất bản gần đây nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT MaSach, TenSach, TheLoai, NamXB\nFROM SACH\nORDER BY NamXB DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `NamXB` và lấy 3 cuốn mới nhất.',
    },
  },

  CSDL_VANTAI: {
    exists: {
      task: 'Tìm các xe ĐÃ THỰC HIỆN ít nhất 1 chuyến nhật trình trong NHATTRINH (dùng EXISTS).',
      sql: `SELECT xe.MAXE, xe.TENXE, xe.TENLAIXE, xe.SOCHO\nFROM DMXE xe\nWHERE EXISTS (\n  SELECT 1\n  FROM NHATTRINH nt\n  WHERE nt.MAXE = xe.MAXE\n);`,
      explain: '`EXISTS` giữ lại 3 xe (`X001`, `X002`, `X003`) đã chạy nhật trình và loại `X004`.',
    },
    notExists: {
      task: 'Tìm các xe CHƯA CHẠY bất kỳ chuyến nhật trình nào (dùng NOT EXISTS).',
      sql: `SELECT xe.MAXE, xe.TENXE, xe.TENLAIXE, xe.SOCHO\nFROM DMXE xe\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM NHATTRINH nt\n  WHERE nt.MAXE = xe.MAXE\n);`,
      explain: '`NOT EXISTS` tìm chính xác xe `X004` (lái xe LINH) chưa thực hiện chuyến nào!',
    },
    notIn: {
      task: 'Tìm các xe chưa có nhật trình nào bằng NOT IN.',
      sql: `SELECT MAXE, TENXE, TENLAIXE, SOCHO\nFROM DMXE\nWHERE MAXE NOT IN (\n  SELECT DISTINCT MAXE\n  FROM NHATTRINH\n  WHERE MAXE IS NOT NULL\n);`,
      explain: 'Lọc ra xe `X004` không nằm trong danh sách xe đã chạy nhật trình.',
    },
    caseWhen: {
      task: 'Phân loại cự ly tuyến đường (Ngắn / Trung bình / Dài) theo SOKM bằng CASE WHEN.',
      sql: `SELECT MATUYEN, TENTUYEN, SOKM, GIAVE,\n  CASE\n    WHEN SOKM >= 70 THEN 'Tuyến dài'\n    WHEN SOKM >= 40 THEN 'Tuyến trung bình'\n    ELSE 'Tuyến ngắn'\n  END AS PhanLoai\nFROM TUYENDUONG;`,
      explain: 'Phân loại tuyến đường theo khoảng cách `SOKM`.',
    },
    between: {
      task: 'Tìm các tuyến đường có cự ly từ 40 đến 70 km bằng BETWEEN.',
      sql: `SELECT MATUYEN, TENTUYEN, SOKM, GIAVE\nFROM TUYENDUONG\nWHERE SOKM BETWEEN 40 AND 70;`,
      explain: 'Lọc tuyến đường có `40 <= SOKM <= 70`.',
    },
    union: {
      task: 'Gộp các chuyến chi tiết bán >= 50 vé và các chuyến chạy tuyến BD04 bằng UNION.',
      sql: `SELECT SONT, MATUYEN, SOVE FROM CHITIET WHERE SOVE >= 50\nUNION\nSELECT SONT, MATUYEN, SOVE FROM CHITIET WHERE MATUYEN = 'BD04';`,
      explain: 'Hợp nhất 2 tập chi tiết bán vé không trùng lặp.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) tính tổng doanh thu của từng tuyến đường.',
      sql: `WITH DoanhThuTuyen AS (\n  SELECT ct.MATUYEN, SUM(ct.SOVE) AS TongVe, SUM(ct.SOVE * td.GIAVE) AS DoanhThu\n  FROM CHITIET ct\n  JOIN TUYENDUONG td ON ct.MATUYEN = td.MATUYEN\n  GROUP BY ct.MATUYEN\n)\nSELECT td.MATUYEN, td.TENTUYEN, d.TongVe, d.DoanhThu\nFROM TUYENDUONG td\nJOIN DoanhThuTuyen d ON td.MATUYEN = d.MATUYEN\nORDER BY d.DoanhThu DESC;`,
      explain: 'CTE tính trước doanh thu từng tuyến rồi ghép với bảng `TUYENDUONG`.',
    },
    orderLimit: {
      task: 'Tìm Top 2 tuyến đường có giá vé cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT MATUYEN, TENTUYEN, SOKM, GIAVE\nFROM TUYENDUONG\nORDER BY GIAVE DESC\nLIMIT 2;`,
      explain: 'Sắp xếp giảm dần theo `GIAVE` và lấy 2 tuyến đầu tiên.',
    },
  },

  CSDL_QLKHO: {
    exists: {
      task: 'Tìm các mặt hàng ĐÃ PHÁT SINH giao dịch nhập/xuất trong bảng CTNX (dùng EXISTS).',
      sql: `SELECT hh.MAHH, hh.TENHH, hh.DONGIA\nFROM DMHH hh\nWHERE EXISTS (\n  SELECT 1\n  FROM CTNX ct\n  WHERE ct.MAHH = hh.MAHH\n);`,
      explain: '`EXISTS` kiểm tra từng mặt hàng trong `DMHH` xem đã có dòng chi tiết trong `CTNX` hay chưa.',
    },
    notExists: {
      task: 'Tìm các mặt hàng CHƯA TỪNG có giao dịch nhập/xuất nào trong CTNX (dùng NOT EXISTS).',
      sql: `SELECT hh.MAHH, hh.TENHH, hh.DONGIA\nFROM DMHH hh\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM CTNX ct\n  WHERE ct.MAHH = hh.MAHH\n);`,
      explain: '`NOT EXISTS` lọc ra chính xác các mặt hàng chưa phát sinh giao dịch (`B002`, `LN02`, `M001`).',
    },
    notIn: {
      task: 'Tìm các mặt hàng chưa từng phát sinh giao dịch trong CTNX bằng NOT IN.',
      sql: `SELECT MAHH, TENHH, DONGIA\nFROM DMHH\nWHERE MAHH NOT IN (\n  SELECT DISTINCT MAHH\n  FROM CTNX\n  WHERE MAHH IS NOT NULL\n);`,
      explain: 'Loại trừ các mã hàng đã xuất hiện trong bảng `CTNX`.',
    },
    caseWhen: {
      task: 'Diễn giải loại hóa đơn N (Nhập kho) và X (Xuất kho) bằng CASE WHEN.',
      sql: `SELECT SOHD, NGAY, LOAIHD,\n  CASE LOAIHD\n    WHEN 'N' THEN 'Phiếu Nhập kho'\n    WHEN 'X' THEN 'Phiếu Xuất kho'\n    ELSE 'Khác'\n  END AS LoaiChungTu\nFROM NXKHO;`,
      explain: 'Dùng `CASE` chuyển mã ký tự `N`/`X` thành tên phiếu dễ đọc.',
    },
    between: {
      task: 'Tìm các mặt hàng có đơn giá từ 100.000 đến 200.000 VNĐ bằng BETWEEN.',
      sql: `SELECT MAHH, TENHH, DONGIA\nFROM DMHH\nWHERE DONGIA BETWEEN 100000 AND 200000\nORDER BY DONGIA;`,
      explain: 'Lọc các mặt hàng có đơn giá nằm trong đoạn [100.000, 200.000].',
    },
    union: {
      task: 'Gộp các dòng chi tiết ở kho K01 và kho K04 bằng UNION.',
      sql: `SELECT SOHD, MAHH, MAKHO, SOLUONG FROM CTNX WHERE MAKHO = 'K01'\nUNION\nSELECT SOHD, MAHH, MAKHO, SOLUONG FROM CTNX WHERE MAKHO = 'K04';`,
      explain: 'Ghép chi tiết hàng hóa tại kho K01 và kho K04.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) tính tổng trị giá nhập xuất theo từng kho.',
      sql: `WITH TriGiaKho AS (\n  SELECT ct.MAKHO, SUM(ct.SOLUONG * hh.DONGIA) AS TongTriGia\n  FROM CTNX ct\n  JOIN DMHH hh ON ct.MAHH = hh.MAHH\n  GROUP BY ct.MAKHO\n)\nSELECT k.MAKHO, k.TENKHO, t.TongTriGia\nFROM DMKHO k\nJOIN TriGiaKho t ON k.MAKHO = t.MAKHO\nORDER BY t.TongTriGia DESC;`,
      explain: 'CTE tính tổng trị giá tiền hàng theo kho rồi ghép tên kho từ `DMKHO`.',
    },
    orderLimit: {
      task: 'Tìm Top 3 mặt hàng có đơn giá cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT MAHH, TENHH, DONGIA\nFROM DMHH\nORDER BY DONGIA DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `DONGIA` và lấy 3 mặt hàng đắt nhất.',
    },
  },

  CSDL_KDSACH: {
    exists: {
      task: 'Tìm các đầu sách ĐÃ CÓ GIAO DỊCH trong bảng CTHOADON (dùng EXISTS).',
      sql: `SELECT s.MASACH, s.TENSACH, s.DONGIA\nFROM DMSACH s\nWHERE EXISTS (\n  SELECT 1\n  FROM CTHOADON ct\n  WHERE ct.MASACH = s.MASACH\n);`,
      explain: '`EXISTS` kiểm tra từng đầu sách trong `DMSACH` xem đã xuất hiện trong `CTHOADON` hay chưa.',
    },
    notExists: {
      task: 'Tìm các đầu sách CHƯA TỪNG xuất hiện trong bảng CTHOADON (dùng NOT EXISTS).',
      sql: `SELECT s.MASACH, s.TENSACH, s.DONGIA\nFROM DMSACH s\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM CTHOADON ct\n  WHERE ct.MASACH = s.MASACH\n);`,
      explain: '`NOT EXISTS` trả về chính xác 2 cuốn sách chưa giao dịch: `HHP004` và `VLC002`!',
    },
    notIn: {
      task: 'Tìm các chứng từ HOADON chưa có dòng chi tiết nào trong CTHOADON (dùng NOT IN).',
      sql: `SELECT SOCTU, LOAICTU, NGAYCTU, HOTEN\nFROM HOADON\nWHERE SOCTU NOT IN (\n  SELECT DISTINCT SOCTU\n  FROM CTHOADON\n  WHERE SOCTU IS NOT NULL\n);`,
      explain: 'Lọc ra các hóa đơn chưa phát sinh chi tiết sách (`004`, `006`).',
    },
    caseWhen: {
      task: 'Diễn giải loại chứng từ N (Nhập sách) và X (Xuất/Bán sách) bằng CASE WHEN.',
      sql: `SELECT SOCTU, NGAYCTU, HOTEN, DIACHI,\n  CASE LOAICTU\n    WHEN 'N' THEN 'Chứng từ Nhập'\n    WHEN 'X' THEN 'Chứng từ Xuất'\n    ELSE 'Khác'\n  END AS LoaiPhieu\nFROM HOADON;`,
      explain: 'Dùng `CASE` đổi mã `N`/`X` thành tên loại chứng từ rõ ràng.',
    },
    between: {
      task: 'Tìm các cuốn sách có đơn giá từ 15.000 đến 25.000 VNĐ bằng BETWEEN.',
      sql: `SELECT MASACH, TENSACH, DONGIA\nFROM DMSACH\nWHERE DONGIA BETWEEN 15000 AND 25000\nORDER BY DONGIA;`,
      explain: 'Lọc sách trong khoảng giá [15.000, 25.000].',
    },
    union: {
      task: 'Gộp hóa đơn ở SÀI GÒN và ĐỒNG NAI bằng UNION.',
      sql: `SELECT SOCTU, HOTEN, DIACHI FROM HOADON WHERE DIACHI LIKE '%SÀI%'\nUNION\nSELECT SOCTU, HOTEN, DIACHI FROM HOADON WHERE DIACHI = 'ĐỒNG NAI';`,
      explain: 'Hợp nhất 2 tập hóa đơn theo địa chỉ.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) tính tổng doanh thu theo từng loại sách.',
      sql: `WITH DoanhThuLoai AS (\n  SELECT ct.MALOAI, SUM(ct.SOLUONG) AS TongCuon, SUM(ct.SOLUONG * s.DONGIA) AS TongTien\n  FROM CTHOADON ct\n  JOIN DMSACH s ON ct.MASACH = s.MASACH\n  GROUP BY ct.MALOAI\n)\nSELECT ls.MALOAI, ls.LOAISACH, d.TongCuon, d.TongTien\nFROM LOAISACH ls\nJOIN DoanhThuLoai d ON ls.MALOAI = d.MALOAI\nORDER BY d.TongTien DESC;`,
      explain: 'CTE tổng hợp số cuốn và tổng tiền theo mã loại trước khi ghép tên loại sách.',
    },
    orderLimit: {
      task: 'Liệt kê Top 3 cuốn sách có đơn giá cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT MASACH, TENSACH, DONGIA\nFROM DMSACH\nORDER BY DONGIA DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `DONGIA` và lấy 3 đầu sách đắt nhất.',
    },
  },

  CSDL_QLTAU: {
    exists: {
      task: 'Tìm các con tàu ĐÃ ĐƯỢC PHÂN CÔNG lịch trình trong bảng LICHTRINH (dùng EXISTS).',
      sql: `SELECT t.MaTau, t.TenTau, t.TrongTaiToiDa\nFROM TAU t\nWHERE EXISTS (\n  SELECT 1\n  FROM LICHTRINH lt\n  WHERE lt.MaTau = t.MaTau\n);`,
      explain: '`EXISTS` kiểm tra từng con tàu `t` xem có tồn tại lịch trình nào mang `MaTau` đó không.',
    },
    notExists: {
      task: 'Tìm các con tàu CHƯA ĐƯỢC PHÂN CÔNG bất kỳ lịch trình nào (dùng NOT EXISTS).',
      sql: `SELECT t.MaTau, t.TenTau, t.TrongTaiToiDa\nFROM TAU t\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM LICHTRINH lt\n  WHERE lt.MaTau = t.MaTau\n);`,
      explain: '`NOT EXISTS` lọc chính xác con tàu chưa có chuyến lịch trình nào!',
    },
    notIn: {
      task: 'Tìm các con tàu chưa có trong bảng LICHTRINH bằng NOT IN.',
      sql: `SELECT MaTau, TenTau, TrongTaiToiDa\nFROM TAU\nWHERE MaTau NOT IN (\n  SELECT DISTINCT MaTau\n  FROM LICHTRINH\n  WHERE MaTau IS NOT NULL\n);`,
      explain: 'Loại trừ danh sách các mã tàu đã tham gia chạy lịch trình.',
    },
    caseWhen: {
      task: 'Phân loại tàu theo trọng tải tối đa bằng CASE WHEN.',
      sql: `SELECT MaTau, TenTau, TrongTaiToiDa,\n  CASE\n    WHEN TrongTaiToiDa >= 6000 THEN 'Tàu siêu trọng'\n    WHEN TrongTaiToiDa >= 4000 THEN 'Tàu cỡ trung'\n    ELSE 'Tàu cỡ nhỏ'\n  END AS LoaiTau\nFROM TAU\nORDER BY TrongTaiToiDa DESC;`,
      explain: 'Dùng `CASE WHEN` phân hạng đội tàu theo `TrongTaiToiDa`.',
    },
    between: {
      task: 'Tìm các tàu có trọng tải tối đa từ 4.000 đến 7.000 tấn bằng BETWEEN.',
      sql: `SELECT MaTau, TenTau, TrongTaiToiDa\nFROM TAU\nWHERE TrongTaiToiDa BETWEEN 4000 AND 7000\nORDER BY TrongTaiToiDa DESC;`,
      explain: 'Lọc các tàu có trọng tải nằm trong đoạn [4000, 7000].',
    },
    union: {
      task: 'Gộp danh sách Thuyền trưởng và Thuyền phó bằng UNION.',
      sql: `SELECT MaThuyenVien, TenThuyenVien, ChucDanh, MucLuong FROM THUYENVIEN WHERE ChucDanh = 'Thuyền trưởng'\nUNION\nSELECT MaThuyenVien, TenThuyenVien, ChucDanh, MucLuong FROM THUYENVIEN WHERE ChucDanh = 'Thuyền phó';`,
      explain: 'Hợp nhất đội ngũ chỉ huy tàu từ 2 truy vấn lọc theo chức danh.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) đếm số chuyến lịch trình của từng con tàu.',
      sql: `WITH SoChuyenTau AS (\n  SELECT MaTau, COUNT(*) AS SoChuyen\n  FROM LICHTRINH\n  GROUP BY MaTau\n)\nSELECT t.MaTau, t.TenTau, COALESCE(s.SoChuyen, 0) AS SoChuyen\nFROM TAU t\nLEFT JOIN SoChuyenTau s ON t.MaTau = s.MaTau\nORDER BY SoChuyen DESC;`,
      explain: 'CTE đếm số chuyến rồi `LEFT JOIN` để giữ đủ cả tàu có 0 chuyến.',
    },
    orderLimit: {
      task: 'Tìm Top 3 thuyền viên có mức lương cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT MaThuyenVien, TenThuyenVien, ChucDanh, MucLuong\nFROM THUYENVIEN\nORDER BY MucLuong DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `MucLuong` và lấy 3 thuyền viên dẫn đầu.',
    },
  },

  CSDL_CUUHOA: {
    exists: {
      task: 'Tìm các xe chữa cháy ĐÃ TỪNG ĐƯỢC ĐIỀU ĐỘNG đi dập lửa trong DIEU_DONG_XE (dùng EXISTS).',
      sql: `SELECT xe.MaXe, xe.BienSo, xe.DungTichNuoc\nFROM XE_CHUA_CHAY xe\nWHERE EXISTS (\n  SELECT 1\n  FROM DIEU_DONG_XE dd\n  WHERE dd.MaXe = xe.MaXe\n);`,
      explain: '`EXISTS` kiểm tra từng xe chữa cháy xem có tồn tại lệnh điều động trong `DIEU_DONG_XE` hay không.',
    },
    notExists: {
      task: 'Tìm các xe chữa cháy CHƯA TỪNG ĐƯỢC ĐIỀU ĐỘNG lần nào (dùng NOT EXISTS).',
      sql: `SELECT xe.MaXe, xe.BienSo, xe.DungTichNuoc\nFROM XE_CHUA_CHAY xe\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM DIEU_DONG_XE dd\n  WHERE dd.MaXe = xe.MaXe\n);`,
      explain: '`NOT EXISTS` lọc chính xác xe dự phòng (`XCC06`) chưa xuất quân lần nào!',
    },
    notIn: {
      task: 'Tìm các vụ cháy chưa ghi nhận lệnh điều động xe nào bằng NOT IN.',
      sql: `SELECT MaVu, DiaDiem, ThoiGianBao\nFROM VU_CHAY\nWHERE MaVu NOT IN (\n  SELECT DISTINCT MaVu\n  FROM DIEU_DONG_XE\n  WHERE MaVu IS NOT NULL\n);`,
      explain: 'Lọc ra vụ cháy chưa có xe điều động (`VC05`).',
    },
    caseWhen: {
      task: 'Đánh giá mức áp lực nước của các trụ nước PCCC bằng CASE WHEN.',
      sql: `SELECT MaTru, ViTri, ApLucChuan,\n  CASE\n    WHEN ApLucChuan >= 5.5 THEN 'Áp lực mạnh'\n    WHEN ApLucChuan >= 4.5 THEN 'Đạt chuẩn'\n    ELSE 'Cần bảo trì'\n  END AS DanhGia\nFROM TRU_NUOC\nORDER BY ApLucChuan DESC;`,
      explain: 'Dùng `CASE WHEN` đánh giá tình trạng áp lực của từng trụ nước chữa cháy.',
    },
    between: {
      task: 'Tìm các xe chữa cháy có dung tích bồn nước từ 4.000 đến 8.000 lít bằng BETWEEN.',
      sql: `SELECT MaXe, BienSo, DungTichNuoc\nFROM XE_CHUA_CHAY\nWHERE DungTichNuoc BETWEEN 4000 AND 8000\nORDER BY DungTichNuoc DESC;`,
      explain: 'Lọc các xe có dung tích nước trong đoạn [4000, 8000] lít.',
    },
    union: {
      task: 'Gộp các xe mang biển kiểm soát Bình Dương (61A) và xe có bồn >= 8.000 lít bằng UNION.',
      sql: `SELECT MaXe, BienSo, DungTichNuoc FROM XE_CHUA_CHAY WHERE BienSo LIKE '61A%'\nUNION\nSELECT MaXe, BienSo, DungTichNuoc FROM XE_CHUA_CHAY WHERE DungTichNuoc >= 8000;`,
      explain: '`UNION` ghép 2 nhóm xe và tự động khử xe `XCC03` bị trùng ở cả 2 điều kiện.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) thống kê số xe và tổng dung tích nước huy động cho mỗi vụ cháy.',
      sql: `WITH HuyDongVuChay AS (\n  SELECT dd.MaVu, COUNT(dd.MaXe) AS SoXe, SUM(xe.DungTichNuoc) AS TongNuoc\n  FROM DIEU_DONG_XE dd\n  JOIN XE_CHUA_CHAY xe ON dd.MaXe = xe.MaXe\n  GROUP BY dd.MaVu\n)\nSELECT vc.MaVu, vc.DiaDiem, COALESCE(h.SoXe, 0) AS SoXe, COALESCE(h.TongNuoc, 0) AS TongNuoc\nFROM VU_CHAY vc\nLEFT JOIN HuyDongVuChay h ON vc.MaVu = h.MaVu\nORDER BY TongNuoc DESC;`,
      explain: 'CTE tổng hợp số xe và lượng nước, kết hợp `LEFT JOIN` giữ đủ cả vụ cháy có 0 xe.',
    },
    orderLimit: {
      task: 'Liệt kê Top 3 xe chữa cháy có dung tích bồn nước lớn nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT MaXe, BienSo, DungTichNuoc\nFROM XE_CHUA_CHAY\nORDER BY DungTichNuoc DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `DungTichNuoc` và lấy 3 xe lớn nhất.',
    },
  },

  CSDL_MAYTINH: {
    exists: {
      task: 'Tìm các máy tính ĐÃ TỪNG ĐƯỢC ĐẶT MUA trong bảng CHITIETDH (dùng EXISTS).',
      sql: `SELECT mt.mamt, mt.tenmt, mt.hang, mt.giaban\nFROM MAYTINH mt\nWHERE EXISTS (\n  SELECT 1\n  FROM CHITIETDH ct\n  WHERE ct.mamt = mt.mamt\n);`,
      explain: '`EXISTS` kiểm tra từng mẫu máy tính xem có tồn tại dòng chi tiết đặt mua nào trong `CHITIETDH` hay không.',
    },
    notExists: {
      task: 'Tìm các máy tính CHƯA TỪNG ĐƯỢC ĐẶT MUA lần nào (dùng NOT EXISTS).',
      sql: `SELECT mt.mamt, mt.tenmt, mt.hang, mt.giaban\nFROM MAYTINH mt\nWHERE NOT EXISTS (\n  SELECT 1\n  FROM CHITIETDH ct\n  WHERE ct.mamt = mt.mamt\n);`,
      explain: '`NOT EXISTS` lọc chính xác mẫu máy tính `MT06` (Lenovo ThinkPad X1 Carbon) chưa có lượt mua nào!',
    },
    notIn: {
      task: 'Tìm các khách hàng chưa từng đặt đơn hàng nào bằng NOT IN.',
      sql: `SELECT makh, hoten, sdt, diachi\nFROM KHACHHANG\nWHERE makh NOT IN (\n  SELECT DISTINCT makh\n  FROM DONHANG\n  WHERE makh IS NOT NULL\n);`,
      explain: 'Lọc ra khách hàng chưa từng đặt đơn (`KH06` - Vũ Đức Khánh).',
    },
    caseWhen: {
      task: 'Phân khúc giá bán các mẫu máy tính bằng CASE WHEN.',
      sql: `SELECT mamt, tenmt, hang, giaban,\n  CASE\n    WHEN giaban >= 25000000 THEN 'Cao cấp'\n    WHEN giaban >= 17000000 THEN 'Tầm trung'\n    ELSE 'Phổ thông'\n  END AS PhanKhuc\nFROM MAYTINH\nORDER BY giaban DESC;`,
      explain: 'Dùng `CASE WHEN` phân loại từng mẫu máy tính theo mức giá bán.',
    },
    between: {
      task: 'Tìm các máy tính có giá bán từ 16.000.000 đến 25.000.000 VNĐ bằng BETWEEN.',
      sql: `SELECT mamt, tenmt, hang, giaban\nFROM MAYTINH\nWHERE giaban BETWEEN 16000000 AND 25000000\nORDER BY giaban DESC;`,
      explain: 'Lọc các mẫu máy tính có giá nằm trong đoạn [16 triệu, 25 triệu].',
    },
    union: {
      task: 'Gộp danh sách máy tính hãng Dell và máy tính có giá bán từ 24.000.000 VNĐ trở lên bằng UNION.',
      sql: `SELECT mamt, tenmt, hang, giaban FROM MAYTINH WHERE hang = 'Dell'\nUNION\nSELECT mamt, tenmt, hang, giaban FROM MAYTINH WHERE giaban >= 24000000;`,
      explain: '`UNION` ghép 2 tập máy tính và tự động khử mẫu `MT02` (Dell XPS) bị trùng ở cả 2 điều kiện.',
    },
    cteWith: {
      task: 'Dùng WITH (CTE) thống kê số đơn và tổng doanh thu của từng nhân viên bán hàng.',
      sql: `WITH DoanhThuNV AS (\n  SELECT manv, COUNT(madh) AS SoDon, SUM(tongtien) AS TongDoanhThu\n  FROM DONHANG\n  GROUP BY manv\n)\nSELECT nv.manv, nv.hoten, COALESCE(d.SoDon, 0) AS SoDon, COALESCE(d.TongDoanhThu, 0) AS TongDoanhThu\nFROM NHANVIEN nv\nLEFT JOIN DoanhThuNV d ON nv.manv = d.manv\nORDER BY TongDoanhThu DESC;`,
      explain: 'CTE tổng hợp số đơn và doanh thu theo nhân viên, kết hợp `LEFT JOIN` giữ đủ cả nhân viên chưa có đơn (`NV05`).',
    },
    orderLimit: {
      task: 'Liệt kê Top 3 máy tính có giá bán cao nhất bằng ORDER BY DESC và LIMIT.',
      sql: `SELECT mamt, tenmt, hang, giaban\nFROM MAYTINH\nORDER BY giaban DESC\nLIMIT 3;`,
      explain: 'Sắp xếp giảm dần theo `giaban` và lấy 3 mẫu máy tính cao cấp nhất.',
    },
  },
};

/**
 * Knowledge Base of Senior SQL Programming Expert for High School Students (Tin học 12 & HSG)
 * Strictly adheres to the exact SQL keyword/topic requested by the student and runs cleanly on all 15 DBs.
 */
function getOfflineSyntaxAnswer(
  prompt: string,
  dbConfig: DatabaseConfig
): OfflineAiResult | null {
  const p = prompt.toLowerCase().trim();
  const traps = getSqlTrapsForDatabase(dbConfig);
  const kwEx = DB_KEYWORD_EXAMPLES[dbConfig.id] || DB_KEYWORD_EXAMPLES.HOC_SINH;

  // =========================================================================
  // PRIORITY 1: Explicit specific SQL keywords/operators (STRICT ADHERENCE!)
  // =========================================================================

  // 1A. NOT EXISTS (must check BEFORE EXISTS!)
  if (/\bnot\s+exists\b/i.test(p)) {
    const formatted = formatSql(kwEx.notExists.sql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn & Ví dụ Toán tử \`NOT EXISTS\`

#### 1. 🎯 Bản chất & Mục đích
Toán tử **\`NOT EXISTS (Subquery)\`** kiểm tra xem truy vấn con có **KHÔNG trả về bất kỳ dòng nào hay không**:
- Trả về **TRUE** nếu Subquery trả về **0 dòng**.
- Trả về **FALSE** ngay khi Subquery tìm thấy **ít nhất 1 dòng khớp** (dừng tìm ngay nên rất tối ưu).
- **Ưu điểm vượt trội so với \`NOT IN\`:** \`NOT EXISTS\` **an toàn 100% với giá trị \`NULL\`** (trong khi \`NOT IN\` sẽ trả về rỗng toàn bộ nếu Subquery chứa bất kỳ 1 giá trị \`NULL\` nào!).

---

#### 2. 📋 Cú pháp chuẩn
\`SELECT ... FROM BangCha a WHERE NOT EXISTS (SELECT 1 FROM BangCon b WHERE b.KhoaNgoai = a.KhoaChinh);\`

---

#### 3. 💡 Ví dụ thực tế dùng \`NOT EXISTS\` chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${kwEx.notExists.task}
\`\`\`sql
${formatted}
\`\`\`

#### 4. 🔍 Giải thích cách chạy
- ${kwEx.notExists.explain}
- Nhấn nút **"Chạy ngay"** phía trên để kiểm chứng trực tiếp trên bảng dữ liệu thật!`;
    return { text, sqlOnly: formatted };
  }

  // 1B. EXISTS (dedicated handler — ALWAYS uses actual EXISTS, NEVER substitutes IN!)
  if (/\bexists\b/i.test(p) && !p.includes('bẫy #6') && !p.includes('bẫy 6') && !p.includes('bay 6')) {
    const formatted = formatSql(kwEx.exists.sql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn & Ví dụ Câu lệnh \`EXISTS\`

#### 1. 🎯 Bản chất & Mục đích
Toán tử **\`EXISTS (Subquery)\`** dùng để **kiểm tra sự tồn tại** của ít nhất một bản ghi thỏa mãn điều kiện trong truy vấn con (Subquery tương quan):
- Nếu Subquery trả về **từ 1 dòng trở lên** ➡️ \`EXISTS\` trả về **TRUE** (giữ lại dòng hiện tại ở truy vấn ngoài).
- Nếu Subquery trả về **0 dòng** ➡️ \`EXISTS\` trả về **FALSE** (loại bỏ dòng hiện tại).
- Trong \`EXISTS (SELECT 1 FROM ...)\`, viết \`SELECT 1\` (hoặc \`SELECT *\`) đều được vì SQL chỉ kiểm tra **có dòng hay không**, không quan tâm giá trị cột bên trong.

---

#### 2. 📋 So sánh nhanh \`EXISTS\` vs \`IN\` (Chuẩn Chuyên gia SQL)
| Tiêu chí | \`EXISTS\` | \`IN\` |
| :--- | :--- | :--- |
| **Cách hoạt động** | Kiểm tra tồn tại từng dòng, thấy 1 dòng khớp là **dừng ngay** | Lấy toàn bộ danh sách kết quả Subquery rồi so sánh |
| **Truy vấn con** | Thường là Subquery tương quan (nối bảng ngoài với bảng trong) | Thường là Subquery độc lập trả về 1 cột |
| **An toàn với \`NULL\`** | **An toàn tuyệt đối** (đặc biệt với \`NOT EXISTS\`) | \`NOT IN\` rất dễ bị bẫy trả về 0 dòng nếu có \`NULL\` |

---

#### 3. 💡 Ví dụ thực tế dùng \`EXISTS\` chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${kwEx.exists.task}
\`\`\`sql
${formatted}
\`\`\`

#### 4. 🔍 Giải thích từng bước
- ${kwEx.exists.explain}
- Bấm **"Chạy ngay"** ở trên để thấy ngay kết quả thực thi chuẩn xác!`;
    return { text, sqlOnly: formatted };
  }

  // 1C. NOT IN (dedicated handler — ALWAYS uses actual NOT IN!)
  if (/\bnot\s+in\b/i.test(p) && !p.includes('bẫy #6') && !p.includes('bẫy 6') && !p.includes('bay 6')) {
    const formatted = formatSql(kwEx.notIn.sql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn & Ví dụ Toán tử \`NOT IN\`

#### 1. 🎯 Bản chất & Lưu ý bẫy NULL
Toán tử **\`NOT IN (...)\`** lọc các dòng có giá trị **không nằm trong** tập hợp hoặc kết quả Subquery.
> ⚠️ **Mẹo Chuyên gia SQL:** Khi dùng \`NOT IN (SELECT col FROM ...)\`, luôn đảm bảo cột bên trong không chứa \`NULL\` (hoặc thêm \`WHERE col IS NOT NULL\`), vì chỉ cần 1 giá trị \`NULL\` xuất hiện trong danh sách, \`NOT IN\` sẽ trả về **0 dòng**!

---

#### 2. 💡 Ví dụ thực tế dùng \`NOT IN\` chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${kwEx.notIn.task}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Giải thích:
- ${kwEx.notIn.explain}`;
    return { text, sqlOnly: formatted };
  }

  // 1D. CASE WHEN
  if (/\bcase\b/i.test(p) || p.includes('case when') || p.includes('phân loại')) {
    const formatted = formatSql(kwEx.caseWhen.sql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn & Ví dụ Biểu thức \`CASE WHEN ... THEN ... ELSE ... END\`

#### 1. 🎯 Bản chất & Mục đích
\`CASE WHEN\` giống như cấu trúc rẽ nhánh \`if ... elif ... else\` trong lập trình, giúp phân loại, gắn nhãn hoặc tính toán theo nhiều trường hợp ngay trong câu lệnh \`SELECT\`.

---

#### 2. 💡 Ví dụ thực tế dùng \`CASE WHEN\` chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${kwEx.caseWhen.task}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Giải thích:
- ${kwEx.caseWhen.explain}`;
    return { text, sqlOnly: formatted };
  }

  // 1E. BETWEEN
  if (/\bbetween\b/i.test(p)) {
    const formatted = formatSql(kwEx.between.sql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn & Ví dụ Toán tử \`BETWEEN ... AND ...\`

#### 1. 🎯 Bản chất
Toán tử \`Cot BETWEEN GiaTriDau AND GiaTriCuoi\` kiểm tra giá trị nằm trong **đoạn đóng** \`[GiaTriDau, GiaTriCuoi]\` (bao gồm cả 2 đầu mút, tương đương \`Cot >= GiaTriDau AND Cot <= GiaTriCuoi\`).

---

#### 2. 💡 Ví dụ thực tế dùng \`BETWEEN\` chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${kwEx.between.task}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Giải thích:
- ${kwEx.between.explain}`;
    return { text, sqlOnly: formatted };
  }

  // 1F. UNION / UNION ALL / INTERSECT / EXCEPT
  if (/\bunion\b|\bintersect\b|\bexcept\b/i.test(p)) {
    const formatted = formatSql(kwEx.union.sql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn & Ví dụ Phép toán Tập hợp (\`UNION\`, \`UNION ALL\`, \`INTERSECT\`, \`EXCEPT\`)

#### 1. 🎯 Bản chất
- **\`UNION\`**: Hợp 2 kết quả \`SELECT\` và **tự động loại bỏ dòng trùng lặp**.
- **\`UNION ALL\`**: Hợp 2 kết quả và **giữ nguyên cả dòng trùng** (chạy nhanh hơn \`UNION\`).
- **\`INTERSECT\`**: Lấy phần **giao** (các dòng xuất hiện ở cả 2 truy vấn).
- **\`EXCEPT\`**: Lấy phần **hiệu** (các dòng có ở truy vấn 1 nhưng không có ở truy vấn 2).
- **Quy tắc bắt buộc:** Cả hai câu \`SELECT\` phải có **cùng số lượng cột** và kiểu dữ liệu tương thích.

---

#### 2. 💡 Ví dụ thực tế dùng \`UNION\` chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${kwEx.union.task}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Giải thích:
- ${kwEx.union.explain}`;
    return { text, sqlOnly: formatted };
  }

  // 1G. WITH / CTE
  if (/\bwith\b|\bcte\b|bảng tạm/i.test(p)) {
    const formatted = formatSql(kwEx.cteWith.sql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn & Ví dụ Bảng tạm CTE (\`WITH ... AS (...)\`)

#### 1. 🎯 Bản chất & Mục đích
**CTE (Common Table Expression)** sử dụng từ khóa \`WITH\` giúp đặt tên cho một truy vấn trung gian, làm câu lệnh SQL phức tạp (nhiều tầng tính toán/gộp nhóm) trở nên mạch lạc, dễ đọc và dễ bảo trì hơn nhiều so với Subquery lồng nhiều lớp.

---

#### 2. 💡 Ví dụ thực tế dùng \`WITH\` chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${kwEx.cteWith.task}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Giải thích:
- ${kwEx.cteWith.explain}`;
    return { text, sqlOnly: formatted };
  }

  // 1H. ORDER BY / LIMIT / OFFSET
  if (/\border\s+by\b|\blimit\b|\boffset\b|sắp xếp|sap xep/i.test(p) && !p.includes('group by') && !p.includes('having')) {
    const formatted = formatSql(kwEx.orderLimit.sql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn & Ví dụ \`ORDER BY\` và \`LIMIT\`

#### 1. 🎯 Bản chất
- **\`ORDER BY Cot ASC\`** (mặc định): Sắp xếp **tăng dần** (nhỏ → lớn, A → Z).
- **\`ORDER BY Cot DESC\`**: Sắp xếp **giảm dần** (lớn → nhỏ, Z → A).
- **\`LIMIT N\`**: Chỉ lấy tối đa **N dòng đầu tiên** sau khi đã sắp xếp (chuyên dùng làm bài Top N cao nhất/thấp nhất).

---

#### 2. 💡 Ví dụ thực tế chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${kwEx.orderLimit.task}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Giải thích:
- ${kwEx.orderLimit.explain}`;
    return { text, sqlOnly: formatted };
  }

  // =========================================================================
  // PRIORITY 2: 6 Classic HSG SQL Traps
  // =========================================================================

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
    p.includes('bẫy 2') ||
    p.includes('bay 2') ||
    p.includes('bẫy #2')
  ) {
    const t2 = traps[1];
    const formatted = formatSql(t2.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #2 — Thống kê cả đối tượng có số lượng = 0 (\`LEFT JOIN\` + \`COUNT\`)

#### 1. 🎯 Bản chất lỗi hay gặp
- ❌ **Cách viết SAI phổ biến:** Dùng \`INNER JOIN\` (hoặc \`JOIN\`) sẽ **loại bỏ hoàn toàn** các đối tượng chưa phát sinh dữ liệu ở bảng phụ (số lượng = 0).
- ❌ **Lỗi phụ cực kỳ nguy hiểm:** Dùng \`LEFT JOIN\` nhưng lại đếm bằng \`COUNT(*)\`! Vì \`LEFT JOIN\` giữ lại 1 dòng chứa giá trị \`NULL\` ở bảng phụ, nên \`COUNT(*)\` đếm luôn dòng \`NULL\` đó thành **1** thay vì **0**!
- ✅ **Cách viết ĐÚNG chuẩn SQL:** Dùng **\`LEFT JOIN\`** kết hợp **\`COUNT(cot_bang_phu)\`** (hàm \`COUNT(ten_cot)\` bỏ qua \`NULL\` và trả về đúng bằng **0**).

---

#### 2. 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t2.taskPrompt}
\`\`\`sql
${formatted}
\`\`\`

#### 3. 🔍 Kết quả đạt được
- ${t2.correctOutcome}`;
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
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #3 — Kết hợp \`AND\` và \`OR\` trong \`WHERE\` (Thiếu dấu ngoặc)

#### 1. 🎯 Bản chất lỗi hay gặp
Trong SQL, toán tử **\`AND\` có độ ưu tiên CAO HƠN toán tử \`OR\`** (giống nhân chia trước, cộng trừ sau).
- ❌ **Cách viết SAI:** \`WHERE Lop = '12A1' OR Lop = '12A2' AND Diem >= 8\` → SQL hiểu thành \`Lop = '12A1' OR (Lop = '12A2' AND Diem >= 8)\`.
- ✅ **Cách viết ĐÚNG:** \`WHERE (Lop = '12A1' OR Lop = '12A2') AND Diem >= 8\`.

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
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #4 — Đếm mã phân biệt với \`COUNT(DISTINCT ...)\`

#### 1. 🎯 Bản chất lỗi hay gặp
- ❌ **Cách viết SAI:** \`COUNT(MaSP)\` → Đếm **tổng số dòng** (bị đếm trùng nhiều lần).
- ✅ **Cách viết ĐÚNG:** \`COUNT(DISTINCT MaSP)\` → Đếm đúng **số mã khác nhau**.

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
    p.includes('bẫy 6') ||
    p.includes('bay 6') ||
    p.includes('bẫy #6')
  ) {
    const t6 = traps[5];
    const formattedIn = formatSql(t6.correctSql);
    const formattedExists = formatSql(kwEx.exists.sql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #6 — Subquery trả về nhiều dòng (\`IN / NOT IN\` và \`EXISTS\`)

#### 1. 🎯 Bản chất lỗi hay gặp
- ❌ **Cách viết SAI:** Dùng dấu \`=\` với Subquery trả về nhiều dòng → MySQL/SQL Server báo lỗi, còn SQLite âm thầm chỉ lấy dòng đầu tiên và bỏ sót toàn bộ dòng còn lại!
- ✅ **Cách viết ĐÚNG:** Dùng **\`IN / NOT IN\`** hoặc **\`EXISTS / NOT EXISTS\`**.

---

#### 2. 💡 Cách 1 — Dùng \`IN\` (Trên CSDL ${dbConfig.name}):
**Đề bài:** ${t6.taskPrompt}
\`\`\`sql
${formattedIn}
\`\`\`

#### 3. 💡 Cách 2 — Dùng \`EXISTS\` (Tối ưu & An toàn với NULL):
**Đề bài:** ${kwEx.exists.task}
\`\`\`sql
${formattedExists}
\`\`\``;
    return { text, sqlOnly: p.includes('exists') ? formattedExists : formattedIn };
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
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #1 & Cú pháp chuẩn \`GROUP BY – HAVING\`

#### 1. 🎯 Bản chất & Mục đích
- **\`GROUP BY\`**: Gom các dòng có giá trị giống nhau thành từng nhóm để tính toán hàm gộp (\`COUNT\`, \`SUM\`, \`AVG\`, \`MIN\`, \`MAX\`).
- **\`HAVING\`**: Lọc các **nhóm** sau khi đã gom nhóm.

> 💡 **Bẫy #1 đề thi HSG:** \`WHERE\` lọc từng dòng **TRƯỚC** khi gom nhóm nên **CẤM chứa hàm gộp**. Muốn lọc theo \`COUNT\`, \`SUM\`, \`AVG\` bắt buộc đặt ở **\`HAVING\`**!

---

#### 2. 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t1.taskPrompt}
\`\`\`sql
${formattedSql}
\`\`\`

#### 3. ⚠️ Quy tắc vàng cần nhớ:
- ❌ **SAI:** \`WHERE AVG(Diem) >= 8.0\` → Lỗi \`misuse of aggregate\`.
- ✅ **ĐÚNG:** \`GROUP BY ... HAVING AVG(Diem) >= 8.0\`.`;

    return { text, sqlOnly: formattedSql };
  }

  // 2. WHERE vs HAVING comparison
  if (
    (p.includes('phân biệt') || p.includes('phan biet') || p.includes('khác nhau') || p.includes('khac nhau')) &&
    (p.includes('where') || p.includes('having'))
  ) {
    const t1 = traps[0];
    const formatted = formatSql(t1.correctSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Phân biệt Mệnh đề \`WHERE\` và \`HAVING\`

| Tiêu chí so sánh | Mệnh đề \`WHERE\` | Mệnh đề \`HAVING\` |
| :--- | :--- | :--- |
| **Đối tượng áp dụng** | Lọc từng **hàng dữ liệu riêng lẻ** | Lọc trên từng **nhóm dữ liệu** sau khi gom nhóm |
| **Thời điểm thực thi** | Chạy **TRƯỚC** \`GROUP BY\` | Chạy **SAU** \`GROUP BY\` |
| **Sử dụng hàm gộp** | **KHÔNG ĐƯỢC PHÉP** (\`COUNT\`, \`SUM\`, \`AVG\`...) | **ĐƯỢC PHÉP** và chuyên dùng với hàm gộp |

---

#### 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t1.taskPrompt}
\`\`\`sql
${formatted}
\`\`\``;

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
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn Cú pháp Lệnh \`JOIN\` & \`LEFT JOIN\`

#### 1. 🎯 Bản chất & Mục đích
- **\`INNER JOIN\` (hoặc \`JOIN\`)**: Chỉ giữ các dòng khớp nhau ở **cả hai bảng**.
- **\`LEFT JOIN\`**: Giữ **toàn bộ dòng bảng bên trái**, dòng nào không khớp ở bảng phải sẽ điền \`NULL\` (bắt buộc dùng khi thống kê cả đối tượng có số lượng = 0 — Bẫy #2!).

---

#### 2. 💡 Ví dụ chuẩn \`LEFT JOIN\` + \`COUNT(cot_bang_phu)\` chạy ngay trên CSDL ${dbConfig.name}
**Đề bài:** ${t2.taskPrompt}
\`\`\`sql
${formatted}
\`\`\``;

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
    } else if (dbConfig.id === 'CSDL_MAYTINH') {
      exampleSql = `SELECT mamt, tenmt, hang, giaban\nFROM MAYTINH\nWHERE tenmt LIKE 'Dell%';`;
      likeExplain = `Tìm tất cả các mẫu máy tính có tên bắt đầu bằng "Dell".`;
    } else {
      exampleSql = dbConfig.sampleQueries[0]?.sql || `SELECT * FROM ${dbConfig.name};`;
      likeExplain = `Ví dụ truy vấn mẫu sẵn sàng chạy trên CSDL ${dbConfig.name}.`;
    }

    const formatted = formatSql(exampleSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn Toán tử \`LIKE\` & Ký tự đại diện

- **Dấu phần trăm (\`%\`)**: Đại diện cho **0, 1 hoặc nhiều ký tự bất kỳ**.
- **Dấu gạch dưới (\`_\`)**: Đại diện cho **đúng duy nhất 1 ký tự bất kỳ**.

#### 💡 Ví dụ chạy ngay trên CSDL ${dbConfig.name}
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
    } else if (dbConfig.id === 'CSDL_MAYTINH') {
      exampleSql = `UPDATE MAYTINH\nSET giaban = giaban - 500000\nWHERE mamt = 'MT01';`;
    } else {
      exampleSql = dbConfig.sampleQueries[0]?.sql || `SELECT 1;`;
    }

    const formatted = formatSql(exampleSql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn Cú pháp Lệnh \`UPDATE\`

#### 💡 Ví dụ chạy ngay trên CSDL ${dbConfig.name}
\`\`\`sql
${formatted}
\`\`\`

#### ⚠️ CẢNH BÁO:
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
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Hướng dẫn Cú pháp Lệnh \`DELETE\`

#### 💡 Ví dụ minh họa (${dbConfig.name})
\`\`\`sql
${formatted}
\`\`\`

#### ⚠️ CẢNH BÁO:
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

1. **\`COUNT(*)\` / \`COUNT(Cot)\` / \`COUNT(DISTINCT Cot)\`**: Đếm dòng / đếm khác NULL / đếm phân biệt.
2. **\`SUM(Cot)\`**: Tính tổng cột số.
3. **\`AVG(Cot)\`**: Tính trung bình cộng.
4. **\`MAX(Cot)\`**: Giá trị lớn nhất.
5. **\`MIN(Cot)\`**: Giá trị nhỏ nhất.

#### 💡 Ví dụ chạy ngay trên CSDL ${dbConfig.name}
\`\`\`sql
${formatted}
\`\`\``;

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
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Bẫy #5 — Kiểm tra Giá trị Rỗng (\`NULL\`) & Toán tử \`IS NULL\`

- ❌ **VIẾT SAI:** \`WHERE NgayTra = NULL;\` hoặc \`WHERE NgayTra != NULL;\` → SQLite không báo lỗi nhưng **luôn trả về 0 dòng**!
- ✅ **VIẾT ĐÚNG:** \`WHERE NgayTra IS NULL;\` hoặc \`WHERE NgayTra IS NOT NULL;\`.

#### 💡 Ví dụ ĐÚNG chạy ngay trên CSDL ${dbConfig.name}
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

- **Khóa chính (PRIMARY KEY - PK):** Định danh **duy nhất** mỗi bản ghi trong bảng (**Duy nhất** & **Không rỗng NOT NULL**).
- **Khóa ngoại (FOREIGN KEY - FK):** Là cột tham chiếu đến Khóa chính của bảng khác để đảm bảo **toàn vẹn tham chiếu** giữa các bảng.`;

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
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Cấu trúc & Thứ tự chuẩn của Câu lệnh \`SELECT\`

#### 1. 📋 Thứ tự viết lệnh chuẩn:
\`SELECT [DISTINCT] ... FROM ... [JOIN ...] [WHERE ...] [GROUP BY ...] [HAVING ...] [ORDER BY ...] [LIMIT ...];\`

#### 2. 🧠 Thứ tự thực thi thực tế:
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

  // 1. Check if student is asking about SQL syntax, specific keywords (EXISTS, NOT EXISTS, CASE, UNION, etc.), or 6 HSG traps
  const syntaxAnswer = getOfflineSyntaxAnswer(prompt, dbConfig);
  if (syntaxAnswer) {
    return syntaxAnswer;
  }

  // 2. Smart Vietnamese Text-to-SQL parser for HOC_SINH (avoids wrong sample matches!)
  if (dbConfig.id === 'HOC_SINH') {
    const conds: string[] = [];
    const explainParts: string[] = [];

    // Gender (use Unicode-safe boundaries since \b does not treat Vietnamese diacritics like 'ữ' as \w)
    const hasNu = /(?:^|[\s,.;:!?()'"-])(?:nữ|nu)(?=$|[\s,.;:!?()'"-])/.test(pLower);
    const hasNam = /(?:^|[\s,.;:!?()'"-])nam(?=$|[\s,.;:!?()'"-])/.test(pLower);
    if (hasNu && !hasNam) {
      conds.push(`GT = 'Nữ'`);
      explainParts.push(`giới tính Nữ (\`GT = 'Nữ'\`)`);
    } else if (hasNam && !hasNu) {
      conds.push(`GT = 'Nam'`);
      explainParts.push(`giới tính Nam (\`GT = 'Nam'\`)`);
    }

    // Group (tổ X)
    const toMatch = pLower.match(/tổ\s*(\d+)/i);
    if (toMatch) {
      conds.push(`To_hoc = ${toMatch[1]}`);
      explainParts.push(`thuộc tổ ${toMatch[1]} (\`To_hoc = ${toMatch[1]}\`)`);
    }

    // DoanVien
    if (pLower.includes('chưa vào đoàn') || pLower.includes('không phải đoàn viên') || pLower.includes('chưa là đoàn viên')) {
      conds.push(`DoanVien = 0`);
      explainParts.push(`chưa vào Đoàn (\`DoanVien = 0\`)`);
    } else if (pLower.includes('đã vào đoàn') || pLower.includes('là đoàn viên')) {
      conds.push(`DoanVien = 1`);
      explainParts.push(`là Đoàn viên (\`DoanVien = 1\`)`);
    }

    // Diem Van condition
    const vanMatch = pLower.match(/(?:điểm\s+)?văn\s*(từ|>=|>|<=|<|=|trên|dưới|nhỏ hơn|lớn hơn)?\s*(\d+(?:[.,]\d+)?)/i);
    if (vanMatch) {
      const val = vanMatch[2].replace(',', '.');
      const kw = (vanMatch[1] || '').toLowerCase();
      const op =
        kw === '>' || kw === 'trên' || kw === 'lớn hơn'
          ? '>'
          : kw === '<' || kw === 'dưới' || kw === 'nhỏ hơn'
          ? '<'
          : kw === '<='
          ? '<='
          : kw === '='
          ? '='
          : '>=';
      conds.push(`Van ${op} ${val}`);
      explainParts.push(`điểm Văn ${op} ${val}`);
    }

    // Diem Toan condition
    const toanMatch = pLower.match(/(?:điểm\s+)?toán\s*(từ|>=|>|<=|<|=|trên|dưới|nhỏ hơn|lớn hơn)?\s*(\d+(?:[.,]\d+)?)/i);
    if (toanMatch) {
      const val = toanMatch[2].replace(',', '.');
      const kw = (toanMatch[1] || '').toLowerCase();
      const op =
        kw === '>' || kw === 'trên' || kw === 'lớn hơn'
          ? '>'
          : kw === '<' || kw === 'dưới' || kw === 'nhỏ hơn'
          ? '<'
          : kw === '<='
          ? '<='
          : kw === '='
          ? '='
          : '>=';
      conds.push(`Toan ${op} ${val}`);
      explainParts.push(`điểm Toán ${op} ${val}`);
    }

    // Average of both Toán and Văn by group
    if ((pLower.includes('trung bình') || pLower.includes('tb')) && pLower.includes('từng tổ')) {
      const sql = formatSql(
        `SELECT To_hoc, COUNT(*) AS SoHS, ROUND(AVG(Toan), 2) AS TB_Toan, ROUND(AVG(Van), 2) AS TB_Van\nFROM HOC_SINH\nGROUP BY To_hoc\nORDER BY To_hoc;`
      );
      return {
        text: `### 🎓 [Chuyên gia cấp cao SQL]: Tính điểm trung bình Toán & Văn theo từng tổ\n\n\`\`\`sql\n${sql}\n\`\`\`\n\n- Gom nhóm theo \`To_hoc\` và dùng hàm \`AVG(Toan)\`, \`AVG(Van)\` kèm \`ROUND(..., 2)\` để làm tròn 2 chữ số thập phân.`,
        sqlOnly: sql,
      };
    }

    if (conds.length > 0) {
      const sql = formatSql(
        `SELECT MaSo, HoDem, Ten, GT, To_hoc, Toan, Van, DoanVien\nFROM HOC_SINH\nWHERE ${conds.join(' AND ')};`
      );
      return {
        text: `### 🎓 [Chuyên gia cấp cao SQL]: Lời giải câu lệnh SQL\n\n**Yêu cầu:** "${prompt}"\n\n\`\`\`sql\n${sql}\n\`\`\`\n\n#### 🔍 Giải thích logic:\n- Lọc các học sinh trong bảng \`HOC_SINH\` thỏa mãn đồng thời: ${explainParts.join(', ')}.\n- Nhấn **"Chạy ngay"** để xem ngay bảng kết quả thực tế!`,
        sqlOnly: sql,
      };
    }
  }

  // 3. Try strict matching against predefined sample queries (require high keyword overlap, never loose 2-word overlap)
  const stopWords = new Set(['tìm', 'các', 'của', 'có', 'và', 'trong', 'bảng', 'hãy', 'cho', 'liệt', 'kê', 'danh', 'sách', 'học', 'sinh', 'điểm', 'từ', 'trở', 'lên', 'những', 'theo', 'với']);
  const promptKeywords = pLower.split(/[\s,.;:!?()]+/).filter(w => w.length > 1 && !stopWords.has(w));
  let bestSample: { sample: DatabaseConfig['sampleQueries'][number]; score: number } | null = null;
  for (const sample of dbConfig.sampleQueries) {
    const titleLower = sample.title.toLowerCase();
    if (titleLower === pLower) {
      bestSample = { sample, score: 1 };
      break;
    }
    if (promptKeywords.length >= 3) {
      const matched = promptKeywords.filter(w => titleLower.includes(w)).length;
      const ratio = matched / promptKeywords.length;
      if (ratio >= 0.75 && (!bestSample || ratio > bestSample.score)) {
        bestSample = { sample, score: ratio };
      }
    }
  }
  if (bestSample) {
    const formatted = formatSql(bestSample.sample.sql);
    const text = `### 🎓 [Chuyên gia cấp cao SQL]: Lời giải câu lệnh SQL

**Yêu cầu:** "${prompt}"

\`\`\`sql
${formatted}
\`\`\`

#### 🔍 Giải thích logic thực thi:
- **Mục đích:** ${bestSample.sample.explanation}
- **Độ khó:** Mức độ **${bestSample.sample.difficulty}** theo chuẩn chương trình Tin học 12.
- **Cách áp dụng:** Bạn có thể nhấn nút **"Chèn vào Editor"** hoặc **"Chạy ngay"** để kiểm tra bảng kết quả lập tức!`;
    return { text, sqlOnly: formatted };
  }

  // 4. Extract available tables and columns from DDL
  const tableMatches = Array.from(dbConfig.ddl.matchAll(/CREATE\s+TABLE\s+([A-Za-z0-9_]+)\s*\(([\s\S]*?)\);/gi));
  const tables = tableMatches.map(m => ({
    name: m[1],
    columns: m[2]
      .split('\n')
      .map(line => line.trim().split(/\s+/)[0])
      .filter(col => col && !['PRIMARY', 'FOREIGN', 'CONSTRAINT', ')'].includes(col.toUpperCase())),
  }));

  const mainTable = tables[0]?.name || 'DATA';

  // 5. Heuristic generation based on high school query patterns
  let generatedSql = '';
  let rationale = '';

  if (pLower.includes('đếm') || pLower.includes('bao nhiêu') || pLower.includes('thống kê số')) {
    generatedSql = `SELECT COUNT(*) AS Tong_So\nFROM ${mainTable};`;
    rationale = `Sử dụng hàm gộp COUNT(*) từ bảng ${mainTable} để đếm tổng số lượng bản ghi thỏa mãn.`;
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
