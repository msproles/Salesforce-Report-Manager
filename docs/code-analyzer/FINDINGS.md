# Code Analyzer findings

Latest run: 2026-12-11
Tool: Salesforce Code Analyzer (`sf code-analyzer`) 5.17.0
Scope: `force-app/` (Apex find service and controller, the Find Unused Reports screen, and their tests)

| Severity     | Count |
| ------------ | ----- |
| 1 (critical) | 0     |
| 2 (high)     | 0     |
| 3 (moderate) | 0     |
| 4 (low)      | 19    |
| 5 (info)     | 0     |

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

| Rule                                 | Count | Where                                                   | Reason left open                                                                                                                                                                                                                                              |
| ------------------------------------ | ----- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ApexUnitTestClassShouldHaveRunAs (4) | 19    | `ReportFinderServiceTest`, `ReportFinderControllerTest` | These tests check query building and result mapping, which do not depend on who runs them. Wrapping each in `System.runAs` would only satisfy the rule. A real test that runs as a non-admin user with the permission set will be added with the screen work. |

## Fixed in this change

- Controller method with four parameters, two of them Boolean: replaced by one `Filter` object.
- Field declared after methods, one over-complex query builder, hard-coded Ids in tests, a five-parameter test
  helper, and missing doc comments.
