/**
 * Source registry.
 *
 * reliability is our editorial estimate of how much weight a source should get
 * when aggregating (0-100). It is not a score of the outlet's journalism in
 * general, and it is published so readers can disagree with it.
 *
 * permission_status:
 *   'link_only'  - we link to and summarise; we do not republish text.
 *   'api_terms'  - public API with published terms; used for metadata only.
 *   'permitted'  - explicit permission or an open licence.
 *   'unknown'    - contact required before automated retrieval.
 *   'blocked'    - do not retrieve.
 *
 * enabled defaults to 0: no automated retrieval runs until an administrator
 * enables a source, and every fetch respects the source's terms.
 */

export interface SourceSeed {
  slug: string;
  name: string;
  url: string;
  kind:
    | 'publication'
    | 'youtube'
    | 'community'
    | 'benchmark_db'
    | 'manufacturer'
    | 'github'
    | 'api'
    | 'rss'
    | 'github_releases'
    | 'npm_package'
    | 'huggingface_models'
    | 'arxiv'
    | 'http_json';
  /** Automation stays off until an administrator enables the source. */
  enabled?: boolean;
  reliability: number;
  permission_status: 'link_only' | 'api_terms' | 'permitted' | 'rss_ok' | 'unknown' | 'blocked';
  notes: string;
  endpoint?: string;
}

export const SOURCES: SourceSeed[] = [
  {
    slug: 'anandtech-archive',
    name: 'AnandTech (archive)',
    url: 'https://www.anandtech.com',
    kind: 'publication',
    reliability: 85,
    permission_status: 'link_only',
    notes: 'Deep technical reviews with detailed methodology. Site stopped publishing new articles in 2024, so only archive material is relevant; recency weighting reduces its influence on current products.',
  },
  {
    slug: 'gamers-nexus',
    name: 'Gamers Nexus',
    url: 'https://gamersnexus.net',
    kind: 'youtube',
    reliability: 86,
    permission_status: 'link_only',
    notes: 'Publishes test methodology alongside results, including thermal and power measurements. Video-first, so we link and summarise only.',
  },
  {
    slug: 'techpowerup',
    name: 'TechPowerUp',
    url: 'https://www.techpowerup.com',
    kind: 'benchmark_db',
    reliability: 82,
    permission_status: 'link_only',
    notes: 'Large GPU review database with consistent test suites across generations and a public GPU specifications database.',
  },
  {
    slug: 'servethehome',
    name: 'ServeTheHome',
    url: 'https://www.servethehome.com',
    kind: 'publication',
    reliability: 84,
    permission_status: 'link_only',
    notes: 'Server, mini PC and homelab hardware testing with power measurements and reproducibility detail.',
  },
  {
    slug: 'toms-hardware',
    name: "Tom's Hardware",
    url: 'https://www.tomshardware.com',
    kind: 'publication',
    reliability: 76,
    permission_status: 'link_only',
    notes: 'Broad consumer hardware coverage. Review quality varies between authors, so individual reviews are assessed before acceptance.',
  },
  {
    slug: 'ars-technica',
    name: 'Ars Technica',
    url: 'https://arstechnica.com',
    kind: 'publication',
    reliability: 80,
    permission_status: 'link_only',
    notes: 'Strong technology reporting and policy analysis; less focused on repeatable benchmark methodology.',
  },
  {
    slug: 'the-verge',
    name: 'The Verge',
    url: 'https://www.theverge.com',
    kind: 'publication',
    reliability: 70,
    permission_status: 'link_only',
    notes: 'Consumer-facing reviews. Useful for usability and support experience, weaker as a source of measured performance data.',
  },
  {
    slug: 'hacker-news',
    name: 'Hacker News',
    url: 'https://news.ycombinator.com',
    kind: 'community',
    reliability: 45,
    permission_status: 'api_terms',
    notes: 'Community discussion, not a review source. Used only to discover links and practitioner commentary; never scored.',
  },
  {
    slug: 'github-releases',
    name: 'GitHub Releases',
    url: 'https://github.com',
    kind: 'github',
    reliability: 78,
    permission_status: 'api_terms',
    notes: 'Primary source for version releases and changelogs. Authoritative about what shipped, not about whether it is any good.',
    endpoint: 'https://api.github.com',
  },
  {
    slug: 'npm-registry',
    name: 'npm registry',
    url: 'https://www.npmjs.com',
    kind: 'api',
    reliability: 70,
    permission_status: 'api_terms',
    notes: 'Version and publish-date metadata for JavaScript packages. Primary metadata only.',
    endpoint: 'https://registry.npmjs.org',
  },
  {
    slug: 'arxiv',
    name: 'arXiv',
    url: 'https://arxiv.org',
    kind: 'publication',
    reliability: 75,
    permission_status: 'permitted',
    notes: 'Preprints. Peer-review status is unknown unless stated, so results are treated as preliminary until reproduced.',
  },
  {
    slug: 'huggingface-models',
    name: 'Hugging Face model cards',
    url: 'https://huggingface.co',
    kind: 'manufacturer',
    reliability: 68,
    permission_status: 'api_terms',
    notes: 'Model publishers describe weights, licences and intended use. Self-reported, so treated as manufacturer information.',
  },
  {
    slug: 'nvidia-documentation',
    name: 'NVIDIA documentation',
    url: 'https://docs.nvidia.com',
    kind: 'manufacturer',
    reliability: 65,
    permission_status: 'link_only',
    notes: 'Primary source for specifications and official claims. Not independent evidence of real-world performance.',
  },
  {
    slug: 'amd-documentation',
    name: 'AMD documentation',
    url: 'https://www.amd.com/en/support',
    kind: 'manufacturer',
    reliability: 65,
    permission_status: 'link_only',
    notes: 'Primary source for specifications and official claims.',
  },
  {
    slug: 'intel-ark',
    name: 'Intel ARK',
    url: 'https://www.intel.com/content/www/us/en/products/overview.html',
    kind: 'manufacturer',
    reliability: 66,
    permission_status: 'link_only',
    notes: 'Official product specification database for Intel products.',
  },
  {
    slug: 'raspberry-pi-documentation',
    name: 'Raspberry Pi documentation',
    url: 'https://www.raspberrypi.com/documentation/',
    kind: 'manufacturer',
    reliability: 68,
    permission_status: 'link_only',
    notes: 'Official documentation and specification pages for Raspberry Pi hardware.',
  },
  {
    slug: 'anthropic-documentation',
    name: 'Anthropic documentation',
    url: 'https://docs.anthropic.com',
    kind: 'manufacturer',
    reliability: 68,
    permission_status: 'link_only',
    notes: 'Official product, pricing and usage documentation for Claude products.',
  },
  {
    slug: 'openai-documentation',
    name: 'OpenAI documentation',
    url: 'https://platform.openai.com/docs',
    kind: 'manufacturer',
    reliability: 68,
    permission_status: 'link_only',
    notes: 'Official API and product documentation. Pricing and limits change often; check the date on our records.',
  },
  {
    slug: 'google-ai-documentation',
    name: 'Google AI documentation',
    url: 'https://ai.google.dev',
    kind: 'manufacturer',
    reliability: 68,
    permission_status: 'link_only',
    notes: 'Official Gemini API documentation and model cards.',
  },
  {
    slug: 'meta-llama-documentation',
    name: 'Meta Llama documentation',
    url: 'https://www.llama.com',
    kind: 'manufacturer',
    reliability: 68,
    permission_status: 'link_only',
    notes: 'Official model cards and licence text for the Llama family.',
  },
  {
    slug: 'github-ollama-releases',
    name: 'GitHub Releases — Ollama',
    url: 'https://github.com/ollama/ollama/releases',
    kind: 'github_releases',
    reliability: 80,
    permission_status: 'api_terms',
    notes: 'Public GitHub Releases API. Authoritative for version numbers and changelog text; says nothing about quality. Metadata only, never published automatically.',
    endpoint: 'ollama/ollama',
    enabled: true,
  },
  {
    slug: 'github-jellyfin-releases',
    name: 'GitHub Releases — Jellyfin',
    url: 'https://github.com/jellyfin/jellyfin/releases',
    kind: 'github_releases',
    reliability: 80,
    permission_status: 'api_terms',
    notes: 'Public GitHub Releases API for release discovery and version tracking. Metadata only.',
    endpoint: 'jellyfin/jellyfin',
    enabled: true,
  },
  {
    slug: 'github-immich-releases',
    name: 'GitHub Releases — Immich',
    url: 'https://github.com/immich-app/immich/releases',
    kind: 'github_releases',
    reliability: 78,
    permission_status: 'api_terms',
    notes: 'Public GitHub Releases API. Fast-moving project, so version awareness matters.',
    endpoint: 'immich-app/immich',
    enabled: true,
  },
  {
    slug: 'npm-ollama',
    name: 'npm registry — ollama',
    url: 'https://www.npmjs.com/package/ollama',
    kind: 'npm_package',
    reliability: 70,
    permission_status: 'api_terms',
    notes: 'Public npm registry metadata for version and publish dates. Not evidence of quality.',
    endpoint: 'ollama',
    enabled: true,
  },
  {
    slug: 'hn-rss',
    name: 'Hacker News RSS',
    url: 'https://news.ycombinator.com/rss',
    kind: 'rss',
    reliability: 45,
    permission_status: 'api_terms',
    notes: 'Public RSS feed used only to discover links and discussion. Never cited as a review, never scored. Disabled by default.',
    endpoint: 'https://news.ycombinator.com/rss',
    enabled: false,
  },

  // -------------------------------------------------------------------------
  // Phase 2: automated discovery sources.
  // Every endpoint below was probed on 2026-12-12. Sources stay disabled until
  // an editor enables them, apart from the metadata APIs marked enabled.
  // -------------------------------------------------------------------------
  {
    slug: 'github-llama-cpp-releases',
    name: 'GitHub Releases — llama.cpp',
    url: 'https://github.com/ggml-org/llama.cpp/releases',
    kind: 'github_releases',
    reliability: 78,
    permission_status: 'api_terms',
    notes: 'Public GitHub Releases API. Authoritative for release tags and changelog text, not for quality. Local AI inference engine.',
    endpoint: 'ggml-org/llama.cpp',
    enabled: true,
  },
  {
    slug: 'github-vllm-releases',
    name: 'GitHub Releases — vLLM',
    url: 'https://github.com/vllm-project/vllm/releases',
    kind: 'github_releases',
    reliability: 78,
    permission_status: 'api_terms',
    notes: 'Public GitHub Releases API for an inference server used widely in AI infrastructure. Metadata only.',
    endpoint: 'vllm-project/vllm',
    enabled: true,
  },
  {
    slug: 'github-comfyui-releases',
    name: 'GitHub Releases — ComfyUI',
    url: 'https://github.com/comfyanonymous/ComfyUI/releases',
    kind: 'github_releases',
    reliability: 74,
    permission_status: 'api_terms',
    notes: 'Public GitHub Releases API for a widely used image-generation front end. Metadata only. Disabled until an editor adds the product record.',
    endpoint: 'comfyanonymous/ComfyUI',
    enabled: false,
  },
  {
    slug: 'github-home-assistant-releases',
    name: 'GitHub Releases — Home Assistant Core',
    url: 'https://github.com/home-assistant/core/releases',
    kind: 'github_releases',
    reliability: 78,
    permission_status: 'api_terms',
    notes: 'Public GitHub Releases API. Very high release cadence, so it is enabled only when someone is triaging the queue.',
    endpoint: 'home-assistant/core',
    enabled: false,
  },
  {
    slug: 'npm-continue',
    name: 'npm registry — Continue CLI',
    url: 'https://www.npmjs.com/package/@continuedev/cli',
    kind: 'npm_package',
    reliability: 68,
    permission_status: 'api_terms',
    notes: 'Public npm registry metadata for the Continue coding assistant CLI. Versions only; not evidence of quality.',
    endpoint: '@continuedev/cli',
    enabled: true,
  },
  {
    slug: 'npm-cline',
    name: 'npm registry — Cline',
    url: 'https://www.npmjs.com/package/cline',
    kind: 'npm_package',
    reliability: 68,
    permission_status: 'api_terms',
    notes: 'Public npm registry metadata for the Cline coding agent. Versions only.',
    endpoint: 'cline',
    enabled: true,
  },
  {
    slug: 'huggingface-models-api',
    name: 'Hugging Face models API (latest)',
    url: 'https://huggingface.co/models',
    kind: 'huggingface_models',
    reliability: 66,
    permission_status: 'api_terms',
    notes: 'Public model-list API, newest first. Publisher metadata only (pipeline tag, downloads, likes, last modified). Treat every claim on a model card as manufacturer information.',
    enabled: true,
  },
  {
    slug: 'arxiv-api',
    name: 'arXiv API (cs.AI, cs.LG)',
    url: 'https://arxiv.org',
    kind: 'arxiv',
    reliability: 74,
    permission_status: 'api_terms',
    notes: 'Public Atom API. Preprints are treated as preliminary evidence: peer-review status is unknown until stated. One request per sweep at most.',
    endpoint: 'cat:cs.AI OR cat:cs.LG',
    enabled: true,
  },
  {
    slug: 'arstechnica-rss',
    name: 'Ars Technica (RSS)',
    url: 'https://arstechnica.com',
    kind: 'rss',
    reliability: 80,
    permission_status: 'rss_ok',
    notes: 'Public RSS feed used to discover published stories. We store the headline, link, date and our own short note. We never republish the article body.',
    endpoint: 'https://feeds.arstechnica.com/arstechnica/index',
    enabled: true,
  },
  {
    slug: 'phoronix-rss',
    name: 'Phoronix (RSS)',
    url: 'https://www.phoronix.com',
    kind: 'rss',
    reliability: 72,
    permission_status: 'rss_ok',
    notes: 'Public RSS feed, strong on Linux and hardware performance coverage. Discovery only; review evidence is recorded separately after reading.',
    endpoint: 'https://www.phoronix.com/rss.php',
    enabled: true,
  },
  {
    slug: 'servethehome-rss',
    name: 'ServeTheHome (RSS)',
    url: 'https://www.servethehome.com',
    kind: 'rss',
    reliability: 84,
    permission_status: 'rss_ok',
    notes: 'Public RSS feed for server, mini PC and homelab coverage. We use it to discover reviews and then record the score and a short note ourselves.',
    endpoint: 'https://www.servethehome.com/feed/',
    enabled: true,
  },
  {
    slug: 'github-blog-rss',
    name: 'GitHub Blog (RSS)',
    url: 'https://github.blog',
    kind: 'rss',
    reliability: 66,
    permission_status: 'rss_ok',
    notes: 'Public RSS feed for release and platform announcements. Corporate source, so treated as manufacturer information. Disabled until an editor wants it.',
    endpoint: 'https://blog.github.com/feed/',
    enabled: false,
  },
  {
    slug: 'cloudflare-blog-rss',
    name: 'Cloudflare Blog (RSS)',
    url: 'https://blog.cloudflare.com',
    kind: 'rss',
    reliability: 68,
    permission_status: 'rss_ok',
    notes: 'Public RSS feed. Corporate engineering blog, useful for infrastructure news but not independent evidence. Disabled by default.',
    endpoint: 'https://blog.cloudflare.com/rss/',
    enabled: false,
  },
  {
    slug: 'the-verge-rss',
    name: 'The Verge (RSS)',
    url: 'https://www.theverge.com',
    kind: 'rss',
    reliability: 70,
    permission_status: 'rss_ok',
    notes: 'Public Atom feed. Consumer technology news discovery only. Review scores are recorded by an editor who has read the review. Disabled by default.',
    endpoint: 'https://www.theverge.com/rss/index.xml',
    enabled: false,
  },
];

/** Demo fixtures use clearly fictional outlets. They are removed by a non-demo seed. */
export const DEMO_SOURCE_PREFIX = 'demo-fixture';
