export const playbookKeys = {
  all: ["playbooks"] as const,
  meta: ["playbooks", "meta"] as const,
  units: ["playbooks", "units"] as const,
  unit: (id: string) => ["playbooks", "units", id] as const,
  candidate: ["playbooks", "candidate"] as const,
  releases: ["playbooks", "releases"] as const,
  release: (id: string) => ["playbooks", "releases", id] as const,
  legalCheck: ["playbooks", "legal-check"] as const,
  testRuns: ["playbooks", "test-runs"] as const,
  testRun: (id: string) => ["playbooks", "test-runs", id] as const,
};
