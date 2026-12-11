# Salesforce Report Manager

Helps Salesforce admins find reports nobody uses and clean them up in bulk.

## Why I built it

Every org I've worked in ends up with hundreds of reports nobody runs. People leave, their reports stay, and
folders fill up with copies and tests. Cleaning it up in Salesforce means opening reports one at a time. I wanted
one place to find the unused ones and deal with them together.

## What it will do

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

Not ready yet. Install steps will be added with the first release.

One setup step is already documented: the connection that lets Apex call the Analytics API in your own org.
See [docs/NAMED-CREDENTIAL-SETUP.md](docs/NAMED-CREDENTIAL-SETUP.md).

## Status

In progress. The Report Manager app and its Find Unused Reports screen are built and tested. You can search for
unused reports by time frame, folder and inactive creators. The delete service behind bulk delete is built and
tested, but its screens are not, so for now the Delete button is switched off.

| Phase | What                              | Status                                             |
| ----- | --------------------------------- | -------------------------------------------------- |
| 1     | Find unused reports, bulk delete  | In progress: find screen done, delete screens next |
| 2     | Bulk move reports between folders | Planned                                            |
| 3     | Bulk change folder sharing        | Planned                                            |

Dashboards are a possible later addition.

## Code quality

Salesforce Code Analyzer runs before every push and on GitHub. Every critical and high finding must be resolved.
The latest findings are in [docs/code-analyzer/FINDINGS.md](docs/code-analyzer/FINDINGS.md).

Apex code coverage must be at least 95%, overall and for every class.

## About

Built by Michael Sproles, 6x Salesforce Certified.
[LinkedIn](https://www.linkedin.com/in/michaelsproles/) · [Trailhead](https://www.salesforce.com/trailblazer/msproles)
