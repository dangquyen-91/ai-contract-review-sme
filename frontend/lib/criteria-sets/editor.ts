import type {
  CheckTest,
  CheckTestKind,
  ClauseCriteriaSetDefinition,
  ContractCriteriaSetDefinition,
  FieldKind,
  LegalArticleRef,
  CriteriaSetCheck,
  CriteriaSetDefinition,
  CriteriaSetFact,
  CriteriaSetField,
  CriteriaSetIssue,
  RequiredContentItem,
} from "@/types/criteria-sets";

export function omit<T extends object, K extends keyof T>(value: T, key: K): Omit<T, K> {
  const copy = { ...value };
  delete copy[key];
  return copy;
}

export function withOptional<T extends object, K extends keyof T>(value: T, key: K, next: T[K] | undefined): T {
  return next === undefined || next === "" ? (omit(value, key) as T) : { ...value, [key]: next };
}

export const NUMERIC_KINDS: FieldKind[] = ["money", "number", "percent", "interest_rate", "months", "days", "hours"];

export const isFactList = (definition: CriteriaSetDefinition): definition is CriteriaSetFact[] => Array.isArray(definition);
export const isContractCriteriaSet = (definition: CriteriaSetDefinition): definition is ContractCriteriaSetDefinition =>
  !Array.isArray(definition) && "contractType" in definition;
export const isClauseCriteriaSet = (definition: CriteriaSetDefinition): definition is ClauseCriteriaSetDefinition =>
  !Array.isArray(definition) && "clauseTypes" in definition;

export function checksOf(definition: CriteriaSetDefinition | null | undefined): CriteriaSetCheck[] {
  if (!definition || isFactList(definition)) return [];
  return definition.checks;
}

export function issuesUnder(issues: CriteriaSetIssue[], prefix: string) {
  return issues
    .filter((issue) => issue.path === prefix || issue.path.startsWith(`${prefix}.`))
    .map((issue) => ({ ...issue, path: issue.path.slice(prefix.length).replace(/^\./, "") }));
}

export function emptyArticle(): LegalArticleRef {
  return { sourceCode: "", article: 1, verifyText: "" };
}

export function emptyFact(): CriteriaSetFact {
  return { code: "", label: "", extraction: "" };
}

export function emptyField(): CriteriaSetField {
  return { key: "", label: "", aspect: "what", kind: "text", extraction: "" };
}

export function defaultTest(kind: CheckTestKind, fields: CriteriaSetField[], clauseType = ""): CheckTest {
  const anyField = fields[0]?.key ?? "";
  const numericField = fields.find((field) => NUMERIC_KINDS.includes(field.kind))?.key ?? "";
  switch (kind) {
    case "stated":
      return { kind, field: anyField };
    case "all_stated":
      return { kind, fields: fields.slice(0, 2).map((field) => field.key) };
    case "at_most":
    case "at_least":
      return { kind, field: numericField, limit: 0 };
    case "at_most_tiered":
    case "at_least_tiered":
      return { kind, field: numericField, tiers: [{ facts: [], limit: 0 }] };
    case "fails_when_all":
      return { kind, conditions: [{ field: anyField, op: "not_stated" }] };
    case "clause_present":
      return { kind, clauseType };
  }
}

export function emptyCheck(contractTypes: string[], fields: CriteriaSetField[]): CriteriaSetCheck {
  return {
    code: "",
    group: "completeness",
    title: "",
    appliesTo: { contractTypes },
    test: defaultTest("stated", fields),
    basis: { kind: "practice", statement: "" },
    whyItMatters: "",
    review: { status: "draft" },
  };
}

export function emptyRequiredContent(): RequiredContentItem {
  return { ref: emptyArticle(), content: "", binding: "practice", checks: [] };
}

export function publishedCodes(published: CriteriaSetDefinition | null) {
  return new Set(checksOf(published).map((check) => check.code));
}

const LIST_LABELS: Record<string, string> = {
  checks: "Tiêu chí",
  fields: "Trường",
  requiredContent: "Nội dung bắt buộc",
  notApplicable: "Khía cạnh",
  articles: "Điều luật",
  references: "Điều tham khảo",
  fallbackRules: "Quy định khi không thoả thuận",
  tiers: "Trường hợp",
  conditions: "Điều kiện",
};

const KEY_LABELS: Record<string, string> = {
  code: "Mã",
  title: "Tiêu đề",
  label: "Tên hiển thị",
  key: "Mã",
  extraction: "Câu lệnh cho AI",
  aspect: "Khía cạnh",
  kind: "Loại",
  group: "Kết quả khi không đạt",
  appliesTo: "Phạm vi áp dụng",
  contractTypes: "Loại hợp đồng",
  partyRoles: "Bên của người dùng",
  facts: "Điều kiện",
  test: "Phép kiểm",
  field: "Trường",
  limit: "Mức",
  absoluteLimit: "Mức tuyệt đối",
  clauseType: "Loại điều khoản",
  op: "Toán tử",
  value: "Giá trị",
  basis: "Căn cứ",
  statement: "Câu căn cứ",
  sourceCode: "Văn bản",
  article: "Điều",
  clause: "Khoản",
  point: "Điểm",
  verifyText: "Câu neo",
  ref: "Điều luật",
  content: "Nội dung",
  binding: "Mức độ",
  notChecked: "Lý do không kiểm tra",
  question: "Câu hỏi gợi ý",
  whyItMatters: "Vì sao quan trọng",
  suggestion: "Gợi ý sửa",
  review: "Duyệt",
  status: "Trạng thái",
  note: "Ghi chú",
  reason: "Lý do",
  clauseTypes: "Loại điều khoản",
};

export function readableIssuePath(path: string) {
  const parts = path.split(".").filter(Boolean);
  const words: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    const next = parts[i + 1];
    if (/^\d+$/.test(part)) {
      words.push(`mục thứ ${Number(part) + 1}`);
    } else if (LIST_LABELS[part] && next !== undefined && /^\d+$/.test(next)) {
      words.push(`${LIST_LABELS[part]} thứ ${Number(next) + 1}`);
      i++;
    } else {
      words.push(KEY_LABELS[part] ?? LIST_LABELS[part] ?? part);
    }
  }
  return words.join(" › ");
}

export function articleLabel(ref: LegalArticleRef & { point?: string }, sources: { code: string; label: string }[]) {
  const source = sources.find((item) => item.code === ref.sourceCode)?.label ?? ref.sourceCode;
  return [ref.point ? `điểm ${ref.point}` : "", ref.clause ? `khoản ${ref.clause}` : "", `Điều ${ref.article}`, source]
    .filter(Boolean)
    .join(" ");
}
