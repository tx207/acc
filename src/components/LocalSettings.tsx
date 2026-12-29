"use client";

import { useRef, useState } from "react";
import { createBackup, restoreBackup } from "@/lib/local-store";
import { assetUrl } from "@/lib/assets";

export default function LocalSettings() {
  const fileInput = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  const exportData = () => {
    try {
      const backup = createBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `genshin-farm-sao-luu-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setIsError(false);
      setMessage("Đã tải bản sao lưu. Hãy cất tệp ở nơi an toàn.");
    } catch (error) {
      setIsError(true);
      setMessage(`Không xuất được dữ liệu: ${(error as Error).message}`);
    }
  };

  const restoreFile = async (file: File) => {
    if (!window.confirm("Khôi phục sẽ thay toàn bộ dữ liệu đang lưu trong trình duyệt này. Hãy xuất sao lưu trước nếu cần. Tiếp tục?")) return;
    try {
      if (file.size > 25 * 1024 * 1024) throw new Error("Tệp vượt quá 25 MB.");
      const parsed: unknown = JSON.parse(await file.text());
      const result = restoreBackup(parsed);
      setIsError(false);
      setMessage(`Đã khôi phục ${result.accounts} tài khoản, ${result.tasks} việc, ${result.notes} ghi chú và ${result.points} điểm bản đồ. Đang tải lại…`);
      window.setTimeout(() => window.location.reload(), 600);
    } catch (error) {
      setIsError(true);
      setMessage(`Không khôi phục được: ${(error as Error).message}. Dữ liệu hiện tại được giữ nguyên.`);
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="rounded border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold">Dữ liệu trên thiết bị</h2>
          <span className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">localStorage</span>
        </div>
        <p className="mt-2 text-xs leading-5 text-slate-600">
          Tài khoản, nhiệm vụ, ghi chú và tiến độ thu thập được lưu trong trình duyệt này. Không cần PostgreSQL, tài khoản đăng nhập hay DATABASE_URL.
          Dữ liệu không tự đồng bộ sang máy hoặc trình duyệt khác.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button onClick={exportData} className="rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800">
            Xuất bản sao lưu JSON
          </button>
          <button onClick={() => fileInput.current?.click()} className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50">
            Khôi phục từ JSON
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label="Chọn tệp sao lưu JSON"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) void restoreFile(file);
            }}
          />
        </div>
        {message && (
          <p role="status" className={`mt-3 rounded border px-2 py-1.5 text-xs ${isError ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-700"}`}>
            {message}
          </p>
        )}
        <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-2 text-xs leading-5 text-amber-900">
          <strong>Lưu ý bảo mật:</strong> mật khẩu tài khoản game và tệp sao lưu được lưu dạng văn bản, không mã hóa. Chỉ dùng trên thiết bị tin cậy, không chia sẻ tệp sao lưu.
          Xóa dữ liệu trang web hoặc dùng chế độ ẩn danh có thể làm mất dữ liệu; hãy sao lưu thường xuyên.
        </div>
        <p className="mt-2 text-[11px] leading-4 text-slate-500">
          Trình duyệt lưu dữ liệu theo địa chỉ và cổng. Khi dùng ứng dụng Linux, luôn mở bằng cùng địa chỉ localhost để thấy dữ liệu cũ.
        </p>
      </section>

      <section className="rounded border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold">Chuyển dữ liệu từ bản cũ</h2>
        <p className="mt-2 text-xs leading-5 text-slate-600">
          Nếu trước đây bạn dùng bản PostgreSQL, dữ liệu cũ không tự xuất hiện trong trình duyệt. Trong thư mục project cũ, khi cơ sở dữ liệu cũ còn hoạt động, chạy lệnh xuất một lần sau rồi chọn tệp đó ở “Khôi phục từ JSON”.
        </p>
        <pre className="mt-2 overflow-x-auto rounded bg-slate-900 p-2.5 text-[11px] leading-5 text-slate-100">{"node scripts/export-legacy.mjs ~/genshin-farm-backup.json"}</pre>
        <p className="mt-2 text-[11px] leading-4 text-slate-500">
          Chỉ công cụ chuyển đổi cần cấu hình kết nối cũ; ứng dụng sau khi khôi phục không cần cơ sở dữ liệu. JSON dashboard cũ có tài khoản, việc và ghi chú nhưng không có tiến độ map; dùng lệnh trên nếu muốn chuyển cả tiến độ map.
        </p>
      </section>

      <section className="rounded border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold">Ứng dụng trên Kali GNOME</h2>
        <p className="mt-2 text-xs leading-5 text-slate-600">
          Tải file cài đặt và chạy một lần từ thư mục project hoặc thư mục web tĩnh đã build. Menu GNOME sẽ có mục Genshin Farm Manager; khi chạy chỉ cần Python 3 và trình duyệt.
        </p>
        <a href={assetUrl("/genshin-farm-linux.sh")} download className="mt-3 inline-block rounded bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800">
          Tải trình cài đặt Linux (.sh)
        </a>
        <pre className="mt-3 overflow-x-auto rounded bg-slate-900 p-2.5 text-[11px] leading-5 text-slate-100">{"chmod +x genshin-farm-linux.sh\n./genshin-farm-linux.sh /duong/dan/toi/project-hoac-out"}</pre>
      </section>

      <section className="rounded border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold">Xuất website tĩnh</h2>
        <p className="mt-2 text-xs leading-5 text-slate-600">
          Build một thư mục web tĩnh, sau đó phục vụ bằng bất kỳ static server nào. Không cần server ứng dụng hay cơ sở dữ liệu khi sử dụng.
        </p>
        <pre className="mt-2 overflow-x-auto rounded bg-slate-900 p-2.5 text-[11px] leading-5 text-slate-100">{"STATIC_EXPORT=1 npm run build\npython3 -m http.server 8080 --bind 127.0.0.1 --directory out"}</pre>
        <p className="mt-2 text-[11px] leading-4 text-slate-500">
          Mở http://127.0.0.1:8080. Nên dùng HTTP localhost thay vì mở trực tiếp index.html, vì dữ liệu bản đồ được tải từ các tệp đi kèm.
        </p>
      </section>
    </div>
  );
}