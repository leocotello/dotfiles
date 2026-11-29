export interface SampleAccount {
  username: string;
  displayName: string;
  /** The official Indexator account that publishes the editorial example indices. */
  isEditorial: boolean;
}

/**
 * Accounts created by the seed. Apart from the editorial account they are fictional sample
 * profiles (`users.isSample = true`) and their bios say so. Full profiles (bio, avatar colour,
 * interests) live in `src/data/seed/sample-users.json`.
 */
export const SAMPLE_ACCOUNTS = [
  { username: "indexator", displayName: "Indexator Editorial", isEditorial: true },
  { username: "marina_alves", displayName: "Marina Alves", isEditorial: false },
  { username: "theo_lindqvist", displayName: "Theo Lindqvist", isEditorial: false },
  { username: "priya_raman", displayName: "Priya Raman", isEditorial: false },
  { username: "orbital_dan", displayName: "Dan Okafor", isEditorial: false },
  { username: "gridwatcher", displayName: "Grid Watcher", isEditorial: false },
  { username: "helix_notes", displayName: "Helix Notes", isEditorial: false },
  { username: "steel_and_steam", displayName: "Steel & Steam", isEditorial: false },
  { username: "ada_quant", displayName: "Ada Quant", isEditorial: false },
  { username: "demo", displayName: "Demo Investor", isEditorial: false },
] as const satisfies readonly SampleAccount[];

export type SampleUsername = (typeof SAMPLE_ACCOUNTS)[number]["username"];

export const SAMPLE_USERNAMES = SAMPLE_ACCOUNTS.map((account) => account.username) as [
  SampleUsername,
  ...SampleUsername[],
];

/** The official account behind editor's picks and the editorial index of the day. */
export const EDITORIAL_USERNAME: SampleUsername = "indexator";

/** The shared account behind the one-click demo login (`ENABLE_DEMO_LOGIN`). */
export const DEMO_USERNAME: SampleUsername = "demo";

/** Every bio of a fictional sample profile starts with this label. */
export const SAMPLE_BIO_PREFIX = "Sample profile · ";

/**
 * E-mail address a seeded account is stored under. The reserved `.example` TLD guarantees nothing
 * can ever be delivered to it.
 */
export function sampleAccountEmail(username: string): string {
  return `${username}@samples.indexator.example`;
}

export function isSampleUsername(value: unknown): value is SampleUsername {
  return typeof value === "string" && (SAMPLE_USERNAMES as readonly string[]).includes(value);
}
