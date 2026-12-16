# Phase 2 spike: how moving a report behaves

Date: 2026-12-16
Org: personal Developer Edition org, disposable test reports only. Moves were made from Apex through the
`Report_Manager_Self` named credential, the same way the app will do it.

## The call

`PATCH /services/data/v68.0/analytics/reports/{id}` with `{"reportMetadata":{"folderId":"..."}}`

Apex sent `PATCH` without any workaround and got HTTP 200.

## What we saw

| Question                                                 | Result                                                                                                                            |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Does the report keep its id?                             | Yes, so links and bookmarks that use the id still work                                                                            |
| Does the name or developer name change?                  | No                                                                                                                                |
| Can two reports with the same name end up in one folder? | Yes. Salesforce allows it, so the app must warn                                                                                   |
| Can a report move to Public Reports?                     | Yes, using the org id as the folder id                                                                                            |
| Does the last-viewed date change?                        | No                                                                                                                                |
| **Does the last-run date change?**                       | **Yes. It is set to the time of the move**, including for reports that had never been run                                         |
| Does `includeDetails=false` avoid that?                  | No                                                                                                                                |
| Is there another way to change a report's folder?        | Not from Apex. `Report` cannot be updated with DML. A metadata deploy would create a new report with a new id, which breaks links |

## What the last-run reset means

After a move, a report no longer looks unused. "Not run in the last 6 months" will skip it until 6 months after
the move. The old date is gone from Salesforce, so the app can only keep it in a file the admin downloads.

The advice for admins is to clean up first and move second.

## Not tested

- Reports with subscriptions, schedules or dashboard components.
- Large reports. A move appears to run the report, so big ones may be slow. The app should use small batches.
- A user who lacks access to the source or destination folder.
- Moving also changes who can see a report, because access comes from the folder. This is expected, and was not
  tested here.
