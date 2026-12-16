# Salesforce Report Manager

Helps Salesforce admins find reports nobody uses and clean them up in bulk.

![Find Unused Reports, with three reports selected for bulk delete](docs/screenshots/find-unused-reports.png)

## Screenshots

**Move reports** from one folder to another in bulk:

![Move Reports, listing the reports in the source folder](docs/screenshots/move-reports.png)

**Change folder sharing** for a user, role or group across several folders:

![Folder Sharing, choosing who gets access to which folders](docs/screenshots/folder-sharing.png)

**The app** in Salesforce, with a tab for each job:

![The Report Manager app and its three tabs](docs/screenshots/app.png)

## Why I built it

Every org I've worked in ends up with hundreds of reports nobody runs. People leave, their reports stay, and
folders fill up with copies and tests. Cleaning it up in Salesforce means opening reports one at a time. I wanted
one place to find the unused ones and deal with them together.

## What it does

- Find reports that haven't been run in a time frame you pick (for example, 6 months), including reports that were never run
- Find reports created by inactive users
- Bulk delete reports, with a preview, a CSV backup and a typed confirmation
- Move all the reports in one folder to another folder
- Change sharing on several report folders at once

It installs as its own Lightning app, "Report Manager", that you open from the App Launcher.

The full requirements are in [docs/PRD.md](docs/PRD.md), and the screen mockups are in [docs/mockups](docs/mockups).

## Built with

Apex · Lightning Web Components · Lightning App · Salesforce Analytics REST API

## Install

Step-by-step install instructions are not written yet. In short: set up the connection that lets Apex call the
Analytics API in your own org
([docs/NAMED-CREDENTIAL-SETUP.md](docs/NAMED-CREDENTIAL-SETUP.md)), deploy `force-app` with the Salesforce CLI, and
assign the `Report_Manager_Admin` permission set to the admins who will use it.

**Only give that permission set to admins.** Deletes, moves and sharing changes run as the admin set on the
connection, not as the person clicking.

After deploying a new version, reload the app with Ctrl+Shift+R. Salesforce caches screen code, and an old screen can
fail against new Apex. If you rename your org's My Domain, update the connection (see the setup guide).

## Status

Phase 1 works. You can search for unused reports by time frame, folder and inactive creators, then delete the ones
you pick: preview, CSV backup, typed confirmation, and a results list. Deletes run 25 at a time with a progress
bar and a Stop button.

Phase 2 works too. The Move Reports screen moves reports from one folder to another, 10 at a time. Salesforce resets
a report's last-run date when it is moved ([details](docs/SPIKE-MOVE.md)), so the screen warns about that and has
you download the old dates first.

Phase 3 works as well. The Folder Sharing screen gives, changes or removes one user's, role's or group's access on
several folders at once, after showing the before and after for each ([test results](docs/SPIKE-SHARING.md)).

| Phase | What                              | Status                                  |
| ----- | --------------------------------- | --------------------------------------- |
| 1     | Find unused reports, bulk delete  | Done. Tested in a Developer Edition org |
| 2     | Bulk move reports between folders | Done. Tested in a Developer Edition org |
| 3     | Bulk change folder sharing        | Done. Tested in a Developer Edition org |

Dashboards are a possible later addition.

## Code quality

Salesforce Code Analyzer runs before every push and on GitHub. Every critical and high finding must be resolved.
The latest findings are in [docs/code-analyzer/FINDINGS.md](docs/code-analyzer/FINDINGS.md).

Apex code coverage must be at least 95%, overall and for every class.

## About

Built by Michael Sproles, 6x Salesforce Certified.
[LinkedIn](https://www.linkedin.com/in/michaelsproles/) · [Trailhead](https://www.salesforce.com/trailblazer/msproles)
