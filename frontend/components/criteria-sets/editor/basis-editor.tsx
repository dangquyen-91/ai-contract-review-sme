"use client";
import type { BasisKind, CheckBasis, CriteriaSetMeta } from "@/types/criteria-sets";
import { ArticleRefList } from "./article-ref-editor";
import { FormRow, SelectInput, TextArea } from "./editor-controls";

function switchKind(basis: CheckBasis, kind: BasisKind): CheckBasis {
  const refs = basis.kind === "law" ? (basis.articles ?? []) : (basis.references ?? []);
  if (kind === "law") return { kind, statement: basis.statement, articles: refs };
  return { kind, statement: basis.statement, ...(refs.length ? { references: refs } : {}) };
}

export function BasisEditor({
  basis,
  onChange,
  meta,
}: {
  basis: CheckBasis;
  onChange: (basis: CheckBasis) => void;
  meta: CriteriaSetMeta;
}) {
  const law = basis.kind === "law";
  return (
    <div className="space-y-3">
      <FormRow
        label="Loại căn cứ"
        hint="Tiêu chí nhóm Vi phạm phải dựa trên điều luật; nhóm Chưa rõ ràng và Nên thương lượng không được dựa trên điều luật."
      >
        <SelectInput<BasisKind>
          value={basis.kind}
          options={meta.basisKinds.map((kind) => ({ value: kind.code, label: kind.label }))}
          onChange={(kind) => onChange(switchKind(basis, kind))}
        />
      </FormRow>
      <FormRow label="Câu căn cứ hiển thị cho người dùng" required>
        <TextArea value={basis.statement} rows={2} onChange={(statement) => onChange({ ...basis, statement })} />
      </FormRow>
      <FormRow
        label={law ? "Điều luật làm căn cứ" : "Điều luật tham khảo"}
        hint={law ? "Cần ít nhất một điều; mọi điều phải xác minh được trong kho pháp lý mới áp dụng được." : "Không bắt buộc."}
      >
        <ArticleRefList
          meta={meta}
          value={(law ? basis.articles : basis.references) ?? []}
          addLabel={law ? "Thêm điều luật" : "Thêm điều tham khảo"}
          onChange={(refs) =>
            onChange(
              law
                ? { ...basis, articles: refs }
                : refs.length
                  ? { ...basis, references: refs }
                  : { kind: basis.kind, statement: basis.statement },
            )
          }
        />
      </FormRow>
    </div>
  );
}
