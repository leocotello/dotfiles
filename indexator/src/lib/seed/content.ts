/**
 * The sample community: who follows whom, how much engagement each example gets, the comments and
 * the public collections, plus the demo account's own state. Everything here is written by
 * fictional sample accounts. Comments discuss the idea, the inclusion rule or the methodology;
 * none of them gives advice, claims performance or predicts anything (`BANNED_COMMENT_PHRASES`
 * is checked by the seed tests).
 */

import type { SampleUsername } from "@/lib/domain/sample-accounts";

/** Words and phrases no seeded comment may contain (matched case-insensitively, as whole words). */
export const BANNED_COMMENT_PHRASES = [
  "buy",
  "sell",
  "undervalued",
  "guaranteed",
  "will outperform",
  "price target",
] as const;

/** `true` when `text` contains one of `BANNED_COMMENT_PHRASES` as a whole word or phrase. */
export function containsBannedPhrase(text: string): string | null {
  for (const phrase of BANNED_COMMENT_PHRASES) {
    const pattern = new RegExp(`\\b${phrase.replace(/ /g, "\\s+")}\\b`, "i");
    if (pattern.test(text)) return phrase;
  }
  return null;
}

/** [follower, followed] pairs between sample accounts (the demo account's are in `DEMO_STATE`). */
export const USER_FOLLOWS: readonly (readonly [SampleUsername, SampleUsername])[] = [
  ["marina_alves", "indexator"],
  ["theo_lindqvist", "indexator"],
  ["priya_raman", "indexator"],
  ["orbital_dan", "indexator"],
  ["gridwatcher", "indexator"],
  ["helix_notes", "indexator"],
  ["steel_and_steam", "indexator"],
  ["ada_quant", "indexator"],
  ["priya_raman", "ada_quant"],
  ["ada_quant", "priya_raman"],
  ["theo_lindqvist", "orbital_dan"],
  ["orbital_dan", "theo_lindqvist"],
  ["gridwatcher", "steel_and_steam"],
  ["steel_and_steam", "gridwatcher"],
  ["helix_notes", "priya_raman"],
  ["marina_alves", "ada_quant"],
  ["ada_quant", "marina_alves"],
  ["gridwatcher", "theo_lindqvist"],
];

/** How many sample accounts follow, like and save each example (never its own creator). */
export const ENGAGEMENT: Readonly<
  Record<string, { follows: number; likes: number; saves: number }>
> = {
  "ai-revolution": { follows: 7, likes: 6, saves: 4 },
  "women-at-the-helm": { follows: 6, likes: 6, saves: 3 },
  "next-generation": { follows: 6, likes: 5, saves: 3 },
  "semiconductor-supply-chain": { follows: 5, likes: 4, saves: 3 },
  "space-economy": { follows: 5, likes: 4, saves: 2 },
  "global-energy": { follows: 4, likes: 3, saves: 2 },
  "future-of-healthcare": { follows: 4, likes: 3, saves: 2 },
  cybersecurity: { follows: 4, likes: 3, saves: 1 },
  "defense-aerospace": { follows: 3, likes: 2, saves: 2 },
  robotics: { follows: 3, likes: 3, saves: 1 },
  "european-luxury": { follows: 3, likes: 2, saves: 1 },
  "brazils-hidden-champions": { follows: 3, likes: 2, saves: 1 },
  "latam-digital": { follows: 2, likes: 2, saves: 1 },
  "old-economy": { follows: 2, likes: 1, saves: 1 },
};

export interface SeedComment {
  author: SampleUsername;
  body: string;
  replies?: readonly { author: SampleUsername; body: string }[];
}

/** Comments per example slug, oldest first. */
export const COMMENTS: Readonly<Record<string, readonly SeedComment[]>> = {
  "ai-revolution": [
    {
      author: "priya_raman",
      body: "Nice to see the foundries and memory makers next to the model builders. The chain from chips to software is the interesting part of this one.",
    },
    {
      author: "ada_quant",
      body: "How were the custom weights set? A short note on the weighting logic would help when reading the methodology.",
      replies: [
        {
          author: "indexator",
          body: "Each company's target weight is listed in the constituents table, and the basket is reset to those targets every quarter.",
        },
      ],
    },
    {
      author: "theo_lindqvist",
      body: "Would networking companies like Arista count as AI infrastructure or as general data-centre hardware? Curious where the line is.",
    },
  ],
  "brazils-hidden-champions": [
    {
      author: "steel_and_steam",
      body: "Good mix of industrials and agribusiness. WEG and Tupy are a reminder that Brazil makes heavy equipment too.",
    },
    {
      author: "ada_quant",
      body: "What counts as lesser-known here? Is there a size limit for inclusion?",
      replies: [
        {
          author: "marina_alves",
          body: "Good question. The rule is mid-caps on B3 that lead a niche; the eligibility note spells out the criteria and the date they were checked.",
        },
      ],
    },
    {
      author: "gridwatcher",
      body: "Equal weighting makes sense for a list like this, otherwise two or three names would dominate it.",
    },
  ],
  cybersecurity: [
    {
      author: "ada_quant",
      body: "Pure-play only is a clear rule. It keeps the big platform companies out, which makes the basket easier to reason about.",
    },
    {
      author: "theo_lindqvist",
      body: "Trend Micro is the one Tokyo listing here. Are there European-listed pure plays that would qualify?",
      replies: [
        {
          author: "priya_raman",
          body: "I looked, but most European security businesses sit inside larger groups, which the pure-play rule leaves out. Suggestions are welcome.",
        },
      ],
    },
  ],
  "defense-aerospace": [
    {
      author: "orbital_dan",
      body: "Listing each company on its home exchange is a nice touch. BAE in London and Boeing in New York share a ticker but not much else.",
    },
    {
      author: "ada_quant",
      body: "With market-cap weights, how much do the three largest companies make up? A cap on single weights could be worth discussing.",
      replies: [
        {
          author: "theo_lindqvist",
          body: "The current weights are in the constituents table. I kept plain market-cap weights for now so the rule stays simple.",
        },
      ],
    },
    {
      author: "steel_and_steam",
      body: "Glad Embraer is in. It is easy to forget Brazil has a major aircraft maker.",
    },
  ],
  "european-luxury": [
    {
      author: "marina_alves",
      body: "Including Ferrari and Porsche alongside the fashion houses is an interesting call: cars as luxury goods rather than autos.",
    },
    {
      author: "helix_notes",
      body: "Does L'Oréal count as luxury or as mass-market beauty? It does both.",
      replies: [
        {
          author: "theo_lindqvist",
          body: "Fair point, it is a mixed business. The rationale column says why each company is included.",
        },
      ],
    },
    {
      author: "ada_quant",
      body: "An annual rebalance seems right for a theme that changes slowly.",
    },
  ],
  "future-of-healthcare": [
    {
      author: "marina_alves",
      body: "Interesting to see obesity drugs and gene editing in one basket. Quite different stages of development.",
    },
    {
      author: "ada_quant",
      body: "How were the custom weights chosen? Seeing the reasoning next to each theme would help.",
      replies: [
        {
          author: "helix_notes",
          body: "Larger weights for the established businesses, smaller ones for the early-stage platforms. The constituents table shows each target.",
        },
      ],
    },
    {
      author: "priya_raman",
      body: "The AI drug discovery names are a small part of the weights, which seems reasonable for such an early area.",
    },
  ],
  "global-energy": [
    {
      author: "steel_and_steam",
      body: "Putting oil majors and grid equipment makers side by side makes the transition easy to follow in one place.",
    },
    {
      author: "theo_lindqvist",
      body: "With market-cap weights Saudi Aramco is a large share of the basket. Was an equal-weight version considered?",
      replies: [
        {
          author: "gridwatcher",
          body: "It was. I kept market cap so the basket reflects the size of each business, but an equal-weight copy would make a useful comparison.",
        },
      ],
    },
    {
      author: "helix_notes",
      body: "Where does uranium fit, energy or materials? Cameco is in, so energy here.",
    },
  ],
  "latam-digital": [
    {
      author: "priya_raman",
      body: "Good coverage of payments. Are there Mexican-listed companies that would fit the rule?",
      replies: [
        {
          author: "marina_alves",
          body: "Most of the region's digital companies list in New York or São Paulo, so the basket sticks to those exchanges for now.",
        },
      ],
    },
    {
      author: "ada_quant",
      body: "Equal weight keeps MercadoLibre from dominating, which makes the rest of the list visible.",
    },
  ],
  "next-generation": [
    {
      author: "ada_quant",
      body: "Exactly the kind of rule I like: one clear criterion and a cited source for every entry.",
    },
    {
      author: "theo_lindqvist",
      body: "The note on why Alphabet is excluded is helpful. Edge cases like that make the rule clear.",
    },
    {
      author: "marina_alves",
      body: "How is the founding date chosen when a company started trading years before it was incorporated?",
      replies: [
        {
          author: "indexator",
          body: "We use the founding date the company itself gives. Where only a year is published, the entry states the full range of possible ages.",
        },
      ],
    },
  ],
  "old-economy": [
    {
      author: "gridwatcher",
      body: "Railroads, steel and cement in one basket. A good counterpoint to all the software themes on here.",
    },
    {
      author: "theo_lindqvist",
      body: "Maersk and NYK cover container shipping. Would dry bulk fit the theme too?",
      replies: [
        {
          author: "steel_and_steam",
          body: "It would. I kept the list to large companies with a long listing history; dry bulk is on my list for the next annual review.",
        },
      ],
    },
    {
      author: "orbital_dan",
      body: "Nice to see paper and pulp included. Easy to overlook.",
    },
  ],
  robotics: [
    {
      author: "theo_lindqvist",
      body: "Strong Japanese representation, which matches where many industrial robot makers are based.",
    },
    {
      author: "helix_notes",
      body: "Intuitive Surgical and Stryker in a robotics index: surgical robots count, then?",
      replies: [
        {
          author: "ada_quant",
          body: "They do. The rule covers robot makers and the automation and motion-control suppliers behind them, in any industry.",
        },
      ],
    },
    {
      author: "priya_raman",
      body: "Would warehouse automation be worth tracking as its own sub-theme?",
    },
  ],
  "semiconductor-supply-chain": [
    {
      author: "priya_raman",
      body: "Covering design software through to packaging and test is a nice way to show the whole chain.",
    },
    {
      author: "theo_lindqvist",
      body: "How did you set the weights across the layers of the chain?",
      replies: [
        {
          author: "ada_quant",
          body: "The targets are in the constituents table, and the basket is reset to them every six months.",
        },
      ],
    },
    {
      author: "orbital_dan",
      body: "Shin-Etsu is a good inclusion. Wafers are an easy step to miss.",
    },
  ],
  "space-economy": [
    {
      author: "priya_raman",
      body: "Nice mix of launch, satellite builders and earth observation in one place.",
    },
    {
      author: "ada_quant",
      body: "Does 'main business is space' have a revenue threshold, or is it a judgement call?",
      replies: [
        {
          author: "orbital_dan",
          body: "It is a judgement based on how each company describes its own business; the eligibility note states the criteria and when they were checked.",
        },
      ],
    },
  ],
  "women-at-the-helm": [
    {
      author: "ada_quant",
      body: "Every entry has a cited source and a check date. That is what makes a screen like this usable.",
    },
    {
      author: "marina_alves",
      body: "Good to see Petrobras and companies from India and Korea, not only US names.",
    },
    {
      author: "helix_notes",
      body: "What happens when a chief executive steps down? Is the company removed at the next review?",
      replies: [
        {
          author: "indexator",
          body: "The eligibility note gives the date the rule was last checked, and the composition is reviewed twice a year.",
        },
      ],
    },
  ],
};

export interface SeedCollection {
  owner: SampleUsername;
  name: string;
  description: string;
  slugs: readonly string[];
}

/** Public collections of sample accounts. */
export const PUBLIC_COLLECTIONS: readonly SeedCollection[] = [
  {
    owner: "ada_quant",
    name: "Rules first",
    description: "Baskets with an explicit inclusion rule and cited sources.",
    slugs: ["next-generation", "women-at-the-helm", "robotics", "semiconductor-supply-chain"],
  },
  {
    owner: "gridwatcher",
    name: "The physical economy",
    description: "Energy, heavy industry and the companies that build things.",
    slugs: ["global-energy", "old-economy", "defense-aerospace"],
  },
  {
    owner: "priya_raman",
    name: "The tech stack",
    description: "From chips to cloud to security.",
    slugs: ["ai-revolution", "semiconductor-supply-chain", "cybersecurity"],
  },
  {
    owner: "marina_alves",
    name: "Beyond the US",
    description: "Themes built mostly from companies listed outside the United States.",
    slugs: ["brazils-hidden-champions", "latam-digital", "european-luxury", "women-at-the-helm"],
  },
];

/** What the shared demo account holds, so "Explore with the demo account" shows every state. */
export const DEMO_STATE = {
  followsIndices: ["ai-revolution", "global-energy", "future-of-healthcare", "space-economy"],
  savesIndices: ["next-generation", "european-luxury", "cybersecurity"],
  likesIndices: ["ai-revolution", "next-generation"],
  followsUsers: ["indexator", "priya_raman"] as const satisfies readonly SampleUsername[],
  /** Each follow gives the demo account one `new_follower` notification. */
  followedBy: ["marina_alves", "theo_lindqvist"] as const satisfies readonly SampleUsername[],
  /** The demo account's question; the creator's reply gives it one `comment_replied` notification. */
  question: {
    slug: "space-economy",
    body: "How is a company with a very recent listing handled before its first trading day?",
    reply: {
      author: "orbital_dan",
      body: "It joins at the first quarterly rebalance after its first price, and until then its weight is spread over the others. The methodology section lists each case.",
    },
  },
  privateIndex: {
    name: "My first basket",
    slug: "demo-my-first-basket",
    tagline: "Six large companies I know from everyday life, equally weighted.",
    category: "technology",
    symbols: ["AAPL.XNAS", "MSFT.XNAS", "GOOGL.XNAS", "AMZN.XNAS", "JPM.XNYS", "JNJ.XNYS"],
    startDate: "2023-01-03",
  },
  draft: {
    name: "Everyday payments",
    tagline: "Card networks and digital wallets. Still deciding what belongs here.",
    category: "finance",
    symbols: ["V.XNYS", "MA.XNYS", "PYPL.XNAS"],
    startDate: "2022-01-03",
  },
  privateCollection: {
    name: "Reading list",
    description: "Indices to look at more closely.",
    slugs: ["women-at-the-helm", "old-economy", "robotics"],
  },
} as const;
