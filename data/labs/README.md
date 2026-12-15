# Potato Labs templates

These files contain **no measurements**. They are starter files for results collected on an owner-controlled computer.

| File | Purpose |
| --- | --- |
| `results.template.json` | Empty results file. Copy it, then add runs. |
| `environment.template.json` | Blank environment sheet. `bun run scripts/labs-export-env.ts` fills the fields it can detect. |
| `results/` | Real imported results and raw logs. Currently one file: `cybergeek-l1-2026-12-15.json` plus `raw/cybergeek-l1-2026-12-15/`. |

Commands:

```bash
bun run scripts/import-lab-results.ts --list-tests
bun run scripts/import-lab-results.ts --template cpu.cinebench_2024_multi
bun run scripts/labs-export-env.ts --out data/labs/environment.json
bun run scripts/import-lab-results.ts --file data/labs/results.json        # dry run
bun run scripts/import-lab-results.ts --file data/labs/results.json --live # import
```

See `docs/POTATO_LABS.md` for the framework and the evidence rules.
