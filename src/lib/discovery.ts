import type { D1Database } from './d1';
import { all, exec, one } from './db';
import { fetchWithSafeRedirects } from './security';
import {
  DUPLICATE_THRESHOLD,
  FeedError,
  USER_AGENT,
  chooseDivision,
  fetchFeed,
  loadProductRefs,
  matchProduct,
  normaliseUrl,
  similarity,
  titleHash,
  type FeedItem,
} from './newsroom';

/**
 * Specialized discovery for The Rotten Potato.
 *
 * The mainstream newsroom already reads a handful of large feeds. This layer
 * adds beats that readers are unlikely to meet on every technology site:
 * independent developers, Linux development, alternative operating systems,
 * retro computing, experimental AI, homelabs, hardware modifications, computer
 * architecture, affordable technology, unusual engineering, open-source
 * research, repairability, privacy technology and GitHub repositories.
 *
 * Every source is registered in the existing `news_sources` table with a
 * credibility score and one or more beat tags. Discovery is gated by five
 * checks before an item reaches the editorial queue:
 *
 *   1. credibility — known source, permitted endpoint, reliability floor;
 *   2. freshness   — dated and inside the age window; stale or undated items go;
 *   3. deduplication — canonical URL, title hash and cross-source fuzzy title;
 *   4. relevance   — beat match, technical specificity, clarity, freshness;
 *   5. ranking     — the same relevance score, with its components kept.
 *
 * Popularity is never a selection input. Star counts, points and view counts are
 * not part of the score; a repository's stars are stored as context only, and a
 * test asserts that changing them cannot change a ranking.
 */

// ---------------------------------------------------------------------------
// Beats
// ---------------------------------------------------------------------------

export interface BeatDef {
  slug: string;
  name: string;
  description: string;
  keywords: readonly RegExp[];
}

export const BEATS: readonly BeatDef[] = [
  {
    slug: 'github-repositories',
    name: 'GitHub repositories',
    description: 'Interesting repositories, unconventional software and overlooked open-source projects.',
    keywords: [
      /\b(github|repository|repo|open[- ]source|cli|library|sdk|framework|self[- ]hosted|developer tool)\b/i,
      /\b(written in (?:rust|go|zig|c|c\+\+|python|ocaml|haskell|forth)|new (?:tool|cli|library|language|compiler|engine|runtime))\b/i,
    ],
  },
  {
    slug: 'independent-dev-blogs',
    name: 'Independent developer blogs',
    description: 'People who build things and write down what actually happened.',
    keywords: [
      /\b(i built|i wrote|side project|debugging|root cause|post[- ]mortem|weekend project|my (?:laptop|server|homelab))\b/i,
      /\b(blog|wrote|notes on|lessons from|what i learned)\b/i,
    ],
  },
  {
    slug: 'linux-development',
    name: 'Linux development',
    description: 'Kernel work, drivers, desktop plumbing and the people who maintain them.',
    keywords: [
      /\b(linux|kernel|kconfig|systemd|wayland|mesa|pipewire|btrfs|ext4|ebpf|driver|upstream|patch series|rust for linux|kde|gnome|glibc|musl)\b/i,
    ],
  },
  {
    slug: 'alternative-os',
    name: 'Alternative operating systems',
    description: 'Haiku, the BSDs, Plan 9, hobby systems and everything that is not the default.',
    keywords: [
      /\b(haiku|reactos|freebsd|openbsd|netbsd|dragonfly|redox|serenityos|templeos|plan 9|beos|morphos|aros|distro|operating system|bsd|kernel alternative)\b/i,
    ],
  },
  {
    slug: 'retro-computing',
    name: 'Retro computing',
    description: 'Old machines, new tricks, emulation and the hardware that started it.',
    keywords: [
      /\b(retro|8[- ]bit|16[- ]bit|commodore|amiga|atari|apple ii|nes|snes|sega|game boy|zx spectrum|ms[- ]dos|vintage|floppy|tape|crt|6502|z80|68000|8086|emulator|emulation)\b/i,
    ],
  },
  {
    slug: 'experimental-ai',
    name: 'Experimental AI',
    description: 'Local inference, unusual model work and research that is not a product launch.',
    keywords: [
      /\b(llm|inference|quantiz\w*|transformer|diffusion|model weights|fine[- ]tun\w*|mixture of experts|moe|kv cache|tokeni[sz]er|agentic|embedding|rag|preprint|benchmark)\b/i,
    ],
  },
  {
    slug: 'homelabs',
    name: 'Homelabs',
    description: 'Self-hosted infrastructure, small servers and racks that live in a cupboard.',
    keywords: [
      /\b(homelab|self[- ]host\w*|proxmox|nas|docker|kubernetes|k3s|opnsense|pfsense|truenas|unraid|rack|server|mini pc|sff|ups|vlan)\b/i,
    ],
  },
  {
    slug: 'hardware-modifications',
    name: 'Hardware modifications',
    description: 'Soldering irons, firmware patches and hardware that was not supposed to do that.',
    keywords: [
      /\b(mod(?:ded|ding)?|solder\w*|reflow|jailbreak|flash(?:ed)?|bios|firmware|overclock|undervolt|heatsink|shunt|pcb|teardown|repair|rewire|adapter|hack)\b/i,
    ],
  },
  {
    slug: 'computer-architecture',
    name: 'Computer architecture',
    description: 'Microarchitecture, memory, interconnects and the silicon underneath.',
    keywords: [
      /\b(cpu|gpu|risc-v|riscv|arm64|aarch64|x86|microarchitecture|cache|pipeline|branch predictor|isa|silicon|die|transistor|memory controller|pcie|chiplet|soc|fpga|asic|throughput|latency|bandwidth)\b/i,
    ],
  },
  {
    slug: 'affordable-technology',
    name: 'Affordable technology',
    description: 'Cheap hardware, second-hand kit and software that costs nothing and works.',
    keywords: [
      /\b(cheap|budget|affordable|refurbished|used|second[- ]hand|open[- ]box|value|price|under \$\d+|\$\d+)\b/i,
    ],
  },
  {
    slug: 'unusual-engineering',
    name: 'Unusual engineering projects',
    description: 'Contraptions, improvised prototypes and experiments that should not work.',
    keywords: [
      /\b(weird|unusual|strange|bizarre|built|homemade|diy|prototype|improvised|salvage|reclaimed|invented|contraption|experiment)\b/i,
    ],
  },
  {
    slug: 'open-source-research',
    name: 'Open-source research',
    description: 'Papers, datasets and research that ships its code and methods.',
    keywords: [
      /\b(paper|preprint|study|research|dataset|reproduc\w*|benchmark|peer[- ]review|arxiv|open access|open[- ]source)\b/i,
    ],
  },
  {
    slug: 'repairability',
    name: 'Repairability',
    description: 'Spare parts, service manuals, parts pairing and the right to fix your own kit.',
    keywords: [
      /\b(repair|repairab\w*|right to repair|ifixit|spare parts|service manual|schematic|teardown|replaceable|soldered|battery replacement|parts pairing)\b/i,
    ],
  },
  {
    slug: 'privacy-technology',
    name: 'Privacy-focused technology',
    description: 'Encryption, tracking, telemetry and tools that keep your data yours.',
    keywords: [
      /\b(privacy|encrypt\w*|end[- ]to[- ]end|tor|vpn|tracking|surveillance|metadata|anonym\w*|gdpr|data broker|adblock|fingerprint\w*|cookie|telemetry|secure messaging)\b/i,
    ],
  },
];

export const BEAT_BY_SLUG: Record<string, BeatDef> = Object.fromEntries(BEATS.map((beat) => [beat.slug, beat]));

export function beatName(slug: string): string {
  return BEAT_BY_SLUG[slug]?.name ?? slug;
}

// ---------------------------------------------------------------------------
// Source registry
// ---------------------------------------------------------------------------

export interface DiscoveryFeedSource {
  slug: string;
  name: string;
  feed_url: string;
  kind: 'rss' | 'atom';
  permission_status: 'rss_ok' | 'api_terms' | 'permitted';
  reliability: number;
  enabled: number;
  note: string;
  beats: string[];
}

export interface DiscoveryGithubSource {
  slug: string;
  name: string;
  feed_url: string;
  kind: 'github_search';
  permission_status: 'api_terms';
  reliability: number;
  enabled: number;
  note: string;
  beats: string[];
}

export type DiscoverySourceSeed = DiscoveryFeedSource | DiscoveryGithubSource;

function githubSearchUrl(query: string): string {
  return `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=updated&order=desc&per_page=15`;
}

/**
 * Feed registry for the specialized beats. Every feed URL below returned HTTP
 * 200 with RSS/Atom content to the newsroom user agent from the owner's machine
 * on 15 December 2026. Unreachable candidates were left out, not disabled.
 */
export const DISCOVERY_FEEDS: readonly DiscoveryFeedSource[] = [
  {
    slug: 'jvns',
    name: 'Julia Evans',
    feed_url: 'https://jvns.ca/atom.xml',
    kind: 'atom',
    permission_status: 'rss_ok',
    reliability: 86,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Practical Linux, debugging and networking posts by an independent developer.',
    beats: ['independent-dev-blogs', 'linux-development'],
  },
  {
    slug: 'danluu',
    name: 'Dan Luu',
    feed_url: 'https://danluu.com/atom.xml',
    kind: 'atom',
    permission_status: 'rss_ok',
    reliability: 86,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Long-form independent analysis of hardware, software and engineering practice.',
    beats: ['independent-dev-blogs', 'computer-architecture'],
  },
  {
    slug: 'jeffgeerling',
    name: 'Jeff Geerling',
    feed_url: 'https://www.jeffgeerling.com/blog.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 86,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Hands-on single-board, homelab and hardware testing from an independent author.',
    beats: ['independent-dev-blogs', 'homelabs', 'hardware-modifications', 'affordable-technology'],
  },
  {
    slug: 'simonwillison',
    name: "Simon Willison's Weblog",
    feed_url: 'https://simonwillison.net/atom/everything/',
    kind: 'atom',
    permission_status: 'rss_ok',
    reliability: 84,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Independent notes on local models, tools and the open web.',
    beats: ['independent-dev-blogs', 'experimental-ai'],
  },
  {
    slug: 'fabiensanglard',
    name: 'Fabien Sanglard',
    feed_url: 'https://fabiensanglard.net/rss.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 86,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Code and hardware history with source-level detail.',
    beats: ['independent-dev-blogs', 'retro-computing', 'computer-architecture'],
  },
  {
    slug: 'righto',
    name: "Ken Shirriff's blog",
    feed_url: 'https://www.righto.com/feeds/posts/default',
    kind: 'atom',
    permission_status: 'rss_ok',
    reliability: 88,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Reverse engineering of chips, retro machines and silicon.',
    beats: ['retro-computing', 'computer-architecture', 'hardware-modifications'],
  },
  {
    slug: 'lwn',
    name: 'LWN.net',
    feed_url: 'https://lwn.net/headlines/rss',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 88,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Long-running Linux kernel and development reporting.',
    beats: ['linux-development'],
  },
  {
    slug: 'osnews',
    name: 'OSNews',
    feed_url: 'https://www.osnews.com/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 72,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Alternative operating systems and computing history.',
    beats: ['alternative-os', 'retro-computing', 'unusual-engineering'],
  },
  {
    slug: 'distrowatch',
    name: 'DistroWatch',
    feed_url: 'https://distrowatch.com/news/dw.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 68,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Distribution releases and announcements.',
    beats: ['alternative-os', 'linux-development'],
  },
  {
    slug: 'linuxmint',
    name: 'Linux Mint Blog',
    feed_url: 'https://blog.linuxmint.com/?feed=rss2',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 78,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Official development notes from an alternative desktop distribution.',
    beats: ['alternative-os'],
  },
  {
    slug: 'hackaday',
    name: 'Hackaday',
    feed_url: 'https://hackaday.com/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 76,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Hardware modifications, teardowns and unusual engineering.',
    beats: ['hardware-modifications', 'unusual-engineering', 'retro-computing', 'repairability'],
  },
  {
    slug: 'adafruit',
    name: 'Adafruit Blog',
    feed_url: 'https://blog.adafruit.com/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 68,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Electronics projects and affordable hardware. Vendor blog, so its own products are marked as such.',
    beats: ['hardware-modifications', 'unusual-engineering', 'affordable-technology'],
  },
  {
    slug: 'servethehome',
    name: 'ServeTheHome',
    feed_url: 'https://www.servethehome.com/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 84,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Server, storage and homelab hardware reporting.',
    beats: ['homelabs', 'computer-architecture'],
  },
  {
    slug: 'selfhst',
    name: 'selfh.st',
    feed_url: 'https://selfh.st/rss/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 72,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Self-hosted software news and releases.',
    beats: ['homelabs', 'independent-dev-blogs'],
  },
  {
    slug: 'chipsandcheese',
    name: 'Chips and Cheese',
    feed_url: 'https://chipsandcheese.com/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 82,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Microarchitecture analysis with published measurements.',
    beats: ['computer-architecture'],
  },
  {
    slug: 'semianalysis',
    name: 'SemiAnalysis',
    feed_url: 'https://semianalysis.com/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 76,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Semiconductor and data-centre industry analysis.',
    beats: ['computer-architecture', 'unusual-engineering'],
  },
  {
    slug: 'realworldtech',
    name: 'Real World Tech',
    feed_url: 'https://www.realworldtech.com/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 80,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Deep microprocessor architecture articles.',
    beats: ['computer-architecture'],
  },
  {
    slug: 'xda',
    name: 'XDA Developers',
    feed_url: 'https://www.xda-developers.com/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 62,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Broad consumer coverage; only its budget, mod and alternative-OS items are likely to score.',
    beats: ['affordable-technology', 'alternative-os', 'homelabs'],
  },
  {
    slug: 'ieee-spectrum',
    name: 'IEEE Spectrum',
    feed_url: 'https://spectrum.ieee.org/feeds/feed.rss',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 82,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Engineering reporting across unusual projects and architecture.',
    beats: ['unusual-engineering', 'computer-architecture', 'open-source-research'],
  },
  {
    slug: 'mit-news',
    name: 'MIT News',
    feed_url: 'https://news.mit.edu/rss/feed',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 85,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Institutional research news; a primary source for the institution, not an independent review.',
    beats: ['open-source-research', 'unusual-engineering'],
  },
  {
    slug: 'google-oss',
    name: 'Google Open Source Blog',
    feed_url: 'https://opensource.googleblog.com/feeds/posts/default',
    kind: 'atom',
    permission_status: 'rss_ok',
    reliability: 80,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Vendor blog about released open-source work; claims are the project owner’s.',
    beats: ['open-source-research', 'linux-development'],
  },
  {
    slug: 'ifixit',
    name: 'iFixit News',
    feed_url: 'https://www.ifixit.com/News/rss',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 86,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Teardowns, repairability scores and parts policy.',
    beats: ['repairability'],
  },
  {
    slug: 'eff',
    name: 'EFF Deeplinks',
    feed_url: 'https://www.eff.org/rss/updates.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 88,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Digital rights, privacy and surveillance reporting.',
    beats: ['privacy-technology'],
  },
  {
    slug: 'tor-blog',
    name: 'Tor Project Blog',
    feed_url: 'https://blog.torproject.org/rss.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 84,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Official Tor Project engineering and privacy posts.',
    beats: ['privacy-technology'],
  },
  {
    slug: 'ghacks',
    name: 'ghacks',
    feed_url: 'https://www.ghacks.net/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 62,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Privacy and software news; high volume, so ranking does the filtering.',
    beats: ['privacy-technology', 'affordable-technology'],
  },
  {
    slug: 'signal-blog',
    name: 'Signal Blog',
    feed_url: 'https://signal.org/blog/rss.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 88,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Official engineering notes from Signal.',
    beats: ['privacy-technology'],
  },
  {
    slug: 'haiku',
    name: 'Haiku OS Blog',
    feed_url: 'https://www.haiku-os.org/blog/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 80,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Progress reports from the Haiku operating system.',
    beats: ['alternative-os', 'retro-computing'],
  },
  {
    slug: 'vintagecomputing',
    name: 'Vintage Computing',
    feed_url: 'https://www.vintagecomputing.com/index.php/feed',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 76,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Retrogaming and vintage hardware.',
    beats: ['retro-computing'],
  },
  {
    slug: 'jgc',
    name: 'John Graham-Cumming',
    feed_url: 'https://blog.jgc.org/feeds/posts/default',
    kind: 'atom',
    permission_status: 'rss_ok',
    reliability: 80,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Independent posts on retro computing, programming and history.',
    beats: ['retro-computing', 'independent-dev-blogs'],
  },
  {
    slug: 'bunniestudios',
    name: 'Bunnie Studios',
    feed_url: 'https://www.bunniestudios.com/blog/?feed=rss2',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 88,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Hardware engineering, reverse engineering and repair from an independent engineer.',
    beats: ['hardware-modifications', 'unusual-engineering', 'repairability'],
  },
  {
    slug: 'arxiv-lg',
    name: 'arXiv cs.LG',
    feed_url: 'https://export.arxiv.org/rss/cs.LG',
    kind: 'rss',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Preprints: not peer reviewed. Treated as leads, not settled findings.',
    beats: ['experimental-ai', 'open-source-research'],
  },
  {
    slug: 'bair',
    name: 'Berkeley AI Research',
    feed_url: 'https://bair.berkeley.edu/blog/feed.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 78,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Research lab blog; claims are the authors’ own until a paper is peer reviewed.',
    beats: ['experimental-ai', 'open-source-research'],
  },
  {
    slug: 'gamingonlinux',
    name: 'GamingOnLinux',
    feed_url: 'https://www.gamingonlinux.com/article_rss.php',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 70,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Linux desktop and gaming development news.',
    beats: ['linux-development', 'alternative-os'],
  },
  {
    slug: 'freebsd',
    name: 'FreeBSD News',
    feed_url: 'https://www.freebsd.org/news/rss.xml',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 85,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Official FreeBSD project news.',
    beats: ['alternative-os'],
  },
  {
    slug: 'cnx-software',
    name: 'CNX Software',
    feed_url: 'https://www.cnx-software.com/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 72,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Single-board computers, embedded hardware and budget devices.',
    beats: ['affordable-technology', 'unusual-engineering', 'hardware-modifications'],
  },
  {
    slug: 'hackster',
    name: 'Hackster News',
    feed_url: 'https://www.hackster.io/news.rss',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 68,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Community hardware projects and prototypes.',
    beats: ['unusual-engineering', 'hardware-modifications'],
  },
  {
    slug: 'electronicsweekly',
    name: 'Electronics Weekly',
    feed_url: 'https://www.electronicsweekly.com/feed/',
    kind: 'rss',
    permission_status: 'rss_ok',
    reliability: 70,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Electronics industry and component engineering news.',
    beats: ['unusual-engineering', 'computer-architecture'],
  },
  {
    slug: 'register-software',
    name: 'The Register — Software',
    feed_url: 'https://www.theregister.com/software/headlines.atom',
    kind: 'atom',
    permission_status: 'rss_ok',
    reliability: 72,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Software section only, to keep the feed focused on development.',
    beats: ['linux-development', 'alternative-os'],
  },
  {
    slug: 'register-security',
    name: 'The Register — Security',
    feed_url: 'https://www.theregister.com/security/headlines.atom',
    kind: 'atom',
    permission_status: 'rss_ok',
    reliability: 72,
    enabled: 1,
    note: 'Verified HTTP 200 on 15 Dec 2026. Security section only.',
    beats: ['privacy-technology'],
  },
];

/**
 * GitHub repository discovery through the public search API. Queries target
 * beats and recent activity rather than the trending page. `{since}` is filled
 * with the run date minus 30 days. No token is used, so the limit is 10 search
 * requests per minute; the runner spaces requests and reports a 403/429 clearly.
 */
export const DISCOVERY_GITHUB_SOURCES: readonly DiscoveryGithubSource[] = [
  {
    slug: 'gh-new-tools',
    name: 'GitHub — new developer tools',
    feed_url: githubSearchUrl('created:>{since} topic:developer-tools fork:false archived:false'),
    kind: 'github_search',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Public GitHub search API. Repositories created in the last 30 days. Metadata and README claims are self-published.',
    beats: ['github-repositories', 'unusual-engineering'],
  },
  {
    slug: 'gh-homelab',
    name: 'GitHub — homelab projects',
    feed_url: githubSearchUrl('topic:homelab pushed:>{since} fork:false archived:false'),
    kind: 'github_search',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Public GitHub search API. Active repositories tagged homelab.',
    beats: ['homelabs'],
  },
  {
    slug: 'gh-retro',
    name: 'GitHub — retrocomputing',
    feed_url: githubSearchUrl('topic:retrocomputing pushed:>{since} fork:false archived:false'),
    kind: 'github_search',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Public GitHub search API. Active repositories tagged retrocomputing.',
    beats: ['retro-computing'],
  },
  {
    slug: 'gh-operating-systems',
    name: 'GitHub — operating systems',
    feed_url: githubSearchUrl('topic:operating-system pushed:>{since} fork:false archived:false'),
    kind: 'github_search',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Public GitHub search API. Active repositories tagged operating-system.',
    beats: ['alternative-os'],
  },
  {
    slug: 'gh-llm-inference',
    name: 'GitHub — local LLM inference',
    feed_url: githubSearchUrl('topic:llm-inference pushed:>{since} fork:false archived:false'),
    kind: 'github_search',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Public GitHub search API. Active repositories tagged llm-inference.',
    beats: ['experimental-ai'],
  },
  {
    slug: 'gh-right-to-repair',
    name: 'GitHub — right to repair',
    feed_url: githubSearchUrl('topic:right-to-repair pushed:>{since} fork:false archived:false'),
    kind: 'github_search',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Public GitHub search API. Active repositories tagged right-to-repair.',
    beats: ['repairability'],
  },
  {
    slug: 'gh-privacy',
    name: 'GitHub — privacy tooling',
    feed_url: githubSearchUrl('topic:privacy pushed:>{since} fork:false archived:false'),
    kind: 'github_search',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Public GitHub search API. Active repositories tagged privacy.',
    beats: ['privacy-technology'],
  },
  {
    slug: 'gh-linux-kernel',
    name: 'GitHub — Linux kernel work',
    feed_url: githubSearchUrl('topic:linux-kernel pushed:>{since} fork:false archived:false'),
    kind: 'github_search',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Public GitHub search API. Active repositories tagged linux-kernel.',
    beats: ['linux-development'],
  },
  {
    slug: 'gh-hardware-hacking',
    name: 'GitHub — hardware hacking',
    feed_url: githubSearchUrl('topic:hardware-hacking pushed:>{since} fork:false archived:false'),
    kind: 'github_search',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Public GitHub search API. Active repositories tagged hardware-hacking.',
    beats: ['hardware-modifications'],
  },
  {
    slug: 'gh-architecture',
    name: 'GitHub — computer architecture',
    feed_url: githubSearchUrl('topic:computer-architecture pushed:>{since} fork:false archived:false'),
    kind: 'github_search',
    permission_status: 'api_terms',
    reliability: 70,
    enabled: 1,
    note: 'Public GitHub search API. Active repositories tagged computer-architecture.',
    beats: ['computer-architecture'],
  },
];

export const DISCOVERY_SOURCE_SEEDS: readonly DiscoverySourceSeed[] = [
  ...DISCOVERY_FEEDS,
  ...DISCOVERY_GITHUB_SOURCES,
];

// ---------------------------------------------------------------------------
// Schema additions and registry seeding
// ---------------------------------------------------------------------------

const DISCOVERY_ALTERS = [
  'ALTER TABLE news_sources ADD COLUMN beats TEXT',
  'ALTER TABLE news_items ADD COLUMN beat TEXT',
  'ALTER TABLE news_items ADD COLUMN relevance REAL',
];

const schemaReady = new WeakMap<object, Promise<void>>();

/** Additive columns only. Existing newsroom rows keep working with NULL beats. */
export function ensureDiscoverySchema(db: D1Database): Promise<void> {
  const key = db as unknown as object;
  const existing = schemaReady.get(key);
  if (existing) return existing;
  const promise = (async () => {
    // The base tables must exist before an ALTER can touch them.
    const { ensureNewsroomSchema } = await import('./newsroom');
    await ensureNewsroomSchema(db);
    for (const statement of DISCOVERY_ALTERS) {
      try {
        await exec(db, statement);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (!/duplicate column|already exists/i.test(message)) throw error;
      }
    }
  })().catch((error) => {
    schemaReady.delete(key);
    throw error;
  });
  schemaReady.set(key, promise);
  return promise;
}

export function parseBeats(value: string | null | undefined): string[] {
  return String(value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export interface RegistrySeedResult {
  inserted: number;
  updated: number;
  total: number;
}

/**
 * Insert the discovery sources into `news_sources`. Existing rows keep their
 * operator choices (`enabled`, `note`); descriptive fields and beat tags are
 * refreshed so a code change reaches the database.
 */
export async function ensureDiscoveryRegistry(db: D1Database, now = new Date()): Promise<RegistrySeedResult> {
  await ensureDiscoverySchema(db);
  let inserted = 0;
  let updated = 0;
  for (const source of DISCOVERY_SOURCE_SEEDS) {
    const existing = await one<{ slug: string }>(db, 'SELECT slug FROM news_sources WHERE slug = ?', [source.slug]);
    const beats = source.beats.join(',');
    if (existing) {
      await exec(
        db,
        'UPDATE news_sources SET name = ?, feed_url = ?, kind = ?, permission_status = ?, beats = ? WHERE slug = ?',
        [source.name, source.feed_url, source.kind, source.permission_status, beats, source.slug],
      );
      updated += 1;
    } else {
      await exec(
        db,
        `INSERT INTO news_sources (slug, name, feed_url, kind, permission_status, reliability, enabled, note, beats, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          source.slug,
          source.name,
          source.feed_url,
          source.kind,
          source.permission_status,
          source.reliability,
          source.enabled,
          source.note,
          beats,
          now.toISOString(),
        ],
      );
      inserted += 1;
    }
  }
  return { inserted, updated, total: DISCOVERY_SOURCE_SEEDS.length };
}

export interface DiscoverySourceRow {
  slug: string;
  name: string;
  feed_url: string;
  kind: string;
  permission_status: string;
  reliability: number;
  enabled: number;
  note: string | null;
  beats: string[];
  last_fetch_at: string | null;
  last_status: string | null;
  last_http: number | null;
  last_error: string | null;
  items_total: number;
}

interface RawDiscoverySourceRow extends Omit<DiscoverySourceRow, 'beats'> {
  beats: string | null;
}

export async function listDiscoverySources(db: D1Database): Promise<DiscoverySourceRow[]> {
  await ensureDiscoverySchema(db);
  const rows = await all<RawDiscoverySourceRow>(
    db,
    `SELECT slug, name, feed_url, kind, permission_status, reliability, enabled, note, beats,
            last_fetch_at, last_status, last_http, last_error, items_total
       FROM news_sources
      WHERE beats IS NOT NULL AND beats != ''
      ORDER BY kind = 'github_search', name`,
  );
  return rows.map((row) => ({ ...row, beats: parseBeats(row.beats) }));
}

// ---------------------------------------------------------------------------
// Credibility
// ---------------------------------------------------------------------------

export const MIN_SOURCE_RELIABILITY = 55;
const ALLOWED_PERMISSIONS = new Set(['rss_ok', 'api_terms', 'permitted']);

export interface CredibilityCheck {
  ok: boolean;
  score: number;
  reasons: string[];
}

/**
 * A known, permitted source above the reliability floor. Unknown or blocked
 * sources fail closed; a disabled source is not run.
 */
export function checkCredibility(
  source: { slug?: string; reliability: number; permission_status: string; enabled?: number; beats?: string[] },
  known = true,
): CredibilityCheck {
  const reasons: string[] = [];
  if (!known) reasons.push('source is not in the registry');
  if (source.enabled === 0) reasons.push('source is disabled');
  if (!ALLOWED_PERMISSIONS.has(source.permission_status)) {
    reasons.push(`permission status "${source.permission_status}" is not allowed`);
  }
  if (!Number.isFinite(source.reliability) || source.reliability < MIN_SOURCE_RELIABILITY) {
    reasons.push(`reliability ${source.reliability} is below the floor of ${MIN_SOURCE_RELIABILITY}`);
  }
  if (!source.beats || source.beats.length === 0) reasons.push('source has no beat tag');
  const score = Math.max(0, Math.min(100, Math.round(Number(source.reliability) || 0)));
  return { ok: reasons.length === 0, score, reasons };
}

// ---------------------------------------------------------------------------
// Freshness
// ---------------------------------------------------------------------------

export const DEFAULT_MAX_AGE_DAYS = 30;

export interface FreshnessCheck {
  ok: boolean;
  ageDays: number | null;
  score: number;
  reason: string;
}

/** Undated and stale items are rejected. Freshness decays linearly to the window edge. */
export function checkFreshness(
  publishedAt: string | null | undefined,
  now: Date = new Date(),
  maxAgeDays = DEFAULT_MAX_AGE_DAYS,
): FreshnessCheck {
  if (!publishedAt) return { ok: false, ageDays: null, score: 0, reason: 'undated' };
  const time = new Date(publishedAt).getTime();
  if (!Number.isFinite(time)) return { ok: false, ageDays: null, score: 0, reason: 'unparseable date' };
  const ageDays = (now.getTime() - time) / 86_400_000;
  if (ageDays > maxAgeDays) {
    return { ok: false, ageDays: Math.round(ageDays), score: 0, reason: `stale (${Math.round(ageDays)} days old)` };
  }
  if (ageDays < -2) {
    return { ok: false, ageDays: Math.round(ageDays), score: 0, reason: 'date is in the future' };
  }
  const effective = Math.max(0, ageDays);
  const score = Math.max(0, Math.min(100, Math.round(100 * (1 - effective / Math.max(1, maxAgeDays)))));
  return { ok: true, ageDays: Math.round(effective * 10) / 10, score, reason: 'fresh' };
}

// ---------------------------------------------------------------------------
// Deduplication
// ---------------------------------------------------------------------------

export interface DedupeCandidate {
  url: string;
  title: string;
  source_slug: string;
}

export type DedupeReason = 'canonical-url' | 'title-hash' | 'fuzzy-title';

/**
 * Exact URL first, then the normalised title hash, then cross-source fuzzy
 * title similarity (Jaccard on content tokens, same threshold as the newsroom).
 */
export function dedupeReason(item: DedupeCandidate, existing: readonly DedupeCandidate[]): DedupeReason | null {
  const canonical = normaliseUrl(item.url);
  const hash = titleHash(item.title);
  for (const other of existing) {
    // A shared page URL with a different title can be two distinct anchor
    // entries on one newsflash page, so the canonical URL only counts as a
    // duplicate when the titles agree or are near-identical.
    if (
      normaliseUrl(other.url) === canonical &&
      (titleHash(other.title) === hash || similarity(other.title, item.title) >= DUPLICATE_THRESHOLD)
    ) {
      return 'canonical-url';
    }
    if (titleHash(other.title) === hash) return 'title-hash';
  }
  for (const other of existing) {
    if (other.source_slug === item.source_slug) continue;
    if (similarity(other.title, item.title) >= DUPLICATE_THRESHOLD) return 'fuzzy-title';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Relevance ranking
// ---------------------------------------------------------------------------

export interface RelevanceItem {
  title: string;
  summary: string;
  url: string;
  publishedAt: string | null;
  meta?: { license?: string | null; github?: Record<string, unknown> | null; [key: string]: unknown };
}

export interface RelevanceSource {
  reliability: number;
  beats?: string[];
}

export interface RelevanceComponents {
  credibility: number;
  freshness: number;
  beatMatch: number;
  technical: number;
  clarity: number;
  penalty: number;
}

export interface RelevanceResult {
  score: number;
  components: RelevanceComponents;
  matchedBeats: string[];
  notes: string[];
}

export const RELEVANCE_WEIGHTS = {
  credibility: 0.3,
  freshness: 0.2,
  beatMatch: 0.2,
  technical: 0.2,
  clarity: 0.1,
} as const;

export const MIN_RELEVANCE = 40;

const TECHNICAL_SIGNALS: readonly RegExp[] = [
  /\b\d+(?:\.\d+){1,3}\b/,
  /\b\d+(?:\.\d+)?\s?(?:mhz|ghz|kb|mb|gb|tb|mw|w|v|mm|nm|ms|fps|pins?|cores?|threads?|watts?)\b/i,
  /\b(kernel|firmware|driver|protocol|compiler|bootloader|schematic|teardown|benchmark\w*|latency|throughput|bandwidth|inference|quantiz\w*|dataset|preprint|source code|reverse[- ]engineer\w*|risc-v|fpga|pcb|soc|dma|pcie|usb4|nvme|ebpf|selinux|wayland|systemd|zfs|btrfs)\b/i,
  /\b(rust|zig|ocaml|haskell|forth|assembly|c\+\+|llvm|glibc|musl|bsd|mit license|apache-2\.0|gpl|open[- ]source)\b/i,
];

const PROMO_PATTERN =
  /\b(coupon|promo code|discount code|black friday|cyber monday|prime day|giveaway|buy now|sponsored|deal of the day|% off)\b/i;
const CLICKBAIT_PATTERN = /\b(you won'?t believe|top \d+|ultimate guide|best deals?|this one trick|shocking|insane)\b/i;

/** Beat slugs whose keywords appear in the text. */
export function detectBeats(text: string): string[] {
  return BEATS.filter((beat) => beat.keywords.some((pattern) => pattern.test(text))).map((beat) => beat.slug);
}

export function technicalScore(text: string): number {
  let signals = 0;
  for (const pattern of TECHNICAL_SIGNALS) if (pattern.test(text)) signals += 1;
  return Math.min(100, 15 + 22 * signals);
}

export function clarityScore(item: RelevanceItem): number {
  let score = 0;
  const title = item.title.trim();
  if (title.length >= 20 && title.length <= 120) score += 35;
  else if (title.length >= 10) score += 15;
  const summary = (item.summary ?? '').trim();
  if (summary.length >= 40) score += 30;
  else if (summary.length >= 10) score += 10;
  if (item.meta?.license) score += 15;
  if (item.meta?.github && typeof item.meta.github === 'object') score += 10;
  else if (/^https:\/\//.test(item.url)) score += 5;
  if (/^https:\/\//.test(item.url)) score += 10;
  return Math.min(100, score);
}

/**
 * Relevance is a weighted sum of five visible components minus a penalty:
 *
 *   0.30 credibility + 0.20 freshness + 0.20 beat match
 *   + 0.20 technical specificity + 0.10 clarity − penalty
 *
 * There is no popularity term. `meta.github.stars` is deliberately ignored;
 * the notes say so when it is present so a reviewer can see the decision.
 */
export function scoreRelevance(
  item: RelevanceItem,
  now: Date,
  options: { source: RelevanceSource; maxAgeDays?: number },
): RelevanceResult {
  const maxAgeDays = options.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS;
  const text = `${item.title} ${item.summary ?? ''}`;
  const credibility = Math.max(0, Math.min(100, Math.round(options.source.reliability || 0)));
  const fresh = checkFreshness(item.publishedAt, now, maxAgeDays);
  const freshness = fresh.ok ? fresh.score : 0;

  const detected = detectBeats(text);
  const sourceBeats = options.source.beats ?? [];
  const matchedBeats = [...new Set([...sourceBeats.filter((beat) => detected.includes(beat)), ...detected])];
  if (matchedBeats.length === 0) for (const beat of sourceBeats) matchedBeats.push(beat);
  let hits = 0;
  for (const beat of BEATS) {
    for (const pattern of beat.keywords) {
      if (pattern.test(item.title)) hits += 2;
      else if (pattern.test(item.summary ?? '')) hits += 1;
    }
  }
  const beatMatch = matchedBeats.length === 0 ? 20 : Math.min(100, 40 + 15 * Math.min(hits, 4));

  const technical = technicalScore(text);
  const clarity = clarityScore(item);

  let penalty = 0;
  const notes: string[] = [];
  if (PROMO_PATTERN.test(text)) {
    penalty += 20;
    notes.push('promotional wording');
  }
  if (CLICKBAIT_PATTERN.test(text)) {
    penalty += 15;
    notes.push('clickbait wording');
  }
  const letters = item.title.replace(/[^a-z]/gi, '');
  if (letters.length >= 12 && letters === letters.toUpperCase()) {
    penalty += 10;
    notes.push('all-caps title');
  }
  const github = item.meta?.github;
  if (github && typeof github === 'object') {
    const stars = (github as Record<string, unknown>).stars;
    if (typeof stars === 'number') notes.push(`stars ${stars} recorded as context only; not scored`);
    if (!item.meta?.license) {
      penalty += 8;
      notes.push('no licence detected');
    }
    if (!(item.summary ?? '').trim() || (item.summary ?? '').startsWith('No description')) {
      penalty += 10;
      notes.push('repository has no description');
    }
  }
  penalty = Math.min(40, penalty);

  const raw =
    RELEVANCE_WEIGHTS.credibility * credibility +
    RELEVANCE_WEIGHTS.freshness * freshness +
    RELEVANCE_WEIGHTS.beatMatch * beatMatch +
    RELEVANCE_WEIGHTS.technical * technical +
    RELEVANCE_WEIGHTS.clarity * clarity -
    penalty;
  const score = Math.max(0, Math.min(100, Math.round(raw)));

  return {
    score,
    components: {
      credibility,
      freshness,
      beatMatch,
      technical,
      clarity,
      penalty,
    },
    matchedBeats,
    notes,
  };
}

// ---------------------------------------------------------------------------
// Item shape and GitHub normalisation
// ---------------------------------------------------------------------------

export interface DiscoveryItem extends FeedItem {
  meta: { license?: string | null; github?: Record<string, unknown> | null; [key: string]: unknown };
}

export class DiscoveryError extends Error {
  constructor(
    message: string,
    readonly status: number | null = null,
  ) {
    super(message);
    this.name = 'DiscoveryError';
  }
}

export interface GithubRepo {
  full_name?: string;
  html_url?: string;
  description?: string | null;
  pushed_at?: string | null;
  created_at?: string | null;
  language?: string | null;
  license?: { spdx_id?: string | null; name?: string | null } | null;
  stargazers_count?: number;
  forks_count?: number;
  topics?: string[];
  archived?: boolean;
  fork?: boolean;
  homepage?: string | null;
}

/**
 * Turn one GitHub search result into a discovery item. Archived repositories
 * and forks are rejected. Metadata is kept verbatim; the licence is recorded
 * even when it is missing, and a missing description costs relevance points
 * rather than being invented.
 */
export function normaliseGithubRepo(repo: GithubRepo): DiscoveryItem | null {
  const fullName = (repo.full_name ?? '').trim();
  const url = (repo.html_url ?? '').trim();
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(fullName)) return null;
  if (!/^https:\/\/github\.com\//.test(url)) return null;
  if (repo.archived || repo.fork) return null;
  const description = (repo.description ?? '').replace(/\s+/g, ' ').trim();
  const licence =
    repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION' ? repo.license.spdx_id : null;
  const topics = (repo.topics ?? []).slice(0, 8);
  const title = description ? `${fullName}: ${description}`.slice(0, 200) : fullName;
  const parts = [
    description || 'No description in the repository metadata.',
    repo.language ? `Language: ${repo.language}.` : null,
    licence ? `Licence: ${licence}.` : 'No recognised licence file detected in the API metadata.',
    repo.pushed_at ? `Last push: ${repo.pushed_at.slice(0, 10)}.` : null,
    topics.length > 0 ? `Topics: ${topics.join(', ')}.` : null,
  ].filter((part): part is string => part !== null);
  const pushed = repo.pushed_at ?? null;
  const publishedAt = pushed && Number.isFinite(new Date(pushed).getTime()) ? new Date(pushed).toISOString() : null;
  return {
    title,
    url,
    summary: parts.join(' ').slice(0, 1200),
    publishedAt,
    meta: {
      license: licence,
      github: {
        full_name: fullName,
        stars: typeof repo.stargazers_count === 'number' ? repo.stargazers_count : null,
        forks: typeof repo.forks_count === 'number' ? repo.forks_count : null,
        language: repo.language ?? null,
        topics,
        created_at: repo.created_at ?? null,
        pushed_at: repo.pushed_at ?? null,
        licence,
        homepage: repo.homepage ?? null,
      },
    },
  };
}

/** `/search/repositories` URL with `{since}` and `per_page` substituted. */
export function buildGithubSearchUrl(template: string, now: Date, perPage: number, maxAgeDays = DEFAULT_MAX_AGE_DAYS): string {
  const url = new URL(template);
  const since = new Date(now.getTime() - maxAgeDays * 86_400_000).toISOString().slice(0, 10);
  const query = (url.searchParams.get('q') ?? '').replace(/\{since\}/g, since);
  url.searchParams.set('q', query);
  url.searchParams.set('per_page', String(Math.min(Math.max(perPage, 1), 50)));
  return url.toString();
}

export async function fetchGithubSearch(
  source: Pick<DiscoverySourceRow, 'feed_url' | 'slug' | 'name'>,
  options: { now?: Date; perPage?: number; maxAgeDays?: number; fetchImpl?: typeof fetch } = {},
): Promise<{ items: DiscoveryItem[]; httpStatus: number }> {
  const now = options.now ?? new Date();
  const fetchImpl = options.fetchImpl ?? fetch;
  const url = buildGithubSearchUrl(source.feed_url, now, options.perPage ?? 15, options.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS);
  let response: Response;
  try {
    response = await fetchWithSafeRedirects(
      url,
      {
        headers: {
          'user-agent': USER_AGENT,
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
        },
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(20_000) : undefined,
      },
      { fetchImpl, httpsOnly: true },
    );
  } catch (error) {
    throw new DiscoveryError(`GitHub search request failed: ${String((error as Error)?.message ?? error)}`);
  }
  if (!response.ok) {
    const remaining = response.headers.get('x-ratelimit-remaining');
    const reset = response.headers.get('x-ratelimit-reset');
    const resetNote = reset && /^\d+$/.test(reset) ? `; limit resets ${new Date(Number(reset) * 1000).toISOString()}` : '';
    const rateNote = remaining === '0' ? `; rate limit exhausted${resetNote}` : '';
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { message?: string };
      if (body.message) message += `: ${body.message}`;
    } catch {
      /* not JSON */
    }
    throw new DiscoveryError(`GitHub search failed (${source.slug}): ${message}${rateNote}`, response.status);
  }
  const payload = (await response.json()) as { items?: GithubRepo[] };
  const items: DiscoveryItem[] = [];
  for (const repo of payload.items ?? []) {
    const normalised = normaliseGithubRepo(repo);
    if (normalised) items.push(normalised);
  }
  return { items, httpStatus: response.status };
}

// ---------------------------------------------------------------------------
// Discovery run
// ---------------------------------------------------------------------------

export interface DiscoverySourceResult {
  slug: string;
  name: string;
  kind: string;
  beats: string[];
  status: 'ok' | 'failed' | 'skipped';
  httpStatus: number | null;
  itemsFound: number;
  itemsNew: number;
  itemsDuplicate: number;
  itemsStored: number;
  rejectedCredibility: number;
  rejectedFreshness: number;
  rejectedRelevance: number;
  error: string | null;
}

export interface RankedExample {
  title: string;
  url: string;
  source: string;
  beat: string;
  score: number;
  components: RelevanceComponents;
  notes: string[];
}

export interface DiscoveryRunResult {
  id: string;
  startedAt: string;
  finishedAt: string;
  dryRun: boolean;
  status: 'complete' | 'completed_with_failures' | 'failed';
  sourcesRun: number;
  itemsFound: number;
  itemsNew: number;
  itemsDuplicate: number;
  itemsStored: number;
  rejectedCredibility: number;
  rejectedFreshness: number;
  rejectedRelevance: number;
  byBeat: Record<string, number>;
  top: RankedExample[];
  sources: DiscoverySourceResult[];
}

export interface DiscoveryRunOptions {
  dryRun?: boolean;
  perSource?: number;
  maxAgeDays?: number;
  minRelevance?: number;
  beats?: string[];
  sourceSlugs?: string[];
  maxSources?: number;
  includeGithub?: boolean;
  maxGithubSources?: number;
  githubDelayMs?: number;
  delayMs?: number;
  now?: Date;
  fetchImpl?: typeof fetch;
}

interface RecentItem {
  title: string;
  canonical_url: string;
  source_slug: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function emptySourceResult(source: DiscoverySourceRow): DiscoverySourceResult {
  return {
    slug: source.slug,
    name: source.name,
    kind: source.kind,
    beats: source.beats,
    status: 'failed',
    httpStatus: null,
    itemsFound: 0,
    itemsNew: 0,
    itemsDuplicate: 0,
    itemsStored: 0,
    rejectedCredibility: 0,
    rejectedFreshness: 0,
    rejectedRelevance: 0,
    error: null,
  };
}

function pickPrimaryBeat(sourceBeats: string[], detected: string[]): string {
  for (const beat of sourceBeats) if (detected.includes(beat)) return beat;
  return detected[0] ?? sourceBeats[0] ?? BEATS[0]!.slug;
}

/**
 * Run one specialized discovery cycle. Dry run by default. Credibility,
 * freshness, deduplication and relevance are applied before storage; the stored
 * row keeps the beat, the score and the component breakdown in `raw_meta`.
 */
export async function runDiscovery(db: D1Database, options: DiscoveryRunOptions = {}): Promise<DiscoveryRunResult> {
  const now = options.now ?? new Date();
  const dryRun = options.dryRun ?? true;
  // 0 means no per-source cap: every item that passes the filters is stored.
  // An earlier cap left un-stored winners for the next run, which looked like
  // new items on a repeat run even though nothing had been duplicated.
  const perSource = options.perSource && options.perSource > 0 ? Math.min(Math.floor(options.perSource), 50) : 0;
  const maxAgeDays = options.maxAgeDays ?? DEFAULT_MAX_AGE_DAYS;
  const minRelevance = options.minRelevance ?? MIN_RELEVANCE;
  const delayMs = options.delayMs ?? 150;
  const githubDelayMs = options.githubDelayMs ?? 6300;
  const fetchImpl = options.fetchImpl ?? fetch;

  await ensureDiscoverySchema(db);
  await ensureDiscoveryRegistry(db, now);

  const allSources = (await listDiscoverySources(db)).filter((source) => source.enabled === 1);
  let sources = allSources;
  if (options.beats && options.beats.length > 0) {
    sources = sources.filter((source) => source.beats.some((beat) => options.beats!.includes(beat)));
  }
  if (options.sourceSlugs && options.sourceSlugs.length > 0) {
    sources = sources.filter((source) => options.sourceSlugs!.includes(source.slug));
  }
  if (options.includeGithub === false) sources = sources.filter((source) => source.kind !== 'github_search');
  else if (typeof options.maxGithubSources === 'number') {
    let githubTaken = 0;
    sources = sources.filter((source) => {
      if (source.kind !== 'github_search') return true;
      if (githubTaken >= Math.max(0, options.maxGithubSources!)) return false;
      githubTaken += 1;
      return true;
    });
  }
  if (typeof options.maxSources === 'number' && options.maxSources > 0) {
    sources = sources.slice(0, options.maxSources);
  }

  const refs = await loadProductRefs(db);
  const windowStart = new Date(now.getTime() - Math.max(maxAgeDays * 2, 14) * 86_400_000).toISOString();
  const recent = (
    await all<RecentItem>(
      db,
      `SELECT title, canonical_url, source_slug FROM news_items WHERE created_at >= ? ORDER BY created_at DESC LIMIT 3000`,
      [windowStart],
    )
  ).map((row) => ({ title: row.title, canonical_url: row.canonical_url, source_slug: row.source_slug }));

  const startedAt = new Date().toISOString();
  const runId = crypto.randomUUID();
  if (!dryRun) {
    await exec(
      db,
      `INSERT INTO news_runs (id, started_at, status, sources_run, items_found, items_new, items_duplicate, items_queued)
       VALUES (?, ?, 'running', 0, 0, 0, 0, 0)`,
      [runId, startedAt],
    );
  }

  const results: DiscoverySourceResult[] = [];
  const seen: RecentItem[] = [...recent];
  const rankedPool: RankedExample[] = [];
  const byBeat: Record<string, number> = {};
  let totalFound = 0;
  let totalNew = 0;
  let totalDuplicate = 0;
  let totalStored = 0;
  let totalCred = 0;
  let totalFresh = 0;
  let totalRelevance = 0;
  let githubRequests = 0;

  for (let index = 0; index < sources.length; index += 1) {
    const source = sources[index]!;
    const result = emptySourceResult(source);
    const credibility = checkCredibility(source, true);
    if (!credibility.ok) {
      result.status = 'skipped';
      result.rejectedCredibility = 0;
      result.error = `credibility check failed: ${credibility.reasons.join('; ')}`;
      results.push(result);
      continue;
    }

    try {
      let items: DiscoveryItem[];
      let httpStatus: number;
      if (source.kind === 'github_search') {
        if (githubRequests > 0) await sleep(githubDelayMs);
        githubRequests += 1;
        const fetched = await fetchGithubSearch(source, { now, perPage: perSource > 0 ? Math.max(perSource * 2, 15) : 15, maxAgeDays, fetchImpl });
        items = fetched.items;
        httpStatus = fetched.httpStatus;
      } else {
        const fetched = await fetchFeed(
          { slug: source.slug, name: source.name, feed_url: source.feed_url },
          fetchImpl,
        );
        items = fetched.items.map((item) => ({ ...item, meta: {} }));
        httpStatus = fetched.httpStatus;
      }
      result.status = 'ok';
      result.httpStatus = httpStatus;
      result.itemsFound = items.length;

      const accepted: {
        item: DiscoveryItem;
        canonical: string;
        beat: string;
        relevance: RelevanceResult;
      }[] = [];

      for (const item of items) {
        if (!/^https?:\/\//i.test(item.url)) continue;
        const fresh = checkFreshness(item.publishedAt, now, maxAgeDays);
        if (!fresh.ok) {
          result.rejectedFreshness += 1;
          continue;
        }
        const canonical = normaliseUrl(item.url);
        const dedupeHit = dedupeReason(
          { url: item.url, title: item.title, source_slug: source.slug },
          seen.map((row) => ({ url: row.canonical_url, title: row.title, source_slug: row.source_slug })),
        );
        if (dedupeHit) {
          result.itemsDuplicate += 1;
          continue;
        }
        const relevance = scoreRelevance(item, now, { source, maxAgeDays });
        if (relevance.score < minRelevance) {
          result.rejectedRelevance += 1;
          continue;
        }
        const beat = pickPrimaryBeat(source.beats, relevance.matchedBeats);
        accepted.push({ item, canonical, beat, relevance });
      }

      accepted.sort((a, b) => b.relevance.score - a.relevance.score || a.item.title.localeCompare(b.item.title));
      const selected = perSource > 0 ? accepted.slice(0, perSource) : accepted;
      result.itemsNew = selected.length;

      for (const entry of selected) {
        const { item, canonical, beat, relevance } = entry;
        byBeat[beat] = (byBeat[beat] ?? 0) + 1;
        rankedPool.push({
          title: item.title,
          url: item.url,
          source: source.slug,
          beat,
          score: relevance.score,
          components: relevance.components,
          notes: relevance.notes,
        });
        if (dryRun) continue;

        const product = matchProduct(`${item.title}. ${item.summary}`, refs);
        const division = chooseDivision(item.title, item.summary, product, source.kind === 'rss' ? 'rss' : 'atom');
        const fetchedAt = new Date().toISOString();
        const rawMeta = JSON.stringify({
          feed_url: source.feed_url,
          reliability: source.reliability,
          parse: source.kind,
          beats: source.beats,
          discovery: {
            relevance: relevance.score,
            components: relevance.components,
            matchedBeats: relevance.matchedBeats,
            notes: relevance.notes,
            source_beats: source.beats,
          },
          github: item.meta?.github ?? null,
        });
        try {
          await exec(
            db,
            `INSERT INTO news_items
              (id, url, canonical_url, title, summary, source_slug, source_name, published_at, fetched_at,
               division, dedupe_key, title_hash, status, product_slug, article_id, raw_meta, created_at, beat, relevance)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, NULL, ?, ?, ?, ?)`,
            [
              crypto.randomUUID(),
              item.url.slice(0, 800),
              canonical.slice(0, 800),
              item.title.slice(0, 300),
              item.summary.slice(0, 2000),
              source.slug,
              source.name,
              item.publishedAt,
              fetchedAt,
              division,
              canonical,
              titleHash(item.title),
              product?.slug ?? null,
              rawMeta,
              fetchedAt,
              beat,
              relevance.score,
            ],
          );
          result.itemsStored += 1;
          totalStored += 1;
          seen.push({ title: item.title, canonical_url: canonical, source_slug: source.slug });
        } catch (error) {
          const message = String((error as Error)?.message ?? error).toLowerCase();
          if (message.includes('unique')) {
            result.itemsDuplicate += 1;
            result.itemsNew -= 1;
            continue;
          }
          throw error;
        }
      }
    } catch (error) {
      result.status = 'failed';
      result.error = String((error as Error)?.message ?? error);
      if (error instanceof DiscoveryError) result.httpStatus = error.status;
      else if (error instanceof FeedError) {
        const match = /HTTP (\d{3})/.exec(error.message);
        result.httpStatus = match ? Number(match[1]) : null;
      }
    }

    totalFound += result.itemsFound;
    totalNew += result.itemsNew;
    totalDuplicate += result.itemsDuplicate;
    totalCred += result.rejectedCredibility;
    totalFresh += result.rejectedFreshness;
    totalRelevance += result.rejectedRelevance;
    results.push(result);

    if (!dryRun) {
      await exec(
        db,
        `UPDATE news_sources
            SET last_fetch_at = ?, last_status = ?, last_http = ?, last_error = ?,
                consecutive_failures = CASE WHEN ? = 'ok' THEN 0 ELSE consecutive_failures + 1 END,
                items_total = items_total + ?
          WHERE slug = ?`,
        [
          new Date().toISOString(),
          result.status,
          result.httpStatus,
          result.error,
          result.status,
          result.itemsStored,
          source.slug,
        ],
      );
    }

    const more = index < sources.length - 1;
    if (more && source.kind !== 'github_search') {
      const next = sources[index + 1]!;
      if (next.kind !== 'github_search') await sleep(delayMs);
    }
  }

  const finishedAt = new Date().toISOString();
  const failed = results.filter((row) => row.status === 'failed');
  const ran = results.filter((row) => row.status !== 'skipped');
  const status: DiscoveryRunResult['status'] =
    ran.length === 0 || ran.every((row) => row.status === 'failed')
      ? 'failed'
      : failed.length > 0
        ? 'completed_with_failures'
        : 'complete';
  const top = [...rankedPool].sort((a, b) => b.score - a.score).slice(0, 15);

  if (!dryRun) {
    await exec(
      db,
      `UPDATE news_runs SET finished_at = ?, status = ?, sources_run = ?, items_found = ?, items_new = ?,
              items_duplicate = ?, items_queued = ?, detail = ? WHERE id = ?`,
      [
        finishedAt,
        status,
        results.length,
        totalFound,
        totalNew,
        totalDuplicate,
        totalStored,
        JSON.stringify({
          kind: 'discovery',
          beats: options.beats ?? null,
          byBeat,
          rejected: { credibility: totalCred, freshness: totalFresh, relevance: totalRelevance },
          top: top.slice(0, 10),
          sources: results.map((row) => ({
            slug: row.slug,
            status: row.status,
            error: row.error,
            stored: row.itemsStored,
          })),
        }).slice(0, 12000),
        runId,
      ],
    );
  }

  return {
    id: runId,
    startedAt,
    finishedAt,
    dryRun,
    status,
    sourcesRun: results.length,
    itemsFound: totalFound,
    itemsNew: totalNew,
    itemsDuplicate: totalDuplicate,
    itemsStored: totalStored,
    rejectedCredibility: totalCred,
    rejectedFreshness: totalFresh,
    rejectedRelevance: totalRelevance,
    byBeat,
    top,
    sources: results,
  };
}

// ---------------------------------------------------------------------------
// Inspection
// ---------------------------------------------------------------------------

export interface RankedStoredItem {
  id: string;
  title: string;
  url: string;
  source_slug: string;
  source_name: string;
  beat: string | null;
  relevance: number | null;
  published_at: string | null;
  status: string;
  components: RelevanceComponents | null;
  notes: string[];
  github: Record<string, unknown> | null;
}

export async function listRankedDiscovery(db: D1Database, limit = 20, beat?: string): Promise<RankedStoredItem[]> {
  await ensureDiscoverySchema(db);
  const rows = await all<{
    id: string;
    title: string;
    url: string;
    source_slug: string;
    source_name: string;
    beat: string | null;
    relevance: number | null;
    published_at: string | null;
    status: string;
    raw_meta: string | null;
  }>(
    db,
    `SELECT id, title, url, source_slug, source_name, beat, relevance, published_at, status, raw_meta
       FROM news_items
      WHERE relevance IS NOT NULL AND (? IS NULL OR beat = ?)
      ORDER BY relevance DESC, COALESCE(published_at, created_at) DESC
      LIMIT ?`,
    [beat ?? null, beat ?? null, Math.min(Math.max(limit, 1), 200)],
  );
  return rows.map((row) => {
    let components: RelevanceComponents | null = null;
    let notes: string[] = [];
    let github: Record<string, unknown> | null = null;
    try {
      const meta = JSON.parse(row.raw_meta ?? '{}') as {
        discovery?: { components?: RelevanceComponents; notes?: string[] };
        github?: Record<string, unknown> | null;
      };
      components = meta.discovery?.components ?? null;
      notes = Array.isArray(meta.discovery?.notes) ? meta.discovery!.notes! : [];
      github = meta.github ?? null;
    } catch {
      /* keep nulls */
    }
    return {
      id: row.id,
      title: row.title,
      url: row.url,
      source_slug: row.source_slug,
      source_name: row.source_name,
      beat: row.beat,
      relevance: row.relevance == null ? null : Number(row.relevance),
      published_at: row.published_at,
      status: row.status,
      components,
      notes,
      github,
    };
  });
}

export interface DiscoveryStatusSummary {
  items: { total: number; byBeat: { beat: string; items: number; top: number | null; average: number | null }[] };
  sources: { total: number; enabled: number; github: number; feeds: number };
  latestDiscoveryRun: {
    id: string;
    started_at: string;
    finished_at: string | null;
    status: string;
    sources_run: number;
    items_found: number;
    items_new: number;
    items_duplicate: number;
    items_queued: number;
  } | null;
}

export async function discoveryStatus(db: D1Database): Promise<DiscoveryStatusSummary> {
  await ensureDiscoverySchema(db);
  const rows = await all<{ beat: string | null; items: number; top: number | null; average: number | null }>(
    db,
    `SELECT beat, COUNT(*) AS items, MAX(relevance) AS top, AVG(relevance) AS average
       FROM news_items
      WHERE relevance IS NOT NULL
      GROUP BY beat
      ORDER BY items DESC`,
  );
  const byBeat = rows.map((row) => ({
    beat: row.beat ?? 'unclassified',
    items: Number(row.items),
    top: row.top == null ? null : Math.round(Number(row.top)),
    average: row.average == null ? null : Math.round(Number(row.average) * 10) / 10,
  }));
  const total = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM news_items WHERE relevance IS NOT NULL');
  const sourceCounts = await one<{ total: number; enabled: number; github: number; feeds: number }>(
    db,
    `SELECT COUNT(*) AS total,
            SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS enabled,
            SUM(CASE WHEN kind = 'github_search' THEN 1 ELSE 0 END) AS github,
            SUM(CASE WHEN kind != 'github_search' THEN 1 ELSE 0 END) AS feeds
       FROM news_sources
      WHERE beats IS NOT NULL AND beats != ''`,
  );
  const run = await one<NonNullable<DiscoveryStatusSummary['latestDiscoveryRun']>>(
    db,
    `SELECT id, started_at, finished_at, status, sources_run, items_found, items_new, items_duplicate, items_queued
       FROM news_runs
      WHERE detail LIKE '%"kind":"discovery"%'
      ORDER BY started_at DESC LIMIT 1`,
  );
  return {
    items: { total: Number(total?.n ?? 0), byBeat },
    sources: {
      total: Number(sourceCounts?.total ?? 0),
      enabled: Number(sourceCounts?.enabled ?? 0),
      github: Number(sourceCounts?.github ?? 0),
      feeds: Number(sourceCounts?.feeds ?? 0),
    },
    latestDiscoveryRun: run ?? null,
  };
}
