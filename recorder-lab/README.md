# Recorder Lab

This is a deterministic, synthetic managed application for the SailPoint
Disconnected Application recorder. It does not simulate ISC or the agent.

## Run and deploy

1. Run `node scripts/build-site.mjs` from the repository root.
2. For a local preview: `python3 -m http.server 8080 --bind 127.0.0.1 --directory site`,
   then open `http://127.0.0.1:8080/recorder-lab/index.html`. For actual recording,
   use a managed-app origin permitted by your extension and reachable by the agent.
3. On the existing Render static site, use build command `node scripts/build-site.mjs`
   and publish directory `site`. The lab is available at `/recorder-lab/index.html`.
   The existing legacy portal and root route are unchanged.

Run the scenario unit checks with `node --test recorder-lab/scenarios.test.mjs`.
After building, run `node recorder-lab/browser-smoke.mjs` for a headless
Chrome smoke test of the published files. Set `CHROME_BIN` if Chrome is
not at the default macOS path or available as `chromium` on your PATH.

## Record, submit, and replay

Open the lab index, choose a scenario, and copy its full URL into the test
source's managed application URL. Each scenario is independently resettable.
Use test credentials `lab-admin` / `Fixture-only-42!` or `admin` / `admin123`
(legacy-style admin pair; same directory after sign-in). Start a fresh capture
from ISC for each operation. Compare the old and new extension builds against
the same URL and the same agent version before attributing a failure to the PR.

### Sign in and submit

- **Baseline:** Enter both credentials, click **Sign in**, and finish and
  submit the capture. There is no workflow name field. If the panel reports
  `submitCapture requires a displayName of 1 to 255 characters`, note the
  extension build and inspect the RPC at the service worker validator. Record
  only the payload key names and whether `displayName` is a string in range;
  don't attach the full recording or credentials. This fixture does not inject
  a malformed RPC or claim to reproduce that error without ISC.
- **Same input ID across pages:** Enter the username, click **Next**, enter
  the password, click **Sign in**. Both pages intentionally use the same input
  ID and name and the same button ID. Expect the recorder to recognize two
  credentials and replay the two-page sequence. Compare with **different selectors**
  to see whether selector reuse is what breaks capture.
- **Required department:** Choose **North office**, then **Continue**, before
  finishing sign-in capture. The directory cannot be reached without this
  choice. A successful submit followed by replay stalling on the dropdown is
  the compatibility regression to look for on an agent that ignores
  `literalValue`. **South office** is a deliberate negative control.

### Get Object (single account aggregation)

Record a successful `user01` search, open `LAB-001`, and map fields from
the details. Replay against `LAB-001` or `user01`, then check `no-such-user`
and `duplicate` where your ISC test setup can supply those identities.

- Exact search yields one account, with email `lab-001@example.test`.
- Missing search yields no match, not a successful read of the previous result.
- `duplicate` yields `LAB-022` and `LAB-023` with different details. Strict
  replay should reject ambiguity, not silently choose one.
- Switch between inline details, full navigation, a same-origin iframe and
  open shadow DOM. Frame and shadow modes probe what the extension supports;
  an unsupported case should report a useful error rather than appear to succeed.
- In delayed mode the old results stay visible while the next search is pending.
  Search twice quickly and verify that the final search wins. In the delayed
  detail case, capture after the new account details are rendered.

### Iterate (account aggregation)

Search with both fields blank. Map the Account ID, Username, Full name, and
Status columns. Replay should return exactly `LAB-001` through `LAB-023`,
once each, even though the last two records share a username. Map the unique
Account ID as the identity column.

- **Next** and **numbered**: five pages of 5 / 5 / 5 / 5 / 3 rows.
- **Load more**: the same grid grows from 5 to 23 rows.
- **Virtual**: scroll inside the results box; only a moving window of rows
  is in the DOM. Check IDs and counts after replay, not just the first screen.
- **None**: one grid with all 23 rows. **Empty** yields zero results;
  **error** announces the directory failure instead of returning an empty success.
- Test both native tables and ARIA grids. For Submit retry, close the ISC
  destination before submitting, then reopen it and use **Try again** where
  supported. Verify the capture is not discarded or delivered twice.

### Test Connection

Run **Review and Test → Test Connection** on the real ISC test source.
First establish a successful baseline with the VA and matching Windows agent.
Then run the separate capture and replay checks above. If you need a negative
connection control, use an intentionally wrong agent port in a separate test
source. Changing fixture HTML cannot simulate a VA-to-agent TLS, port, or
client-authentication failure.

## Coverage

The index has targeted regressions and a generated pairwise set across login,
post-login gate, async delay, grid structure, pagination, detail surface and
outcome. Empty/error combinations intentionally make downstream details or
pagination unreachable; use the normal-outcome targeted scenarios to exercise
those features. Pairwise coverage is a starting point, not a claim to cover
arbitrary applications or all interactions between three or more factors.
