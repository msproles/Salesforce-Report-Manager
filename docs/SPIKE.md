# Phase 1 spike: what the org allows

Date: 2026-12-11
Org: personal Developer Edition org (read-only checks, nothing was changed)

## Reading reports: works

A SOQL query on `Report` returns every field Phase 1 needs:

| Need        | Field                                                 | Notes                                                                                                                                      |
| ----------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Name, id    | `Id`, `Name`, `DeveloperName`                         |                                                                                                                                            |
| Last run    | `LastRunDate`                                         | `null` for reports that have never been run, so "include never run" is a real case                                                         |
| Last viewed | `LastViewedDate`, `LastReferencedDate`                | Also `null` when never used                                                                                                                |
| Created by  | `CreatedById`, `CreatedBy.IsActive`, `CreatedBy.Name` | Supports the "created by an inactive user" filter                                                                                          |
| Folder      | `FolderName`, `OwnerId`                               | `OwnerId` is the **folder** id, not a user. For the top-level "Public Reports" folder it is the org id, so folder lookups must handle that |
| Type        | `Format`                                              | Tabular, Summary, Matrix, Joined                                                                                                           |

## Analytics REST API: reachable

With a normal API login, these read-only calls worked:

- `GET /services/data/v68.0/analytics/reports/{id}/describe`
- `GET /services/data/v68.0/folders`

So the API is enabled in a Developer Edition org. Delete, move and sharing calls were not run (they change data).

## Apex callouts to the same org: needs setup

Apex cannot delete or move reports with DML, so Phase 1b needs the Analytics REST API from Apex. The org has
no Named Credentials and no Auth Providers yet, so there is nothing for Apex to authenticate with.

Why not the user's session id: `UserInfo.getSessionId()` does not give a usable API session from Lightning
components or from background (Queueable) jobs, and bulk delete needs the Queueable.

Plan: an OAuth login back to the same org, through an Auth Provider, an External Credential and a Named
Credential. The consumer key and secret come from an app set up in the org, and they are entered in Setup by
Michael. They are never stored in this repo.

## Test data gap

The org has no inactive users, and its reports are all sample reports that were never run. To test the filters
properly we need:

- at least one deactivated user who owns a few test reports
- reports with a mix of last-run dates (a report's last run date can't be set directly, so some will be new)

## Decision needed

Set up the OAuth Named Credential in the personal org (steps in the pull request), then build and test the
delete, move and share callouts against it.
