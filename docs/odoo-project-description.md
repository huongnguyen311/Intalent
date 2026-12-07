# [Product] InTalent

## Tổng quan
InTalent là hệ thống tuyển dụng nội bộ của InApps, có hỗ trợ AI. Hệ thống gom toàn bộ quy trình tuyển dụng về một nơi: đăng tin, nhận và lọc CV, phỏng vấn, chấm điểm, gửi offer. InTalent kế thừa và mở rộng Talent Pool (kho nhân tài) hiện có.

## Mục tiêu
- Rút ngắn thời gian tuyển: AI đọc CV, chấm mức độ khớp với JD và gợi ý ứng viên phù hợp.
- Giữ lại nhân tài: mọi CV vào một kho chung, tìm lại được cho vị trí sau.
- Làm việc theo vai trò: HR, Hiring Manager và Interviewer mỗi người thấy đúng việc của mình.
- Số liệu minh bạch: Dashboard phễu tuyển dụng, nguồn ứng viên, lý do loại, thời gian tuyển.

## Phạm vi
**Trong phạm vi:** từ lúc mở vị trí tuyển dụng đến khi ứng viên nhận offer.
- Quản lý JD và vị trí tuyển dụng (Job), quy trình duyệt mở vị trí.
- Trang tuyển dụng (Careers) để ứng viên nộp hồ sơ.
- Pipeline theo từng vị trí: các vòng sàng lọc, bài test, phỏng vấn, offer; rule tự động chuyển bước.
- Lịch phỏng vấn, email mời và nhắc hội đồng (kèm file lịch .ics), scorecard chấm điểm.
- Offer: gửi, gia hạn, ghi nhận đồng ý hoặc từ chối.
- Kho nhân tài: tải CV (lẻ hoặc hàng loạt), AI đọc CV, phát hiện trùng, tìm kiếm bằng AI.
- Chiến dịch tuyển dụng, ghi chú liên hệ, nhật ký hoạt động.
- Cổng ứng viên: ứng viên đăng nhập để tự cập nhật CV và theo dõi hồ sơ.

**Ngoài phạm vi:** onboarding và quản lý nhân viên sau khi nhận offer. Phần này chuyển sang công cụ nội bộ khác.

## Người dùng và vai trò
- **Super Admin:** cấu hình hệ thống, toàn quyền.
- **Recruitment Lead (HR Lead):** quản lý toàn bộ tuyển dụng, quản lý tài khoản Recruiter, Hiring Manager, Interviewer; được xuất dữ liệu có thông tin cá nhân.
- **Recruiter:** phụ trách các vị trí được giao, xử lý hồ sơ, lịch phỏng vấn, offer.
- **Hiring Manager:** đánh giá và quyết định ứng viên cho vị trí của mình.
- **Interviewer:** xem lịch, phỏng vấn và nộp scorecard.
- **Ứng viên:** tự cập nhật CV và theo dõi hồ sơ.

Thông tin cá nhân (email, số điện thoại) được bảo vệ: mở xem theo từng hồ sơ và có ghi lại nhật ký.

## Tình trạng
- Đã có bản mockup tương tác đầy đủ các luồng chính, đang review với COO và chỉnh theo góp ý.
- Phạm vi chi tiết và tiêu chí nghiệm thu (AC) theo dõi trong Google Sheet "[Intalent] Scope_ AC".

## Liên kết
- Mockup: https://intalent.vercel.app
- Tài liệu phạm vi và AC: Google Sheet "[Intalent] Scope_ AC"
- PRD: AI_Recruitment_SaaS_PRD_MVP.pdf
- Talent Pool hiện tại (chỉ xem): https://talentpool.inapps.net
