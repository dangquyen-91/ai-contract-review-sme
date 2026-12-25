export const legalSourceKeys = {
  list: ["admin", "legal-sources"] as const,
  detail: (id: string) => ["admin", "legal-sources", "detail", id] as const,
  history: (id: string, page: number, action: string) => ["admin", "legal-sources", "history", id, page, action] as const,
  articles: (id: string) => ["admin", "legal-sources", "articles", id] as const,
  usage: (id: string) => ["admin", "legal-sources", "usage", id] as const,
  catalog: ["admin", "legal-sources", "catalog"] as const,
  health: ["admin", "health"] as const,
};
