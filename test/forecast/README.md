# Test a background job across Express restarts

An inventory planner wants to know how often 350 units run out in a month.
Keep a quick calculation in the request. When the simulation needs to run
separately, this example saves the plan, returns HTTP 202 and lets a new
Express process recover the result even if the caller lost the receipt.

## Try it in a disposable project

Use Bash or Zsh and Node 24.24+ on 24.x or 26.15.1+ on 26.x. From a
checkout with the CLI dependencies installed (`pnpm install`), start the
generator in a private temporary folder.

```sh
starter="$PWD" &&
trial=$(mktemp -d) &&
cd "$trial" &&
node "$starter/bin/starter.js"
```

Choose **Quick start**, **npm**, **Express TypeScript**, the name
`stock-demo` and the **Minimal** profile. Confirm the summary. After
setup succeeds, continue in the same shell. The extra dependency provides
the local SQLite worker and its TypeScript client.

```sh
cp "$starter/test/forecast/forecast.route.ts" stock-demo/src/routes/ &&
cp "$starter/test/forecast/forecast-demo.cjs" stock-demo/ &&
cd stock-demo &&
npm install --ignore-scripts --save-exact @primitivesystemsdev/first-worker@0.18.0 &&
node node_modules/.bin/primitive-first-worker --init --forecast &&
npm run build
```

Review `forecast-worker/forecast.ts`. Leave the generated queue empty.
These commands each start the generated App on loopback, make a real
request and close the server. The first discards the receipt.

```sh
node forecast-demo.cjs save
node forecast-demo.cjs check
```

The check starts a new process and reads the same plan. It also tests
that changing the stock amount returns 409 and a second owner cannot read
the result. For a pending request, review and run the printed command
from this directory. It runs your local calculation. Run
`node forecast-demo.cjs check` again. Expect 64,236 stockouts in a million
simulated months. No hosted account or separate database server is required.

## Connect your route

Pass `forecastRoute(loadPlan)` in the routes array in `src/server.ts`. Supply
an async function that authenticates the request, authorizes the action and
returns a stored `{ owner, revision, stock }` or `null`. Keep the plan
server-side and check CSRF on cookie-authenticated POSTs. The demo uses one
synthetic plan. The default users repository resets on restart, so real
owners and approved revisions need durable application records.

Use the revision you reviewed in the URL, e.g. `POST /api/v1/forecast/winter-1`.
Give each approval its own public label of 1–80 ASCII letters, digits,
underscores or hyphens. After a lost reply, GET that same URL from the
original account. If the plan has moved on to `spring-2`, the old URL returns
409 for both requests. The check confirms the old tab left the new plan
unqueued. Changing stock under the same revision also returns 409.

Review new input before submitting a new revision. A 503 can mean the
original queue is missing or unreadable. Check it before retrying. Keep
`forecast-worker/` on one private, persistent disk outside `src` and `dist`.
