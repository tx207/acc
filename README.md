# Genshin Farm Manager — phiên bản lưu cục bộ

Website ghi chép nhiệm vụ, tính vật liệu và xem bản đồ cho nhiều tài khoản Genshin. Tài khoản, việc, ghi chú, tuyến và tiến độ thu thập được lưu trong **localStorage của trình duyệt**. Khi sử dụng không cần PostgreSQL, API server hay `DATABASE_URL`.

## Sử dụng trong trình duyệt

1. Mở **Tài khoản & Cần farm**, chọn acc. Trong **Thêm tiến trình nâng cấp**, chuyển giữa **Nhân vật / Vũ khí**, tìm trong danh mục rồi chọn cấp hiện tại và mục tiêu. Với nhân vật, có thể bật từng thiên phú để nhập cấp hiện tại/mục tiêu hoặc để **Bỏ qua**. Vật liệu và lịch farm được tính tự động.
2. Dùng **Quest tự nhập** để thêm mô tả text thuần. Checkbox cạnh mỗi việc dùng để đánh dấu hoàn thành/chưa xong.
3. Ảnh nhân vật/vũ khí thumbnail WebP được lưu cục bộ và dùng trong danh sách quest. Quest hiển thị gọn một dòng; vật liệu và chỉnh cấp mở trong **Chi tiết**. Danh sách quest và danh sách nguyên liệu có vùng cuộn riêng trong từng acc để hạn chế chèn UI.
4. Trong **Bản đồ → Tuyến**, tạo tuyến theo loại vật liệu; chọn tuyến muốn hiển thị bằng công tắc cạnh tên. Có thể dùng **Hiện tất cả / Ẩn tất cả** để bật/tắt nhanh. Phạm vi tuyến được rút gọn còn **Vùng đang xem** hoặc **Toàn bản đồ**; giới hạn chi tiết nằm trong mục **Nâng cao**.
5. Vào **Cài đặt & App → Xuất bản sao lưu JSON** thường xuyên. Chọn **Khôi phục từ JSON** để chuyển sang trình duyệt hoặc máy khác.

Nhập danh sách nhiệm vụ hàng loạt vẫn có thể dùng tab **Nhập liệu**.

LocalStorage được tách theo trình duyệt, địa chỉ và cổng. `http://localhost:3100` và `http://127.0.0.1:3100` là hai kho khác nhau. Xóa dữ liệu website, dùng trình duyệt khác hoặc thoát chế độ ẩn danh có thể làm mất dữ liệu.

**Bảo mật:** mật khẩu game được lưu dạng văn bản trong localStorage; tệp sao lưu cũng chứa mật khẩu không mã hóa. Chỉ sử dụng thiết bị tin cậy và lưu tệp sao lưu ở nơi an toàn.

## Build thành website tĩnh

Cần Node.js (phiên bản được Next.js hỗ trợ) và npm để build. Sau khi build, không cần Node, database hoặc mạng để dùng dữ liệu/ảnh đã đóng gói.

```bash
npm install
npm run build
npm start
```

Mở `http://127.0.0.1:8080`. Thư mục `out/` là website tĩnh, có thể phục vụ bằng bất kỳ static server nào. Không nên mở `index.html` bằng `file://` vì trình duyệt có thể chặn đọc tệp dữ liệu bản đồ.

Để tạo thêm một tệp nén di động:

```bash
bash scripts/build-static.sh --archive
```

Lệnh này tạo `genshin-farm-static.tar.gz`; giải nén và phục vụ các tệp bên trong bằng HTTP localhost. Không có dữ liệu cá nhân nào nằm trong bản build: dữ liệu nằm trong trình duyệt của người dùng.

## Deploy lên GitHub Pages

Workflow `.github/workflows/deploy.yml` tự build thư mục `out/` và deploy khi push lên `main`, hoặc có thể chạy thủ công từ tab **Actions**.

1. Trong repository, vào **Settings → Pages → Build and deployment** và chọn **Source: GitHub Actions**. Đây là bước cần làm một lần vì không thể bật qua mã nguồn.
2. Push workflow lên `main`; GitHub Actions sẽ tạo artifact và deploy, không cần branch `gh-pages`.

Với project page `owner/repo`, workflow tự đặt base path `/repo`; với repo `owner.github.io`, base path để trống. Để kiểm tra bản build giống project page local:

```bash
NEXT_PUBLIC_BASE_PATH=/ten-repo npm run build
touch out/.nojekyll
```

Lưu ý: repo hiện chưa chứa `public/map/tiles`, `public/map/icons`, `public/game-icons/ui` và `public/game-icons/monster`. Nếu cần bản đồ và icon đầy đủ, hãy tải/đồng bộ các asset này bằng các script trong `scripts/` trước khi build và commit chúng.

## Cài vào menu ứng dụng Kali GNOME

Chạy file `genshin-farm-linux.sh` trong thư mục `out/`, hoặc tải file từ tab **Cài đặt & App**. Chỉ định thư mục project hoặc thư mục `out/`:

```bash
bash genshin-farm-linux.sh /duong/dan/toi/project-hoac-out
```

Nếu đã có bản build tĩnh, chỉ cần Python 3 và trình duyệt để chạy. Script tạo mục menu GNOME, phục vụ các tệp tĩnh trên `http://localhost:3100`, và không cài/chạy PostgreSQL. Nếu chỉ có source, script dùng Node/npm để build tĩnh một lần. Có thể gỡ mục menu bằng `bash genshin-farm-linux.sh --uninstall`; thao tác này không xóa localStorage.

## Chuyển dữ liệu từ bản PostgreSQL cũ

Dữ liệu PostgreSQL cũ không tự xuất hiện trong localStorage và **không bị ứng dụng mới xóa**. Khi cơ sở dữ liệu cũ còn hoạt động, trong thư mục project (có cấu hình `DATABASE_URL` cũ), xuất một lần:

```bash
node scripts/export-legacy.mjs ~/genshin-farm-backup.json
```

Mở web mới → **Cài đặt & App → Khôi phục từ JSON** → chọn tệp vừa xuất. Tệp JSON từng xuất từ dashboard cũ cũng nhập được tài khoản, việc và ghi chú, nhưng không chứa tiến độ bản đồ; dùng script trên để xuất cả tiến độ map. Script xuất cũ là công cụ chuyển đổi tùy chọn; sau khi khôi phục ứng dụng không cần `DATABASE_URL` hay PostgreSQL nữa. Tệp xuất có mật khẩu dạng văn bản: không chia sẻ công khai.

## Cập nhật dữ liệu game/bản đồ

- `python3 scripts/sync-genshin.py` cập nhật catalog; `python3 scripts/prefetch-game-icons.py` tải icon tĩnh.
- `python3 scripts/sync-map.py` cập nhật tọa độ và tạo `points.bin`; `node scripts/prefetch-map-tiles.mjs -4 0` tải các tile về `public/map/tiles/`.
- `node scripts/shrink-map-icons.mjs` tối ưu icon nhãn bản đồ.

Dữ liệu bản đồ và hình ảnh thuộc về chủ sở hữu tương ứng. Tuyến đường chỉ là gợi ý ước tính, không theo địa hình thực tế.