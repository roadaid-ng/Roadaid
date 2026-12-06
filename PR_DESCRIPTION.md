**Title:** Fix trip lifecycle gaps in tracking, hand-back and cancellation

## Summary

An audit of the trip lifecycle across the API and the Expo app found one Critical and five High gaps. This PR fixes all six. The full gap table, with file:line evidence, is in `docs/TRIP_LIFECYCLE_AUDIT.md`.

- **Background location stopped after token expiry (Critical).** The provider's background location upload used the stored access token and never refreshed it. About 15 minutes after the app went to the background, every upload got a 401. The provider then dropped out of dispatch, and the customer saw "connection lost". Uploads now refresh the token and retry.
- **Realtime connections went quiet after token expiry.** They reconnected with the old token and joined without a user, so they got no events. The API now rejects an invalid token (`auth.error`, then disconnect). The app reads the current token on every reconnect and refreshes when the server disconnects it.
- **Provider hand-back escalated instead of re-matching.** If a job had been accepted more than 10 minutes earlier, handing it back escalated it straight away. The hand-back now restarts the search clock and offer count. The returning provider stays excluded.
- **Providers weren't told about cancellations.** When the customer or Operations cancelled, the job just disappeared from the provider's screen. The provider now gets a `job.cancelled` event plus an inbox/push notice. The app shows why a job ended: who cancelled it, or that it completed and for how much.
- **The customer map could show the wrong provider as live.** After a hand-back, the previous provider's last position stayed on screen as "live". The map now shows only the currently assigned provider's position.
- **The e2e journey didn't test the live flow.** `e2e:journey` now runs the default cash flow for fuel, towing and lockout:
  - live location reaching the customer
  - wrong PIN rejected
  - cash collected and a ledger that matches to the kobo
  - a 30-minute hand-back going to the next provider
  - a customer cancellation reaching the provider
  - an invalid socket token being rejected

This PR also includes UI work that was already in progress: the map-first provider job sheet, a session-restore screen, and safe-area fixes for the active trip and location picker.

## Reviewer notes

- **No migration and no new env vars.** The one API change is the additive `cancelledBy` field on `GET /provider/jobs`.
- **Socket behaviour changed.** A socket with an invalid or expired token is now disconnected instead of being left connected without a user. Sockets with no token at all still connect as before.
- **Navigation stays in-app.** Following the decision recorded in `PROGRESS.md`, there is no external turn-by-turn navigation.
- **Deferred:** Medium and Low gaps are listed in the audit doc with a reason for each.

## Test plan

- [x] `pnpm test`: API 115/115, shared 5/5
- [x] `pnpm typecheck`
- [x] `pnpm lint`
- [x] `pnpm e2e:journey` against PostgreSQL 16 + PostGIS, Redis 7 and the built API. The hand-back check fails on the old code.
- [ ] On a device: background the provider app for more than 15 minutes during a job and confirm customer tracking stays live.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
