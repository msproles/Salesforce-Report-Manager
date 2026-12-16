# Phase 3 spike: how folder sharing behaves

Date: 2026-12-16
Org: personal Developer Edition org. Calls were made from Apex through the `Report_Manager_Self` named credential
against disposable test folders and a test group. All test shares were removed afterwards.

## The calls

All under `/services/data/v68.0/folders/{folderId}`.

| Action                    | Call                                                                        | Success |
| ------------------------- | --------------------------------------------------------------------------- | ------- |
| List shares               | `GET /shares`                                                               | 200     |
| Add one or more shares    | `POST /shares` with `{"shares":[{"accessType","shareType","shareWithId"}]}` | 201     |
| Change a level            | `PATCH /shares/{shareId}` with `accessType`, `shareType` and `shareWithId`  | 200     |
| Remove a share            | `DELETE /shares/{shareId}`                                                  | 204     |
| Find people to share with | `GET /share-recipients?shareType=Group&searchTerm=...`                      | 200     |

## What we saw

- Requests use `shareWithId`. Responses use `sharedWithId`.
- The access levels are `view`, `edit` and `manage`.
- Sharing again with someone who already has a share returns 409 ("Folder is already shared with entity"), even
  with a different level. Changing a level needs `PATCH`, with the recipient repeated in the body.
- Roles and groups work. `roleAndSubordinates` is stored as `roleandsubordinatesinternal`.
- A folder set to Public had an **empty** share list. Public access is a separate folder setting. These calls do
  not show it or change it.
- The top-level Public Reports folder has no sharing (`INVALID_ID_FIELD` for the org id).
- A built-in folder (Einstein Bot Reports) accepted a share.
- A malformed id anywhere in one `POST` rejected the whole request.

## Checked while building

- Sharing with a single user works.
- A role and "role and subordinates" on the same role are two separate shares.
- `share-recipients` returned public groups but no users or roles, so the app searches those records itself.

## Not tested

- Running as a non-admin, or on a folder the caller cannot manage.
- Removing the access of the person doing the removing.
