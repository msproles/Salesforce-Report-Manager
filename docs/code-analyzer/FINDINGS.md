# Code Analyzer findings

Latest run: 2026-12-16
Tool: Salesforce Code Analyzer (`sf code-analyzer`) 5.17.0
Scope: `force-app/` (Apex find, delete, move and sharing services and controllers, the screens, and their tests)

| Severity     | Count |
| ------------ | ----- |
| 1 (critical) | 0     |
| 2 (high)     | 0     |
| 3 (moderate) | 1     |
| 4 (low)      | 56    |
| 5 (info)     | 3     |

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

| Rule                                 | Count | Where                  | Reason left open                                                                                                                                                                                                        |
| ------------------------------------ | ----- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CyclomaticComplexity (3)             | 1     | `ReportSharingService` | The total is spread over many small methods; no method is above 9. It could be split into search, read and change classes if it grows.                                                                                  |
| ApexUnitTestClassShouldHaveRunAs (4) | 56    | The Apex test classes  | These tests check logic and calls with a fake Salesforce response, and do not depend on who runs them. A test that runs as a non-admin user with the permission set is still to do, and needs real reports and folders. |
| DetectCopyPasteForJavascript (5)     | 3     | The screens            | The three screens share their batch loop (`runInBatches`). What is left is short result and progress code that differs in wording.                                                                                      |

## Fixed in the latest change

- The batch, Stop and error loop used by all three screens now lives in `reportUtils`.
