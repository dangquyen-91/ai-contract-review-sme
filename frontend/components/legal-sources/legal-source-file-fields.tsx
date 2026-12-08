export const legalSourceFieldClass = "min-h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-ui leading-normal text-card-foreground [color-scheme:light] focus-visible:outline-2 focus-visible:outline-ring";

const fileInputClass = "w-full min-w-0 cursor-pointer rounded-lg border border-dashed border-input bg-muted/30 p-2 text-ui text-muted-foreground file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-2 file:text-ui file:font-medium file:text-primary hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-ring";

export function LegalSourceFileFields() {
  return (
    <>
      <label className="grid gap-2 text-ui sm:col-span-2">
        Tài liệu *
        <input name="file" type="file" required accept=".pdf,.docx,.txt" className={fileInputClass} />
        <span className="text-ui-meta text-muted-foreground">PDF, DOCX hoặc TXT · Tối đa 20 MB</span>
      </label>
      <label className="grid gap-2 text-ui sm:col-span-2">
        Tổng số điều dự kiến (không bắt buộc)
        <input name="expectedArticleCount" type="number" min={1} max={5000} step={1} className={`${legalSourceFieldClass} sm:max-w-60`} />
        <span className="text-ui-meta text-muted-foreground">Tổng số điều của toàn bộ văn bản để đối chiếu phần còn thiếu.</span>
      </label>
    </>
  );
}
