# Salesforce Report Manager: Product Requirements

Status: Draft for review
Owner: Michael Sproles
Org used for build and testing: personal Developer Edition org only

## 1. Problem

Salesforce orgs collect reports that nobody uses. People leave the company, their reports stay behind, and
folders pile up with copies, tests and one-off requests. Admins have no good built-in way to answer simple
questions like "which reports haven't been run in six months?" or to clean them up in bulk. Today the work is
one report at a time, through the Reports tab.

I've run into this as a Salesforce admin. The same four jobs come up every time:

1. Find reports that aren't being used.
2. Delete the ones that belong to people who have left.
3. Move a whole folder's worth of reports somewhere else.
4. Fix who can see a set of folders, without opening each one.

## 2. Who it's for

Salesforce admins who own report and dashboard hygiene in their org. They are comfortable in Setup. They are not
necessarily developers.

## 3. Goals and non-goals

**Goals**

- Let an admin find unused reports using a time frame they choose (for example, not run in 6 months).
- Let an admin delete many reports at once, especially reports created by inactive users.
- Let an admin move all the reports in a folder to another folder in one action.
- Let an admin change sharing on many report folders at once.
- Make destructive actions hard to do by accident.

**Non-goals (for now)**

- Dashboards. They are a later phase; version 1 is reports only.
- Moving a folder underneath another folder (nested folder re-parenting).
- Editing report contents, columns or filters.
- Scheduled or automatic clean-up. Every action is started by an admin.

## 4. Phases

Each phase ships on its own, and the repo should always show something that works.

| Phase | What ships                          |
| ----- | ----------------------------------- |
| 1     | Find unused reports and bulk delete |
| 2     | Bulk move reports between folders   |
| 3     | Bulk change folder sharing          |

## 5. Mockup rule

Every screen built with Lightning Web Components gets a mockup that I approve **before** it is built. Phase 1
mockups are in [`docs/mockups/`](mockups/). Phase 2 and Phase 3 mockups are written and approved at the start of
those phases.

## 6. Requirements

### Phase 1a: Find unused reports

As an admin, I want to list reports I probably don't need, so I can decide what to clean up.

Filters:

- **Not run in the last N months.** Choices of 3, 6, 12 and 24, a custom number, or **Any time** (no date filter).
  Based on the report's last run date.
- **Include reports that have never been run.** On by default.
- **Created by an inactive user.** Off by default.
- **Folder.** All folders, or one chosen folder.

Results table:

- Columns: report name, folder, created by (with an "inactive" label when it applies), last run date.
- Sortable by any column. Each row has a checkbox, plus a select-all box.
- Shows the total found and how many rows are selected.
- Clicking a report name opens the report in a new tab, so an admin can double-check before deleting.

Acceptance:

- A report last run 7 months ago appears for "not run in 6 months" and does not appear for "not run in 12 months".
- A report that has never been run appears only when "include never run" is on.
- With the time frame set to Any time, turning on "created by an inactive user" lists every report from inactive
  users, even ones that ran recently.
- Filters combine (all must match). With a time frame chosen, an inactive user's report that ran recently does not
  appear.
- Results are limited to what the admin is allowed to see, and the screen says so.

### Phase 1b: Bulk delete

As an admin, I want to delete the selected reports safely.

Flow:

1. **Preview.** A list of exactly what will be deleted, with a count.
2. **Backup and confirm.** The admin downloads a CSV of the list (Id, name, folder, created by, last run). They
   then type the word DELETE to enable the confirm button. The CSV download is required before the confirm
   button works.
3. **Results.** One line per report: deleted, or failed with the reason. A "Download results" button gives the
   same list as a CSV.

Acceptance:

- Nothing is deleted until the admin has downloaded the CSV and typed DELETE.
- A failure on one report does not stop the others.
- Deleted reports go to the Recycle Bin (checked in a Developer Edition org), where they can be restored.
- Reports are deleted in batches of 25, sent one after another from the screen. A progress bar shows how far it
  has got, and a Stop button halts after the current batch. Reports not yet processed are listed as "not deleted
  (stopped)". The page must stay open until it finishes.
- Only reports the signed-in admin can see are deleted, even though the delete call itself runs as the credential's
  user.
- Cancelling at any point before confirm changes nothing.

### Phase 2: Bulk move

As an admin, I want to move every report from one folder to another in one step.

Mockup approved ([move-reports.html](mockups/move-reports.html)). Based on the [move spike](SPIKE-MOVE.md).

- Pick a source folder and a destination folder. They cannot be the same.
- All reports in the source folder start ticked. Untick any to leave behind.
- Review before moving, with warnings that:
  - **Last-run dates are reset to the time of the move.** Salesforce does this and the app cannot prevent it.
  - Who can see the reports may change, because access comes from the folder.
  - Any report whose name already exists in the destination is marked.
- The admin downloads a CSV of the list, with the old last-run dates, before the Move button turns on.
- Reports move in batches of 10, with a progress bar and a Stop button, then a result line per report.

Acceptance:

- After a move, the reports appear in the destination folder with the same id, so links still work.
- A failure on one report does not stop the others.
- Only reports the signed-in admin can see are moved.
- Still to check: subscriptions and schedules on a moved report.

### Phase 3: Bulk folder sharing

As an admin, I want to change who can access several folders at once.

Mockup approved ([folder-sharing.html](mockups/folder-sharing.html)). Based on the
[sharing spike](SPIKE-SHARING.md).

- Select several folders. None start ticked. Public Reports is not listed, because it has no sharing.
- Choose one action for one recipient (user, role, role and subordinates, or public group):
  - Give or change access: View, Edit or Manage.
  - Remove access.
- Review every folder before changing anything: access now, access after, and what will happen (share added, level
  changed, share removed, or no change and skipped).
- Warnings: this changes who can see reports, and the folder's "Public" setting is not shown or changed.
- The admin downloads a CSV of the current sharing on the selected folders before the change button turns on.
- Folders change 10 at a time, with a progress bar and a Stop button, then a result line per folder.

Acceptance:

- Sharing on each selected folder matches what the review showed.
- A failure on one folder does not stop the others, and shows the reason.
- A folder that needs no change is not called.
- Still to check: running as a non-admin.

## 6a. The app

Report Manager ships as its own **Lightning app** so admins can find it in the App Launcher.

- **App name:** Report Manager (API name `Report_Manager`), a standard-navigation Lightning app.
- **Navigation:** one tab per screen. Phase 1 has "Find Unused Reports" (which includes the delete flow). Phase 2
  adds "Move Reports" and Phase 3 adds "Folder Sharing".
- **Tabs:** each tab opens a Lightning app page that holds the LWC for that screen.
- **Access:** the `Report_Manager_Admin` permission set makes the app and tabs visible. Users without it do not
  see the app.
- **Deploys with everything else:** the app, tabs, app pages and permission set are part of the same source
  deploy, so one command installs the whole feature.
- **Mockups:** the Phase 1 mockups show the content of the tab. The app shell (App Launcher entry and
  navigation bar) is standard Salesforce and is not mocked.

## 7. Access and safety

- One permission set, `Report_Manager_Admin`, controls who can open the app and use its Apex classes.
- The app only acts on reports and folders the signed-in user can see. The change itself (delete, move, share)
  runs as the **Run As** user set on the connection, so someone with the permission set can make changes their own
  profile would not allow. **Give the permission set only to admins.**
- Every destructive action has a preview, and delete has a CSV backup plus a typed confirmation.
- No data leaves the org. Nothing is sent to external services.

## 8. Technical approach

- **Screens:** Lightning Web Components, on app pages inside the Report Manager Lightning app (see 6a).
- **Server side:** Apex classes. Reading is done with SOQL on the `Report` and `Folder` objects.
- **Changes** (delete, move, share): the Salesforce Analytics REST API, called from Apex back to the same org
  through a Named Credential. Apex DML cannot delete or move reports directly.
  - Delete: `DELETE /services/data/vXX.X/analytics/reports/{id}`
  - Move: `PATCH /services/data/vXX.X/analytics/reports/{id}` with a new folder
  - Share: the Analytics folders sharing endpoints
- **Large batches:** the screen sends reports in batches of 25, one call after another. That keeps every call far
  below the callout limit, shows real progress, and lets the admin stop. There is no background job to lose
  track of. The trade-off is that closing the page mid-run stops the run, and the results list shows what was left.
- **Install:** SFDX source deploy for now. An unmanaged package link can come later.
- **Tests:** Apex tests with callout mocks, and Jest tests for the LWCs.
- **Code quality rules:**
  - Salesforce Code Analyzer runs before every push and on GitHub. The latest findings are kept in
    [`docs/code-analyzer/`](code-analyzer/).
  - **Every Severity 1 (critical) and Severity 2 (high) finding must be resolved.** They cannot be accepted or
    deferred. A push is blocked while any remain.
  - **Apex code coverage must be at least 95%**, both overall and for each class. Tests are run in the personal
    org before every push, and a result under 95% blocks the push. The GitHub check cannot run org tests, so
    coverage is enforced locally and the latest result is kept in [`docs/test-coverage/`](test-coverage/).

## 9. Risks and open questions

| Item                                                                                                    | Plan                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Named Credential callout back to the same org may behave differently in a Developer Edition org     | Spike done, see [SPIKE.md](SPIKE.md). Proven in a Developer Edition org: an Apex callout to the Analytics API through an OAuth client credentials Named Credential returned HTTP 200 (see [NAMED-CREDENTIAL-SETUP.md](NAMED-CREDENTIAL-SETUP.md)). A real delete through it also worked, and a made-up report id produced a clear "not found" result without affecting the rest |
| Reports in other people's private folders may not be visible to the admin running the tool              | Check which permission is needed (for example View All Data) and document it                                                                                                                                                                                                                                                                                                    |
| Some report types or formats may not be deletable through the API                                       | Test with a few types; show a clear failure reason in the results                                                                                                                                                                                                                                                                                                               |
| The "last run" date may not be updated by every kind of use (API runs, scheduled runs, embedded charts) | Confirm what the field covers and say so in the screen's help text                                                                                                                                                                                                                                                                                                              |
| Moving a report may break links someone saved                                                           | The spike showed the id is kept, so links by id still work. It also showed the move resets the last-run date (see [SPIKE-MOVE.md](SPIKE-MOVE.md))                                                                                                                                                                                                                               |

## 10. Success measures

- An admin can find, back up and delete 100 unused reports in under five minutes.
- Phase 1 works end to end in the Developer Edition org, with Apex tests passing, and the Report Manager app
  opens from the App Launcher for a user with the permission set.
- Code Analyzer shows no Severity 1 or Severity 2 findings.
- Apex code coverage is at least 95% overall and for every class.

## 11. Out of scope for now / later ideas

- Dashboards (same four features).
- Report usage trends over time.
- Scheduled clean-up reminders.
