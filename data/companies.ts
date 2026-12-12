/**
 * Real companies and projects. Descriptions are factual and deliberately short.
 * `founded_year` is omitted where it is not certain.
 */

export interface CompanySeed {
  slug: string;
  name: string;
  website: string;
  hq?: string;
  founded_year?: number;
  description: string;
}

export const COMPANIES: CompanySeed[] = [
  {
    slug: 'nvidia',
    name: 'NVIDIA',
    website: 'https://www.nvidia.com',
    hq: 'Santa Clara, California, USA',
    founded_year: 1993,
    description: 'Designs GPUs and accelerated computing platforms, including the GeForce and RTX product lines.',
  },
  {
    slug: 'amd',
    name: 'AMD',
    website: 'https://www.amd.com',
    hq: 'Santa Clara, California, USA',
    founded_year: 1969,
    description: 'Designs CPUs and GPUs, including Ryzen processors and Radeon graphics cards.',
  },
  {
    slug: 'intel',
    name: 'Intel',
    website: 'https://www.intel.com',
    hq: 'Santa Clara, California, USA',
    founded_year: 1968,
    description: 'Designs and manufactures CPUs and, through its Arc line, discrete graphics cards.',
  },
  {
    slug: 'beelink',
    name: 'Beelink',
    website: 'https://www.bee-link.com',
    description: 'Makes small-form-factor mini PCs, mostly with AMD or Intel mobile processors.',
  },
  {
    slug: 'minisforum',
    name: 'MINISFORUM',
    website: 'https://minisforum.com',
    description: 'Makes mini PCs and compact workstations.',
  },
  {
    slug: 'raspberry-pi',
    name: 'Raspberry Pi Ltd',
    website: 'https://www.raspberrypi.com',
    hq: 'Cambridge, UK',
    founded_year: 2012,
    description: 'Designs the Raspberry Pi single-board computers and related accessories.',
  },
  {
    slug: 'xunlong',
    name: 'Shenzhen Xunlong Software',
    website: 'http://www.orangepi.org',
    description: 'Designs the Orange Pi family of single-board computers.',
  },
  {
    slug: 'apple',
    name: 'Apple',
    website: 'https://www.apple.com',
    hq: 'Cupertino, California, USA',
    founded_year: 1976,
    description: 'Makes the Mac, iPhone and related hardware and software, including Apple silicon chips.',
  },
  {
    slug: 'github',
    name: 'GitHub',
    website: 'https://github.com',
    founded_year: 2008,
    description: 'Code hosting platform owned by Microsoft; publishes GitHub Copilot.',
  },
  {
    slug: 'anthropic',
    name: 'Anthropic',
    website: 'https://www.anthropic.com',
    founded_year: 2021,
    description: 'AI company that develops the Claude models and the Claude Code development tool.',
  },
  {
    slug: 'openai',
    name: 'OpenAI',
    website: 'https://openai.com',
    founded_year: 2015,
    description: 'AI company that develops the GPT model family, ChatGPT and related developer tools.',
  },
  {
    slug: 'google',
    name: 'Google',
    website: 'https://about.google',
    founded_year: 1998,
    description: 'Develops the Gemini models, Google AI plans and the Gemini CLI open-source agent.',
  },
  {
    slug: 'meta',
    name: 'Meta',
    website: 'https://ai.meta.com',
    founded_year: 2004,
    description: 'Develops the Llama family of open-weight language models.',
  },
  {
    slug: 'mistral-ai',
    name: 'Mistral AI',
    website: 'https://mistral.ai',
    founded_year: 2023,
    description: 'French AI company that publishes open-weight and commercial language models.',
  },
  {
    slug: 'alibaba',
    name: 'Alibaba',
    website: 'https://www.alibabacloud.com',
    founded_year: 1999,
    description: 'Develops the Qwen model family through its cloud and research teams.',
  },
  {
    slug: 'deepseek',
    name: 'DeepSeek',
    website: 'https://www.deepseek.com',
    founded_year: 2023,
    description: 'AI company that publishes open-weight reasoning and coding models.',
  },
  {
    slug: 'anysphere',
    name: 'Anysphere',
    website: 'https://cursor.com',
    founded_year: 2022,
    description: 'Developer of the Cursor code editor and its AI coding features.',
  },
  {
    slug: 'ollama',
    name: 'Ollama',
    website: 'https://ollama.com',
    description: 'Publishes the Ollama local model runtime and its model library.',
  },
  {
    slug: 'perplexity',
    name: 'Perplexity AI',
    website: 'https://www.perplexity.ai',
    founded_year: 2022,
    description: 'Develops the Perplexity answer engine and its consumer subscription plans.',
  },
  {
    slug: 'element-labs',
    name: 'Element Labs',
    website: 'https://lmstudio.ai',
    description: 'Developer of LM Studio, a desktop application for running local language models.',
  },
  {
    slug: 'proxmox',
    name: 'Proxmox Server Solutions GmbH',
    website: 'https://www.proxmox.com',
    hq: 'Vienna, Austria',
    founded_year: 2005,
    description: 'Develops Proxmox VE, an open-source virtualisation and container platform.',
  },
  {
    slug: 'open-home-foundation',
    name: 'Open Home Foundation',
    website: 'https://www.openhomefoundation.org',
    description: 'Non-profit that stewards Home Assistant and other local-first smart-home projects.',
  },
  {
    slug: 'immich',
    name: 'Immich',
    website: 'https://immich.app',
    description: 'Open-source, self-hosted photo and video backup platform.',
  },
  {
    slug: 'jellyfin',
    name: 'Jellyfin',
    website: 'https://jellyfin.org',
    description: 'Free, open-source media server project.',
  },
  {
    slug: 'ix-systems',
    name: 'iXsystems',
    website: 'https://www.truenas.com',
    founded_year: 2002,
    description: 'Develops TrueNAS, including the Linux-based TrueNAS SCALE storage platform.',
  },
  {
    slug: 'docker',
    name: 'Docker',
    website: 'https://www.docker.com',
    founded_year: 2013,
    description: 'Develops the Docker container platform and Docker Engine.',
  },
  {
    slug: 'cloudflare',
    name: 'Cloudflare',
    website: 'https://www.cloudflare.com',
    founded_year: 2009,
    description: 'Runs a global edge network and the Cloudflare Workers serverless platform.',
  },
  {
    slug: 'hetzner',
    name: 'Hetzner',
    website: 'https://www.hetzner.com',
    hq: 'Gunzenhausen, Germany',
    founded_year: 1997,
    description: 'European hosting provider offering dedicated servers, cloud instances and storage.',
  },
  {
    slug: 'fly-io',
    name: 'Fly.io',
    website: 'https://fly.io',
    description: 'Runs application servers close to users on a global fleet of machines.',
  },
  {
    slug: 'oracle',
    name: 'Oracle',
    website: 'https://www.oracle.com',
    founded_year: 1977,
    description: 'Cloud and enterprise software company that operates Oracle Cloud Infrastructure.',
  },
  {
    slug: 'vercel',
    name: 'Vercel',
    website: 'https://vercel.com',
    founded_year: 2015,
    description: 'Hosting platform for frontend frameworks and serverless functions.',
  },
];
