# Salesforce Report Manager

A Lightning app for Salesforce admins to find unused reports and clean them up in bulk (delete, move, folder
sharing). Requirements are in `docs/PRD.md`. Read it before building anything.

## Rules

- **Org:** build and test only in the personal Developer Edition org, alias `SprolesDev`. Always pass
  `--target-org SprolesDev`. Never connect to or use any other org.
- **No employer references:** never mention any current or former employer, or its products, anywhere in this
  repo (code, docs, comments, commit messages, branch names).
- **Mockups first:** every Lightning Web Component screen needs a mockup in `docs/mockups/` that Michael approves
  before it is built.
- **Code Analyzer:** every Severity 1 (critical) and Severity 2 (high) finding must be resolved before pushing.
  They cannot be accepted or deferred. Keep the latest report in `docs/code-analyzer/`.
- **Apex coverage:** at least 95%, overall and for each class. Latest result lives in `docs/test-coverage/`.
- **Pull requests only:** never push to `main`. Work on a branch, push the branch, and open a pull request for
  Michael to review and merge. Never merge it yourself. Never force-push.
- **Ask before pushing:** show the commit and push commands and wait for a yes.
- **Plain writing:** short, clear sentences. No filler words like "leverage", "seamless" or "robust".
- **Only real features:** do not describe anything in docs as built until it is built and tested.
- **Screen to Apex:** do not pass a custom object to an `@AuraEnabled` method; its fields arrived empty. Send simple
  values, lists, or JSON text. Apex and Jest tests each check one side only, so confirm every screen action by hand.
- **Check screens in the org:** Jest tests do not cover the app page. Components on a Lightning page are named
  `c:componentName` (a bare name deploys but renders nothing). After deploying a screen, have Michael open it.
- **No secrets:** never commit credentials, tokens or auth URLs.

## Commands

```
sf project deploy start --source-dir force-app --target-org SprolesDev
sf apex run test --test-level RunLocalTests --code-coverage --target-org SprolesDev
sf code-analyzer run --workspace force-app --severity-threshold 2
npm run lint         # screen code
npm run test:unit    # screen (Jest) tests
sf project deploy start --source-dir test-data --target-org SprolesDev   # disposable test reports
npm install          # one time, turns on the pre-push hook
```

## Layout

- `force-app/main/default/` Salesforce source (Apex, LWC, app, tabs, permission set)
- `docs/PRD.md` requirements. `docs/mockups/` approved screen mockups.
- `docs/code-analyzer/` and `docs/test-coverage/` latest quality reports
- `.husky/pre-push` runs Code Analyzer and the coverage check. `.github/workflows/` runs Code Analyzer on GitHub.

## Design standards

Shared standards live in https://github.com/msproles/design-standards.

@~/GitHub/design-standards/CLAUDE.md

Color palette: not chosen
