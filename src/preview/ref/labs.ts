import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env';
import { all, one } from '../../lib/db';
import { html, truncate } from '../../lib/html';
import { refShell, readMinutes } from './layout';
import { icon, sectionHead } from './parts';
import { formatDate } from '../../lib/format';
import type { ArticleRow, ExperimentRow } from '../../lib/repo';
import { LABS_SCHEMA, PROCEDURE_VERSION, VERIFICATION_LABELS, ensureLabsSchema, testsByCategory } from '../../lib/labs';
import { breadcrumbNode, jsonLdGraph, organizationNode } from './seo';
import { labChartFor } from '../../lib/lab-visuals';

/**
 * Potato Labs, canonical pages.
 *
 * /labs and /labs/:slug show what the bench is for, what it would take to
 * publish a number and what has actually been run. Completed experiments carry
 * an original chart drawn from their benchmark rows; planned experiments say
 * plainly that nothing has been measured. Aggregated publisher evidence stays
 * separate from our own results.
 *
 * Mounted before the division pages so /labs is the lab desk, not an empty
 * article listing.
 */

export const labs = new Hono<AppEnv>();

interface LabBenchRow {
  id: string;
  product_id: string;
  experiment_id: string | null;
  test_key: string;
  test_label: string;
  metric: string | null;
  value: number;
  unit: string | null;
  verification: string;
  recorded_at: string;
  run_count: number | null;
  notes: string | null;
  attachment_path: string | null;
  attachment_sha256: string | null;
  environment_json: string | null;
  product_name: string | null;
  product_slug: string | null;
}

async function loadExperiments(db: AppEnv['Bindings']['DB'], demo: boolean): Promise<ExperimentRow[]> {
  return all<ExperimentRow>(
    db,
    `SELECT * FROM experiments ${demo ? '' : 'WHERE is_demo = 0'} ORDER BY COALESCE(experiment_date, created_at) DESC LIMIT 30`,
  );
}

async function loadBenchmarks(db: AppEnv['Bindings']['DB'], demo: boolean, experimentId?: string): Promise<LabBenchRow[]> {
  await ensureLabsSchema(db);
  const filters = [`${demo ? '1 = 1' : 'b.is_demo = 0'}`];
  const params: unknown[] = [];
  if (experimentId) {
    filters.push('b.experiment_id = ?');
    params.push(experimentId);
  }
  return all<LabBenchRow>(
    db,
    `SELECT b.id, b.product_id, b.experiment_id, b.test_key, b.test_label, b.metric, b.value, b.unit,
            b.verification, b.recorded_at, b.run_count, b.notes, b.attachment_path, b.attachment_sha256, b.environment_json,
            p.name AS product_name, p.slug AS product_slug
       FROM benchmarks b
       LEFT JOIN products p ON p.id = b.product_id
      WHERE ${filters.join(' AND ')}
      ORDER BY b.recorded_at DESC
      LIMIT 200`,
    params,
  );
}

/**
 * Public label for a raw benchmark attachment. Shows the archived file name and a short digest
 * prefix, never the local scratch path recorded at import time.
 */
export function rawAttachmentLabel(path: string | null, sha256?: string | null): string {
  if (!path) return '—';
  const file = path.split(/[\\/]/).pop() || path;
  const digest = sha256 && sha256.length >= 12 ? ` · sha256 ${sha256.slice(0, 12)}…` : '';
  return `raw/${file}${digest}`;
}

function verificationTag(verification: string): ReturnType<typeof html> {
  const variant = verification === 'reproduced' || verification === 'internal_verified' ? 'green' : verification === 'failed' ? 'muted' : 'amber';
  const label = VERIFICATION_LABELS[verification] ?? verification;
  return html`<span class="rp-tag rp-tag--${variant}">${label}</span>`;
}

function formatValue(row: LabBenchRow): string {
  const value = Number(row.value);
  const display = Number.isInteger(value) ? String(value) : value.toFixed(value < 10 ? 2 : 1);
  return `${display}${row.unit ? ` ${row.unit}` : ''}`;
}

labs.get('/labs', async (c) => {
  const demo = c.get('demoMode');
  const [experiments, benchmarks, articleRows] = await Promise.all([
    loadExperiments(c.env.DB, demo),
    loadBenchmarks(c.env.DB, demo),
    all<ArticleRow>(
      c.env.DB,
      `SELECT * FROM articles WHERE status = 'published' AND division = 'labs' AND (? = 1 OR is_demo = 0)
        ORDER BY COALESCE(published_at, created_at) DESC LIMIT 6`,
      [demo ? 1 : 0],
    ),
  ]);

  const groups = testsByCategory();
  const testedProducts = new Set(benchmarks.map((row) => row.product_id)).size;
  const benchmarkCount = new Map<string, number>();
  for (const row of benchmarks) {
    if (row.experiment_id) benchmarkCount.set(row.experiment_id, (benchmarkCount.get(row.experiment_id) ?? 0) + 1);
  }
  const labsDescription =
    benchmarks.length > 0
      ? `Potato Labs: ${benchmarks.length} original benchmark result${benchmarks.length === 1 ? '' : 's'} on file with the machine, method and raw logs, plus the tests we define and how a run is checked.`
      : 'The Potato Labs testing framework: tests, required environment, procedure and honest status. No original benchmark results exist yet.';
  const origin = c.get('origin') ?? '';
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">Potato Labs</p>
      <h1 class="rp-masthead__title">Method first. Numbers second.</h1>
      <p class="rp-masthead__lede">
        This is our own bench: tests we define, run and publish with the environment, the procedure and the raw logs
        attached. It is not a summary of somebody else's review. Review scores elsewhere on the site are aggregated
        from other publishers and stay separate from anything here.
      </p>
      <p class="rp-chiprow">
        <span class="rp-tag rp-tag--${benchmarks.length > 0 ? 'green' : 'amber'}">${benchmarks.length} original benchmark${benchmarks.length === 1 ? '' : 's'} on file</span>
        <span class="rp-tag rp-tag--muted">${groups.reduce((sum, group) => sum + group.tests.length, 0)} tests defined · procedure ${PROCEDURE_VERSION}</span>
      </p>
    </div>
  </section>

  ${benchmarks.length === 0
    ? html`<section class="rp-wrap rp-section">
        <div class="rp-emptyband">
          <p class="rp-kicker">The honest status</p>
          <h2 class="rp-sr">Bench status</h2>
          <h3>No original benchmarks yet.</h3>
          <p>
            We have not tested any hardware or software on our own bench. There are zero Potato Labs result rows in the
            database. Every score on this site today comes from independent publisher reviews, and the pages say so.
            A testing framework is not a test result, so we are not pretending otherwise.
          </p>
          <p>
            When the first run is imported from an owner-controlled machine it will appear here marked
            <b>Preliminary</b>. It becomes <b>Reproduced</b> only when a second independent machine submits the same
            test and configuration.
          </p>
          <p class="rp-chiprow">
            <a class="rp-tag rp-tag--blue" href="/methodology">How the SpudScore uses lab work</a>
            <a class="rp-tag rp-tag--blue" href="/reviews">What is scored today</a>
          </p>
        </div>
      </section>`
    : html`<section class="rp-wrap rp-section">
        ${sectionHead('Results on file', { note: 'Only original Potato Labs rows are shown. Every row links to a product, a verification label and its recorded date.' })}
        <div class="rp-table-wrap" role="region" aria-label="Potato Labs results table" tabindex="0">
          <table class="rp-table">
            <thead><tr><th scope="col">Test</th><th scope="col">Product</th><th scope="col">Result</th><th scope="col">Verification</th><th scope="col">Recorded</th></tr></thead>
            <tbody>
              ${benchmarks.map(
                (row) => html`<tr>
                  <td><b>${row.test_label}</b><br /><span class="rp-fineprint">${row.test_key}</span></td>
                  <td>${row.product_slug ? html`<a href="/product/${row.product_slug}">${row.product_name ?? row.product_slug}</a>` : '—'}</td>
                  <td>${formatValue(row)}</td>
                  <td>${verificationTag(row.verification)}</td>
                  <td>${formatDate(row.recorded_at)}</td>
                </tr>`,
              )}
            </tbody>
          </table>
        </div>
        <p class="rp-fineprint">Only results marked <b>Potato Labs verified</b> or <b>Reproduced</b> count toward the Labs channel of a SpudScore. Preliminary results are shown for transparency and excluded from scoring.</p>
      </section>`}

  <section class="rp-wrap rp-section">
    ${sectionHead('Experiment records', { note: 'Planned means not run yet. A result appears only when benchmark rows exist.' })}
    ${experiments.length === 0
      ? html`<p class="rp-empty">No experiment record exists yet.</p>`
      : html`<div class="rp-grid rp-grid--3">
          ${experiments.map((experiment) => {
            const chart = experiment.status !== 'planned' ? labChartFor(experiment.slug) : null;
            const count = benchmarkCount.get(experiment.id) ?? 0;
            const statusLabel = experiment.status === 'planned' ? 'Planned' : experiment.status.replace(/_/g, ' ');
            return html`<article class="rp-ecard">
              ${chart
                ? html`<a class="rp-ecard__media rp-ecard__media--fit" href="/labs/${experiment.slug}">
                    <img src="${chart.url}" alt="${chart.alt}" width="1200" height="675" loading="lazy" decoding="async" />
                    <span class="rp-ecard__kind">Original chart</span>
                  </a>`
                : null}
              <div class="rp-ecard__body">
                <p class="rp-kicker">Potato Labs <span class="rp-tag rp-tag--${experiment.status === 'planned' ? 'muted' : 'green'}">${statusLabel}</span></p>
                <h3><a href="/labs/${experiment.slug}">${experiment.title}</a></h3>
                ${experiment.question ? html`<p>${truncate(experiment.question, 140)}</p>` : null}
                <p class="rp-ecard__meta">
                  ${experiment.status === 'planned'
                    ? 'Planned · no measurements yet'
                    : `${count} original result${count === 1 ? '' : 's'} · ${formatDate(experiment.experiment_date ?? experiment.created_at)}`}
                  · <a href="/labs/${experiment.slug}">Open the lab record</a>
                </p>
              </div>
            </article>`;
          })}
        </div>`}
  </section>

  <section class="rp-wrap rp-section">
    ${sectionHead('The testing framework', { note: `labs-1.0.0 · results file schema ${LABS_SCHEMA}` })}
    <p class="rp-lede">
      Every test below has a fixed unit, a required environment, the configuration keys that must be recorded and a
      written procedure. A run that is missing any of them is rejected on import. The framework defines what a valid
      result looks like; it does not contain any results.
    </p>
    <div class="rp-labs-framework">
      ${groups.map(
        (group) => html`<section class="rp-labs-group">
          <h3 class="rp-h2">${group.label}</h3>
          ${group.tests.map(
            (test) => html`<details class="rp-labs-test">
              <summary>
                <b>${test.label}</b>
                <span class="rp-tag rp-tag--muted">${test.unit}</span>
                <span class="rp-fineprint">${test.key}</span>
              </summary>
              <div class="rp-prose">
                <p><b>Measures:</b> ${test.metric}. ${test.direction === 'higher' ? 'Higher is better.' : test.direction === 'lower' ? 'Lower is better.' : 'Neutral measurement.'}</p>
                <p><b>Procedure</b></p>
                <ol>${test.procedure.map((step) => html`<li>${step}</li>`)}</ol>
                <p><b>A valid run:</b> ${test.validRun}</p>
                <p><b>Required configuration:</b> ${[ 'tool', 'tool_version', ...test.config.map((entry) => entry.key) ].join(', ')}</p>
                ${test.extraEnv.length > 0 ? html`<p><b>Extra environment:</b> ${test.extraEnv.join(', ')}</p>` : null}
                <p><b>Caveats:</b> ${test.caveats.join(' ')}</p>
              </div>
            </details>`,
          )}
        </section>`,
      )}
    </div>
    <p class="rp-fineprint">
      Collecting results requires hardware, a quiet machine and time. The procedure and the JSON format are documented;
      no measurement is generated by code. See the <a href="/labs/how-it-works">lab method</a> for how a run is checked and what we will not claim.
    </p>
  </section>

  ${articleRows.length > 0
    ? html`<section class="rp-wrap rp-section">
        ${sectionHead('Lab writing', { href: '/labs/how-it-works', link: 'How results are published' })}
        <div class="rp-divlist">
          ${articleRows.map(
            (row) => html`<article class="rp-strow">
              <p class="rp-kicker">Potato Labs</p>
              <h3><a href="/article/${row.slug}">${row.title}</a></h3>
              <p class="rp-strow__dek">${truncate(row.dek ?? '', 110)}</p>
              <p class="rp-strow__meta">${readMinutes(row.body_md)} min read · ${formatDate(row.published_at)}</p>
            </article>`,
          )}
        </div>
      </section>`
    : null}

  <section class="rp-wrap rp-section rp-prose">
    <h2>What counts, and what does not</h2>
    <ul>
      <li><b>Original result.</b> Our own run on our own machine, with the environment, procedure, run count and raw log on file. Imported results start as <b>Preliminary</b>.</li>
      <li><b>Reproduced.</b> The same test and configuration submitted from a second independent machine. Only then are both rows upgraded.</li>
      <li><b>Third-party reported.</b> A number from a review or a manufacturer. It is not our test and it does not enter the Labs channel.</li>
      <li><b>Aggregated reviews.</b> Publisher scores used by the SpudScore reviewer channel. They are labelled as aggregated and live on the product pages, not here.</li>
    </ul>
    <p class="rp-fineprint">${icon('flask')} ${testedProducts === 0
      ? 'No product has been tested by Potato Labs yet at the time of writing.'
      : `${testedProducts} product${testedProducts === 1 ? ' has' : 's have'} at least one original Potato Labs measurement on file.`}</p>
  </section>`;

  return c.html(
    refShell(
      c,
      {
        title: 'Potato Labs',
        description: labsDescription,
        canonical: '/labs',
        active: 'labs',
        bodyClass: 'rp-page',
        jsonLd: jsonLdGraph(
          organizationNode(origin),
          breadcrumbNode(origin, [{ name: 'Home', href: '/' }, { name: 'Potato Labs', href: '/labs' }]),
        ),
      },
      body,
    ).toString(),
  );
});

labs.get('/labs/how-it-works', async (c) => {
  const demo = c.get('demoMode');
  const [benchmarks, experimentRows] = await Promise.all([loadBenchmarks(c.env.DB, demo), loadExperiments(c.env.DB, demo)]);
  const testedProducts = new Set(benchmarks.map((row) => row.product_id)).size;
  const completedExperiments = experimentRows.filter((row) => row.status !== 'planned').length;
  const plannedExperiments = experimentRows.length - completedExperiments;
  const testedMachines = new Set(
    benchmarks
      .map((row) => {
        if (!row.environment_json) return null;
        try {
          const env = JSON.parse(row.environment_json) as {
            machine_id?: unknown;
            cpu?: unknown;
            os?: unknown;
            kernel?: unknown;
            firmware?: unknown;
          };
          const hardware = [env.cpu, env.os, env.kernel, env.firmware]
            .filter((value): value is string => typeof value === 'string' && value.trim() !== '')
            .join('|');
          if (hardware) return hardware;
          return typeof env.machine_id === 'string' ? env.machine_id : null;
        } catch {
          return null;
        }
      })
      .filter(Boolean),
  ).size;
  const todayText =
    benchmarks.length === 0
      ? 'No hardware or software has been tested by Potato Labs yet. The benchmarks table holds zero original rows. The lab desk says so at the top of the page. The framework below exists so the first real run has a place to go.'
      : `Potato Labs holds ${benchmarks.length} original benchmark result${benchmarks.length === 1 ? '' : 's'} on file, covering ${testedProducts} product${testedProducts === 1 ? '' : 's'} on ${testedMachines || 1} machine${testedMachines === 1 ? '' : 's'}, across ${completedExperiments} completed and ${plannedExperiments} planned experiment records. Every row records its environment, configuration, run count and raw attachment; the lab desk lists them. Results start as Preliminary until a second independent machine reproduces the test.`;
  const origin = c.get('origin') ?? '';
  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker">Potato Labs · Method</p>
      <h1 class="rp-masthead__title">How a lab result gets published.</h1>
      <p class="rp-masthead__lede">
        A number on this site is only ours when we can show the machine, the procedure and the raw output. Until then,
        every score is aggregated publisher evidence with its sources on the page.
      </p>
    </div>
  </section>
  <section class="rp-wrap rp-section rp-prose">
    <h2>Today</h2>
    <p>${todayText} See the <a href="/labs">lab desk</a> for the current list.</p>

    <h2>What a run records</h2>
    <ol>
      <li><b>Test and unit.</b> One of the defined tests in procedure ${PROCEDURE_VERSION}. The unit is fixed by the test; a different unit is a different test.</li>
      <li><b>Environment.</b> Machine label, CPU model, cores and threads, RAM type/size/speed, GPU and driver, OS and kernel, BIOS/firmware, storage device, software versions and a thermal note. Power tests also require a meter model.</li>
      <li><b>Configuration.</b> The tool and exact version plus the settings that change the result: model and quantisation for AI, block size and queue depth for storage, resolution and API for rendering, and so on.</li>
      <li><b>Value and run count.</b> A finite positive number and how many runs it summarises. The procedure defines what to report (usually the median of three or five).</li>
      <li><b>Raw attachment.</b> Optional but expected: the tool log or result file, stored with its SHA-256 recorded. Published runs keep the raw logs in <code>data/labs/results/raw/</code> in the public code repository.</li>
    </ol>

    <h2>Verification levels</h2>
    <ul>
      <li><b>Preliminary.</b> One machine, imported by the owner. Shown, excluded from the SpudScore Labs channel.</li>
      <li><b>Reproduced.</b> A second independent machine submitted the same test, configuration and hardware identity. The matching rows are marked reproduced.</li>
      <li><b>Potato Labs verified.</b> Reserved for work an editor has walked through against the raw log and a repeated run. No import command sets this automatically, and no row has it today.</li>
      <li><b>Failed run.</b> The run did not complete. It is recorded as a failure, never as a low number.</li>
    </ul>

    <h2>How results get in</h2>
    <p>
      Results come from an owner-controlled machine. The owner fills a JSON file following schema <code>${LABS_SCHEMA}</code>,
      attaches the raw logs, and runs the import on their own computer. The importer validates the whole file first:
      a missing environment field, an unknown product, the wrong unit, a placeholder value or a missing attachment rejects
      the file as a whole. There is a dry run. There is no path that invents a value.
    </p>
    <p>
      The commands, the JSON format and the per-test templates are in the project documentation
      (<code>docs/POTATO_LABS.md</code> and <code>data/labs/</code>). The public page does not accept uploads: there is no
      job that can submit a result without the owner at the keyboard.
    </p>

    <h2>What we will not do</h2>
    <ul>
      <li>Publish a number without the method and the run conditions next to it.</li>
      <li>Describe a manufacturer figure or a reviewer's benchmark as our test.</li>
      <li>Let a preliminary result into the SpudScore Labs channel.</li>
      <li>Turn a missing result into a blank-looking positive. A blank is a blank.</li>
    </ul>

    <h2>Separating the channels</h2>
    <p>Aggregated publisher reviews feed the reviewer channel and are shown on product pages with links to the original outlets. Potato Labs is a separate channel, weighted in the published <a href="/methodology">methodology</a>. A lab result never hides where a review score came from, and a review never appears here as a lab measurement.</p>
    <p class="rp-fineprint">Questions or a correction to the method: see <a href="/corrections">corrections</a>.</p>
  </section>`;
  return c.html(
    refShell(
      c,
      {
        title: 'Potato Labs method',
        description:
          benchmarks.length > 0
            ? `How Potato Labs validates, labels and publishes its own benchmark results. ${benchmarks.length} original result${benchmarks.length === 1 ? '' : 's'} currently on file.`
            : 'How Potato Labs validates, labels and publishes original results. No original results exist yet.',
        canonical: '/labs/how-it-works',
        active: 'labs',
        bodyClass: 'rp-page',
        jsonLd: jsonLdGraph(
          organizationNode(origin),
          breadcrumbNode(origin, [
            { name: 'Home', href: '/' },
            { name: 'Potato Labs', href: '/labs' },
            { name: 'How it works', href: '/labs/how-it-works' },
          ]),
        ),
      },
      body,
    ).toString(),
  );
});

labs.get('/labs/:slug', async (c) => {
  const slug = c.req.param('slug');
  const demo = c.get('demoMode');
  const experiment = await one<ExperimentRow>(
    c.env.DB,
    `SELECT * FROM experiments WHERE slug = ? AND (? = 1 OR is_demo = 0)`,
    [slug, demo ? 1 : 0],
  );
  if (!experiment) {
    return c.html(
      refShell(
        c,
        { title: 'Experiment not found', noindex: true, bodyClass: 'rp-page' },
        html`<section class="rp-masthead"><div class="rp-wrap">
          <p class="rp-kicker">Potato Labs</p>
          <h1 class="rp-masthead__title">No such experiment.</h1>
          <p class="rp-masthead__lede">That record does not exist, or it is not public.</p>
          <p class="rp-chiprow"><a class="rp-tag rp-tag--blue" href="/labs">Back to Potato Labs</a></p>
        </div></section>`,
      ).toString(),
      404,
    );
  }

  const benchmarks = await loadBenchmarks(c.env.DB, demo, experiment.id);
  const isPlanned = experiment.status === 'planned';
  const parseBlock = (value: string | null): Record<string, unknown> | null => {
    if (!value) return null;
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const hardware = parseBlock(experiment.hardware);
  const software = parseBlock(experiment.software);
  const artifacts = parseBlock(experiment.artifacts);
  const chart = !isPlanned && benchmarks.length > 0 ? labChartFor(experiment.slug) : null;

  const body = html`
  <section class="rp-masthead">
    <div class="rp-wrap">
      <p class="rp-kicker"><a href="/labs">Potato Labs</a>${isPlanned ? ' · Planned' : ` · ${experiment.status}`}</p>
      <h1 class="rp-masthead__title">${experiment.title}</h1>
      ${experiment.question ? html`<p class="rp-masthead__lede">${experiment.question}</p>` : null}
      <p class="rp-chiprow">
        <span class="rp-tag rp-tag--${isPlanned ? 'muted' : benchmarks.length > 0 ? 'green' : 'amber'}">${isPlanned ? 'Planned · not run' : experiment.status}</span>
        <span class="rp-tag rp-tag--muted">${benchmarks.length} original result${benchmarks.length === 1 ? '' : 's'}</span>
        ${experiment.experiment_date ? html`<span class="rp-tag rp-tag--muted">${formatDate(experiment.experiment_date)}</span>` : null}
      </p>
    </div>
  </section>

  ${chart
    ? html`<section class="rp-wrap rp-lab-visual">
        <figure class="rp-chart">
          <img src="${chart.url}" alt="${chart.alt}" width="1200" height="675" loading="eager" decoding="async" />
          <figcaption>
            ${chart.chartLabel}. ${experiment.verification === 'preliminary'
              ? 'Preliminary: one machine, not counted in a SpudScore.'
              : (VERIFICATION_LABELS[experiment.verification] ?? experiment.verification)} Raw logs and digests are listed with the results below.
          </figcaption>
        </figure>
      </section>`
    : null}

  <section class="rp-wrap rp-section">
    ${isPlanned || benchmarks.length === 0
      ? html`<div class="rp-emptyband">
          <p class="rp-kicker">Honest status</p>
          <h2 class="rp-sr">Experiment status</h2>
          <h3>${isPlanned ? 'This experiment is planned. No measurements exist.' : 'No original result is on file for this experiment.'}</h3>
          <p>
            ${isPlanned
              ? 'The method below says what we would do. Nobody has run it, so there is no result to show and no conclusion to draw.'
              : 'The record exists, but Potato Labs holds no benchmark rows for it. A missing result is left missing.'}
          </p>
        </div>`
      : html`<div class="rp-table-wrap" role="region" aria-label="Experiment results table" tabindex="0"><table class="rp-table">
          <thead><tr><th scope="col">Test</th><th scope="col">Product</th><th scope="col">Result</th><th scope="col">Verification</th><th scope="col">Runs</th><th scope="col">Recorded</th><th scope="col">Raw</th></tr></thead>
          <tbody>
            ${benchmarks.map(
              (row) => html`<tr>
                <td><b>${row.test_label}</b><br /><span class="rp-fineprint">${row.test_key}</span>${row.metric ? html`<br /><span class="rp-fineprint">${row.metric}</span>` : null}</td>
                <td>${row.product_slug ? html`<a href="/product/${row.product_slug}">${row.product_name ?? row.product_slug}</a>` : '—'}</td>
                <td>${formatValue(row)}</td>
                <td>${verificationTag(row.verification)}</td>
                <td>${row.run_count ?? '—'}</td>
                <td>${formatDate(row.recorded_at)}</td>
                <td>${row.attachment_path ? html`<span class="rp-fineprint">${rawAttachmentLabel(row.attachment_path, row.attachment_sha256)}</span>` : '—'}</td>
              </tr>`,
            )}
          </tbody>
        </table></div>
        <p class="rp-fineprint">The Raw column names the archived log file and the first 12 characters of its recorded SHA-256. Published raw logs live under <code>data/labs/results/raw/</code> in the public code repository.</p>`}
  </section>

  <section class="rp-wrap rp-section">
    <div class="rp-twocol">
      <div class="rp-prose">
        <h2 class="rp-h2">Method</h2>
        ${experiment.methodology ? html`<p>${experiment.methodology}</p>` : html`<p>No method recorded yet.</p>`}
        ${experiment.limitations ? html`<h2>Limitations</h2><p>${experiment.limitations}</p>` : null}
        ${experiment.repro ? html`<h2>Reproduction</h2><p>${experiment.repro}</p>` : null}
        ${experiment.dataset ? html`<h2>Dataset</h2><p>${experiment.dataset}</p>` : null}
        ${experiment.results ? html`<h2>Recorded result notes</h2><p>${experiment.results}</p>` : null}
        ${artifacts && Object.keys(artifacts).length > 0
          ? html`<h2>Artifacts</h2>
              <ul class="rp-list">
                ${Object.entries(artifacts).map(([key, value]) => html`<li>
                  <span class="rp-list__main">
                    <b>${key.replace(/_/g, ' ')}</b>
                    <em>${typeof value === 'string' && value.startsWith('/')
                      ? html`<a href="${value}">${value}</a>`
                      : html`<code>${typeof value === 'string' ? value : JSON.stringify(value)}</code>`}</em>
                  </span>
                </li>`)}
              </ul>`
          : null}
      </div>
      <div>
        <h2 class="rp-h2">Conditions</h2>
        <div class="rp-table-wrap"><table class="rp-table">
          <tbody>
            <tr><th scope="row">Hardware</th><td>${hardware ? Object.entries(hardware).map(([key, value]) => html`<div><b>${key}:</b> ${typeof value === 'string' ? value : JSON.stringify(value)}</div>`) : experiment.hardware ?? 'Not recorded'}</td></tr>
            <tr><th scope="row">Software</th><td>${software ? Object.entries(software).map(([key, value]) => html`<div><b>${key}:</b> ${typeof value === 'string' ? value : JSON.stringify(value)}</div>`) : experiment.software ?? 'Not recorded'}</td></tr>
            <tr><th scope="row">Verification</th><td>${experiment.verification === 'preliminary' ? 'Preliminary. Not counted in a SpudScore.' : (VERIFICATION_LABELS[experiment.verification] ?? experiment.verification)}</td></tr>
          </tbody>
        </table></div>
        <p class="rp-fineprint">A planned experiment is not evidence. <a href="/labs/how-it-works">How results are published</a>.</p>
      </div>
    </div>
  </section>

  <section class="rp-wrap rp-section">
    <p class="rp-chiprow"><a class="rp-tag rp-tag--blue" href="/labs">All of Potato Labs</a><a class="rp-tag rp-tag--blue" href="/methodology">SpudScore methodology</a></p>
  </section>`;

  return c.html(
    refShell(
      c,
      {
        title: experiment.title,
        description: experiment.question ?? 'A Potato Labs experiment record.',
        canonical: `/labs/${experiment.slug}`,
        active: 'labs',
        bodyClass: 'rp-page',
        jsonLd: jsonLdGraph(
          organizationNode(c.get('origin') ?? ''),
          breadcrumbNode(c.get('origin') ?? '', [
            { name: 'Home', href: '/' },
            { name: 'Potato Labs', href: '/labs' },
            { name: experiment.title },
          ]),
        ),
      },
      body,
    ).toString(),
  );
});
