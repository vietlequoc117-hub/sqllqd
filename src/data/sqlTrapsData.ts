import { DatabaseConfig, DatabaseId } from '../types';

export interface SqlTrapItem {
  tt: 1 | 2 | 3 | 4 | 5 | 6;
  situation: string;
  commonMistake: string;
  standardFix: string;
  coreExplanation: string;
  taskPrompt: string;
  wrongSql: string;
  wrongOutcome: string;
  correctSql: string;
  correctOutcome: string;
}

interface DbTrapTemplates {
  trap1: { taskPrompt: string; wrongSql: string; wrongOutcome: string; correctSql: string; correctOutcome: string };
  trap2: { taskPrompt: string; wrongSql: string; wrongOutcome: string; correctSql: string; correctOutcome: string };
  trap3: { taskPrompt: string; wrongSql: string; wrongOutcome: string; correctSql: string; correctOutcome: string };
  trap4: { taskPrompt: string; wrongSql: string; wrongOutcome: string; correctSql: string; correctOutcome: string };
  trap5: { taskPrompt: string; wrongSql: string; wrongOutcome: string; correctSql: string; correctOutcome: string };
  trap6: { taskPrompt: string; wrongSql: string; wrongOutcome: string; correctSql: string; correctOutcome: string };
}

const DB_TRAP_TEMPLATES: Record<DatabaseId, DbTrapTemplates> = {
  HOC_SINH: {
    trap1: {
      taskPrompt: 'Tìm các tổ học có điểm trung bình môn Toán từ 8.0 trở lên.',
      wrongSql: `SELECT To_hoc, ROUND(AVG(Toan), 2) AS TB_Toan\nFROM HOC_SINH\nWHERE AVG(Toan) >= 8.0\nGROUP BY To_hoc;`,
      wrongOutcome: 'Báo lỗi SQLite: misuse of aggregate: AVG() — không chạy được!',
      correctSql: `SELECT To_hoc, ROUND(AVG(Toan), 2) AS TB_Toan\nFROM HOC_SINH\nGROUP BY To_hoc\nHAVING AVG(Toan) >= 8.0;`,
      correctOutcome: 'Chạy thành công, trả về đúng các tổ có TB môn Toán >= 8.0.',
    },
    trap2: {
      taskPrompt: 'Thống kê số học sinh của TẤT CẢ 4 tổ (Tổ 1 → Tổ 4), kể cả tổ có 0 học sinh.',
      wrongSql: `WITH DS_TO(To_hoc) AS (VALUES (1), (2), (3), (4))\nSELECT t.To_hoc, COUNT(h.MaSo) AS SoHS\nFROM DS_TO t\nINNER JOIN HOC_SINH h ON t.To_hoc = h.To_hoc\nGROUP BY t.To_hoc;`,
      wrongOutcome: 'Bị mất dòng Tổ 4 (hoặc tổ chưa có HS) vì INNER JOIN loại bỏ dòng không khớp.',
      correctSql: `WITH DS_TO(To_hoc) AS (VALUES (1), (2), (3), (4))\nSELECT t.To_hoc, COUNT(h.MaSo) AS SoHS\nFROM DS_TO t\nLEFT JOIN HOC_SINH h ON t.To_hoc = h.To_hoc\nGROUP BY t.To_hoc;`,
      correctOutcome: 'Giữ đủ cả 4 tổ; tổ không có học sinh hiển thị đúng SoHS = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm học sinh thuộc Tổ 1 HOẶC Tổ 2 VÀ có điểm Toán >= 8.0.',
      wrongSql: `SELECT MaSo, HoDem, Ten, To_hoc, Toan\nFROM HOC_SINH\nWHERE To_hoc = 1 OR To_hoc = 2 AND Toan >= 8.0;`,
      wrongOutcome: 'Sai logic! SQL hiểu là To_hoc = 1 OR (To_hoc = 2 AND Toan >= 8.0) nên lọt cả HS Tổ 1 điểm < 8.0.',
      correctSql: `SELECT MaSo, HoDem, Ten, To_hoc, Toan\nFROM HOC_SINH\nWHERE (To_hoc = 1 OR To_hoc = 2) AND Toan >= 8.0;`,
      correctOutcome: 'Đúng logic! Chỉ lấy học sinh Tổ 1 hoặc Tổ 2 có điểm Toán >= 8.0.',
    },
    trap4: {
      taskPrompt: 'Đếm số tổ học KHÁC NHAU có trong bảng HOC_SINH.',
      wrongSql: `SELECT COUNT(To_hoc) AS SoTo_BiTrung\nFROM HOC_SINH;`,
      wrongOutcome: 'Bị đếm trùng tất cả học sinh thay vì số tổ phân biệt!',
      correctSql: `SELECT COUNT(DISTINCT To_hoc) AS SoTo_PhanBiet\nFROM HOC_SINH;`,
      correctOutcome: 'Trả về đúng số lượng tổ học khác nhau trong lớp.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các học sinh ĐÃ có thông tin địa chỉ (DiaChi không rỗng).',
      wrongSql: `SELECT MaSo, HoDem, Ten, DiaChi\nFROM HOC_SINH\nWHERE DiaChi != NULL;`,
      wrongOutcome: 'Không báo lỗi nhưng kết quả LUÔN RỖNG (0 dòng) vì so sánh != NULL!',
      correctSql: `SELECT MaSo, HoDem, Ten, DiaChi\nFROM HOC_SINH\nWHERE DiaChi IS NOT NULL;`,
      correctOutcome: 'Trả về đầy đủ danh sách học sinh có địa chỉ hợp lệ.',
    },
    trap6: {
      taskPrompt: 'Tìm tất cả học sinh cùng tổ với các bạn đạt điểm Toán >= 9.0.',
      wrongSql: `SELECT MaSo, HoDem, Ten, To_hoc, Toan\nFROM HOC_SINH\nWHERE To_hoc = (\n  SELECT DISTINCT To_hoc\n  FROM HOC_SINH\n  WHERE Toan >= 9.0\n);`,
      wrongOutcome: 'Subquery trả về nhiều tổ! Dùng dấu = chỉ lấy 1 tổ đầu tiên, bỏ sót các tổ còn lại.',
      correctSql: `SELECT MaSo, HoDem, Ten, To_hoc, Toan\nFROM HOC_SINH\nWHERE To_hoc IN (\n  SELECT DISTINCT To_hoc\n  FROM HOC_SINH\n  WHERE Toan >= 9.0\n);`,
      correctOutcome: 'Dùng IN lấy đầy đủ tất cả học sinh thuộc mọi tổ có bạn đạt Toán >= 9.0.',
    },
  },

  CSDL_QLLUONG: {
    trap1: {
      taskPrompt: 'Tìm các đơn vị (MADV) có hệ số lương trung bình từ 4.0 trở lên.',
      wrongSql: `SELECT MADV, ROUND(AVG(HSLUONG), 2) AS HSL_TB\nFROM BANGLUONG\nWHERE AVG(HSLUONG) >= 4.0\nGROUP BY MADV;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: AVG().',
      correctSql: `SELECT MADV, ROUND(AVG(HSLUONG), 2) AS HSL_TB\nFROM BANGLUONG\nGROUP BY MADV\nHAVING AVG(HSLUONG) >= 4.0;`,
      correctOutcome: 'Trả về chính xác các đơn vị có hệ số lương TB >= 4.0.',
    },
    trap2: {
      taskPrompt: 'Thống kê số nhân viên có NGAYCONG >= 26 theo TẤT CẢ các đơn vị (kể cả đơn vị có 0 người).',
      wrongSql: `SELECT dv.MADV, dv.TENDV, COUNT(bl.MANV) AS SoNV_ChamChi\nFROM DMDV dv\nINNER JOIN BANGLUONG bl ON dv.MADV = bl.MADV AND bl.NGAYCONG >= 26\nGROUP BY dv.MADV, dv.TENDV;`,
      wrongOutcome: 'Mất các đơn vị (03, 05) có 0 nhân viên đạt >= 26 ngày công.',
      correctSql: `SELECT dv.MADV, dv.TENDV, COUNT(bl.MANV) AS SoNV_ChamChi\nFROM DMDV dv\nLEFT JOIN BANGLUONG bl ON dv.MADV = bl.MADV AND bl.NGAYCONG >= 26\nGROUP BY dv.MADV, dv.TENDV;`,
      correctOutcome: 'Giữ đủ 5 đơn vị, hiển thị đúng số lượng = 0 cho đơn vị 03 và 05.',
    },
    trap3: {
      taskPrompt: 'Tìm nhân viên thuộc đơn vị 01 HOẶC 02 VÀ có NGAYCONG >= 27.',
      wrongSql: `SELECT MANV, HOTEN, MADV, NGAYCONG\nFROM BANGLUONG\nWHERE MADV = '01' OR MADV = '02' AND NGAYCONG >= 27;`,
      wrongOutcome: 'Sai logic! Lọt cả nhân viên đơn vị 01 có NGAYCONG = 17 và 26.',
      correctSql: `SELECT MANV, HOTEN, MADV, NGAYCONG\nFROM BANGLUONG\nWHERE (MADV = '01' OR MADV = '02') AND NGAYCONG >= 27;`,
      correctOutcome: 'Lọc đúng chỉ những nhân viên đơn vị 01 hoặc 02 có NGAYCONG >= 27.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã đơn vị PHÂN BIỆT đang có nhân viên trong bảng BANGLUONG.',
      wrongSql: `SELECT COUNT(MADV) AS SoDV_BiTrung\nFROM BANGLUONG;`,
      wrongOutcome: 'Trả về 9 (đếm trùng theo từng nhân viên) thay vì 5 đơn vị!',
      correctSql: `SELECT COUNT(DISTINCT MADV) AS SoDV_PhanBiet\nFROM BANGLUONG;`,
      correctOutcome: 'Trả về chính xác 5 mã đơn vị phân biệt.',
    },
    trap5: {
      taskPrompt: 'Liệt kê nhân viên đã có thông tin địa chỉ (DIACHI không rỗng).',
      wrongSql: `SELECT MANV, HOTEN, DIACHI\nFROM BANGLUONG\nWHERE DIACHI != NULL;`,
      wrongOutcome: 'Trả về 0 dòng vì so sánh != NULL luôn sai!',
      correctSql: `SELECT MANV, HOTEN, DIACHI\nFROM BANGLUONG\nWHERE DIACHI IS NOT NULL;`,
      correctOutcome: 'Trả về đầy đủ 9 nhân viên có địa chỉ.',
    },
    trap6: {
      taskPrompt: 'Tìm các đơn vị có nhân viên làm việc ở THUẬN AN hoặc TÂN UYÊN.',
      wrongSql: `SELECT MADV, TENDV, DIACHI\nFROM DMDV\nWHERE MADV = (\n  SELECT DISTINCT MADV\n  FROM BANGLUONG\n  WHERE DIACHI IN ('THUẬN AN', 'TÂN UYÊN')\n);`,
      wrongOutcome: 'Subquery trả về nhiều MADV (01, 02, 03), dấu = chỉ lấy 1 đơn vị đầu tiên!',
      correctSql: `SELECT MADV, TENDV, DIACHI\nFROM DMDV\nWHERE MADV IN (\n  SELECT DISTINCT MADV\n  FROM BANGLUONG\n  WHERE DIACHI IN ('THUẬN AN', 'TÂN UYÊN')\n);`,
      correctOutcome: 'Dùng IN trả về đầy đủ cả 3 đơn vị (01, 02, 03).',
    },
  },

  KINH_DOANH: {
    trap1: {
      taskPrompt: 'Tìm các mặt hàng có tổng số lượng bán ra từ 5 sản phẩm trở lên.',
      wrongSql: `SELECT Ma_mat_hang, SUM(So_luong) AS TongSL\nFROM HOA_DON\nWHERE SUM(So_luong) >= 5\nGROUP BY Ma_mat_hang;`,
      wrongOutcome: 'Báo lỗi: misuse of aggregate: SUM().',
      correctSql: `SELECT Ma_mat_hang, SUM(So_luong) AS TongSL\nFROM HOA_DON\nGROUP BY Ma_mat_hang\nHAVING SUM(So_luong) >= 5;`,
      correctOutcome: 'Trả về đúng các mặt hàng bán từ 5 sản phẩm trở lên.',
    },
    trap2: {
      taskPrompt: 'Thống kê số đơn hàng của TẤT CẢ khách hàng (kể cả khách hàng có 0 đơn).',
      wrongSql: `SELECT kh.Ma_khach_hang, kh.Ho_ten, COUNT(hd.So_don) AS SoDon\nFROM KHACH_HANG kh\nINNER JOIN HOA_DON hd ON kh.Ma_khach_hang = hd.Ma_khach_hang\nGROUP BY kh.Ma_khach_hang, kh.Ho_ten;`,
      wrongOutcome: 'INNER JOIN làm mất khách hàng chưa từng mua đơn nào.',
      correctSql: `SELECT kh.Ma_khach_hang, kh.Ho_ten, COUNT(hd.So_don) AS SoDon\nFROM KHACH_HANG kh\nLEFT JOIN HOA_DON hd ON kh.Ma_khach_hang = hd.Ma_khach_hang\nGROUP BY kh.Ma_khach_hang, kh.Ho_ten;`,
      correctOutcome: 'Giữ lại toàn bộ khách hàng, khách chưa mua có SoDon = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm các hóa đơn của khách KH01 HOẶC KH02 VÀ có So_luong >= 3.',
      wrongSql: `SELECT So_don, Ma_khach_hang, Ma_mat_hang, So_luong\nFROM HOA_DON\nWHERE Ma_khach_hang = 'KH01' OR Ma_khach_hang = 'KH02' AND So_luong >= 3;`,
      wrongOutcome: 'Thiếu ngoặc làm lọt các đơn của KH01 dù So_luong < 3!',
      correctSql: `SELECT So_don, Ma_khach_hang, Ma_mat_hang, So_luong\nFROM HOA_DON\nWHERE (Ma_khach_hang = 'KH01' OR Ma_khach_hang = 'KH02') AND So_luong >= 3;`,
      correctOutcome: 'Lọc chuẩn xác các đơn của KH01 hoặc KH02 có số lượng >= 3.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã mặt hàng PHÂN BIỆT đã được bán trong bảng HOA_DON.',
      wrongSql: `SELECT COUNT(Ma_mat_hang) AS SoMH_BiTrung\nFROM HOA_DON;`,
      wrongOutcome: 'Đếm trùng nhiều lần cùng một mặt hàng xuất hiện ở nhiều hóa đơn.',
      correctSql: `SELECT COUNT(DISTINCT Ma_mat_hang) AS SoMH_PhanBiet\nFROM HOA_DON;`,
      correctOutcome: 'Trả về đúng số mã mặt hàng khác nhau đã bán.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các hóa đơn đã có ngày giao hàng (Ngay_giao_hang không rỗng).',
      wrongSql: `SELECT So_don, Ma_khach_hang, Ngay_giao_hang\nFROM HOA_DON\nWHERE Ngay_giao_hang != NULL;`,
      wrongOutcome: 'Kết quả luôn rỗng (0 dòng) vì dùng != NULL.',
      correctSql: `SELECT So_don, Ma_khach_hang, Ngay_giao_hang\nFROM HOA_DON\nWHERE Ngay_giao_hang IS NOT NULL;`,
      correctOutcome: 'Trả về đầy đủ các hóa đơn đã có ngày giao hàng.',
    },
    trap6: {
      taskPrompt: 'Tìm các mặt hàng đã được mua bởi khách hàng có địa chỉ ở Hà Nội hoặc Đà Nẵng.',
      wrongSql: `SELECT Ma_mat_hang, Ten_mat_hang, Don_gia\nFROM MAT_HANG\nWHERE Ma_mat_hang = (\n  SELECT hd.Ma_mat_hang\n  FROM HOA_DON hd\n  JOIN KHACH_HANG kh ON hd.Ma_khach_hang = kh.Ma_khach_hang\n  WHERE kh.Dia_chi IN ('Hà Nội', 'Đà Nẵng')\n);`,
      wrongOutcome: 'Subquery trả về nhiều Ma_mat_hang, dấu = chỉ lấy duy nhất 1 mặt hàng!',
      correctSql: `SELECT Ma_mat_hang, Ten_mat_hang, Don_gia\nFROM MAT_HANG\nWHERE Ma_mat_hang IN (\n  SELECT hd.Ma_mat_hang\n  FROM HOA_DON hd\n  JOIN KHACH_HANG kh ON hd.Ma_khach_hang = kh.Ma_khach_hang\n  WHERE kh.Dia_chi IN ('Hà Nội', 'Đà Nẵng')\n);`,
      correctOutcome: 'Dùng IN trả về đầy đủ tất cả các mặt hàng thỏa mãn.',
    },
  },

  HOC_TAP: {
    trap1: {
      taskPrompt: 'Tìm các học sinh có điểm trung bình từ 8.0 trở lên.',
      wrongSql: `SELECT Ma_hoc_sinh, ROUND(AVG(Diem_so), 2) AS DiemTB\nFROM BANG_DIEM\nWHERE AVG(Diem_so) >= 8.0\nGROUP BY Ma_hoc_sinh;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: AVG().',
      correctSql: `SELECT Ma_hoc_sinh, ROUND(AVG(Diem_so), 2) AS DiemTB\nFROM BANG_DIEM\nGROUP BY Ma_hoc_sinh\nHAVING AVG(Diem_so) >= 8.0;`,
      correctOutcome: 'Trả về chính xác các học sinh có điểm trung bình >= 8.0.',
    },
    trap2: {
      taskPrompt: 'Thống kê số bài kiểm tra đạt điểm >= 9.0 của TẤT CẢ học sinh (kể cả HS có 0 bài).',
      wrongSql: `SELECT hs.Ma_hoc_sinh, hs.Ho_dem, hs.Ten, COUNT(bd.ID) AS SoBaiGioi\nFROM HOC_SINH hs\nINNER JOIN BANG_DIEM bd ON hs.Ma_hoc_sinh = bd.Ma_hoc_sinh AND bd.Diem_so >= 9.0\nGROUP BY hs.Ma_hoc_sinh, hs.Ho_dem, hs.Ten;`,
      wrongOutcome: 'Mất các học sinh chưa có bài kiểm tra nào >= 9.0.',
      correctSql: `SELECT hs.Ma_hoc_sinh, hs.Ho_dem, hs.Ten, COUNT(bd.ID) AS SoBaiGioi\nFROM HOC_SINH hs\nLEFT JOIN BANG_DIEM bd ON hs.Ma_hoc_sinh = bd.Ma_hoc_sinh AND bd.Diem_so >= 9.0\nGROUP BY hs.Ma_hoc_sinh, hs.Ho_dem, hs.Ten;`,
      correctOutcome: 'Giữ đủ toàn bộ học sinh, bạn chưa có bài >= 9.0 hiện SoBaiGioi = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm các bài kiểm tra môn TOAN HOẶC TIN VÀ có Diem_so >= 8.5.',
      wrongSql: `SELECT Ma_hoc_sinh, Ma_mon_hoc, Diem_so\nFROM BANG_DIEM\nWHERE Ma_mon_hoc = 'TOAN' OR Ma_mon_hoc = 'TIN' AND Diem_so >= 8.5;`,
      wrongOutcome: 'Thiếu ngoặc làm lọt cả bài môn TOAN có điểm < 8.5!',
      correctSql: `SELECT Ma_hoc_sinh, Ma_mon_hoc, Diem_so\nFROM BANG_DIEM\nWHERE (Ma_mon_hoc = 'TOAN' OR Ma_mon_hoc = 'TIN') AND Diem_so >= 8.5;`,
      correctOutcome: 'Chỉ lấy bài môn TOAN hoặc TIN đạt từ 8.5 điểm trở lên.',
    },
    trap4: {
      taskPrompt: 'Đếm số môn học PHÂN BIỆT đã có điểm trong bảng BANG_DIEM.',
      wrongSql: `SELECT COUNT(Ma_mon_hoc) AS SoMon_BiTrung\nFROM BANG_DIEM;`,
      wrongOutcome: 'Đếm trùng tất cả dòng điểm thay vì số môn học khác nhau.',
      correctSql: `SELECT COUNT(DISTINCT Ma_mon_hoc) AS SoMon_PhanBiet\nFROM BANG_DIEM;`,
      correctOutcome: 'Trả về chính xác số lượng môn học phân biệt.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các dòng điểm đã có giá trị Diem_so hợp lệ (không NULL).',
      wrongSql: `SELECT ID, Ma_hoc_sinh, Ma_mon_hoc, Diem_so\nFROM BANG_DIEM\nWHERE Diem_so != NULL;`,
      wrongOutcome: 'Kết quả luôn rỗng (0 dòng) vì dùng != NULL.',
      correctSql: `SELECT ID, Ma_hoc_sinh, Ma_mon_hoc, Diem_so\nFROM BANG_DIEM\nWHERE Diem_so IS NOT NULL;`,
      correctOutcome: 'Hiển thị đầy đủ các bản ghi điểm hợp lệ.',
    },
    trap6: {
      taskPrompt: 'Tìm thông tin các học sinh có ít nhất một môn đạt điểm >= 9.0.',
      wrongSql: `SELECT Ma_hoc_sinh, Ho_dem, Ten\nFROM HOC_SINH\nWHERE Ma_hoc_sinh = (\n  SELECT Ma_hoc_sinh\n  FROM BANG_DIEM\n  WHERE Diem_so >= 9.0\n);`,
      wrongOutcome: 'Dùng dấu = chỉ giữ lại 1 học sinh duy nhất, bỏ sót các bạn khác!',
      correctSql: `SELECT Ma_hoc_sinh, Ho_dem, Ten\nFROM HOC_SINH\nWHERE Ma_hoc_sinh IN (\n  SELECT Ma_hoc_sinh\n  FROM BANG_DIEM\n  WHERE Diem_so >= 9.0\n);`,
      correctOutcome: 'Dùng IN hiển thị đầy đủ mọi học sinh đạt điểm >= 9.0.',
    },
  },

  QL_XE: {
    trap1: {
      taskPrompt: 'Tìm các mã xe có tổng số lượng bán >= 2 chiếc.',
      wrongSql: `SELECT MaXe, SUM(SoLuong) AS TongBan\nFROM HOA_DON\nWHERE SUM(SoLuong) >= 2\nGROUP BY MaXe;`,
      wrongOutcome: 'Báo lỗi: misuse of aggregate: SUM().',
      correctSql: `SELECT MaXe, SUM(SoLuong) AS TongBan\nFROM HOA_DON\nGROUP BY MaXe\nHAVING SUM(SoLuong) >= 2;`,
      correctOutcome: 'Trả về đúng các mẫu xe bán từ 2 chiếc trở lên.',
    },
    trap2: {
      taskPrompt: 'Thống kê số hóa đơn bán của TẤT CẢ các xe (kể cả xe chưa bán được hóa đơn nào = 0).',
      wrongSql: `SELECT x.MaXe, x.TenXe, COUNT(hd.SoHD) AS SoHoaDon\nFROM DANH_MUC_XE x\nINNER JOIN HOA_DON hd ON x.MaXe = hd.MaXe\nGROUP BY x.MaXe, x.TenXe;`,
      wrongOutcome: 'INNER JOIN làm mất các dòng xe chưa bán được hóa đơn nào.',
      correctSql: `SELECT x.MaXe, x.TenXe, COUNT(hd.SoHD) AS SoHoaDon\nFROM DANH_MUC_XE x\nLEFT JOIN HOA_DON hd ON x.MaXe = hd.MaXe\nGROUP BY x.MaXe, x.TenXe;`,
      correctOutcome: 'Giữ lại toàn bộ danh mục xe, xe chưa bán có SoHoaDon = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm hóa đơn của xe X01 HOẶC X02 VÀ có SoLuong >= 2.',
      wrongSql: `SELECT SoHD, MaXe, SoLuong, DonGia\nFROM HOA_DON\nWHERE MaXe = 'X01' OR MaXe = 'X02' AND SoLuong >= 2;`,
      wrongOutcome: 'Thiếu ngoặc làm lọt các hóa đơn của X01 có SoLuong = 1.',
      correctSql: `SELECT SoHD, MaXe, SoLuong, DonGia\nFROM HOA_DON\nWHERE (MaXe = 'X01' OR MaXe = 'X02') AND SoLuong >= 2;`,
      correctOutcome: 'Lọc chuẩn xác các hóa đơn xe X01 hoặc X02 có SoLuong >= 2.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã xe PHÂN BIỆT đã từng được bán trong bảng HOA_DON.',
      wrongSql: `SELECT COUNT(MaXe) AS SoXe_BiTrung\nFROM HOA_DON;`,
      wrongOutcome: 'Đếm trùng nhiều hóa đơn của cùng 1 mẫu xe.',
      correctSql: `SELECT COUNT(DISTINCT MaXe) AS SoXe_PhanBiet\nFROM HOA_DON;`,
      correctOutcome: 'Trả về chính xác số lượng mẫu xe phân biệt đã bán.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các hóa đơn có ngày bán hợp lệ (NgayBan không NULL).',
      wrongSql: `SELECT SoHD, MaXe, NgayBan\nFROM HOA_DON\nWHERE NgayBan != NULL;`,
      wrongOutcome: 'Trả về 0 dòng vì dùng != NULL.',
      correctSql: `SELECT SoHD, MaXe, NgayBan\nFROM HOA_DON\nWHERE NgayBan IS NOT NULL;`,
      correctOutcome: 'Hiển thị đầy đủ danh sách hóa đơn.',
    },
    trap6: {
      taskPrompt: 'Tìm tên các xe đã từng xuất hiện trong bảng HOA_DON.',
      wrongSql: `SELECT MaXe, TenXe, MaLoai\nFROM DANH_MUC_XE\nWHERE MaXe = (\n  SELECT MaXe\n  FROM HOA_DON\n);`,
      wrongOutcome: 'Subquery trả về nhiều MaXe, dấu = chỉ lấy đúng 1 xe đầu tiên!',
      correctSql: `SELECT MaXe, TenXe, MaLoai\nFROM DANH_MUC_XE\nWHERE MaXe IN (\n  SELECT MaXe\n  FROM HOA_DON\n);`,
      correctOutcome: 'Dùng IN trả về đầy đủ tất cả các xe đã có hóa đơn bán.',
    },
  },

  QL_VANG: {
    trap1: {
      taskPrompt: 'Tìm các mã sản phẩm vàng có tổng số lượng bán từ 2 trở lên.',
      wrongSql: `SELECT MaSP, SUM(SoLuong) AS TongBan\nFROM PHIEU_BAN\nWHERE SUM(SoLuong) >= 2\nGROUP BY MaSP;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: SUM().',
      correctSql: `SELECT MaSP, SUM(SoLuong) AS TongBan\nFROM PHIEU_BAN\nGROUP BY MaSP\nHAVING SUM(SoLuong) >= 2;`,
      correctOutcome: 'Trả về đúng các sản phẩm bán từ 2 đơn vị trở lên.',
    },
    trap2: {
      taskPrompt: 'Thống kê số phiếu bán của TẤT CẢ sản phẩm vàng (kể cả sản phẩm có 0 phiếu bán).',
      wrongSql: `SELECT sp.MaSP, sp.TenSP, COUNT(pb.SoPhieu) AS SoPhieu\nFROM SAN_PHAM sp\nINNER JOIN PHIEU_BAN pb ON sp.MaSP = pb.MaSP\nGROUP BY sp.MaSP, sp.TenSP;`,
      wrongOutcome: 'Mất các sản phẩm chưa bán được phiếu nào.',
      correctSql: `SELECT sp.MaSP, sp.TenSP, COUNT(pb.SoPhieu) AS SoPhieu\nFROM SAN_PHAM sp\nLEFT JOIN PHIEU_BAN pb ON sp.MaSP = pb.MaSP\nGROUP BY sp.MaSP, sp.TenSP;`,
      correctOutcome: 'Giữ đầy đủ sản phẩm; sản phẩm chưa bán có SoPhieu = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm sản phẩm thuộc loại LV01 HOẶC LV02 VÀ có TrongLuong >= 2.0.',
      wrongSql: `SELECT MaSP, TenSP, MaLoai, TrongLuong\nFROM SAN_PHAM\nWHERE MaLoai = 'LV01' OR MaLoai = 'LV02' AND TrongLuong >= 2.0;`,
      wrongOutcome: 'Thiếu ngoặc nên lọt cả sản phẩm LV01 có TrongLuong = 1.0.',
      correctSql: `SELECT MaSP, TenSP, MaLoai, TrongLuong\nFROM SAN_PHAM\nWHERE (MaLoai = 'LV01' OR MaLoai = 'LV02') AND TrongLuong >= 2.0;`,
      correctOutcome: 'Lọc chính xác sản phẩm LV01 hoặc LV02 có trọng lượng >= 2.0 chỉ.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã sản phẩm PHÂN BIỆT đã được bán trong bảng PHIEU_BAN.',
      wrongSql: `SELECT COUNT(MaSP) AS SoSP_BiTrung\nFROM PHIEU_BAN;`,
      wrongOutcome: 'Đếm trùng sản phẩm xuất hiện ở nhiều phiếu bán.',
      correctSql: `SELECT COUNT(DISTINCT MaSP) AS SoSP_PhanBiet\nFROM PHIEU_BAN;`,
      correctOutcome: 'Trả về đúng số mã sản phẩm khác nhau đã bán.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các phiếu bán có ngày bán hợp lệ (NgayBan không NULL).',
      wrongSql: `SELECT SoPhieu, MaSP, NgayBan\nFROM PHIEU_BAN\nWHERE NgayBan != NULL;`,
      wrongOutcome: 'Trả về 0 dòng vì != NULL luôn sai.',
      correctSql: `SELECT SoPhieu, MaSP, NgayBan\nFROM PHIEU_BAN\nWHERE NgayBan IS NOT NULL;`,
      correctOutcome: 'Trả về toàn bộ các phiếu bán hợp lệ.',
    },
    trap6: {
      taskPrompt: 'Tìm thông tin sản phẩm đã từng được bán trong bảng PHIEU_BAN.',
      wrongSql: `SELECT MaSP, TenSP, MaLoai\nFROM SAN_PHAM\nWHERE MaSP = (\n  SELECT MaSP\n  FROM PHIEU_BAN\n);`,
      wrongOutcome: 'Dùng dấu = chỉ lấy duy nhất 1 sản phẩm đầu tiên!',
      correctSql: `SELECT MaSP, TenSP, MaLoai\nFROM SAN_PHAM\nWHERE MaSP IN (\n  SELECT MaSP\n  FROM PHIEU_BAN\n);`,
      correctOutcome: 'Dùng IN trả về đầy đủ mọi sản phẩm đã có giao dịch bán.',
    },
  },

  QL_CANBO: {
    trap1: {
      taskPrompt: 'Tìm các phòng ban có mức lương trung bình từ 15.000.000 trở lên.',
      wrongSql: `SELECT MaPh, ROUND(AVG(Luong), 0) AS LuongTB\nFROM CANBO\nWHERE AVG(Luong) >= 15000000\nGROUP BY MaPh;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: AVG().',
      correctSql: `SELECT MaPh, ROUND(AVG(Luong), 0) AS LuongTB\nFROM CANBO\nGROUP BY MaPh\nHAVING AVG(Luong) >= 15000000;`,
      correctOutcome: 'Trả về đúng các phòng có lương trung bình >= 15.000.000.',
    },
    trap2: {
      taskPrompt: 'Thống kê số lượng cán bộ của TẤT CẢ 5 phòng ban (kể cả phòng có 0 cán bộ).',
      wrongSql: `SELECT p.MaPh, p.TenPh, COUNT(cb.MaCB) AS SoCanBo\nFROM PHONG p\nINNER JOIN CANBO cb ON p.MaPh = cb.MaPh\nGROUP BY p.MaPh, p.TenPh;`,
      wrongOutcome: 'INNER JOIN làm mất Phòng Đối ngoại (PH05) nếu phòng chưa có cán bộ.',
      correctSql: `SELECT p.MaPh, p.TenPh, COUNT(cb.MaCB) AS SoCanBo\nFROM PHONG p\nLEFT JOIN CANBO cb ON p.MaPh = cb.MaPh\nGROUP BY p.MaPh, p.TenPh;`,
      correctOutcome: 'Giữ đủ tất cả các phòng ban, kể cả phòng có SoCanBo = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm cán bộ thuộc phòng PH01 HOẶC PH02 VÀ có Luong >= 17.000.000.',
      wrongSql: `SELECT MaCB, Ten, MaPh, Luong\nFROM CANBO\nWHERE MaPh = 'PH01' OR MaPh = 'PH02' AND Luong >= 17000000;`,
      wrongOutcome: 'Thiếu ngoặc làm lọt cả cán bộ PH01 có lương dưới 17.000.000.',
      correctSql: `SELECT MaCB, Ten, MaPh, Luong\nFROM CANBO\nWHERE (MaPh = 'PH01' OR MaPh = 'PH02') AND Luong >= 17000000;`,
      correctOutcome: 'Lọc chính xác cán bộ PH01 hoặc PH02 có lương >= 17 triệu.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã phòng ban PHÂN BIỆT hiện có cán bộ trong bảng CANBO.',
      wrongSql: `SELECT COUNT(MaPh) AS SoPhong_BiTrung\nFROM CANBO;`,
      wrongOutcome: 'Đếm trùng theo từng cán bộ thay vì số phòng ban phân biệt.',
      correctSql: `SELECT COUNT(DISTINCT MaPh) AS SoPhong_PhanBiet\nFROM CANBO;`,
      correctOutcome: 'Trả về chính xác số lượng phòng ban có cán bộ.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các cán bộ đã có ngày sinh (NgaySinh không NULL).',
      wrongSql: `SELECT MaCB, Ten, NgaySinh\nFROM CANBO\nWHERE NgaySinh != NULL;`,
      wrongOutcome: 'Kết quả luôn rỗng (0 dòng) vì so sánh != NULL.',
      correctSql: `SELECT MaCB, Ten, NgaySinh\nFROM CANBO\nWHERE NgaySinh IS NOT NULL;`,
      correctOutcome: 'Trả về đầy đủ danh sách cán bộ có ngày sinh.',
    },
    trap6: {
      taskPrompt: 'Tìm tên các cán bộ có trình độ học vấn Đại học hoặc Thạc sĩ.',
      wrongSql: `SELECT MaCB, Ten, Luong\nFROM CANBO\nWHERE MaCB = (\n  SELECT MaCB\n  FROM TRINHDOVANHOA\n  WHERE TrinhDoHV IN ('Đại học', 'Thạc sĩ')\n);`,
      wrongOutcome: 'Subquery trả về nhiều MaCB, dấu = chỉ lấy 1 cán bộ duy nhất!',
      correctSql: `SELECT MaCB, Ten, Luong\nFROM CANBO\nWHERE MaCB IN (\n  SELECT MaCB\n  FROM TRINHDOVANHOA\n  WHERE TrinhDoHV IN ('Đại học', 'Thạc sĩ')\n);`,
      correctOutcome: 'Dùng IN trả về đầy đủ toàn bộ cán bộ đạt yêu cầu.',
    },
  },

  CSDL_QLDIEN: {
    trap1: {
      taskPrompt: 'Tìm các loại sử dụng điện (MASD) có tổng số KW lớn hơn 650.',
      wrongSql: `SELECT MASD, SUM(SOKW) AS TongKW\nFROM CHITIET\nWHERE SUM(SOKW) > 650\nGROUP BY MASD;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: SUM().',
      correctSql: `SELECT MASD, SUM(SOKW) AS TongKW\nFROM CHITIET\nGROUP BY MASD\nHAVING SUM(SOKW) > 650;`,
      correctOutcome: 'Trả về đúng các loại sử dụng (SH, SX) có tổng KW > 650.',
    },
    trap2: {
      taskPrompt: 'Thống kê số lượt sử dụng điện của TẤT CẢ khách hàng (kể cả khách KH06 có 0 lượt).',
      wrongSql: `SELECT kh.MAKH, kh.TENKHACH, COUNT(ct.MASD) AS SoLuot\nFROM KHACHHANG kh\nINNER JOIN CHITIET ct ON kh.MAKH = ct.MAKH\nGROUP BY kh.MAKH, kh.TENKHACH;`,
      wrongOutcome: 'Mất khách hàng KH06 (VÂN) vì chưa có dòng nào trong CHITIET!',
      correctSql: `SELECT kh.MAKH, kh.TENKHACH, COUNT(ct.MASD) AS SoLuot\nFROM KHACHHANG kh\nLEFT JOIN CHITIET ct ON kh.MAKH = ct.MAKH\nGROUP BY kh.MAKH, kh.TENKHACH;`,
      correctOutcome: 'Giữ đủ cả 6 khách hàng, KH06 (VÂN) hiện chính xác SoLuot = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm chi tiết dùng điện loại KD HOẶC SH VÀ có SOKW >= 200.',
      wrongSql: `SELECT MASD, MAKH, SOKW\nFROM CHITIET\nWHERE MASD = 'KD' OR MASD = 'SH' AND SOKW >= 200;`,
      wrongOutcome: 'Thiếu ngoặc làm lọt các dòng KD có SOKW = 100 và 50!',
      correctSql: `SELECT MASD, MAKH, SOKW\nFROM CHITIET\nWHERE (MASD = 'KD' OR MASD = 'SH') AND SOKW >= 200;`,
      correctOutcome: 'Chỉ lấy đúng các dòng KD hoặc SH tiêu thụ từ 200 KW trở lên.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã khách hàng PHÂN BIỆT có phát sinh tiêu thụ điện trong bảng CHITIET.',
      wrongSql: `SELECT COUNT(MAKH) AS SoKH_BiTrung\nFROM CHITIET;`,
      wrongOutcome: 'Trả về 12 (đếm trùng từng dòng chi tiết) thay vì 5 khách hàng!',
      correctSql: `SELECT COUNT(DISTINCT MAKH) AS SoKH_PhanBiet\nFROM CHITIET;`,
      correctOutcome: 'Trả về chính xác 5 mã khách hàng phân biệt (KH01 → KH05).',
    },
    trap5: {
      taskPrompt: 'Tìm các dòng chi tiết điện CHƯA được tính tiền (cột THANHTIEN đang là NULL).',
      wrongSql: `SELECT MASD, MAKH, SOKW, THANHTIEN\nFROM CHITIET\nWHERE THANHTIEN = NULL;`,
      wrongOutcome: 'Không báo lỗi nhưng trả về 0 dòng mặc dù cả 12 dòng đều đang NULL!',
      correctSql: `SELECT MASD, MAKH, SOKW, THANHTIEN\nFROM CHITIET\nWHERE THANHTIEN IS NULL;`,
      correctOutcome: 'Trả về chính xác cả 12 dòng chưa tính THANHTIEN (NULL).',
    },
    trap6: {
      taskPrompt: 'Tìm các khách hàng có sử dụng điện Kinh doanh (MASD = \'KD\').',
      wrongSql: `SELECT MAKH, TENKHACH, DIACHI\nFROM KHACHHANG\nWHERE MAKH = (\n  SELECT MAKH\n  FROM CHITIET\n  WHERE MASD = 'KD'\n);`,
      wrongOutcome: 'Subquery trả về 4 khách hàng (KH01, KH02, KH04, KH05), dấu = chỉ lấy duy nhất KH01!',
      correctSql: `SELECT MAKH, TENKHACH, DIACHI\nFROM KHACHHANG\nWHERE MAKH IN (\n  SELECT MAKH\n  FROM CHITIET\n  WHERE MASD = 'KD'\n);`,
      correctOutcome: 'Dùng IN trả về đầy đủ cả 4 khách hàng sử dụng điện Kinh doanh.',
    },
  },

  AM_NHAC: {
    trap1: {
      taskPrompt: 'Tìm các nhạc sĩ (Aid) sáng tác từ 2 bản nhạc trở lên.',
      wrongSql: `SELECT Aid, COUNT(Mid) AS SoBanNhac\nFROM BAN_NHAC\nWHERE COUNT(Mid) >= 2\nGROUP BY Aid;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: COUNT().',
      correctSql: `SELECT Aid, COUNT(Mid) AS SoBanNhac\nFROM BAN_NHAC\nGROUP BY Aid\nHAVING COUNT(Mid) >= 2;`,
      correctOutcome: 'Trả về chính xác các nhạc sĩ có từ 2 bản nhạc trở lên.',
    },
    trap2: {
      taskPrompt: 'Thống kê số bản thu âm của TẤT CẢ các ca sĩ (kể cả ca sĩ có 0 bản thu âm).',
      wrongSql: `SELECT cs.Sid, cs.TenCS, COUNT(bta.Mid) AS SoBanThuAm\nFROM CA_SI cs\nINNER JOIN BAN_THU_AM bta ON cs.Sid = bta.Sid\nGROUP BY cs.Sid, cs.TenCS;`,
      wrongOutcome: 'INNER JOIN làm mất các ca sĩ chưa có bản thu âm nào.',
      correctSql: `SELECT cs.Sid, cs.TenCS, COUNT(bta.Mid) AS SoBanThuAm\nFROM CA_SI cs\nLEFT JOIN BAN_THU_AM bta ON cs.Sid = bta.Sid\nGROUP BY cs.Sid, cs.TenCS;`,
      correctOutcome: 'Giữ đầy đủ danh sách ca sĩ, ca sĩ chưa thu âm hiện 0.',
    },
    trap3: {
      taskPrompt: 'Tìm các bản nhạc của nhạc sĩ Aid = 1 HOẶC Aid = 2 VÀ tên có chữ "a".',
      wrongSql: `SELECT Mid, Aid, TenBN\nFROM BAN_NHAC\nWHERE Aid = 1 OR Aid = 2 AND TenBN LIKE '%a%';`,
      wrongOutcome: 'Thiếu ngoặc làm lọt mọi bài của Aid = 1 bất kể tên bài hát.',
      correctSql: `SELECT Mid, Aid, TenBN\nFROM BAN_NHAC\nWHERE (Aid = 1 OR Aid = 2) AND TenBN LIKE '%a%';`,
      correctOutcome: 'Lọc chính xác bản nhạc của nhạc sĩ 1 hoặc 2 có tên chứa chữ "a".',
    },
    trap4: {
      taskPrompt: 'Đếm số mã bản nhạc PHÂN BIỆT đã được thu âm trong bảng BAN_THU_AM.',
      wrongSql: `SELECT COUNT(Mid) AS SoBanNhac_BiTrung\nFROM BAN_THU_AM;`,
      wrongOutcome: 'Đếm trùng vì nhiều ca sĩ có thể cùng thu âm 1 bản nhạc.',
      correctSql: `SELECT COUNT(DISTINCT Mid) AS SoBanNhac_PhanBiet\nFROM BAN_THU_AM;`,
      correctOutcome: 'Trả về đúng số bản nhạc khác nhau đã được thu âm.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các bản nhạc có tên hợp lệ (TenBN không NULL).',
      wrongSql: `SELECT Mid, TenBN\nFROM BAN_NHAC\nWHERE TenBN != NULL;`,
      wrongOutcome: 'Trả về 0 dòng vì dùng != NULL.',
      correctSql: `SELECT Mid, TenBN\nFROM BAN_NHAC\nWHERE TenBN IS NOT NULL;`,
      correctOutcome: 'Hiển thị đầy đủ danh sách bản nhạc.',
    },
    trap6: {
      taskPrompt: 'Tìm tên các ca sĩ đã từng thu âm ít nhất 1 bài hát.',
      wrongSql: `SELECT Sid, TenCS\nFROM CA_SI\nWHERE Sid = (\n  SELECT DISTINCT Sid\n  FROM BAN_THU_AM\n);`,
      wrongOutcome: 'Subquery trả về nhiều Sid, dấu = chỉ lấy 1 ca sĩ duy nhất!',
      correctSql: `SELECT Sid, TenCS\nFROM CA_SI\nWHERE Sid IN (\n  SELECT DISTINCT Sid\n  FROM BAN_THU_AM\n);`,
      correctOutcome: 'Dùng IN trả về đầy đủ toàn bộ ca sĩ đã thu âm.',
    },
  },

  QL_TV: {
    trap1: {
      taskPrompt: 'Tìm các thể loại sách có từ 2 đầu sách trở lên.',
      wrongSql: `SELECT TheLoai, COUNT(MaSach) AS SoSach\nFROM SACH\nWHERE COUNT(MaSach) >= 2\nGROUP BY TheLoai;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: COUNT().',
      correctSql: `SELECT TheLoai, COUNT(MaSach) AS SoSach\nFROM SACH\nGROUP BY TheLoai\nHAVING COUNT(MaSach) >= 2;`,
      correctOutcome: 'Trả về chính xác các thể loại có >= 2 cuốn sách.',
    },
    trap2: {
      taskPrompt: 'Thống kê số lượt mượn của TẤT CẢ độc giả (kể cả độc giả có 0 lượt mượn).',
      wrongSql: `SELECT dg.MaDG, dg.TenDG, COUNT(mt.MaPhieu) AS SoLuotMuon\nFROM DOCGIA dg\nINNER JOIN MUON_TRA mt ON dg.MaDG = mt.MaDG\nGROUP BY dg.MaDG, dg.TenDG;`,
      wrongOutcome: 'INNER JOIN làm mất các độc giả chưa từng mượn sách nào.',
      correctSql: `SELECT dg.MaDG, dg.TenDG, COUNT(mt.MaPhieu) AS SoLuotMuon\nFROM DOCGIA dg\nLEFT JOIN MUON_TRA mt ON dg.MaDG = mt.MaDG\nGROUP BY dg.MaDG, dg.TenDG;`,
      correctOutcome: 'Giữ đủ toàn bộ độc giả; độc giả chưa mượn hiển thị SoLuotMuon = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm sách thuộc thể loại Tiểu thuyết HOẶC Truyện ngắn VÀ xuất bản từ năm 1990 trở đi.',
      wrongSql: `SELECT MaSach, TenSach, TheLoai, NamXB\nFROM SACH\nWHERE TheLoai = 'Tiểu thuyết' OR TheLoai = 'Truyện ngắn' AND NamXB >= 1990;`,
      wrongOutcome: 'Thiếu ngoặc làm lọt các Tiểu thuyết xuất bản trước 1990!',
      correctSql: `SELECT MaSach, TenSach, TheLoai, NamXB\nFROM SACH\nWHERE (TheLoai = 'Tiểu thuyết' OR TheLoai = 'Truyện ngắn') AND NamXB >= 1990;`,
      correctOutcome: 'Lọc chuẩn xác cả 2 thể loại có năm xuất bản >= 1990.',
    },
    trap4: {
      taskPrompt: 'Đếm số đầu sách PHÂN BIỆT đã từng được mượn trong bảng MUON_TRA.',
      wrongSql: `SELECT COUNT(MaSach) AS SoSach_BiTrung\nFROM MUON_TRA;`,
      wrongOutcome: 'Đếm trùng 1 cuốn sách được mượn nhiều lần.',
      correctSql: `SELECT COUNT(DISTINCT MaSach) AS SoSach_PhanBiet\nFROM MUON_TRA;`,
      correctOutcome: 'Trả về chính xác số mã sách khác nhau đã được mượn.',
    },
    trap5: {
      taskPrompt: 'Tìm các phiếu mượn CHƯA trả sách (NgayTra đang rỗng / NULL).',
      wrongSql: `SELECT MaPhieu, MaDG, MaSach, NgayMuon, NgayTra\nFROM MUON_TRA\nWHERE NgayTra = NULL;`,
      wrongOutcome: 'Không báo lỗi nhưng trả về 0 dòng dù có các phiếu đang mượn (NgayTra là NULL)!',
      correctSql: `SELECT MaPhieu, MaDG, MaSach, NgayMuon, NgayTra\nFROM MUON_TRA\nWHERE NgayTra IS NULL;`,
      correctOutcome: 'Trả về chính xác tất cả các phiếu mượn chưa trả sách.',
    },
    trap6: {
      taskPrompt: 'Tìm thông tin các cuốn sách hiện đang được mượn (NgayTra IS NULL).',
      wrongSql: `SELECT MaSach, TenSach, TheLoai\nFROM SACH\nWHERE MaSach = (\n  SELECT MaSach\n  FROM MUON_TRA\n  WHERE NgayTra IS NULL\n);`,
      wrongOutcome: 'Subquery trả về nhiều MaSach, dấu = chỉ lấy duy nhất 1 cuốn đầu tiên!',
      correctSql: `SELECT MaSach, TenSach, TheLoai\nFROM SACH\nWHERE MaSach IN (\n  SELECT MaSach\n  FROM MUON_TRA\n  WHERE NgayTra IS NULL\n);`,
      correctOutcome: 'Dùng IN hiển thị đầy đủ mọi cuốn sách đang được mượn.',
    },
  },

  CSDL_VANTAI: {
    trap1: {
      taskPrompt: 'Tìm các tuyến đường (MATUYEN) có tổng số vé bán từ 85 vé trở lên.',
      wrongSql: `SELECT MATUYEN, SUM(SOVE) AS TongVe\nFROM CHITIET\nWHERE SUM(SOVE) >= 85\nGROUP BY MATUYEN;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: SUM().',
      correctSql: `SELECT MATUYEN, SUM(SOVE) AS TongVe\nFROM CHITIET\nGROUP BY MATUYEN\nHAVING SUM(SOVE) >= 85;`,
      correctOutcome: 'Trả về đúng các tuyến đường bán từ 85 vé trở lên.',
    },
    trap2: {
      taskPrompt: 'Thống kê số chuyến nhật trình của TẤT CẢ 4 xe (kể cả xe X004 có 0 chuyến).',
      wrongSql: `SELECT xe.MAXE, xe.TENLAIXE, COUNT(nt.SONT) AS SoChuyen\nFROM DMXE xe\nINNER JOIN NHATTRINH nt ON xe.MAXE = nt.MAXE\nGROUP BY xe.MAXE, xe.TENLAIXE;`,
      wrongOutcome: 'INNER JOIN làm mất xe X004 (lái xe LINH) vì chưa chạy chuyến nào!',
      correctSql: `SELECT xe.MAXE, xe.TENLAIXE, COUNT(nt.SONT) AS SoChuyen\nFROM DMXE xe\nLEFT JOIN NHATTRINH nt ON xe.MAXE = nt.MAXE\nGROUP BY xe.MAXE, xe.TENLAIXE;`,
      correctOutcome: 'Giữ đủ cả 4 xe, xe X004 hiển thị chính xác SoChuyen = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm chi tiết vé thuộc tuyến BD01 HOẶC BD02 VÀ có SOVE >= 50.',
      wrongSql: `SELECT SONT, MATUYEN, SOVE\nFROM CHITIET\nWHERE MATUYEN = 'BD01' OR MATUYEN = 'BD02' AND SOVE >= 50;`,
      wrongOutcome: 'Thiếu ngoặc làm lọt dòng BD01 có SOVE = 45.',
      correctSql: `SELECT SONT, MATUYEN, SOVE\nFROM CHITIET\nWHERE (MATUYEN = 'BD01' OR MATUYEN = 'BD02') AND SOVE >= 50;`,
      correctOutcome: 'Lọc chuẩn xác chỉ các lượt tuyến BD01 hoặc BD02 bán >= 50 vé.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã tuyến đường PHÂN BIỆT có bán vé trong bảng CHITIET.',
      wrongSql: `SELECT COUNT(MATUYEN) AS SoTuyen_BiTrung\nFROM CHITIET;`,
      wrongOutcome: 'Trả về 7 (đếm trùng theo từng lượt) thay vì 4 tuyến đường!',
      correctSql: `SELECT COUNT(DISTINCT MATUYEN) AS SoTuyen_PhanBiet\nFROM CHITIET;`,
      correctOutcome: 'Trả về chính xác 4 mã tuyến đường phân biệt.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các chuyến nhật trình đã có ngày chạy (NGAY không NULL).',
      wrongSql: `SELECT SONT, NGAY, MAXE\nFROM NHATTRINH\nWHERE NGAY != NULL;`,
      wrongOutcome: 'Trả về 0 dòng vì so sánh != NULL luôn sai.',
      correctSql: `SELECT SONT, NGAY, MAXE\nFROM NHATTRINH\nWHERE NGAY IS NOT NULL;`,
      correctOutcome: 'Hiển thị đầy đủ 5 chuyến nhật trình.',
    },
    trap6: {
      taskPrompt: 'Tìm thông tin các xe đã từng tham gia chạy trong bảng NHATTRINH.',
      wrongSql: `SELECT MAXE, TENXE, TENLAIXE, SOCHO\nFROM DMXE\nWHERE MAXE = (\n  SELECT DISTINCT MAXE\n  FROM NHATTRINH\n);`,
      wrongOutcome: 'Subquery trả về 3 xe (X001, X002, X003), dấu = chỉ lấy duy nhất X001!',
      correctSql: `SELECT MAXE, TENXE, TENLAIXE, SOCHO\nFROM DMXE\nWHERE MAXE IN (\n  SELECT DISTINCT MAXE\n  FROM NHATTRINH\n);`,
      correctOutcome: 'Dùng IN hiển thị đầy đủ cả 3 xe đã chạy nhật trình.',
    },
  },

  CSDL_QLKHO: {
    trap1: {
      taskPrompt: 'Tìm các kho (MAKHO) có tổng số lượng hàng giao dịch >= 1000.',
      wrongSql: `SELECT MAKHO, SUM(SOLUONG) AS TongSL\nFROM CTNX\nWHERE SUM(SOLUONG) >= 1000\nGROUP BY MAKHO;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: SUM().',
      correctSql: `SELECT MAKHO, SUM(SOLUONG) AS TongSL\nFROM CTNX\nGROUP BY MAKHO\nHAVING SUM(SOLUONG) >= 1000;`,
      correctOutcome: 'Trả về đúng các kho K02 và K03 có tổng số lượng >= 1000.',
    },
    trap2: {
      taskPrompt: 'Thống kê số lượt giao dịch của TẤT CẢ mặt hàng trong DMHH (kể cả hàng có 0 lượt).',
      wrongSql: `SELECT hh.MAHH, hh.TENHH, COUNT(ct.SOHD) AS SoLuot\nFROM DMHH hh\nINNER JOIN CTNX ct ON hh.MAHH = ct.MAHH\nGROUP BY hh.MAHH, hh.TENHH;`,
      wrongOutcome: 'Mất các mặt hàng chưa nhập xuất lần nào (B002, LN02, M001)!',
      correctSql: `SELECT hh.MAHH, hh.TENHH, COUNT(ct.SOHD) AS SoLuot\nFROM DMHH hh\nLEFT JOIN CTNX ct ON hh.MAHH = ct.MAHH\nGROUP BY hh.MAHH, hh.TENHH;`,
      correctOutcome: 'Giữ đủ cả 8 mặt hàng; B002, LN02, M001 hiển thị SoLuot = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm chi tiết nhập xuất ở kho K02 HOẶC K03 VÀ có SOLUONG >= 500.',
      wrongSql: `SELECT SOHD, MAHH, MAKHO, SOLUONG\nFROM CTNX\nWHERE MAKHO = 'K02' OR MAKHO = 'K03' AND SOLUONG >= 500;`,
      wrongOutcome: 'Thiếu ngoặc làm lọt các dòng ở K02 có SOLUONG = 200 và 300.',
      correctSql: `SELECT SOHD, MAHH, MAKHO, SOLUONG\nFROM CTNX\nWHERE (MAKHO = 'K02' OR MAKHO = 'K03') AND SOLUONG >= 500;`,
      correctOutcome: 'Lọc chuẩn xác các dòng ở K02 hoặc K03 có số lượng >= 500.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã mặt hàng PHÂN BIỆT đã phát sinh giao dịch trong bảng CTNX.',
      wrongSql: `SELECT COUNT(MAHH) AS SoHH_BiTrung\nFROM CTNX;`,
      wrongOutcome: 'Trả về 9 (đếm trùng dòng) thay vì 5 mặt hàng phân biệt!',
      correctSql: `SELECT COUNT(DISTINCT MAHH) AS SoHH_PhanBiet\nFROM CTNX;`,
      correctOutcome: 'Trả về chính xác 5 mã mặt hàng phân biệt.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các chứng từ nhập xuất có ngày hợp lệ (NGAY không NULL).',
      wrongSql: `SELECT SOHD, NGAY, LOAIHD\nFROM NXKHO\nWHERE NGAY != NULL;`,
      wrongOutcome: 'Trả về 0 dòng vì so sánh != NULL.',
      correctSql: `SELECT SOHD, NGAY, LOAIHD\nFROM NXKHO\nWHERE NGAY IS NOT NULL;`,
      correctOutcome: 'Trả về đầy đủ 5 chứng từ nhập xuất kho.',
    },
    trap6: {
      taskPrompt: 'Tìm thông tin các mặt hàng đã từng giao dịch ở kho K02.',
      wrongSql: `SELECT MAHH, TENHH, DONGIA\nFROM DMHH\nWHERE MAHH = (\n  SELECT DISTINCT MAHH\n  FROM CTNX\n  WHERE MAKHO = 'K02'\n);`,
      wrongOutcome: 'Subquery trả về nhiều MAHH (A001, B001, QD01), dấu = chỉ lấy duy nhất A001!',
      correctSql: `SELECT MAHH, TENHH, DONGIA\nFROM DMHH\nWHERE MAHH IN (\n  SELECT DISTINCT MAHH\n  FROM CTNX\n  WHERE MAKHO = 'K02'\n);`,
      correctOutcome: 'Dùng IN trả về đầy đủ cả 3 mặt hàng giao dịch ở kho K02.',
    },
  },

  CSDL_KDSACH: {
    trap1: {
      taskPrompt: 'Tìm các loại sách (MALOAI) có tổng số lượng giao dịch từ 20 cuốn trở lên.',
      wrongSql: `SELECT MALOAI, SUM(SOLUONG) AS TongSL\nFROM CTHOADON\nWHERE SUM(SOLUONG) >= 20\nGROUP BY MALOAI;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: SUM().',
      correctSql: `SELECT MALOAI, SUM(SOLUONG) AS TongSL\nFROM CTHOADON\nGROUP BY MALOAI\nHAVING SUM(SOLUONG) >= 20;`,
      correctOutcome: 'Trả về đúng các loại sách (TH01, VL04) có tổng >= 20 cuốn.',
    },
    trap2: {
      taskPrompt: 'Thống kê số lượt giao dịch của TẤT CẢ đầu sách trong DMSACH (kể cả sách có 0 lượt).',
      wrongSql: `SELECT s.MASACH, s.TENSACH, COUNT(ct.SOCTU) AS SoLuot\nFROM DMSACH s\nINNER JOIN CTHOADON ct ON s.MASACH = ct.MASACH\nGROUP BY s.MASACH, s.TENSACH;`,
      wrongOutcome: 'Mất các sách chưa từng giao dịch (HHP004, VLC002)!',
      correctSql: `SELECT s.MASACH, s.TENSACH, COUNT(ct.SOCTU) AS SoLuot\nFROM DMSACH s\nLEFT JOIN CTHOADON ct ON s.MASACH = ct.MASACH\nGROUP BY s.MASACH, s.TENSACH;`,
      correctOutcome: 'Giữ đủ cả 7 đầu sách; HHP004 và VLC002 hiện chính xác SoLuot = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm chi tiết hóa đơn của loại TH01 HOẶC SH05 VÀ có SOLUONG >= 10.',
      wrongSql: `SELECT SOCTU, MASACH, MALOAI, SOLUONG\nFROM CTHOADON\nWHERE MALOAI = 'TH01' OR MALOAI = 'SH05' AND SOLUONG >= 10;`,
      wrongOutcome: 'Thiếu ngoặc làm lọt các dòng TH01 có SOLUONG = 5, 3, 7.',
      correctSql: `SELECT SOCTU, MASACH, MALOAI, SOLUONG\nFROM CTHOADON\nWHERE (MALOAI = 'TH01' OR MALOAI = 'SH05') AND SOLUONG >= 10;`,
      correctOutcome: 'Lọc chuẩn xác các dòng TH01 hoặc SH05 có số lượng >= 10.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã sách PHÂN BIỆT đã có giao dịch trong bảng CTHOADON.',
      wrongSql: `SELECT COUNT(MASACH) AS SoSach_BiTrung\nFROM CTHOADON;`,
      wrongOutcome: 'Trả về 9 (đếm trùng) thay vì 5 đầu sách phân biệt!',
      correctSql: `SELECT COUNT(DISTINCT MASACH) AS SoSach_PhanBiet\nFROM CTHOADON;`,
      correctOutcome: 'Trả về chính xác 5 mã sách phân biệt.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các chứng từ hóa đơn đã có ngày chứng từ (NGAYCTU không NULL).',
      wrongSql: `SELECT SOCTU, LOAICTU, NGAYCTU, HOTEN\nFROM HOADON\nWHERE NGAYCTU != NULL;`,
      wrongOutcome: 'Trả về 0 dòng vì so sánh != NULL.',
      correctSql: `SELECT SOCTU, LOAICTU, NGAYCTU, HOTEN\nFROM HOADON\nWHERE NGAYCTU IS NOT NULL;`,
      correctOutcome: 'Trả về đầy đủ 7 chứng từ hóa đơn.',
    },
    trap6: {
      taskPrompt: 'Tìm các đầu sách thuộc loại Tin học (TH01) đã có trong CTHOADON.',
      wrongSql: `SELECT MASACH, TENSACH, DONGIA\nFROM DMSACH\nWHERE MASACH = (\n  SELECT DISTINCT MASACH\n  FROM CTHOADON\n  WHERE MALOAI = 'TH01'\n);`,
      wrongOutcome: 'Subquery trả về 3 sách Tin học (ACC001, EXC003, WRD002), dấu = chỉ lấy 1 cuốn!',
      correctSql: `SELECT MASACH, TENSACH, DONGIA\nFROM DMSACH\nWHERE MASACH IN (\n  SELECT DISTINCT MASACH\n  FROM CTHOADON\n  WHERE MALOAI = 'TH01'\n);`,
      correctOutcome: 'Dùng IN hiển thị đầy đủ cả 3 đầu sách Tin học.',
    },
  },

  CSDL_QLTAU: {
    trap1: {
      taskPrompt: 'Tìm các tàu (MaTau) đã thực hiện từ 2 chuyến lịch trình trở lên.',
      wrongSql: `SELECT MaTau, COUNT(Malichtrinh) AS SoChuyen\nFROM LICHTRINH\nWHERE COUNT(Malichtrinh) >= 2\nGROUP BY MaTau;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: COUNT().',
      correctSql: `SELECT MaTau, COUNT(Malichtrinh) AS SoChuyen\nFROM LICHTRINH\nGROUP BY MaTau\nHAVING COUNT(Malichtrinh) >= 2;`,
      correctOutcome: 'Trả về chính xác các con tàu chạy >= 2 chuyến.',
    },
    trap2: {
      taskPrompt: 'Thống kê số chuyến lịch trình của TẤT CẢ 5 con tàu (kể cả tàu có 0 chuyến).',
      wrongSql: `SELECT t.MaTau, t.TenTau, COUNT(lt.Malichtrinh) AS SoChuyen\nFROM TAU t\nINNER JOIN LICHTRINH lt ON t.MaTau = lt.MaTau\nGROUP BY t.MaTau, t.TenTau;`,
      wrongOutcome: 'INNER JOIN làm mất con tàu chưa được phân công lịch trình nào (T05)!',
      correctSql: `SELECT t.MaTau, t.TenTau, COUNT(lt.Malichtrinh) AS SoChuyen\nFROM TAU t\nLEFT JOIN LICHTRINH lt ON t.MaTau = lt.MaTau\nGROUP BY t.MaTau, t.TenTau;`,
      correctOutcome: 'Giữ đủ cả 5 tàu, tàu chưa phân công hiển thị đúng SoChuyen = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm thuyền viên có chức danh Thuyền trưởng HOẶC Thuyền phó VÀ lương >= 30.000.000.',
      wrongSql: `SELECT MaThuyenVien, TenThuyenVien, ChucDanh, MucLuong\nFROM THUYENVIEN\nWHERE ChucDanh = 'Thuyền trưởng' OR ChucDanh = 'Thuyền phó' AND MucLuong >= 30000000;`,
      wrongOutcome: 'Thiếu ngoặc làm sai thứ tự ưu tiên giữa OR và AND.',
      correctSql: `SELECT MaThuyenVien, TenThuyenVien, ChucDanh, MucLuong\nFROM THUYENVIEN\nWHERE (ChucDanh = 'Thuyền trưởng' OR ChucDanh = 'Thuyền phó') AND MucLuong >= 30000000;`,
      correctOutcome: 'Lọc đúng các thuyền trưởng/thuyền phó có mức lương >= 30 triệu.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã tàu PHÂN BIỆT đã tham gia chạy trong bảng LICHTRINH.',
      wrongSql: `SELECT COUNT(MaTau) AS SoTau_BiTrung\nFROM LICHTRINH;`,
      wrongOutcome: 'Đếm trùng nhiều chuyến của cùng một con tàu.',
      correctSql: `SELECT COUNT(DISTINCT MaTau) AS SoTau_PhanBiet\nFROM LICHTRINH;`,
      correctOutcome: 'Trả về chính xác số lượng con tàu phân biệt đang hoạt động.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các chuyến lịch trình đã có giờ cập bến (GioCapBen không NULL).',
      wrongSql: `SELECT Malichtrinh, MaTau, CangXuatPhat, CangDen, GioCapBen\nFROM LICHTRINH\nWHERE GioCapBen != NULL;`,
      wrongOutcome: 'Trả về 0 dòng vì so sánh != NULL luôn sai.',
      correctSql: `SELECT Malichtrinh, MaTau, CangXuatPhat, CangDen, GioCapBen\nFROM LICHTRINH\nWHERE GioCapBen IS NOT NULL;`,
      correctOutcome: 'Trả về đầy đủ các lịch trình đã có giờ cập bến.',
    },
    trap6: {
      taskPrompt: 'Tìm thông tin các tàu đã được phân công trong bảng LICHTRINH.',
      wrongSql: `SELECT MaTau, TenTau, TrongTaiToiDa\nFROM TAU\nWHERE MaTau = (\n  SELECT DISTINCT MaTau\n  FROM LICHTRINH\n);`,
      wrongOutcome: 'Subquery trả về nhiều MaTau, dấu = chỉ giữ lại duy nhất 1 con tàu!',
      correctSql: `SELECT MaTau, TenTau, TrongTaiToiDa\nFROM TAU\nWHERE MaTau IN (\n  SELECT DISTINCT MaTau\n  FROM LICHTRINH\n);`,
      correctOutcome: 'Dùng IN hiển thị đầy đủ mọi con tàu đã có lịch trình.',
    },
  },

  CSDL_CUUHOA: {
    trap1: {
      taskPrompt: 'Tìm các vụ cháy (MaVu) huy động từ 2 xe chữa cháy trở lên.',
      wrongSql: `SELECT MaVu, COUNT(MaXe) AS SoXe\nFROM DIEU_DONG_XE\nWHERE COUNT(MaXe) >= 2\nGROUP BY MaVu;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: COUNT().',
      correctSql: `SELECT MaVu, COUNT(MaXe) AS SoXe\nFROM DIEU_DONG_XE\nGROUP BY MaVu\nHAVING COUNT(MaXe) >= 2;`,
      correctOutcome: 'Trả về đúng các vụ cháy điều động >= 2 xe chữa cháy.',
    },
    trap2: {
      taskPrompt: 'Thống kê số lượt điều động của TẤT CẢ xe chữa cháy (kể cả xe có 0 lượt điều động).',
      wrongSql: `SELECT xe.MaXe, xe.BienSo, COUNT(dd.MaDieuDong) AS SoLuot\nFROM XE_CHUA_CHAY xe\nINNER JOIN DIEU_DONG_XE dd ON xe.MaXe = dd.MaXe\nGROUP BY xe.MaXe, xe.BienSo;`,
      wrongOutcome: 'INNER JOIN làm mất xe chữa cháy chưa từng được điều động lần nào!',
      correctSql: `SELECT xe.MaXe, xe.BienSo, COUNT(dd.MaDieuDong) AS SoLuot\nFROM XE_CHUA_CHAY xe\nLEFT JOIN DIEU_DONG_XE dd ON xe.MaXe = dd.MaXe\nGROUP BY xe.MaXe, xe.BienSo;`,
      correctOutcome: 'Giữ đủ toàn bộ đội xe; xe dự phòng chưa xuất quân hiển thị SoLuot = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm lệnh điều động của vụ VC01 HOẶC VC02 VÀ xe có mã >= XCC03.',
      wrongSql: `SELECT MaDieuDong, MaVu, MaXe, GioXuatPhat\nFROM DIEU_DONG_XE\nWHERE MaVu = 'VC01' OR MaVu = 'VC02' AND MaXe >= 'XCC03';`,
      wrongOutcome: 'Thiếu ngoặc làm lọt dòng của VC01 có MaXe = XCC02.',
      correctSql: `SELECT MaDieuDong, MaVu, MaXe, GioXuatPhat\nFROM DIEU_DONG_XE\nWHERE (MaVu = 'VC01' OR MaVu = 'VC02') AND MaXe >= 'XCC03';`,
      correctOutcome: 'Lọc chuẩn xác các lệnh điều động vụ VC01 hoặc VC02 có MaXe >= XCC03.',
    },
    trap4: {
      taskPrompt: 'Đếm số mã xe chữa cháy PHÂN BIỆT đã từng được điều động trong bảng DIEU_DONG_XE.',
      wrongSql: `SELECT COUNT(MaXe) AS SoXe_BiTrung\nFROM DIEU_DONG_XE;`,
      wrongOutcome: 'Đếm trùng nhiều lượt điều động của cùng 1 xe chữa cháy.',
      correctSql: `SELECT COUNT(DISTINCT MaXe) AS SoXe_PhanBiet\nFROM DIEU_DONG_XE;`,
      correctOutcome: 'Trả về chính xác số xe chữa cháy khác nhau đã xuất quân.',
    },
    trap5: {
      taskPrompt: 'Liệt kê các lệnh điều động đã ghi nhận giờ xuất phát (GioXuatPhat không NULL).',
      wrongSql: `SELECT MaDieuDong, MaVu, MaXe, GioXuatPhat\nFROM DIEU_DONG_XE\nWHERE GioXuatPhat != NULL;`,
      wrongOutcome: 'Trả về 0 dòng vì so sánh != NULL luôn sai.',
      correctSql: `SELECT MaDieuDong, MaVu, MaXe, GioXuatPhat\nFROM DIEU_DONG_XE\nWHERE GioXuatPhat IS NOT NULL;`,
      correctOutcome: 'Trả về đầy đủ toàn bộ lệnh điều động hợp lệ.',
    },
    trap6: {
      taskPrompt: 'Tìm thông tin các xe chữa cháy đã từng được điều động đi dập lửa.',
      wrongSql: `SELECT MaXe, BienSo, DungTichNuoc\nFROM XE_CHUA_CHAY\nWHERE MaXe = (\n  SELECT DISTINCT MaXe\n  FROM DIEU_DONG_XE\n);`,
      wrongOutcome: 'Subquery trả về nhiều MaXe, dấu = chỉ lấy duy nhất 1 xe đầu tiên!',
      correctSql: `SELECT MaXe, BienSo, DungTichNuoc\nFROM XE_CHUA_CHAY\nWHERE MaXe IN (\n  SELECT DISTINCT MaXe\n  FROM DIEU_DONG_XE\n);`,
      correctOutcome: 'Dùng IN hiển thị đầy đủ mọi xe chữa cháy đã tham gia nhiệm vụ.',
    },
  },

  CSDL_MAYTINH: {
    trap1: {
      taskPrompt: 'Tìm các hãng máy tính (hang) có tổng doanh thu bán ra từ 50.000.000 VNĐ trở lên.',
      wrongSql: `SELECT mt.hang, SUM(ct.soluong * ct.dongia) AS TongDoanhThu\nFROM MAYTINH mt\nJOIN CHITIETDH ct ON mt.mamt = ct.mamt\nWHERE SUM(ct.soluong * ct.dongia) >= 50000000\nGROUP BY mt.hang;`,
      wrongOutcome: 'Lỗi SQLite: misuse of aggregate: SUM().',
      correctSql: `SELECT mt.hang, SUM(ct.soluong * ct.dongia) AS TongDoanhThu\nFROM MAYTINH mt\nJOIN CHITIETDH ct ON mt.mamt = ct.mamt\nGROUP BY mt.hang\nHAVING SUM(ct.soluong * ct.dongia) >= 50000000;`,
      correctOutcome: 'Trả về đúng 3 hãng đạt doanh thu >= 50 triệu đồng (Dell, Apple, Asus).',
    },
    trap2: {
      taskPrompt: 'Thống kê số đơn hàng của TẤT CẢ nhân viên (kể cả nhân viên có 0 đơn hàng).',
      wrongSql: `SELECT nv.manv, nv.hoten, COUNT(dh.madh) AS SoDonHang\nFROM NHANVIEN nv\nINNER JOIN DONHANG dh ON nv.manv = dh.manv\nGROUP BY nv.manv, nv.hoten;`,
      wrongOutcome: 'INNER JOIN làm mất nhân viên NV05 chưa lập đơn hàng nào!',
      correctSql: `SELECT nv.manv, nv.hoten, COUNT(dh.madh) AS SoDonHang\nFROM NHANVIEN nv\nLEFT JOIN DONHANG dh ON nv.manv = dh.manv\nGROUP BY nv.manv, nv.hoten;`,
      correctOutcome: 'Giữ đủ toàn bộ 5 nhân viên; nhân viên NV05 hiển thị SoDonHang = 0.',
    },
    trap3: {
      taskPrompt: 'Tìm máy tính hãng Dell HOẶC Asus VÀ có giá bán từ 20.000.000 VNĐ trở lên.',
      wrongSql: `SELECT mamt, tenmt, hang, giaban\nFROM MAYTINH\nWHERE hang = 'Dell' OR hang = 'Asus' AND giaban >= 20000000;`,
      wrongOutcome: 'Thiếu ngoặc làm lọt MT01 (Dell) dù giá chỉ 15.500.000 VNĐ (< 20 triệu)!',
      correctSql: `SELECT mamt, tenmt, hang, giaban\nFROM MAYTINH\nWHERE (hang = 'Dell' OR hang = 'Asus') AND giaban >= 20000000;`,
      correctOutcome: 'Lọc chuẩn xác máy tính hãng Dell hoặc Asus có giá >= 20.000.000 VNĐ (chỉ MT02).',
    },
    trap4: {
      taskPrompt: 'Đếm số mã máy tính PHÂN BIỆT đã từng xuất hiện trong bảng CHITIETDH.',
      wrongSql: `SELECT COUNT(mamt) AS SoMayTinh_BiTrung\nFROM CHITIETDH;`,
      wrongOutcome: 'Đếm trùng các mẫu máy tính xuất hiện trong nhiều đơn hàng (ra 9 thay vì 5).',
      correctSql: `SELECT COUNT(DISTINCT mamt) AS SoMayTinh_PhanBiet\nFROM CHITIETDH;`,
      correctOutcome: 'Trả về chính xác 5 mẫu máy tính khác nhau đã được bán ra.',
    },
    trap5: {
      taskPrompt: 'Tìm các khách hàng trong bảng KHACHHANG chưa cập nhật số điện thoại (sdt là NULL).',
      wrongSql: `SELECT makh, hoten, sdt, diachi\nFROM KHACHHANG\nWHERE sdt = NULL;`,
      wrongOutcome: 'Trả về 0 dòng vì phép so sánh = NULL luôn sai trong SQL.',
      correctSql: `SELECT makh, hoten, sdt, diachi\nFROM KHACHHANG\nWHERE sdt IS NULL;`,
      correctOutcome: 'Trả về đúng khách hàng KH06 (Vũ Đức Khánh) có sdt là NULL.',
    },
    trap6: {
      taskPrompt: 'Tìm thông tin các máy tính đã từng được đặt mua trong bảng CHITIETDH.',
      wrongSql: `SELECT mamt, tenmt, hang, giaban\nFROM MAYTINH\nWHERE mamt = (\n  SELECT DISTINCT mamt\n  FROM CHITIETDH\n);`,
      wrongOutcome: 'Subquery trả về 5 mã máy tính, dấu = chỉ giữ lại duy nhất 1 mẫu đầu tiên!',
      correctSql: `SELECT mamt, tenmt, hang, giaban\nFROM MAYTINH\nWHERE mamt IN (\n  SELECT DISTINCT mamt\n  FROM CHITIETDH\n);`,
      correctOutcome: 'Dùng IN hiển thị đầy đủ cả 5 mẫu máy tính đã từng được đặt mua.',
    },
  },
};

export function getSqlTrapsForDatabase(dbConfig: DatabaseConfig): SqlTrapItem[] {
  const t = DB_TRAP_TEMPLATES[dbConfig.id] || DB_TRAP_TEMPLATES.HOC_SINH;

  return [
    {
      tt: 1,
      situation: 'Lọc theo hàm gộp COUNT, SUM, AVG',
      commonMistake: 'Đặt ở WHERE: WHERE AVG(Diem) >= 8.0.',
      standardFix: 'Đặt ở HAVING: HAVING AVG(Diem) >= 8.0.',
      coreExplanation:
        'WHERE chỉ lọc từng bản ghi TRƯỚC khi gom nhóm (GROUP BY) nên cấm chứa hàm gộp. Muốn lọc kết quả sau khi tính COUNT, SUM, AVG, MIN, MAX, bắt buộc đặt ở mệnh đề HAVING sau GROUP BY.',
      ...t.trap1,
    },
    {
      tt: 2,
      situation: 'Thống kê cả đối tượng có số lượng = 0',
      commonMistake: 'Dùng INNER JOIN làm mất dòng có số lượng = 0.',
      standardFix: 'Dùng LEFT JOIN kết hợp COUNT(cot_bang_phu) để giữ lại dòng bằng 0.',
      coreExplanation:
        'INNER JOIN chỉ giữ lại các dòng khớp nhau ở cả 2 bảng nên làm rơi mất đối tượng chưa phát sinh dữ liệu. Phải dùng LEFT JOIN và ĐẶC BIỆT lưu ý dùng COUNT(cot_bang_phu) thay vì COUNT(*) để dòng NULL được đếm chính xác là 0.',
      ...t.trap2,
    },
    {
      tt: 3,
      situation: 'Kết hợp AND và OR trong WHERE',
      commonMistake: "Thiếu ngoặc: Lop='12A1' OR Lop='12A2' AND Diem>=8.",
      standardFix: "Có ngoặc: (Lop='12A1' OR Lop='12A2') AND Diem>=8.",
      coreExplanation:
        'Trong SQL, phép AND có độ ưu tiên CAO HƠN phép OR (như phép nhân trước phép cộng). Thiếu ngoặc khiến SQL tự hiểu thành A OR (B AND C), làm lọt toàn bộ bản ghi thỏa điều kiện A dù không đạt điều kiện C!',
      ...t.trap3,
    },
    {
      tt: 4,
      situation: 'Đếm mã phân biệt trong bảng chi tiết',
      commonMistake: 'Dùng COUNT(MaSP) bị đếm trùng nhiều lần.',
      standardFix: 'Dùng COUNT(DISTINCT MaSP) đếm mã khác nhau.',
      coreExplanation:
        'Trong bảng chi tiết / hóa đơn / mượn trả, cùng một mã có thể lặp lại ở nhiều dòng. COUNT(Ma) đếm tổng số lần xuất hiện (bị trùng), còn COUNT(DISTINCT Ma) mới đếm đúng số mã khác nhau.',
      ...t.trap4,
    },
    {
      tt: 5,
      situation: 'Kiểm tra giá trị rỗng (NULL)',
      commonMistake: 'Viết WHERE NgayTra = NULL (luôn rỗng).',
      standardFix: 'Viết WHERE NgayTra IS NULL / IS NOT NULL.',
      coreExplanation:
        'NULL đại diện cho trạng thái "chưa xác định", không phải giá trị bằng nhau được. Viết = NULL hay != NULL không báo lỗi cú pháp nhưng luôn trả về UNKNOWN khiến bảng kết quả rỗng (0 dòng). Luôn dùng IS NULL hoặc IS NOT NULL.',
      ...t.trap5,
    },
    {
      tt: 6,
      situation: 'Subquery trả về nhiều dòng',
      commonMistake: 'Dùng dấu = với Subquery nhiều dòng.',
      standardFix: 'Dùng IN / NOT IN hoặc EXISTS.',
      coreExplanation:
        'Dấu = chỉ so sánh với đúng 1 giá trị đơn lẻ. Khi Subquery trả về nhiều dòng, MySQL/SQL Server sẽ báo lỗi, còn SQLite sẽ âm thầm chỉ lấy dòng đầu tiên và bỏ sót toàn bộ các dòng còn lại! Luôn dùng IN / NOT IN hoặc EXISTS.',
      ...t.trap6,
    },
  ];
}
