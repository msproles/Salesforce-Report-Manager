# Code Analyzer findings

Latest run: 2026-12-16
Tool: Salesforce Code Analyzer (`sf code-analyzer`) 5.17.0
Scope: `force-app/` (Apex find, delete and move services and controllers, the screens, and their tests)

| Severity     | Count |
| ------------ | ----- |
| 1 (critical) | 0     |
| 2 (high)     | 0     |
| 3 (moderate) | 0     |
| 4 (low)      | 43    |
| 5 (info)     | 1     |

Full reports from the latest run: [report.html](report.html) and [report.json](report.json).

## Rules

- **Every Severity 1 (critical) and Severity 2 (high) finding must be resolved.** They cannot be accepted or deferred.
- Severity 3 to 5 findings are fixed when reasonable. Any left open are listed below with a reason.
- Before every push, a git hook runs Code Analyzer and refreshes the report files in this folder. The push stops if
  there are Severity 1 or 2 findings. The refreshed report is committed with the next change.
- GitHub runs the same check on every push and pull request. Its report is attached to the workflow run.

## Open Severity 1 and 2 findings

None.

## Open Severity 3 to 5 findings

| Rule                                 | Count | Where                       | Reason left open                                                                                                                                                                                                                                                |
| ------------------------------------ | ----- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ApexUnitTestClassShouldHaveRunAs (4) | 43    | The Apex test classes       | These tests check query building, result mapping and the calls with a fake Salesforce response. None depend on who runs them. A test that runs as a non-admin user with the permission set is still to do, and needs real reports and folders to be meaningful. |
| DetectCopyPasteForJavascript (5)     | 1     | The delete and move screens | The batch, progress and Stop logic is similar in both. It will be pulled into one shared part when the third screen (folder sharing) needs it, so the shared shape is based on three real uses.                                                                 |

## Fixed in the latest change

- The ID check and error-message parsing used by both delete and move now live in one class, `ReportApi`.
- CSV, date and error helpers used by the screens now live in `reportUtils`.
