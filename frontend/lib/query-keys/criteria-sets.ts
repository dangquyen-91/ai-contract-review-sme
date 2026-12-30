export const criteriaSetKeys = {
  all: ["criteria-sets"] as const,
  meta: ["criteria-sets", "meta"] as const,
  units: ["criteria-sets", "units"] as const,
  unit: (id: string) => ["criteria-sets", "units", id] as const,
  candidate: ["criteria-sets", "candidate"] as const,
  releases: ["criteria-sets", "releases"] as const,
  release: (id: string) => ["criteria-sets", "releases", id] as const,
  legalCheck: ["criteria-sets", "legal-check"] as const,
  testRuns: ["criteria-sets", "test-runs"] as const,
  testRun: (id: string) => ["criteria-sets", "test-runs", id] as const,
};
