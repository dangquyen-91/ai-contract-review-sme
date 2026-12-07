"use client";

import { CircleHelp } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

const guideSteps = [
  {
    title: "Chọn hạn mức sử dụng",
    detail: "Nếu có nhiều nguồn hạn mức, chọn nguồn sẽ được trừ lượt rà soát trước khi tải tệp.",
  },
  {
    title: "Chọn hợp đồng mới hoặc phiên bản mới",
    detail: "Tạo hợp đồng mới, hoặc chọn một hợp đồng đã có để lưu tệp thành phiên bản tiếp theo (có thể kèm ghi chú).",
  },
  {
    title: "Tải tệp lên",
    detail: "Kéo thả hoặc nhấn vào khung tải lên để chọn tệp PDF, DOCX, PNG hoặc JPG, tối đa 20 MB. Tệp được tải lên ngay sau khi chọn.",
  },
  {
    title: "Xác nhận loại hợp đồng và vai trò",
    detail: "AI tự nhận diện loại hợp đồng và vai trò của bạn trong hợp đồng. Kiểm tra lại, chỉnh nếu cần rồi bắt đầu rà soát.",
  },
  {
    title: "Chờ AI rà soát",
    detail: "AI tóm tắt nội dung, tìm điều khoản rủi ro và trích thông tin chính. Bạn có thể rời trang trong lúc chờ.",
  },
  {
    title: "Xem kết quả",
    detail: "Mở trang hợp đồng để đọc rủi ro, hỏi đáp về hợp đồng hoặc nhờ chuyên gia kiểm tra.",
  },
];

export function ReviewGuideDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="Hướng dẫn rà soát hợp đồng"
          title="Hướng dẫn rà soát hợp đồng"
          className="grid size-8 shrink-0 place-items-center rounded-full text-[color:var(--muted)] transition-colors hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <CircleHelp aria-hidden="true" className="size-5" />
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Hướng dẫn rà soát hợp đồng</DialogTitle>
          <DialogDescription>Các bước để AI rà soát một hợp đồng của bạn.</DialogDescription>
        </DialogHeader>
        <ol className="m-0 grid list-none gap-4 p-0">
          {guideSteps.map((step, index) => (
            <li key={step.title} className="grid grid-cols-[28px_minmax(0,1fr)] gap-3">
              <span className="grid size-7 place-items-center rounded-full bg-blue-50 text-ui-caption font-bold text-blue-700">
                {index + 1}
              </span>
              <span>
                <strong className="block text-ui font-semibold text-[#1f2d44]">{step.title}</strong>
                <span className="mt-0.5 block text-ui-meta leading-5 text-muted-foreground">{step.detail}</span>
              </span>
            </li>
          ))}
        </ol>
        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}
