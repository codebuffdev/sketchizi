# GitHub repository authorization (Phase 1)

This is deliberately separate from GitHub sign-in. The signed-in Sketchizi identity is preserved; a second GitHub OAuth App is used to grant repository access.

## Render environment variables

Keep the existing GitHub login variables unchanged. Add these variables for repository authorization:

- `GITHUB_REPOSITORY_AUTHORIZATION_ENABLED=true`
- `GITHUB_REPO_CLIENT_ID=<client id for the repository-access OAuth App>`
- `GITHUB_REPO_CLIENT_SECRET=<client secret for the repository-access OAuth App>`
- `GITHUB_TOKEN_ENCRYPTION_KEY=<base64-encoded 32-byte random key>`

`PUBLIC_BASE_URL` must be the public HTTPS URL of this unified backend. The repository-access OAuth App's callback URL must be exactly `${PUBLIC_BASE_URL}/api/github/callback`.

Generate a key once with a trusted local tool, for example:

```bash
openssl rand -base64 32
```

Store the generated value only as a Render secret. Do not commit it, paste it into frontend environment variables, or rotate it without first planning how to re-encrypt existing tokens. If the key is lost, stored GitHub connections must be re-authorized.

## Permissions

The initial implementation requests `repo read:user user:email`. The `repo` OAuth scope is required to support private repositories and is broad: it grants repository access that the authorizing GitHub user already has. Do not enable this until the user-facing consent and privacy explanation are ready. If the first release should support public repositories only, change the requested scope to `public_repo read:user user:email` before deployment.

## Implemented in this phase

- Separate OAuth state and callback for repository authorization.
- The existing Sketchizi session must still be authenticated at callback time.
- OAuth state is random, stored in the server session, compared in constant time, and consumed once.
- Access tokens are encrypted with AES-256-GCM before PostgreSQL persistence.
- Connect status and disconnect endpoints are session-protected; disconnect requires CSRF.
- Tokens are never returned to the browser.

Repository listing, file browsing, and commits are intentionally not implemented in this phase.
