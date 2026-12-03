# V3 test results

| Check | Result |
|---|---|
| `npm test` | 22 passed, including event paging, filtering, partial-file isolation and digest checks. |
| `npm run test:db` | Nine existing migrations replayed in isolated PGlite. Existing social, permission and Calendar tests passed. |
| `npm run typecheck`, `npm run lint`, `git diff --check` | Passed. |
| Local Calendar browser fixture | Actual Next handlers, Chromium and FFmpeg worker exercised against isolated HTTP auth and data fixtures. Verified duplicate queue acceptance without duplicate work, authorization, three shot events, preview availability, consistent acknowledgment hash, Inspector display, JSONL equality and sanitized asset failure. Initial Chromium invocation failed because its library search path omitted existing workspace dependencies. Rerun with the workspace libraries passed. |
| Hosted read-only count query | Verified 14 tables and nine migrations. First count query referenced an incorrect connection field, then the corrected query returned all counts in the audit. |
| Hosted owner browser, provider verification, new database advisors, professional trials | Pending. No hosted migration changes. |

Successful local fixture worker wall times were 4.81 and 3.83 seconds. Energy and GPU cost were unmeasured. Paid provider spend for this work was $0.
