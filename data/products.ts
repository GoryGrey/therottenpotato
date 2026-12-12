/**
 * Real product records.
 *
 * Rules applied here (see the project directive):
 *  - Only publicly documented facts. No invented specs, prices or dates.
 *  - Prices are launch MSRP where it is known. price_verified_at is null and
 *    price_note says so, because retail prices move.
 *  - No reviews, benchmarks or scores. Every product therefore starts unrated.
 *    That is the honest initial state, not an omission.
 *  - Marketing claims are quoted from the maker's own material, with a source,
 *    and start as 'insufficient_evidence' until we have checked them.
 */

export interface ClaimSeed {
  claim: string;
  source: string;
  measurable: boolean;
}

export interface SpecSeed {
  group: string;
  key: string;
  label: string;
  value: string;
  unit?: string;
}

export interface ProductSeed {
  slug: string;
  name: string;
  company: string | null;
  category: string;
  family?: string;
  version?: string;
  status?: 'released' | 'beta' | 'preview' | 'announced' | 'discontinued';
  release_date?: string;
  website?: string;
  docs_url?: string;
  summary: string;
  description: string;
  pricing_model: 'one_time' | 'subscription' | 'free' | 'freemium' | 'usage_based' | 'mixed' | 'unknown';
  price_cents?: number | null;
  price_period?: 'month' | 'year' | 'one_time';
  price_kind?: 'msrp_launch' | 'list' | 'observed';
  price_note?: string;
  license?: string;
  platforms?: string[];
  system_requirements?: string;
  marketing_claims?: ClaimSeed[];
  limitations?: string[];
  known_issues?: string[];
  specs?: SpecSeed[];
  featured?: boolean;
}

const MSRP_NOTE = 'Launch MSRP as published by the maker. Not re-verified against current retail prices.';

const spec = (group: string, key: string, label: string, value: string, unit?: string): SpecSeed => ({
  group,
  key,
  label,
  value,
  ...(unit ? { unit } : {}),
});

export const PRODUCTS: ProductSeed[] = [
  // ------------------------------------------------------------------ AI coding agents
  {
    slug: 'claude-code',
    name: 'Claude Code',
    company: 'anthropic',
    category: 'ai-coding-agents',
    family: 'Claude',
    status: 'released',
    release_date: '2025-02-24',
    website: 'https://www.anthropic.com/claude-code',
    docs_url: 'https://docs.anthropic.com/en/docs/claude-code/overview',
    summary:
      'A terminal-based coding agent from Anthropic that reads a repository, proposes edits and runs commands. Access is sold through Claude subscription plans or metered API usage.',
    description:
      'Claude Code runs in the terminal and can also be used from supported IDEs. It plans multi-step changes, edits files and runs shell commands, asking for approval according to its permission settings. Because it operates on a real working copy, the practical risks are bad edits and unintended commands rather than wrong answers.',
    pricing_model: 'mixed',
    price_cents: null,
    price_note:
      'Included with paid Claude plans, or billed per token through the API. See the Claude Pro record for plan pricing.',
    license: 'Proprietary',
    platforms: ['macOS', 'Linux', 'Windows (via WSL)'],
    system_requirements: 'Node.js runtime, network access, and an Anthropic account or API key.',
    marketing_claims: [
      {
        claim: 'Works directly in your terminal, understands your codebase and makes edits for you.',
        source: 'https://docs.anthropic.com/en/docs/claude-code/overview',
        measurable: false,
      },
    ],
    limitations: [
      'Requires network access; it is not a local model.',
      'Usage is metered by plan or API budget, so long sessions can be costly.',
      'Edits need review; the tool can change files you did not intend to touch.',
    ],
    specs: [
      spec('Core', 'interface', 'Interface', 'Terminal CLI, with IDE integrations'),
      spec('Core', 'agent', 'Agent model', 'Model-driven plan, edit and run loop with approval prompts'),
      spec('Core', 'auth', 'Authentication', 'Anthropic account or API key'),
      spec('Software', 'platforms', 'Supported platforms', 'macOS, Linux, WSL on Windows'),
      spec('Pricing', 'billing', 'Billing', 'Claude plan inclusion or metered API usage'),
    ],
    featured: true,
  },
  {
    slug: 'github-copilot',
    name: 'GitHub Copilot',
    company: 'github',
    category: 'ai-coding-agents',
    family: 'Copilot',
    status: 'released',
    release_date: '2021-06-29',
    website: 'https://github.com/features/copilot',
    docs_url: 'https://docs.github.com/en/copilot',
    summary:
      'GitHub\'s AI coding assistant, available as IDE completions, a chat interface and an agent mode. Individual plans start at a monthly subscription price.',
    description:
      'GitHub Copilot provides inline code completion, chat and agent workflows inside supported editors and on github.com. It is the most widely deployed coding assistant, which makes its behaviour and data handling relevant to a very large number of developers. Organisation policies control whether suggestions can be used for training.',
    pricing_model: 'subscription',
    price_cents: 1000,
    price_period: 'month',
    price_kind: 'list',
    price_note: 'Individual Pro plan list price at the time of writing. Business and Enterprise plans are priced separately.',
    license: 'Proprietary',
    platforms: ['VS Code', 'Visual Studio', 'JetBrains IDEs', 'Neovim', 'GitHub.com', 'GitHub CLI'],
    system_requirements: 'A supported editor and a GitHub account with an active Copilot plan.',
    marketing_claims: [
      {
        claim: 'Developers completed a coding task 55% faster with GitHub Copilot in a controlled study.',
        source: 'https://github.blog/news-insights/research/research-quantifying-github-copilots-impact-on-developer-productivity-and-happiness/',
        measurable: true,
      },
    ],
    limitations: [
      'Suggestion quality depends on repository context and language.',
      'Generated code must be reviewed for correctness, security and licence compatibility.',
      'Training and retention behaviour depends on the plan and organisation settings.',
    ],
    specs: [
      spec('Core', 'surfaces', 'Surfaces', 'Editor completion, chat, agent mode, github.com'),
      spec('Core', 'languages', 'Language support', 'Broad, with best support for popular languages'),
      spec('Pricing', 'plan', 'Individual plan', '$10 per month (list price)'),
      spec('Software', 'policy', 'Policy control', 'Organisation-level controls for suggestions and training'),
    ],
  },
  {
    slug: 'cursor',
    name: 'Cursor',
    company: 'anysphere',
    category: 'ai-coding-agents',
    family: 'Cursor',
    status: 'released',
    website: 'https://cursor.com',
    docs_url: 'https://docs.cursor.com',
    summary:
      'An AI-first code editor built on a VS Code fork, with inline editing, a chat panel and an agent that works across the repository.',
    description:
      'Cursor bundles chat, multi-file editing and an agent mode into a desktop editor. Because it inherits the VS Code extension ecosystem, switching cost is low, but its value depends on the model access included in the plan and on how much code context leaves your machine.',
    pricing_model: 'subscription',
    price_cents: 2000,
    price_period: 'month',
    price_kind: 'list',
    price_note: 'Pro plan list price at the time of writing. A free tier exists with limits.',
    license: 'Proprietary',
    platforms: ['macOS', 'Windows', 'Linux'],
    system_requirements: 'Desktop operating system with a supported build; network access for hosted models.',
    limitations: [
      'Based on a VS Code fork, so extension behaviour can diverge from upstream.',
      'Included model usage is subject to plan limits.',
      'Repository context is sent to remote model providers.',
    ],
    specs: [
      spec('Core', 'editor', 'Editor base', 'VS Code fork'),
      spec('Core', 'agent', 'Agent scope', 'Repository-wide context with multi-file edits'),
      spec('Pricing', 'plan', 'Pro plan', '$20 per month (list price)'),
      spec('Software', 'platforms', 'Supported platforms', 'macOS, Windows, Linux'),
    ],
    featured: true,
  },
  {
    slug: 'aider',
    name: 'Aider',
    company: null,
    category: 'ai-coding-agents',
    family: 'Aider',
    status: 'released',
    website: 'https://aider.chat',
    docs_url: 'https://aider.chat/docs/',
    summary:
      'An open-source command-line pair programming tool that edits files in a local Git repository and commits each change.',
    description:
      'Aider works with a local Git repository and applies model-produced edits as commits, which makes changes reviewable. It supports many hosted and local models, so cost and privacy depend entirely on the model you point it at.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'The tool is free and open source. You pay the model provider, or nothing if you run a local model.',
    license: 'Apache-2.0',
    platforms: ['macOS', 'Linux', 'Windows'],
    system_requirements: 'Python environment, a Git repository and model access.',
    limitations: [
      'No graphical interface; it is a terminal tool.',
      'Quality is bounded by the model you connect.',
      'Automatic commits need review before pushing.',
    ],
    specs: [
      spec('Core', 'interface', 'Interface', 'Terminal'),
      spec('Core', 'vcs', 'Version control', 'Git, one commit per change set'),
      spec('Core', 'models', 'Model support', 'Hosted and local models through configured providers'),
      spec('Software', 'license', 'Licence', 'Apache-2.0'),
    ],
  },
  {
    slug: 'openai-codex-cli',
    name: 'OpenAI Codex CLI',
    company: 'openai',
    category: 'ai-coding-agents',
    family: 'Codex',
    status: 'released',
    release_date: '2025-04-16',
    website: 'https://github.com/openai/codex',
    docs_url: 'https://github.com/openai/codex/blob/main/docs/getting-started.md',
    summary:
      'OpenAI\'s open-source coding agent for the terminal, run against a local repository with approval modes for commands and edits.',
    description:
      'Codex CLI runs locally and sends model requests to OpenAI. It supports sandboxed execution and approval modes, and can be used with a ChatGPT plan or an API key. The repository and its licence are public, so the client behaviour can be inspected.',
    pricing_model: 'mixed',
    price_cents: null,
    price_note: 'Included with eligible ChatGPT plans, or billed per token with an API key.',
    license: 'Apache-2.0',
    platforms: ['macOS', 'Linux', 'Windows'],
    system_requirements: 'Supported runtime for the CLI and an OpenAI account or API key.',
    limitations: [
      'Requires OpenAI model access; it is not a local model.',
      'Approval and sandbox behaviour differs between operating systems.',
    ],
    specs: [
      spec('Core', 'interface', 'Interface', 'Terminal CLI'),
      spec('Core', 'sandbox', 'Execution', 'Sandboxed command execution with approval modes'),
      spec('Software', 'license', 'Licence', 'Apache-2.0'),
    ],
  },
  {
    slug: 'gemini-cli',
    name: 'Gemini CLI',
    company: 'google',
    category: 'ai-coding-agents',
    family: 'Gemini',
    status: 'released',
    release_date: '2025-06-25',
    website: 'https://github.com/google-gemini/gemini-cli',
    docs_url: 'https://github.com/google-gemini/gemini-cli/blob/main/docs/index.md',
    summary:
      'An open-source terminal agent from Google with a free tier for personal Google accounts and access to Gemini models.',
    description:
      'Gemini CLI brings Gemini models to the terminal, with file tools, shell access and MCP support. Google offers a free usage tier with quota limits for personal accounts, which makes it the cheapest way to try an agentic coding tool from a major vendor.',
    pricing_model: 'freemium',
    price_cents: null,
    price_note: 'Free tier with quota limits for personal Google accounts; higher limits through paid plans or API billing.',
    license: 'Apache-2.0',
    platforms: ['macOS', 'Linux', 'Windows'],
    system_requirements: 'Node.js runtime and a Google account or Gemini API key.',
    limitations: [
      'Free-tier quotas are time-limited and can change.',
      'Model availability depends on region and account type.',
    ],
    specs: [
      spec('Core', 'interface', 'Interface', 'Terminal CLI'),
      spec('Core', 'context', 'Context window', 'Up to 1M tokens with Gemini 2.5 Pro, plan dependent'),
      spec('Software', 'license', 'Licence', 'Apache-2.0'),
      spec('Pricing', 'free_tier', 'Free tier', 'Available for personal Google accounts with quota limits'),
    ],
    marketing_claims: [
      {
        claim: 'A 1 million token context window for Gemini 2.5 Pro.',
        source: 'https://ai.google.dev/gemini-api/docs/models',
        measurable: true,
      },
    ],
  },
  {
    slug: 'cline',
    name: 'Cline',
    company: null,
    category: 'ai-coding-agents',
    family: 'Cline',
    status: 'released',
    website: 'https://cline.bot',
    docs_url: 'https://docs.cline.bot',
    summary:
      'An open-source coding agent that runs as a VS Code extension and uses your own model provider and API key.',
    description:
      'Cline adds an autonomous agent to VS Code: it reads files, proposes diffs, runs commands and can use a browser. It ships without bundled model credits, so cost and privacy are set by the provider you choose.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Extension is free and open source; you pay your chosen model provider.',
    license: 'Apache-2.0',
    platforms: ['VS Code'],
    system_requirements: 'VS Code and an API key for a supported model provider.',
    limitations: [
      'Requires configuring a model provider yourself.',
      'Token consumption can rise quickly on large repositories.',
      'Extension-only: no standalone editor.',
    ],
    specs: [
      spec('Core', 'interface', 'Interface', 'VS Code extension'),
      spec('Core', 'providers', 'Model providers', 'Multiple hosted and local providers'),
      spec('Software', 'license', 'Licence', 'Apache-2.0'),
    ],
  },
  {
    slug: 'continue',
    name: 'Continue',
    company: null,
    category: 'ai-coding-agents',
    family: 'Continue',
    status: 'released',
    website: 'https://www.continue.dev',
    docs_url: 'https://docs.continue.dev',
    summary:
      'An open-source AI assistant extension for VS Code and JetBrains IDEs with configurable models, context providers and custom rules.',
    description:
      'Continue provides chat, edit and autocomplete features across two major editor ecosystems and lets you route requests to hosted or local models. Its configuration is file-based, which suits teams that need to record exactly which model and context sources are used.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Extension is free and open source; model usage is billed by your provider.',
    license: 'Apache-2.0',
    platforms: ['VS Code', 'JetBrains IDEs'],
    system_requirements: 'Supported IDE and model access.',
    limitations: [
      'Configuration is aimed at technically comfortable users.',
      'Feature quality varies between editor integrations.',
    ],
    specs: [
      spec('Core', 'interface', 'Interface', 'VS Code and JetBrains extensions'),
      spec('Core', 'config', 'Configuration', 'File-based model and context configuration'),
      spec('Software', 'license', 'Licence', 'Apache-2.0'),
    ],
  },

  // ------------------------------------------------------------------ AI subscriptions
  {
    slug: 'chatgpt-plus',
    name: 'ChatGPT Plus',
    company: 'openai',
    category: 'ai-subscriptions',
    family: 'ChatGPT',
    status: 'released',
    release_date: '2023-02-01',
    website: 'https://chatgpt.com',
    docs_url: 'https://help.openai.com',
    summary:
      'OpenAI\'s consumer subscription for ChatGPT, with higher usage limits and access to newer models and features than the free tier.',
    description:
      'ChatGPT Plus is the paid consumer tier of OpenAI\'s assistant. Its value depends on how often you hit free-tier limits and whether you need the newest models, file handling and tool features. Usage limits and model access change frequently, so we record what the plan is, not a promise about capacity.',
    pricing_model: 'subscription',
    price_cents: 2000,
    price_period: 'month',
    price_kind: 'list',
    price_note: 'List price at the time of writing. Regional pricing and taxes vary.',
    license: 'Proprietary',
    platforms: ['Web', 'iOS', 'Android', 'macOS', 'Windows'],
    system_requirements: 'A browser or supported app and an internet connection.',
    limitations: [
      'Usage limits apply and are not published as a fixed quota.',
      'Model and feature access changes over time.',
      'Conversation data handling depends on settings and plan terms.',
    ],
    specs: [
      spec('Pricing', 'plan', 'Consumer plan', '$20 per month (list price)'),
      spec('Core', 'models', 'Model access', 'Current OpenAI consumer models, subject to plan limits'),
      spec('Core', 'surfaces', 'Surfaces', 'Web, desktop and mobile apps'),
      spec('Software', 'data', 'Data controls', 'Settings for history and model improvement, subject to terms'),
    ],
  },
  {
    slug: 'claude-pro',
    name: 'Claude Pro',
    company: 'anthropic',
    category: 'ai-subscriptions',
    family: 'Claude',
    status: 'released',
    release_date: '2023-09-07',
    website: 'https://claude.ai',
    docs_url: 'https://support.anthropic.com',
    summary:
      'Anthropic\'s consumer subscription for Claude, with higher usage limits than the free tier and access to Claude Code on supported plans.',
    description:
      'Claude Pro raises the free tier\'s limits and adds features such as projects and file handling. Anthropic also sells higher-tier Max plans for heavier use, and Claude Code access is tied to plan type, which matters if you intend to use the terminal agent.',
    pricing_model: 'subscription',
    price_cents: 2000,
    price_period: 'month',
    price_kind: 'list',
    price_note: 'Monthly list price at the time of writing; annual billing is discounted.',
    license: 'Proprietary',
    platforms: ['Web', 'iOS', 'Android', 'macOS', 'Windows'],
    system_requirements: 'A browser or supported app and an internet connection.',
    limitations: [
      'Usage limits are based on capacity and can vary with demand.',
      'Higher-tier plans are required for the heaviest use of coding tools.',
    ],
    specs: [
      spec('Pricing', 'plan', 'Pro plan', '$20 per month (list price)'),
      spec('Core', 'surfaces', 'Surfaces', 'Web, desktop and mobile apps'),
      spec('Core', 'features', 'Included features', 'Projects, file handling, higher usage limits'),
      spec('Software', 'data', 'Data controls', 'Conversation retention and training settings, subject to terms'),
    ],
  },
  {
    slug: 'google-ai-pro',
    name: 'Google AI Pro (formerly Gemini Advanced)',
    company: 'google',
    category: 'ai-subscriptions',
    family: 'Gemini',
    status: 'released',
    release_date: '2024-02-08',
    website: 'https://one.google.com/about/ai-premium/',
    docs_url: 'https://support.google.com/googleone',
    summary:
      'Google\'s consumer AI subscription, bundling higher Gemini limits, newer models and extra storage with Google One benefits.',
    description:
      'Google AI Pro is the paid consumer tier that includes Gemini\'s more capable models, higher limits and storage. The bundle matters: part of the price is storage and other Google One features rather than AI alone, so it is only good value if you use those too.',
    pricing_model: 'subscription',
    price_cents: 1999,
    price_period: 'month',
    price_kind: 'list',
    price_note: 'Monthly list price at the time of writing. The plan was renamed from Google One AI Premium / Gemini Advanced.',
    license: 'Proprietary',
    platforms: ['Web', 'Android', 'iOS'],
    system_requirements: 'A Google account and an internet connection.',
    limitations: [
      'Partly a storage bundle rather than a pure AI subscription.',
      'Feature availability varies by country.',
      'Terms and data handling are governed by Google\'s consumer terms.',
    ],
    specs: [
      spec('Pricing', 'plan', 'Consumer plan', '$19.99 per month (list price)'),
      spec('Core', 'models', 'Model access', 'Current Gemini Pro models, subject to plan limits'),
      spec('Core', 'bundle', 'Bundle', 'Includes Google One storage benefits'),
      spec('Software', 'data', 'Data controls', 'Activity controls apply, subject to Google terms'),
    ],
  },
  {
    slug: 'perplexity-pro',
    name: 'Perplexity Pro',
    company: 'perplexity',
    category: 'ai-subscriptions',
    family: 'Perplexity',
    status: 'released',
    website: 'https://www.perplexity.ai',
    docs_url: 'https://www.perplexity.ai/hub',
    summary:
      'A paid tier of the Perplexity answer engine, with more searches, selectable models and file analysis.',
    description:
      'Perplexity answers questions with cited web sources. The Pro tier raises limits and adds access to more models and file analysis. Its usefulness depends on whether the cited sources actually support the answer, which is exactly what our claim checks examine.',
    pricing_model: 'subscription',
    price_cents: 2000,
    price_period: 'month',
    price_kind: 'list',
    price_note: 'Monthly list price at the time of writing; regional pricing applies.',
    license: 'Proprietary',
    platforms: ['Web', 'iOS', 'Android'],
    system_requirements: 'A browser or supported app and an internet connection.',
    limitations: [
      'Answers are only as good as the sources it retrieves.',
      'Cited pages can be misread; check the source before relying on a claim.',
    ],
    specs: [
      spec('Pricing', 'plan', 'Pro plan', '$20 per month (list price)'),
      spec('Core', 'search', 'Search limits', 'Higher than the free tier; published limits can change'),
      spec('Core', 'models', 'Model choice', 'Multiple selectable models, plan dependent'),
    ],
  },

  // ------------------------------------------------------------------ AI assistants / local runtimes
  {
    slug: 'ollama',
    name: 'Ollama',
    company: 'ollama',
    category: 'ai-assistants',
    family: 'Ollama',
    status: 'released',
    website: 'https://ollama.com',
    docs_url: 'https://github.com/ollama/ollama/tree/main/docs',
    summary:
      'A local runtime that downloads and serves open-weight language models through a simple command line and HTTP API.',
    description:
      'Ollama packages model weights, a runtime and a local API. It makes local inference approachable on a laptop or a small server, and its model library covers most popular open-weight families. Performance depends on GPU memory and quantisation, not on the runtime alone.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Free and open source. You pay for your own hardware and electricity.',
    license: 'MIT',
    platforms: ['macOS', 'Windows', 'Linux'],
    system_requirements: 'Modern 64-bit system; GPU memory or unified memory scales with model size.',
    limitations: [
      'Model quality is bounded by the model you run locally.',
      'Large models need far more memory than typical laptops have.',
      'It is a runtime, not a hosted assistant with web access.',
    ],
    specs: [
      spec('Core', 'interface', 'Interfaces', 'CLI and local HTTP API'),
      spec('Core', 'formats', 'Model formats', 'GGUF-based model library'),
      spec('Core', 'hardware', 'Acceleration', 'NVIDIA, AMD and Apple GPU acceleration where supported'),
      spec('Software', 'license', 'Licence', 'MIT'),
    ],
  },
  {
    slug: 'lm-studio',
    name: 'LM Studio',
    company: 'element-labs',
    category: 'ai-assistants',
    family: 'LM Studio',
    status: 'released',
    website: 'https://lmstudio.ai',
    docs_url: 'https://lmstudio.ai/docs',
    summary:
      'A desktop application for downloading and chatting with local language models, with a local server that mimics an OpenAI-style API.',
    description:
      'LM Studio gives local models a graphical interface: browse models, load them, chat and expose a local API. It is a practical way to test whether a model fits your hardware before wiring it into other software.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Free to download. You pay for your own hardware.',
    license: 'Proprietary (free to use)',
    platforms: ['macOS', 'Windows', 'Linux'],
    system_requirements: 'Modern 64-bit desktop with enough memory for the models you load.',
    limitations: [
      'Desktop-only; it does not run as a headless server.',
      'Memory requirements grow quickly with model size and context.',
    ],
    specs: [
      spec('Core', 'interface', 'Interface', 'Desktop GUI with local server'),
      spec('Core', 'api', 'Local API', 'OpenAI-compatible local endpoints'),
      spec('Core', 'hardware', 'Acceleration', 'GPU acceleration where supported'),
    ],
  },

  // ------------------------------------------------------------------ Local AI models
  {
    slug: 'llama-3-3-70b',
    name: 'Llama 3.3 70B',
    company: 'meta',
    category: 'local-ai-models',
    family: 'Llama 3',
    version: '3.3',
    status: 'released',
    release_date: '2024-12-06',
    website: 'https://www.llama.com',
    docs_url: 'https://www.llama.com/docs/model-cards-and-prompt-formats/',
    summary:
      'A 70-billion-parameter open-weight language model from Meta, released as a smaller alternative to the 405B model with a 128K context window.',
    description:
      'Llama 3.3 70B targets the quality of the much larger Llama 3.1 405B at a size that fits on high-memory workstations. It is a general-purpose model, released under a community licence that carries acceptable-use terms rather than being fully open.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Weights are free to download under the Llama 3.3 Community Licence. Compute is yours.',
    license: 'Llama 3.3 Community Licence',
    platforms: ['Self-hosted', 'llama.cpp', 'Ollama', 'vLLM'],
    system_requirements: 'Roughly 40GB+ of memory at 4-bit quantisation; more for higher precision or long context.',
    marketing_claims: [
      {
        claim: 'Llama 3.3 70B delivers performance comparable to Llama 3.1 405B.',
        source: 'https://ai.meta.com/blog/',
        measurable: true,
      },
    ],
    limitations: [
      'Not fully open: the community licence includes acceptable-use restrictions.',
      'Substantial memory required for local use.',
      'Knowledge cut-off applies; it is not a live source.',
    ],
    specs: [
      spec('Model', 'params', 'Parameters', '70 billion'),
      spec('Model', 'context', 'Context window', '128,000', 'tokens'),
      spec('Model', 'architecture', 'Architecture', 'Dense decoder-only transformer'),
      spec('Software', 'license', 'Licence', 'Llama 3.3 Community Licence'),
    ],
  },
  {
    slug: 'qwen2-5-coder-32b',
    name: 'Qwen2.5-Coder 32B',
    company: 'alibaba',
    category: 'local-ai-models',
    family: 'Qwen',
    version: '2.5 Coder',
    status: 'released',
    release_date: '2024-11-12',
    website: 'https://qwenlm.github.io',
    docs_url: 'https://huggingface.co/Qwen/Qwen2.5-Coder-32B-Instruct',
    summary:
      'A 32-billion-parameter open-weight coding model from Alibaba, released under Apache-2.0 and usable on a single high-memory GPU.',
    description:
      'Qwen2.5-Coder 32B is a code-focused model that runs comfortably at 4-bit on a 24GB GPU. Its Apache-2.0 licence removes most commercial-use friction, which makes it a common default for self-hosted coding assistants.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Weights are free under Apache-2.0. Compute is yours.',
    license: 'Apache-2.0',
    platforms: ['Self-hosted', 'llama.cpp', 'Ollama', 'vLLM'],
    system_requirements: 'Roughly 20GB of memory at 4-bit quantisation; more for long context.',
    limitations: [
      'Code-focused: weaker than general models at non-coding reasoning.',
      'Context and instruction quality degrade beyond the trained window.',
    ],
    specs: [
      spec('Model', 'params', 'Parameters', '32.5 billion'),
      spec('Model', 'context', 'Context window', '32,768', 'tokens'),
      spec('Model', 'focus', 'Specialisation', 'Code generation and editing'),
      spec('Software', 'license', 'Licence', 'Apache-2.0'),
    ],
  },
  {
    slug: 'deepseek-r1',
    name: 'DeepSeek-R1',
    company: 'deepseek',
    category: 'local-ai-models',
    family: 'DeepSeek',
    version: 'R1',
    status: 'released',
    release_date: '2025-01-20',
    website: 'https://www.deepseek.com',
    docs_url: 'https://huggingface.co/deepseek-ai/DeepSeek-R1',
    summary:
      'An open-weight reasoning model from DeepSeek released under the MIT licence, with a 671B-parameter mixture-of-experts architecture.',
    description:
      'DeepSeek-R1 produces long reasoning traces before answering. The full model uses a mixture-of-experts design with 37B active parameters, so serving it needs substantial hardware, while distilled variants run on much smaller machines.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Weights are free under MIT. Compute is yours.',
    license: 'MIT',
    platforms: ['Self-hosted', 'vLLM', 'SGLang'],
    system_requirements: 'Very large memory for the full model; distilled variants run on consumer hardware.',
    limitations: [
      'Full model is impractical on consumer hardware.',
      'Reasoning traces add latency and token cost.',
      'Reasoning output can be confidently wrong; verify results.',
    ],
    specs: [
      spec('Model', 'params', 'Total parameters', '671 billion'),
      spec('Model', 'active', 'Active parameters', '37 billion'),
      spec('Model', 'architecture', 'Architecture', 'Mixture of experts'),
      spec('Model', 'context', 'Context window', '128,000', 'tokens'),
      spec('Software', 'license', 'Licence', 'MIT'),
    ],
  },
  {
    slug: 'gemma-3',
    name: 'Gemma 3',
    company: 'google',
    category: 'local-ai-models',
    family: 'Gemma',
    version: '3',
    status: 'released',
    release_date: '2025-03-12',
    website: 'https://ai.google.dev/gemma',
    docs_url: 'https://ai.google.dev/gemma/docs',
    summary:
      'Google\'s open-weight model family in 1B, 4B, 12B and 27B sizes, with multimodal input on the larger variants.',
    description:
      'Gemma 3 spans sizes that fit small devices up to a 27B model that runs on a single GPU. The larger variants accept images as well as text. The licence is open-weight but governed by Google\'s Gemma terms rather than a standard open-source licence.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Weights are free to download under the Gemma terms of use.',
    license: 'Gemma Terms of Use',
    platforms: ['Self-hosted', 'Ollama', 'llama.cpp', 'vLLM'],
    system_requirements: 'From a few GB of memory for 1B up to roughly 16GB+ at 4-bit for 27B.',
    limitations: [
      'Licence is not OSI-approved open source.',
      'Multimodal support is limited to the larger variants.',
      'Small variants trade quality for portability.',
    ],
    specs: [
      spec('Model', 'sizes', 'Sizes', '1B, 4B, 12B, 27B parameters'),
      spec('Model', 'context', 'Context window', 'Up to 128,000 tokens on larger variants'),
      spec('Model', 'modality', 'Input', 'Text; image input on larger variants'),
      spec('Software', 'license', 'Licence', 'Gemma Terms of Use'),
    ],
  },
  {
    slug: 'mistral-small-3',
    name: 'Mistral Small 3',
    company: 'mistral-ai',
    category: 'local-ai-models',
    family: 'Mistral',
    version: '3',
    status: 'released',
    release_date: '2025-01-30',
    website: 'https://mistral.ai',
    docs_url: 'https://huggingface.co/mistralai/Mistral-Small-24B-Instruct-2501',
    summary:
      'A 24-billion-parameter open-weight model from Mistral AI released under Apache-2.0, aimed at single-GPU deployment.',
    description:
      'Mistral Small 3 is a compact instruction model with a permissive licence. It is designed for latency-sensitive local use, and at 24B parameters it fits on a 24GB GPU at reduced precision.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Weights are free under Apache-2.0. Compute is yours.',
    license: 'Apache-2.0',
    platforms: ['Self-hosted', 'llama.cpp', 'Ollama', 'vLLM'],
    system_requirements: 'Roughly 14-16GB of memory at 4-bit quantisation.',
    limitations: [
      'Smaller model, so weaker on complex multi-step reasoning.',
      'No built-in tools or retrieval; you supply them.',
    ],
    specs: [
      spec('Model', 'params', 'Parameters', '24 billion'),
      spec('Model', 'context', 'Context window', '32,000', 'tokens'),
      spec('Model', 'target', 'Deployment target', 'Single GPU'),
      spec('Software', 'license', 'Licence', 'Apache-2.0'),
    ],
  },

  // ------------------------------------------------------------------ GPUs
  {
    slug: 'nvidia-geforce-rtx-4090',
    name: 'NVIDIA GeForce RTX 4090',
    company: 'nvidia',
    category: 'gpus',
    family: 'GeForce RTX 40',
    version: '4090',
    status: 'released',
    release_date: '2022-10-12',
    website: 'https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4090/',
    docs_url: 'https://www.nvidia.com/en-us/geforce/guides/',
    summary:
      'NVIDIA\'s flagship consumer GPU of the RTX 40 generation, with 24GB of GDDR6X and a 450W board power target.',
    description:
      'The RTX 4090 pairs a large die with 24GB of memory, which makes it as interesting for local AI inference as for gaming. Its size and power draw mean it needs a large case and a strong power supply, and its launch price put it outside most budgets.',
    pricing_model: 'one_time',
    price_cents: 159900,
    price_period: 'one_time',
    price_kind: 'msrp_launch',
    price_note: MSRP_NOTE,
    license: 'Proprietary hardware',
    platforms: ['Windows', 'Linux'],
    system_requirements: 'PCIe x16 slot, 850W or higher power supply recommended by NVIDIA, three 8-pin or 12VHPWR power.',
    marketing_claims: [
      {
        claim: 'Up to 4x faster than the RTX 3090 Ti in Cyberpunk 2077 with DLSS 3.',
        source: 'https://www.nvidia.com/en-us/geforce/news/rtx-40-series-graphics-cards-announcements/',
        measurable: true,
      },
    ],
    limitations: [
      'Large triple-slot card that does not fit many cases.',
      'High power draw and heat output.',
      'Price to performance is poor at launch MSRP for gaming alone.',
    ],
    known_issues: [
      'Reports of 12VHPWR connector overheating were widely documented after launch; NVIDIA revised the connector on later cards.',
    ],
    specs: [
      spec('Memory', 'vram', 'Memory', '24', 'GB GDDR6X'),
      spec('Memory', 'bus', 'Memory bus', '384-bit'),
      spec('Core', 'cuda', 'CUDA cores', '16,384'),
      spec('Power', 'tbp', 'Board power', '450', 'W'),
      spec('Connectivity', 'bus', 'Interface', 'PCIe 4.0 x16'),
      spec('Connectivity', 'outputs', 'Display outputs', '3x DisplayPort 1.4a, 1x HDMI 2.1'),
    ],
    featured: true,
  },
  {
    slug: 'nvidia-geforce-rtx-5070',
    name: 'NVIDIA GeForce RTX 5070',
    company: 'nvidia',
    category: 'gpus',
    family: 'GeForce RTX 50',
    version: '5070',
    status: 'released',
    release_date: '2025-03-05',
    website: 'https://www.nvidia.com/en-us/geforce/graphics-cards/50-series/rtx-5070/',
    summary:
      'A mid-range RTX 50 series card with 12GB of GDDR7 memory and a 250W board power target.',
    description:
      'The RTX 5070 sits in the upper mid-range of NVIDIA\'s RTX 50 generation. It brings newer memory and upscaling features, but 12GB of memory limits its headroom for large local models and high-resolution textures.',
    pricing_model: 'one_time',
    price_cents: 54900,
    price_period: 'one_time',
    price_kind: 'msrp_launch',
    price_note: MSRP_NOTE,
    license: 'Proprietary hardware',
    platforms: ['Windows', 'Linux'],
    system_requirements: 'PCIe x16 slot and a power supply sized for a 250W card.',
    limitations: [
      '12GB of video memory is tight for large local models.',
      'Real retail prices have often exceeded launch MSRP.',
    ],
    specs: [
      spec('Memory', 'vram', 'Memory', '12', 'GB GDDR7'),
      spec('Memory', 'bus', 'Memory bus', '192-bit'),
      spec('Core', 'cuda', 'CUDA cores', '6,144'),
      spec('Power', 'tbp', 'Board power', '250', 'W'),
      spec('Connectivity', 'bus', 'Interface', 'PCIe 5.0 x16'),
    ],
  },
  {
    slug: 'nvidia-geforce-rtx-4070-super',
    name: 'NVIDIA GeForce RTX 4070 Super',
    company: 'nvidia',
    category: 'gpus',
    family: 'GeForce RTX 40',
    version: '4070 Super',
    status: 'released',
    release_date: '2024-01-17',
    website: 'https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4070-family/',
    summary:
      'A refreshed RTX 4070 with more cores, 12GB of GDDR6X and a 220W board power target.',
    description:
      'The RTX 4070 Super improved on the original 4070 without changing its memory capacity or bus width. It is a reasonable 1440p card and a modest local-inference card, where 12GB is the limiting factor.',
    pricing_model: 'one_time',
    price_cents: 59900,
    price_period: 'one_time',
    price_kind: 'msrp_launch',
    price_note: MSRP_NOTE,
    license: 'Proprietary hardware',
    platforms: ['Windows', 'Linux'],
    system_requirements: 'PCIe x16 slot and a power supply sized for a 220W card.',
    limitations: [
      '12GB of video memory limits large model inference.',
      'Only a modest step up from the original RTX 4070.',
    ],
    specs: [
      spec('Memory', 'vram', 'Memory', '12', 'GB GDDR6X'),
      spec('Memory', 'bus', 'Memory bus', '192-bit'),
      spec('Core', 'cuda', 'CUDA cores', '7,168'),
      spec('Power', 'tbp', 'Board power', '220', 'W'),
      spec('Connectivity', 'bus', 'Interface', 'PCIe 4.0 x16'),
    ],
  },
  {
    slug: 'nvidia-geforce-rtx-4060',
    name: 'NVIDIA GeForce RTX 4060',
    company: 'nvidia',
    category: 'gpus',
    family: 'GeForce RTX 40',
    version: '4060',
    status: 'released',
    release_date: '2023-06-29',
    website: 'https://www.nvidia.com/en-us/geforce/graphics-cards/40-series/rtx-4060-4060ti/',
    summary:
      'An entry-level RTX 40 series card with 8GB of GDDR6 and a 115W board power target.',
    description:
      'The RTX 4060 targets 1080p gaming in small, low-power systems. Its 128-bit memory bus and 8GB capacity are the main constraints, and they matter as much for local AI work as for texture-heavy games.',
    pricing_model: 'one_time',
    price_cents: 29900,
    price_period: 'one_time',
    price_kind: 'msrp_launch',
    price_note: MSRP_NOTE,
    license: 'Proprietary hardware',
    platforms: ['Windows', 'Linux'],
    system_requirements: 'PCIe x16 slot and a power supply with a single 8-pin connector.',
    limitations: [
      '8GB of video memory is restrictive for modern games at high settings.',
      '128-bit memory bus limits bandwidth-heavy workloads.',
    ],
    specs: [
      spec('Memory', 'vram', 'Memory', '8', 'GB GDDR6'),
      spec('Memory', 'bus', 'Memory bus', '128-bit'),
      spec('Core', 'cuda', 'CUDA cores', '3,072'),
      spec('Power', 'tbp', 'Board power', '115', 'W'),
      spec('Connectivity', 'bus', 'Interface', 'PCIe 4.0 x8'),
    ],
  },
  {
    slug: 'amd-radeon-rx-7900-xtx',
    name: 'AMD Radeon RX 7900 XTX',
    company: 'amd',
    category: 'gpus',
    family: 'Radeon RX 7000',
    version: '7900 XTX',
    status: 'released',
    release_date: '2022-12-13',
    website: 'https://www.amd.com/en/products/graphics/desktops/radeon.html',
    summary:
      'AMD\'s flagship Radeon card of the RX 7000 generation, with 24GB of GDDR6 and a 355W board power target.',
    description:
      'The RX 7900 XTX matches its NVIDIA rival on memory capacity but not on ray tracing or efficiency. For local AI work it offers 24GB at a lower price than the RTX 4090, while the software ecosystem on Linux and Windows is less mature.',
    pricing_model: 'one_time',
    price_cents: 99900,
    price_period: 'one_time',
    price_kind: 'msrp_launch',
    price_note: MSRP_NOTE,
    license: 'Proprietary hardware',
    platforms: ['Windows', 'Linux'],
    system_requirements: 'PCIe x16 slot and a power supply with two 8-pin connectors.',
    limitations: [
      'Weaker ray tracing than comparable NVIDIA cards.',
      'Higher power draw for the performance delivered.',
      'Some AI tooling assumes CUDA first; ROCm support varies by application and operating system.',
    ],
    specs: [
      spec('Memory', 'vram', 'Memory', '24', 'GB GDDR6'),
      spec('Memory', 'bus', 'Memory bus', '384-bit'),
      spec('Core', 'sp', 'Stream processors', '6,144'),
      spec('Power', 'tbp', 'Board power', '355', 'W'),
      spec('Connectivity', 'bus', 'Interface', 'PCIe 4.0 x16'),
    ],
  },
  {
    slug: 'amd-radeon-rx-7600',
    name: 'AMD Radeon RX 7600',
    company: 'amd',
    category: 'gpus',
    family: 'Radeon RX 7000',
    version: '7600',
    status: 'released',
    release_date: '2023-05-25',
    website: 'https://www.amd.com/en/products/graphics/desktops/radeon.html',
    summary:
      'A 1080p-focused Radeon card with 8GB of GDDR6 and a 165W board power target.',
    description:
      'The RX 7600 targets budget 1080p gaming. Its 8GB of memory and 128-bit bus are the practical limits, and its position only makes sense at or below its launch price.',
    pricing_model: 'one_time',
    price_cents: 26900,
    price_period: 'one_time',
    price_kind: 'msrp_launch',
    price_note: MSRP_NOTE,
    license: 'Proprietary hardware',
    platforms: ['Windows', 'Linux'],
    system_requirements: 'PCIe x16 slot and a single 8-pin power connector.',
    limitations: ['8GB of memory limits texture-heavy games.', 'Not a strong upgrade from the previous generation.'],
    specs: [
      spec('Memory', 'vram', 'Memory', '8', 'GB GDDR6'),
      spec('Memory', 'bus', 'Memory bus', '128-bit'),
      spec('Core', 'sp', 'Stream processors', '2,048'),
      spec('Power', 'tbp', 'Board power', '165', 'W'),
    ],
  },
  {
    slug: 'intel-arc-b580',
    name: 'Intel Arc B580',
    company: 'intel',
    category: 'gpus',
    family: 'Arc B-series',
    version: 'B580',
    status: 'released',
    release_date: '2024-12-12',
    website: 'https://www.intel.com/content/www/us/en/products/docs/discrete-gpus/arc/desktop/b-series/overview.html',
    summary:
      'Intel\'s second-generation Arc desktop GPU, with 12GB of GDDR6 and a 190W board power target at a $249 launch price.',
    description:
      'The Arc B580 offers 12GB of memory at a price where competitors offered 8GB. Driver maturity and app-specific performance remain its main risks, and its value depends heavily on the software you actually run.',
    pricing_model: 'one_time',
    price_cents: 24900,
    price_period: 'one_time',
    price_kind: 'msrp_launch',
    price_note: MSRP_NOTE,
    license: 'Proprietary hardware',
    platforms: ['Windows', 'Linux'],
    system_requirements: 'PCIe slot and a power supply with an 8-pin connector.',
    marketing_claims: [
      {
        claim: '12GB of video memory at $249, positioned for 1440p gaming.',
        source: 'https://www.intel.com/content/www/us/en/products/docs/discrete-gpus/arc/desktop/b-series/overview.html',
        measurable: true,
      },
    ],
    limitations: [
      'Driver maturity still lags competitors in some titles.',
      'Resizable BAR is effectively required for best performance.',
    ],
    specs: [
      spec('Memory', 'vram', 'Memory', '12', 'GB GDDR6'),
      spec('Memory', 'bus', 'Memory bus', '192-bit'),
      spec('Power', 'tbp', 'Board power', '190', 'W'),
      spec('Connectivity', 'bus', 'Interface', 'PCIe 4.0 x8'),
    ],
  },

  // ------------------------------------------------------------------ Mini PCs
  {
    slug: 'beelink-ser8',
    name: 'Beelink SER8',
    company: 'beelink',
    category: 'mini-pcs',
    family: 'SER',
    version: 'SER8',
    status: 'released',
    website: 'https://www.bee-link.com',
    summary:
      'A mini PC with an AMD Ryzen 7 8845HS processor, Radeon 780M graphics and dual M.2 storage bays.',
    description:
      'The SER8 is a compact desktop built around a 45W-class AMD mobile processor. It has enough CPU power for a home server or a small development machine, and the Radeon 780M can run modest local models.',
    pricing_model: 'one_time',
    price_cents: null,
    price_note: 'Retail price varies by memory and storage configuration and by region; we have not verified a current price.',
    license: 'Proprietary hardware',
    platforms: ['Windows', 'Linux'],
    system_requirements: 'Mains power, monitor and peripherals; memory and storage depend on configuration.',
    limitations: [
      'Shared system memory limits GPU-heavy work.',
      'Small chassis fans can become audible under sustained load.',
    ],
    specs: [
      spec('Core', 'cpu', 'Processor', 'AMD Ryzen 7 8845HS, 8 cores / 16 threads'),
      spec('Core', 'igpu', 'Graphics', 'AMD Radeon 780M integrated'),
      spec('Memory', 'ram', 'Memory', 'DDR5 SO-DIMM, dual slots'),
      spec('Storage', 'm2', 'Storage', 'Dual M.2 2280 slots'),
      spec('Connectivity', 'lan', 'Ethernet', '2.5 Gigabit'),
      spec('Connectivity', 'usb4', 'USB4', 'Supported'),
    ],
  },
  {
    slug: 'minisforum-um790-pro',
    name: 'MINISFORUM UM790 Pro',
    company: 'minisforum',
    category: 'mini-pcs',
    family: 'UM series',
    version: 'UM790 Pro',
    status: 'released',
    website: 'https://minisforum.com',
    summary:
      'A mini PC with an AMD Ryzen 9 7940HS, Radeon 780M graphics, dual M.2 slots and dual 2.5GbE networking.',
    description:
      'The UM790 Pro packs a 7940HS into a small chassis with two NVMe slots and two Ethernet ports, which makes it a plausible low-power homelab node. Its integrated GPU shares system memory, so large model work is limited.',
    pricing_model: 'one_time',
    price_cents: null,
    price_note: 'Retail price varies by configuration and region; not verified.',
    license: 'Proprietary hardware',
    platforms: ['Windows', 'Linux'],
    system_requirements: 'Mains power and peripherals; configuration dependent.',
    limitations: [
      'Integrated graphics share memory with the CPU.',
      'Sustained load raises fan noise.',
    ],
    specs: [
      spec('Core', 'cpu', 'Processor', 'AMD Ryzen 9 7940HS, 8 cores / 16 threads'),
      spec('Core', 'igpu', 'Graphics', 'AMD Radeon 780M integrated'),
      spec('Memory', 'ram', 'Memory', 'DDR5 SO-DIMM, dual slots'),
      spec('Storage', 'm2', 'Storage', '2x M.2 2280 NVMe'),
      spec('Connectivity', 'lan', 'Ethernet', '2x 2.5 Gigabit'),
    ],
  },
  {
    slug: 'apple-mac-mini-m4',
    name: 'Apple Mac mini (M4)',
    company: 'apple',
    category: 'mini-pcs',
    family: 'Mac mini',
    version: 'M4',
    status: 'released',
    release_date: '2024-11-08',
    website: 'https://www.apple.com/mac-mini/',
    summary:
      'Apple\'s compact desktop with the M4 chip, unified memory and a base configuration of 16GB memory and 256GB storage.',
    description:
      'The M4 Mac mini is small, quiet and efficient. Unified memory and a capable neural engine make it useful for local model inference, but memory is fixed at purchase and the base storage is small.',
    pricing_model: 'one_time',
    price_cents: 59900,
    price_period: 'one_time',
    price_kind: 'msrp_launch',
    price_note: 'Base configuration launch price. Memory and storage upgrades are priced separately and cannot be added later.',
    license: 'Proprietary hardware and macOS licence',
    platforms: ['macOS'],
    marketing_claims: [
      {
        claim: 'Delivers up to 6x the performance of the best-selling Intel Core i7 Mac mini.',
        source: 'https://www.apple.com/newsroom/',
        measurable: true,
      },
    ],
    limitations: [
      'Memory and storage cannot be upgraded after purchase.',
      'Base 256GB storage fills quickly.',
      'macOS only; not a general Linux server.',
    ],
    specs: [
      spec('Core', 'soc', 'Chip', 'Apple M4, 10-core CPU'),
      spec('Core', 'gpu', 'GPU', '10-core integrated GPU'),
      spec('Memory', 'ram', 'Unified memory', '16', 'GB (base configuration)'),
      spec('Storage', 'ssd', 'Storage', '256', 'GB SSD (base configuration)'),
      spec('Connectivity', 'ports', 'Ports', 'Thunderbolt 4, USB-C, HDMI, Gigabit Ethernet'),
    ],
  },

  // ------------------------------------------------------------------ Single-board computers
  {
    slug: 'raspberry-pi-5-8gb',
    name: 'Raspberry Pi 5 (8GB)',
    company: 'raspberry-pi',
    category: 'single-board-computers',
    family: 'Raspberry Pi',
    version: '5',
    status: 'released',
    release_date: '2023-10-23',
    website: 'https://www.raspberrypi.com/products/raspberry-pi-5/',
    docs_url: 'https://www.raspberrypi.com/documentation/computers/raspberry-pi.html',
    summary:
      'The 8GB model of the Raspberry Pi 5, with a quad-core Arm Cortex-A76 processor, PCIe and dual 4K display output.',
    description:
      'The Pi 5 is a substantial step up from the Pi 4: faster cores, a dedicated southbridge for I/O and a single-lane PCIe interface for NVMe storage. It needs a 5A power supply and active cooling for sustained load, which adds to the real cost.',
    pricing_model: 'one_time',
    price_cents: 8000,
    price_period: 'one_time',
    price_kind: 'msrp_launch',
    price_note: MSRP_NOTE,
    license: 'Proprietary hardware',
    platforms: ['Raspberry Pi OS', 'Linux'],
    system_requirements: '5V/5A USB-C power supply for full performance, microSD or NVMe storage, active cooling for sustained load.',
    marketing_claims: [
      {
        claim: 'Two to three times the performance of Raspberry Pi 4.',
        source: 'https://www.raspberrypi.com/news/introducing-raspberry-pi-5/',
        measurable: true,
      },
    ],
    limitations: [
      'Needs a 5A supply to reach full performance.',
      'Throttles without adequate cooling.',
      'Single-lane PCIe limits NVMe throughput.',
    ],
    specs: [
      spec('Core', 'cpu', 'Processor', 'Broadcom BCM2712, 4x Arm Cortex-A76 at 2.4GHz'),
      spec('Memory', 'ram', 'Memory', '8', 'GB LPDDR4X-4267'),
      spec('Connectivity', 'pcie', 'PCIe', 'PCIe 2.0 x1 (via FPC connector)'),
      spec('Connectivity', 'display', 'Display', '2x micro-HDMI, up to 4Kp60'),
      spec('Power', 'input', 'Power input', '5V/5A USB-C PD'),
      spec('Software', 'os', 'Operating system', 'Raspberry Pi OS, other Linux distributions'),
    ],
    featured: true,
  },
  {
    slug: 'raspberry-pi-zero-2-w',
    name: 'Raspberry Pi Zero 2 W',
    company: 'raspberry-pi',
    category: 'single-board-computers',
    family: 'Raspberry Pi Zero',
    version: '2 W',
    status: 'released',
    release_date: '2021-10-28',
    website: 'https://www.raspberrypi.com/products/raspberry-pi-zero-2-w/',
    docs_url: 'https://www.raspberrypi.com/documentation/computers/raspberry-pi.html',
    summary:
      'A tiny, low-cost board with a quad-core Cortex-A53 processor, 512MB of memory and built-in Wi-Fi.',
    description:
      'The Zero 2 W is the smallest current Raspberry Pi. It is suited to sensors, simple automation and small network services, and it is far too limited for local model inference or desktop work.',
    pricing_model: 'one_time',
    price_cents: 1500,
    price_period: 'one_time',
    price_kind: 'msrp_launch',
    price_note: MSRP_NOTE,
    license: 'Proprietary hardware',
    platforms: ['Raspberry Pi OS', 'Linux'],
    system_requirements: '5V micro-USB power supply and microSD card.',
    limitations: [
      '512MB of memory rules out most modern workloads.',
      '2.4GHz Wi-Fi only.',
      'No full-size USB or Ethernet without adapters.',
    ],
    specs: [
      spec('Core', 'cpu', 'Processor', 'Broadcom BCM2710A1, 4x Arm Cortex-A53 at 1GHz'),
      spec('Memory', 'ram', 'Memory', '512', 'MB LPDDR2'),
      spec('Connectivity', 'wifi', 'Wireless', '802.11 b/g/n 2.4GHz, Bluetooth 4.2'),
      spec('Power', 'input', 'Power input', '5V micro-USB'),
    ],
  },
  {
    slug: 'orange-pi-5',
    name: 'Orange Pi 5',
    company: 'xunlong',
    category: 'single-board-computers',
    family: 'Orange Pi',
    version: '5',
    status: 'released',
    release_date: '2022-11-01',
    website: 'http://www.orangepi.org/html/hardWare/computerAndMicrocontrollers/details/Orange-Pi-5.html',
    summary:
      'A single-board computer built on the Rockchip RK3588S, with up to 32GB of LPDDR5 and an M.2 slot for NVMe storage.',
    description:
      'The Orange Pi 5 offers more memory and faster I/O than a Raspberry Pi 5, at the cost of a smaller software ecosystem and less mature documentation. Memory options range from 4GB to 32GB, which changes what it can usefully run.',
    pricing_model: 'one_time',
    price_cents: null,
    price_note: 'Price depends on memory configuration and region; not verified.',
    license: 'Proprietary hardware',
    platforms: ['Orange Pi OS', 'Linux', 'Android'],
    system_requirements: '5V/4A USB-C power supply and microSD or NVMe storage.',
    limitations: [
      'Smaller software and support ecosystem than Raspberry Pi.',
      'Documentation quality is inconsistent.',
      'Kernel support for some features depends on vendor builds.',
    ],
    specs: [
      spec('Core', 'soc', 'SoC', 'Rockchip RK3588S, 4x Cortex-A76 + 4x Cortex-A55'),
      spec('Memory', 'ram', 'Memory', '4, 8, 16 or 32', 'GB LPDDR5'),
      spec('Storage', 'm2', 'Storage', 'M.2 2280 NVMe slot'),
      spec('Connectivity', 'display', 'Display', 'HDMI 2.1 up to 8K'),
    ],
  },

  // ------------------------------------------------------------------ Homelab software
  {
    slug: 'proxmox-ve',
    name: 'Proxmox VE',
    company: 'proxmox',
    category: 'homelab-software',
    family: 'Proxmox',
    version: '8.x',
    status: 'released',
    website: 'https://www.proxmox.com/en/proxmox-virtual-environment/overview',
    docs_url: 'https://pve.proxmox.com/pve-docs/',
    summary:
      'An open-source virtualisation platform combining KVM virtual machines, LXC containers and ZFS storage under one web interface.',
    description:
      'Proxmox VE is the default choice for many homelabs: it is free to use, runs on ordinary x86 hardware and supports clustering. The company sells subscription support, and the free repository requires accepting that updates arrive later than the enterprise ones.',
    pricing_model: 'freemium',
    price_cents: null,
    price_note: 'Free to use without a subscription; paid subscription repositories include support and earlier updates.',
    license: 'AGPL-3.0 (with proprietary enterprise repository access)',
    platforms: ['Linux (Debian-based appliance)'],
    system_requirements: '64-bit x86 CPU with virtualisation extensions, 2GB+ memory, local storage.',
    limitations: [
      'The free repository is updated less frequently than the enterprise one.',
      'No official support without a subscription.',
      'Advanced networking is powerful but not beginner-friendly.',
    ],
    specs: [
      spec('Core', 'virtualisation', 'Virtualisation', 'KVM virtual machines and LXC containers'),
      spec('Core', 'storage', 'Storage', 'ZFS, LVM-thin, directory and Ceph support'),
      spec('Core', 'interface', 'Management', 'Web interface and API'),
      spec('Software', 'license', 'Licence', 'AGPL-3.0'),
    ],
  },
  {
    slug: 'home-assistant',
    name: 'Home Assistant',
    company: 'open-home-foundation',
    category: 'homelab-software',
    family: 'Home Assistant',
    status: 'released',
    website: 'https://www.home-assistant.io',
    docs_url: 'https://www.home-assistant.io/docs/',
    summary:
      'An open-source home automation platform that runs locally and integrates thousands of device types.',
    description:
      'Home Assistant keeps automation logic on your own hardware. The trade-off is maintenance: updates are frequent, some integrations break between releases, and a reliable setup needs backups and a plan for hardware failure.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Software is free and open source. A paid cloud subscription is optional and separate.',
    license: 'Apache-2.0',
    platforms: ['Linux', 'Docker', 'Home Assistant OS'],
    system_requirements: 'Raspberry Pi-class hardware at minimum; more for large installations.',
    limitations: [
      'Frequent releases can break integrations.',
      'Requires ongoing maintenance and backups.',
      'Some devices work better with vendor clouds than locally.',
    ],
    specs: [
      spec('Core', 'deployment', 'Deployment', 'Home Assistant OS, container or supervised install'),
      spec('Core', 'integrations', 'Integrations', 'Very large integration catalogue'),
      spec('Core', 'automation', 'Automation', 'Local rules engine with YAML and UI editors'),
      spec('Software', 'license', 'Licence', 'Apache-2.0'),
    ],
  },
  {
    slug: 'immich',
    name: 'Immich',
    company: 'immich',
    category: 'homelab-software',
    family: 'Immich',
    status: 'released',
    website: 'https://immich.app',
    docs_url: 'https://immich.app/docs',
    summary:
      'A self-hosted photo and video backup platform with mobile apps and machine-learning features such as face and object search.',
    description:
      'Immich is the closest open-source equivalent to a hosted photo library. It needs a database, object storage and enough compute for machine learning, and the project has historically warned that releases can include breaking changes.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Free and open source. You pay for server hardware and storage.',
    license: 'AGPL-3.0',
    platforms: ['Docker', 'Linux'],
    system_requirements: 'Docker, PostgreSQL with vector extensions, storage for media, optional GPU for machine learning.',
    limitations: [
      'Breaking changes have been part of the project\'s release history.',
      'Machine-learning features need meaningful CPU or GPU resources.',
      'Storage grows quickly; backups are essential.',
    ],
    specs: [
      spec('Core', 'deployment', 'Deployment', 'Docker Compose or Kubernetes'),
      spec('Core', 'database', 'Database', 'PostgreSQL'),
      spec('Core', 'ml', 'Machine learning', 'Face and object recognition, optional hardware acceleration'),
      spec('Software', 'license', 'Licence', 'AGPL-3.0'),
    ],
  },
  {
    slug: 'jellyfin',
    name: 'Jellyfin',
    company: 'jellyfin',
    category: 'homelab-software',
    family: 'Jellyfin',
    status: 'released',
    website: 'https://jellyfin.org',
    docs_url: 'https://jellyfin.org/docs/',
    summary:
      'A free, open-source media server for streaming your own video, music and photo libraries.',
    description:
      'Jellyfin is a community fork of Emby with no paid tiers or tracking. Hardware transcoding support depends on the GPU and the operating system, and client app quality varies between platforms.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Free and open source; no paid tiers.',
    license: 'GPL-2.0',
    platforms: ['Docker', 'Linux', 'Windows', 'macOS'],
    system_requirements: 'Server hardware sized for transcoding, plus storage for media.',
    limitations: [
      'Client app quality is uneven across platforms.',
      'Hardware transcoding setup differs by GPU and OS.',
    ],
    specs: [
      spec('Core', 'media', 'Media', 'Video, music, photos'),
      spec('Core', 'transcoding', 'Transcoding', 'Software and hardware transcoding'),
      spec('Core', 'clients', 'Clients', 'Web, mobile, TV and desktop apps'),
      spec('Software', 'license', 'Licence', 'GPL-2.0'),
    ],
  },
  {
    slug: 'truenas-scale',
    name: 'TrueNAS SCALE',
    company: 'ix-systems',
    category: 'homelab-software',
    family: 'TrueNAS',
    version: 'SCALE',
    status: 'released',
    website: 'https://www.truenas.com/truenas-scale/',
    docs_url: 'https://www.truenas.com/docs/scale/',
    summary:
      'A Linux-based storage platform built on OpenZFS, with containers, virtual machines and replication features.',
    description:
      'TrueNAS SCALE is iXsystems\' Linux-based successor to the FreeBSD line, aimed at storage-first servers that also run applications. ZFS wants ECC memory and careful planning, and the platform expects the whole machine to be dedicated to it.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'The community edition is free. iXsystems sells supported appliances and enterprise plans.',
    license: 'Open source components with proprietary elements',
    platforms: ['Linux (appliance image)'],
    system_requirements: '64-bit x86 system, ECC memory recommended for ZFS, multiple disks.',
    limitations: [
      'ZFS is memory-hungry and rewards careful planning.',
      'Not intended as a general desktop operating system.',
      'Hardware compatibility matters; check the documentation before buying.',
    ],
    specs: [
      spec('Core', 'filesystem', 'Filesystem', 'OpenZFS'),
      spec('Core', 'apps', 'Applications', 'Container-based apps and virtual machines'),
      spec('Core', 'replication', 'Replication', 'ZFS send/receive and scheduled snapshots'),
      spec('Software', 'license', 'Licence', 'Open source components with proprietary elements'),
    ],
  },
  {
    slug: 'docker-engine',
    name: 'Docker Engine',
    company: 'docker',
    category: 'homelab-software',
    family: 'Docker',
    status: 'released',
    website: 'https://www.docker.com',
    docs_url: 'https://docs.docker.com/engine/',
    summary:
      'The container runtime that most self-hosted software is distributed for, available as a free engine and a paid desktop product.',
    description:
      'Docker Engine runs containers on Linux hosts and underpins most homelab deployments. The licensing split matters: the engine is open source, while Docker Desktop for large organisations requires a paid subscription.',
    pricing_model: 'freemium',
    price_cents: null,
    price_note: 'Docker Engine is free. Docker Desktop requires a paid subscription for larger commercial use.',
    license: 'Apache-2.0 (Engine)',
    platforms: ['Linux', 'Windows (Desktop)', 'macOS (Desktop)'],
    system_requirements: 'Linux kernel with container support, or a supported desktop operating system.',
    limitations: [
      'Desktop licensing is a common compliance surprise.',
      'Running untrusted images is a real security risk.',
    ],
    specs: [
      spec('Core', 'runtime', 'Runtime', 'Container runtime and CLI'),
      spec('Core', 'compose', 'Orchestration', 'Docker Compose'),
      spec('Software', 'license', 'Licence', 'Apache-2.0 for Engine; proprietary Desktop terms'),
    ],
  },

  // ------------------------------------------------------------------ Hosting
  {
    slug: 'cloudflare-workers',
    name: 'Cloudflare Workers',
    company: 'cloudflare',
    category: 'hosting',
    family: 'Cloudflare Developer Platform',
    status: 'released',
    website: 'https://workers.cloudflare.com',
    docs_url: 'https://developers.cloudflare.com/workers/',
    summary:
      'A serverless platform that runs JavaScript and WebAssembly at Cloudflare\'s edge, with D1 databases and R2 object storage.',
    description:
      'Workers run close to the user with a generous free tier and no container to manage. The constraints matter: CPU time limits, a restricted runtime without native modules, and storage APIs that differ from traditional databases.',
    pricing_model: 'freemium',
    price_cents: null,
    price_period: 'month',
    price_note: 'Free tier available with daily request and CPU limits; paid plans are usage based.',
    license: 'Proprietary service',
    platforms: ['Cloudflare edge network'],
    system_requirements: 'A Cloudflare account; application code in JavaScript, TypeScript or WebAssembly.',
    marketing_claims: [
      {
        claim: 'Zero cold starts because workers start in under five milliseconds.',
        source: 'https://developers.cloudflare.com/workers/',
        measurable: false,
      },
    ],
    limitations: [
      'CPU time per request is limited.',
      'No native Node.js modules or persistent filesystem.',
      'Vendor-specific storage APIs increase lock-in.',
    ],
    specs: [
      spec('Core', 'runtime', 'Runtime', 'V8 isolates with Web APIs'),
      spec('Core', 'languages', 'Languages', 'JavaScript, TypeScript, WebAssembly'),
      spec('Storage', 'd1', 'Database', 'D1 (SQLite)'),
      spec('Storage', 'r2', 'Object storage', 'R2'),
      spec('Pricing', 'free_tier', 'Free tier', 'Daily request and CPU allowances'),
    ],
  },
  {
    slug: 'hetzner-cloud',
    name: 'Hetzner Cloud',
    company: 'hetzner',
    category: 'hosting',
    family: 'Hetzner',
    status: 'released',
    website: 'https://www.hetzner.com/cloud',
    docs_url: 'https://docs.hetzner.com/cloud/',
    summary:
      'European cloud hosting with shared and dedicated vCPU instances, block storage and load balancers.',
    description:
      'Hetzner Cloud is known for low prices and predictable billing, with data centres in Europe and the United States. It is a conventional virtual machine service: you manage the operating system, updates and backups.',
    pricing_model: 'usage_based',
    price_cents: null,
    price_period: 'month',
    price_note: 'Hourly and monthly billing; current prices change and vary by location.',
    license: 'Proprietary service',
    platforms: ['Linux', 'Windows'],
    system_requirements: 'None beyond an account and payment method.',
    limitations: [
      'You are responsible for server maintenance and security.',
      'Instance sizes are fixed; resizing requires a restart.',
    ],
    specs: [
      spec('Core', 'instances', 'Instances', 'Shared and dedicated vCPU cloud servers'),
      spec('Storage', 'volumes', 'Block storage', 'Attachable volumes'),
      spec('Network', 'private', 'Networking', 'Private networks and load balancers'),
      spec('Pricing', 'billing', 'Billing', 'Hourly with a monthly cap'),
    ],
  },
  {
    slug: 'fly-io',
    name: 'Fly.io',
    company: 'fly-io',
    category: 'hosting',
    family: 'Fly.io',
    status: 'released',
    website: 'https://fly.io',
    docs_url: 'https://fly.io/docs/',
    summary:
      'A platform that runs application containers as small virtual machines in many regions, with global anycast networking.',
    description:
      'Fly.io runs containers on Firecracker microVMs and lets you place them near users. It suits small services and databases that need to be geographically close to users, but the operational model is unusual and cost estimation requires care.',
    pricing_model: 'usage_based',
    price_cents: null,
    price_period: 'month',
    price_note: 'Usage-based pricing; estimate from instance size, egress and storage.',
    license: 'Proprietary service',
    platforms: ['Linux containers'],
    system_requirements: 'A container image or supported runtime.',
    limitations: [
      'Costs can grow with egress and many small machines.',
      'Platform-specific configuration (fly.toml) adds lock-in.',
    ],
    specs: [
      spec('Core', 'runtime', 'Runtime', 'Firecracker microVMs'),
      spec('Core', 'regions', 'Regions', 'Multiple regions worldwide'),
      spec('Network', 'anycast', 'Networking', 'Anycast and private networking'),
      spec('Pricing', 'billing', 'Billing', 'Usage based'),
    ],
  },
  {
    slug: 'oracle-cloud-free-tier',
    name: 'Oracle Cloud Free Tier',
    company: 'oracle',
    category: 'hosting',
    family: 'Oracle Cloud Infrastructure',
    status: 'released',
    website: 'https://www.oracle.com/cloud/free/',
    docs_url: 'https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm',
    summary:
      'Oracle\'s always-free cloud tier, which includes Arm Ampere A1 compute hours and two small AMD instances.',
    description:
      'Oracle\'s free tier is unusually generous, with Arm Ampere A1 capacity that is enough for a small homelab in the cloud. Availability varies by region, and accounts can be reclaimed if they look idle or abusive.',
    pricing_model: 'free',
    price_cents: null,
    price_note: 'Always-free allowances; paid resources are optional and billed separately.',
    license: 'Proprietary service',
    platforms: ['Linux', 'Windows'],
    system_requirements: 'An Oracle Cloud account with a payment method for verification.',
    marketing_claims: [
      {
        claim: 'Always free Arm Ampere A1 compute allowance.',
        source: 'https://www.oracle.com/cloud/free/',
        measurable: true,
      },
    ],
    limitations: [
      'Capacity is not guaranteed in every region.',
      'Accounts can be reclaimed if they appear inactive.',
      'The console and documentation are complex.',
    ],
    specs: [
      spec('Core', 'arm', 'Arm compute', 'Ampere A1 always-free allowance'),
      spec('Core', 'amd', 'AMD compute', 'Two small always-free instances'),
      spec('Storage', 'block', 'Storage', 'Always-free block storage allowance'),
      spec('Pricing', 'billing', 'Billing', 'Always-free tier with optional paid resources'),
    ],
  },
  {
    slug: 'vercel',
    name: 'Vercel',
    company: 'vercel',
    category: 'hosting',
    family: 'Vercel',
    status: 'released',
    website: 'https://vercel.com',
    docs_url: 'https://vercel.com/docs',
    summary:
      'A hosting platform for frontend frameworks and serverless functions, built around Git-based deployments and preview environments.',
    description:
      'Vercel makes deploying a frontend straightforward and gives every branch a preview URL. The trade-offs are usage-based limits on serverless execution and bandwidth, and platform-specific features that are difficult to move elsewhere.',
    pricing_model: 'freemium',
    price_cents: null,
    price_period: 'month',
    price_note: 'Hobby tier is free with usage limits; paid plans are per user with included usage.',
    license: 'Proprietary service',
    platforms: ['Web'],
    system_requirements: 'A Git repository with a supported framework, or a custom build.',
    limitations: [
      'Serverless execution time and bandwidth are capped by plan.',
      'Some features are platform-specific and hard to migrate.',
    ],
    specs: [
      spec('Core', 'deploy', 'Deployment', 'Git-based builds with immutable deployments'),
      spec('Core', 'preview', 'Preview', 'Per-branch preview environments'),
      spec('Core', 'functions', 'Serverless', 'Serverless and edge functions'),
      spec('Pricing', 'free_tier', 'Free tier', 'Hobby plan with usage limits'),
    ],
  },
];

export interface ExperimentSeed {
  slug: string;
  title: string;
  question: string;
  status: 'planned';
  hardware: string;
  software: string;
  methodology: string;
  limitations: string;
}

/**
 * Potato Labs experiments that are planned but not run. No results, no
 * conclusions, and no implication that any testing has happened.
 */
export const PLANNED_EXPERIMENTS: ExperimentSeed[] = [
  {
    slug: 'local-model-vram-cliff',
    title: 'Where does local model quality fall off on a 12GB card?',
    question:
      'At which quantisation and context length does a 24B-32B model become unusable on a 12GB GPU, and what is the actual quality cost of each step down?',
    status: 'planned',
    hardware: JSON.stringify({ gpu: '12GB class GPU', cpu: 'mid-range desktop CPU', ram: '32GB' }),
    software: JSON.stringify({ runtime: 'llama.cpp and Ollama', models: ['Qwen2.5-Coder 32B', 'Mistral Small 3'] }),
    methodology:
      'Run a fixed coding and reasoning prompt set at 8-bit, 6-bit, 5-bit and 4-bit quantisation while measuring peak memory, throughput and answer quality against a reference. Three runs per configuration, results published with raw logs.',
    limitations: 'Planned. No measurements exist yet. Results will depend on the specific GPU and drivers used.',
  },
  {
    slug: 'mini-pc-sustained-load',
    title: 'Do mini PCs hold their clocks under sustained load?',
    question:
      'How much performance do compact Ryzen mini PCs lose after 30 minutes of continuous all-core load, and is the loss audible?',
    status: 'planned',
    hardware: JSON.stringify({ devices: ['Beelink SER8', 'MINISFORUM UM790 Pro'], room: 'ambient temperature recorded' }),
    software: JSON.stringify({ tools: ['stress-ng', 's-tui', 'sound level meter'] }),
    methodology:
      'Record clocks, package power, fan speed and sound pressure over a 30 minute sustained load, then repeat after a 20 minute idle period. Publish raw logs and the exact power supply used.',
    limitations: 'Planned. Only two devices in scope, so results will not generalise to every mini PC.',
  },
];
