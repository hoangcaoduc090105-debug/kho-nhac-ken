# Bảo Saxophone — hướng dẫn cho Claude

Tên hiện trên app là **Bảo Saxophone** (chủ dự án đổi 2026-12-05; tên cũ "Kho Nhạc Kèn"). Thư mục, kho GitHub, địa chỉ trang, `APP_ID` (`kho-nhac-ken`) và khóa `localStorage` **giữ tên cũ** — đổi là mất dữ liệu trên máy ba và hỏng bản đã cài.

Sổ bài nhạc YouTube của ba chủ dự án (thổi kèn đệm/solo cho lễ, nhà hàng, tiệc cưới). Ba dùng YouTube Premium trên **Samsung Galaxy Tab A11+ (SM-X230, Android)**. Vấn đề gốc: danh sách video đã tải trong YouTube không xếp theo chữ cái, không chia chủ đề. App này giữ link, chia chủ đề, xếp A → Z, tìm không dấu; bấm "Phát" thì xem ngay trong app (cần mạng), có nút dự phòng mở sang ứng dụng YouTube (bài đã tải phát được khi không có mạng).

- Trang đang chạy: https://hoangcaoduc090105-debug.github.io/kho-nhac-ken/
- Kho mã: https://github.com/hoangcaoduc090105-debug/kho-nhac-ken (công khai, nhánh `main`). GitHub Pages lấy thẳng từ `main` / thư mục gốc, không có bước build: **push lên `main` là triển khai ngay** (khoảng 1 phút).
- Không có `gh`. Từ 2026-12-16 Keychain giữ khóa của tài khoản mới `duchoang31231021144-gif`, tài khoản này **chưa có quyền ghi** vào kho → `git push` bị 403. Đẩy qua plugin GitHub của Claude (đăng nhập `hoangcaoduc090105-debug`): đẩy lên nhánh tạm, so khớp với commit ở máy (`git diff <commit> origin/<nhánh>` phải rỗng), rồi mới gộp vào `main`. Hoặc chủ dự án thêm tài khoản mới làm cộng tác viên của kho.
- Đã kiểm trên trang thật bằng trình duyệt máy tính (2026-12-05): mở từ link chia sẻ `?text=`, lấy tên bài, service worker đăng ký, phát video trong app (có quảng cáo khi chưa đăng nhập Premium). **Chưa thử trên Galaxy Tab của ba**: cài ra màn hình chính, "Nhạc Kèn" trong bảng Chia sẻ của YouTube, quảng cáo khi đã đăng nhập Premium, mở app khi mất mạng.

Ứng dụng thứ ba của chủ dự án, sau My Gym Progress (`~/Documents/my-gym-progress`) và Bếp Nhà (`~/Documents/App nấu ăn`). Giữ cùng tinh thần: local-first, không backend, không tài khoản, người lớn tuổi dễ dùng.

## Cách làm việc
- Trả lời và viết giao diện bằng **tiếng Việt**, giọng miền Nam, xưng "ba".
- Việc lớn/đổi hướng: trình bày phương án, chờ duyệt. Ưu tiên: đơn giản, không tốn phí, không phải bảo trì.
- Báo cáo trung thực cái gì đã thử, cái gì chưa. Commit/push chỉ khi được yêu cầu.
- **Đừng làm phức tạp**: chủ dự án nói rõ ba lớn tuổi, chỉ cần giải đúng vấn đề.

## Kiến trúc
- Trang tĩnh thuần, **không bước build**: `index.html`, `styles.css`, `app.js` (JS thường, không thư viện), `sw.js`, `manifest.webmanifest`, `icons/`.
- Dữ liệu: một khóa `localStorage` `khonhacken.v1` = `{ app, version, topics[{id,name,icon}], videos[{id,ytId,title,note,topicIds[],addedAt}], sets[{id,name,videoIds[],createdAt}], settings{size,sort}, lastBackup }`. `sets` (buổi diễn) thêm sau: `load()` tự bổ sung mảng rỗng cho dữ liệu cũ. Đổi cấu trúc thì tăng `version` và chuyển đổi trong `load()`; file sao lưu cũ vẫn phải khôi phục được.
- Điều hướng bằng hash (`#/`, `#/cd/<id|all|none>`, `#/them?cd=`, `#/sua/<id>`, `#/phat/<id>[?ds=<setId>]`, `#/dien`, `#/dien/<setId>`, `#/dien/<setId>/them`, `#/chu-de`, `#/cai-dat`, `#/huong-dan`) để nút Quay lại của Android chạy đúng.
- Máy rộng ≥ 900 px (tablet nằm ngang): cột chủ đề trái + danh sách phải. Hẹp hơn: lưới chủ đề → trang chủ đề.
- Tên bài lấy tự động qua YouTube oEmbed (có CORS). Ảnh bìa `i.ytimg.com/vi/<id>/mqdefault.jpg`. CSP trong `index.html` chỉ cho phép đúng các nguồn này + Google Fonts.
- **Phát trong app** (chủ dự án yêu cầu 2026-12-05): `#/phat/<id>` nhúng `https://www.youtube.com/embed/<id>` (không dùng `youtube-nocookie` để Chrome đã đăng nhập Premium có cơ hội không bị quảng cáo — chưa kiểm trên máy ba). Trình phát nhúng **cần mạng**; bài tải về bằng Premium chỉ phát không mạng trong ứng dụng YouTube, nên màn hình phát luôn có nút "Mở trong ứng dụng YouTube", và khi `navigator.onLine` là false thì hiện nút đó thay cho video. **Mất mạng** (ba báo 2026-12-16: tưởng đã tải về là phát được trong app): bấm bất kỳ link `#/phat/…` hay "Bài kế tiếp" thì vẫn sang màn hình phát nhưng đồng thời tự mở bài trong ứng dụng YouTube (`openInYouTube`, bộ bắt click toàn trang + `data-go`). Trên Android link mở YouTube là `intent://…;package=com.google.android.youtube` (link https có thể bị mở trong Chrome, mất mạng là trắng trang); `ON_ANDROID` tính cả tablet đang để Chrome ở chế độ trang cho máy tính (UA Linux + màn cảm ứng). Có mạng lại (`online`) khi đang ở màn hình mất mạng thì tự vẽ lại để phát trong app. Đã thử bằng giả lập trên máy tính; **chưa thử trên Galaxy Tab** xem intent có mở đúng bản đã tải khi bật chế độ máy bay. Xoay máy không được vẽ lại màn hình này (video sẽ phát lại từ đầu). iframe phải gửi referrer (`strict-origin-when-cross-origin`), thiếu là YouTube báo lỗi 153.
- **Buổi diễn** (thêm 2026-12-05): mỗi buổi là một danh sách bài có thứ tự (`sets`). `#/dien/<id>/them` là màn hình chọn bài (bấm là lưu ngay), `#/dien/<id>` xếp thứ tự bằng ▲▼. Phát từ danh sách thì địa chỉ có `?ds=<setId>`: màn hình phát hiện "Bài 3 / 8" và nút Bài trước / Bài kế tiếp; chuyển bài dùng `location.replace` để nút Quay lại về thẳng danh sách. Một bài chỉ nằm một lần trong mỗi danh sách. Xoá bài khỏi kho thì gỡ khỏi mọi danh sách; xoá danh sách không xoá bài. Chưa làm: tự sang bài kế khi video hết.
- **Share target** trong manifest: khi đã cài app (Chrome Android), trong YouTube bấm Chia sẻ → "Nhạc Kèn" → mở `./?text=<link>` → `takeShare()` chuyển sang `#/them` với link điền sẵn. Tên trong bảng Chia sẻ là `short_name` của manifest ("Bảo Saxophone").
- Service worker: tệp của app lấy mạng trước rồi mới tới bản lưu (để cập nhật tự tới); ảnh bìa và font lấy bản lưu trước. Đổi danh sách tệp thì tăng `VERSION` trong `sw.js`.

## Quy tắc
- Xếp tên bằng `Intl.Collator('vi')`; nhóm chữ cái bỏ dấu thanh nhưng **Đ để riêng** sau D. Tìm kiếm bỏ dấu (`plain()`), mọi từ phải khớp (tên + ghi chú).
- Một bài thuộc nhiều chủ đề được. Không trùng video (`ytId`). Xoá chủ đề không xoá bài; bài không còn chủ đề hiện ở "Chưa xếp chủ đề".
- Khôi phục sao lưu là **chỉ thêm** (gộp theo tên chủ đề, `ytId`, và tên danh sách buổi diễn), không ghi đè.
- Giao diện: chữ ≥ 18 px (3 cỡ: 18/20/22 px gốc), vùng chạm ≥ 56 px (nút chữ cái 48 px), biểu tượng luôn kèm chữ, hộp xác nhận có nút an toàn to ở trên. Màu đồng thau `--brass` chỉ để trang trí, không dùng cho chữ.

## Chạy thử
```bash
cd ~/Documents/kho-nhac-ken && python3 -m http.server 8765   # mở http://localhost:8765
```
Service worker và share target chỉ chạy trên https (sau khi triển khai). Biểu tượng (cây kèn saxophone màu đồng trên nền đỏ rượu, chủ dự án yêu cầu 2026-12-05): sửa `scripts/icon.svg` rồi `node scripts/build-icons.mjs` (mượn `sharp` trong thư mục App nấu ăn). Đổi biểu tượng thì **tăng `?v=` ở đường dẫn biểu tượng** trong `manifest.webmanifest`, `index.html` và `SHELL` của `sw.js`, rồi tăng `VERSION`. Lý do: 2026-12-16 máy ba vẫn hiện logo nốt nhạc cũ 11 ngày sau khi đổi. Chrome Android chỉ cập nhật biểu tượng app đã cài khi kiểm manifest (khi mở app, tối đa 24 giờ một lần) và thấy biểu tượng đổi, rồi chỉ cài bản cập nhật khi app đã đóng hẳn, máy đang sạc và có Wi-Fi; đổi biểu tượng hay tên có thể phải bấm đồng ý trong hộp hỏi của Chrome. Ép cập nhật ngay trên máy: Chrome → `about://webapks` → nút Update.
