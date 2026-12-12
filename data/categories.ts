/**
 * Category tree. Child slugs must match the scoring profiles in
 * src/lib/spudscore.ts, and `scoring_profile` must equal the child slug, so
 * the correct dimension weights apply. Categories without a profile fall back
 * to the default profile, which is deliberate rather than accidental.
 */

export interface CategorySeed {
  slug: string;
  name: string;
  parent_slug: string | null;
  description: string;
  scoring_profile: string;
  sort_order: number;
}

export const CATEGORIES: CategorySeed[] = [
  {
    slug: 'ai',
    name: 'Artificial intelligence',
    parent_slug: null,
    description:
      'Assistants, coding agents, local models, APIs, image and video generation tools, and the infrastructure that runs them.',
    scoring_profile: 'default',
    sort_order: 10,
  },
  {
    slug: 'ai-coding-agents',
    name: 'AI coding agents',
    parent_slug: 'ai',
    description:
      'Tools that read a codebase, plan changes and edit or run code on your behalf. Rated on task performance, cost, reliability and data handling.',
    scoring_profile: 'ai-coding-agents',
    sort_order: 11,
  },
  {
    slug: 'ai-assistants',
    name: 'AI assistants',
    parent_slug: 'ai',
    description: 'General assistants and local runtimes you talk to: hosted chat products and desktop model runners.',
    scoring_profile: 'ai-assistants',
    sort_order: 12,
  },
  {
    slug: 'ai-subscriptions',
    name: 'AI subscriptions',
    parent_slug: 'ai',
    description:
      'Paid plans for AI services. Rated on capability, real value, limits, terms and what happens to your data.',
    scoring_profile: 'ai-subscriptions',
    sort_order: 13,
  },
  {
    slug: 'local-ai-models',
    name: 'Local AI models',
    parent_slug: 'ai',
    description:
      'Open-weight models you can run yourself. Rated on quality, memory footprint, throughput, hardware compatibility and licence freedom.',
    scoring_profile: 'local-ai-models',
    sort_order: 14,
  },
  {
    slug: 'hardware',
    name: 'Computer hardware',
    parent_slug: null,
    description: 'Graphics cards, mini PCs, single-board computers, servers, storage, memory and networking gear.',
    scoring_profile: 'default',
    sort_order: 20,
  },
  {
    slug: 'gpus',
    name: 'Graphics cards',
    parent_slug: 'hardware',
    description:
      'Discrete GPUs for gaming, local AI inference and workstation work. Rated on performance, value, efficiency and driver quality.',
    scoring_profile: 'gpus',
    sort_order: 21,
  },
  {
    slug: 'mini-pcs',
    name: 'Mini PCs',
    parent_slug: 'hardware',
    description: 'Small-form-factor desktops and compact home servers.',
    scoring_profile: 'mini-pcs',
    sort_order: 22,
  },
  {
    slug: 'single-board-computers',
    name: 'Single-board computers',
    parent_slug: 'hardware',
    description: 'Low-cost, low-power boards for tinkering, automation, media and edge work.',
    scoring_profile: 'single-board-computers',
    sort_order: 23,
  },
  {
    slug: 'software',
    name: 'Software',
    parent_slug: null,
    description: 'Operating systems, developer tools, self-hosted applications, cloud services and hosting providers.',
    scoring_profile: 'default',
    sort_order: 30,
  },
  {
    slug: 'homelab-software',
    name: 'Homelab software',
    parent_slug: 'software',
    description: 'Self-hosted platforms, virtualisation, storage and media software.',
    scoring_profile: 'homelab-software',
    sort_order: 31,
  },
  {
    slug: 'hosting',
    name: 'Hosting and cloud',
    parent_slug: 'software',
    description: 'Hosting providers and cloud platforms, rated on price predictability, reliability and lock-in.',
    scoring_profile: 'hosting',
    sort_order: 32,
  },
  {
    slug: 'emerging',
    name: 'Emerging technology',
    parent_slug: null,
    description:
      'Robotics, 3D printing, edge computing, distributed systems and experimental architectures. Coverage starts when there is evidence to publish.',
    scoring_profile: 'default',
    sort_order: 40,
  },
];
