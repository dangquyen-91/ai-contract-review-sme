"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The Google Meet room: opens in a new tab, or is copied to use on another device. */
export function MeetingRoomLink({ link }: { link: string }) {
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopy("copied");
    } catch {
      setCopy("failed");
    }
  }
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-ui-meta font-medium">Link phòng:</span>
        <a href={link} target="_blank" rel="noopener noreferrer" className="min-w-0 text-ui-meta text-primary underline underline-offset-4 [overflow-wrap:anywhere]">{link}</a>
        <Button size="sm" variant="outline" onClick={() => { void copyLink(); }}>
          {copy === "copied" ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
          <span aria-live="polite">{copy === "copied" ? "Đã sao chép" : "Sao chép"}</span>
        </Button>
      </div>
      {copy === "failed" && <p role="alert" className="m-0 text-ui-caption text-rose-800">Trình duyệt chưa cho sao chép. Hãy bôi đen link rồi sao chép.</p>}
    </div>
  );
}
