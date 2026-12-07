export type IndustryOption = { code: string; name: string };

/** Vietnamese names of the seeded catalog (backend DEFAULT_INDUSTRIES), used until the API catalog loads. */
export const DEFAULT_INDUSTRY_OPTIONS: IndustryOption[] = [
  { code: "fnb", name: "Ăn uống (F&B)" },
  { code: "retail", name: "Bán lẻ" },
  { code: "it_services", name: "Dịch vụ công nghệ thông tin" },
];

const normalize = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");

/** What to show for a stored industry: the catalog name of a code, or the text the owner typed. */
export function industryLabel(value: string | null | undefined, options: IndustryOption[]) {
  if (!value) return "";
  return options.find((option) => option.code === value)?.name ?? value;
}

/**
 * What to save for the text in the industry field: a catalog industry is saved as its
 * code so the review can use what it knows about that field; anything else as typed.
 */
export function industryValue(text: string, options: IndustryOption[]) {
  const typed = normalize(text);
  const match = options.find((option) => normalize(option.name) === typed || option.code === typed);
  return match ? match.code : text.trim().replace(/\s+/g, " ");
}
