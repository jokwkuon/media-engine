# Competitor observation coverage — read-only checkpoint

Read-only SQL aggregate, 2026-12-09 UTC. No row payload, account IDs, customer data, secrets, or credentials copied. All 54 observed posts were scoped to FitWithJim; counts of non-null columns are not verification of metric accuracy.

| Platform | Observations | Distinct competitors | Views present | Likes present | Saves present | Observation dates |
|---|---:|---:|---:|---:|---:|---|
| Instagram | 16 | 2 | 9 | 16 | 0 | Nov 27 |
| TikTok | 13 | 4 | 13 | 13 | 13 | Dec 6 |
| X | 21 | 9 | 21 | 21 | 21 | Dec 5–6 |
| YouTube | 4 | 2 | 4 | 4 | 0 | Dec 6 |

Not evidence of ad spending, profit, market share, customer conversion or the absence of unobserved competitors. The source samples are not necessarily comparable. Never describe them as an advertising gap without reviewing actual approved ad-library evidence. Next: verify sources, refresh dated observations, identify specific creative-format gaps, compare an owned product using truthful feature evidence; no mass prospecting, unsolicited outreach or publication. Local coverage CLI: `node production/competitive-audit-cli.mjs INPUT.json` takes {rows,scope:{asOf,requiredPlatforms,maxAgeDays}}. Tests use aggregate fixtures.