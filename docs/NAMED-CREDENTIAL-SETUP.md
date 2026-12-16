# Named Credential setup

Report Manager deletes and moves reports by calling the Salesforce Analytics REST API from Apex, back into the
same org. Apex needs a login for that call. This page sets it up once per org, using the OAuth 2.0 client
credentials flow, so it also works in background jobs.

Do this before using the delete, move or sharing features. You need a System Administrator.

Replace `YOUR-DOMAIN` below with your org's My Domain, for example `https://acme-dev-ed.develop.my.salesforce.com`.

The consumer key and secret stay in Setup. Never put them in this repo, a chat, or a screenshot.

## 1. External Client App

1. Setup, then **External Client App Manager**, then **New External Client App**.
2. Name: `Report Manager Callout`. Add a contact email. Distribution state: **Local**.
3. Expand **API (Enable OAuth Settings)** and check **Enable OAuth**.
4. Callback URL: `https://login.salesforce.com/services/oauth2/callback` (required by the form, not used by this flow).
5. OAuth scope: **Manage user data via APIs (api)**.
6. Check **Enable Client Credentials Flow**, then **Create**.
7. Open the app's **Policies** tab, click **Edit**, and under OAuth policies set **Run As** to an admin user.
   The callouts run as this user, so use an admin who can see and change reports.
8. Open the **Settings** tab, then **OAuth Settings**, then **Consumer Key and Secret**. Keep this page open.

## 2. External Credential

1. Setup, then **Named Credentials**, then the **External Credentials** tab, then **New**.
2. Label: `Report Manager Self`. Name: `Report_Manager_Self`.
3. Authentication Protocol: **OAuth 2.0**.
4. Authentication Flow Type: **Client Credentials with Client Secret Flow**.
5. Identity Provider URL: `https://YOUR-DOMAIN/services/oauth2/token`
6. **Leave Scope empty.** Salesforce's token endpoint rejects a scope for this flow ("scope parameter not supported").
7. Save.
8. In **Principals**, click **New**:
   - Parameter name: `Report_Manager_Principal`
   - Identity type: **Named Principal**
   - Client ID: the Consumer Key. Client Secret: the Consumer Secret.
   - Save.

## 3. Named Credential

1. On the **Named Credentials** tab, click **New**.
2. Label: `Report Manager Self`. Name: `Report_Manager_Self`.
3. URL: `https://YOUR-DOMAIN`
4. External Credential: **Report Manager Self**.
5. Leave **Generate Authorization Header** checked. Leave the merge field options unchecked.
6. Save.

## 4. Permission set

Deploy the project, then assign the `Report_Manager_Admin` permission set to each admin who will use the app.
It grants access to the credential's principal (`Report_Manager_Self-Report_Manager_Principal`).

## 5. Check it works

Run this in the Developer Console (Debug, then Open Execute Anonymous Apex) as an assigned user:

```apex
HttpRequest req = new HttpRequest();
req.setEndpoint('callout:Report_Manager_Self/services/data/v68.0/folders?pageSize=1');
req.setMethod('GET');
HttpResponse res = new Http().send(req);
System.debug(res.getStatusCode() + ' ' + res.getBody().left(200));
```

Open the debug log. You want `200` and a folder in the body.

## Common errors

**"Salesforce returned status 301"** means your org's My Domain changed after this was set up. Update the address in
both places: the **URL** on the Named Credential, and the **Identity Provider URL** on the External Credential. Check
that the principal still has its Client ID and Secret afterwards.

| Message                                                           | Fix                                                                                                       |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| We couldn't access the credential(s)                              | The user doesn't have the `Report_Manager_Admin` permission set, or the External Credential name is wrong |
| Unable to fetch the OAuth token ... scope parameter not supported | Clear the Scope field on the External Credential                                                          |
| Unable to fetch the OAuth token ... invalid_client                | The Client ID or Secret on the principal is wrong. Re-enter them                                          |
| Unable to fetch the OAuth token ... other errors                  | Check that Client Credentials Flow is enabled on the app and that a Run As user is set                    |
