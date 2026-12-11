# Code Analyzer findings

Latest run: 2026-12-11
Tool: Salesforce Code Analyzer (`sf code-analyzer`) 5.17.0
Scope: `force-app/` (project scaffold only, no application code yet)

| Severity | Count |
|---|---|
| 1 (critical) | 0 |
| 2 (high) | 0 |
| 3 (moderate) | 0 |
| 4 (low) | 0 |
| 5 (info) | 0 |

No findings to track yet. Full reports from the latest run: [report.html](report.html) and [report.json](report.json).

## Rules

- **Every Severity 1 (critical) and Severity 2 (high) finding must be resolved.** They cannot be accepted or deferred.
- Severity 3 to 5 findings are fixed when reasonable. Any left open are listed below with a reason.
- Before every push, a git hook runs Code Analyzer and refreshes the report files in this folder. The push stops if
  there are Severity 1 or 2 findings. The refreshed report is committed with the next change.
- GitHub runs the same check on every push and pull request. Its report is attached to the workflow run.

## Open Severity 1 and 2 findings

None.

## Open Severity 3 to 5 findings

None.
