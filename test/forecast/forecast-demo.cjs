const assert = require('node:assert/strict');
const { once } = require('node:events');
const App = require('./dist/app').default;
const { forecastRoute } = require('./dist/routes/forecast.route');

async function main(action) {
  assert.ok(['save', 'check'].includes(action), 'Use save or check');
  // One shared, synthetic plan for this loopback test only.
  const plan = { owner: 'demo', revision: 'winter-1', stock: 350 };
  let approved = plan;
  const app = new App([forecastRoute(async () => approved)]);
  const server = app.getServer().listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const { address, port } = server.address();
    assert.equal(address, '127.0.0.1');
    const path = `/api/v1/forecast/${encodeURIComponent(plan.revision)}`;
    const url = `http://${address}:${port}${path}`;
    if (action === 'save') {
      const saved = await fetch(url, { method: 'POST' });
      assert.ok([200, 202].includes(saved.status));
      assert.equal(saved.headers.get('location'), path);
      await saved.body.cancel(); // Discard the receipt.
      return;
    }

    const response = await fetch(url);
    const body = await response.json();
    assert.equal(response.status, 200, body.error);
    assert.match(body.id, /^[a-f0-9]{64}$/);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');

    // Change the server-side record between requests. Only the saved plan should match.
    approved = { ...plan, stock: 200 };
    const changed = await fetch(url);
    assert.equal(changed.status, 409);
    assert.deepEqual(await changed.json(), { error: 'conflict' });

    // An old tab must neither read nor submit the newly approved revision.
    approved = { ...plan, revision: 'spring-2' };
    for (const method of ['GET', 'POST']) {
      const stale = await fetch(url, { method });
      assert.equal(stale.status, 409);
      assert.deepEqual(await stale.json(), { error: 'conflict' });
    }
    const fresh = await fetch(new URL(approved.revision, url));
    assert.equal(fresh.status, 503);
    assert.deepEqual(await fresh.json(), { error: 'unknown' });

    approved = { ...plan, revision: '..' };
    const invalid = await fetch(url, { method: 'POST' });
    assert.equal(invalid.status, 422);
    await invalid.body.cancel();

    approved = { ...plan, owner: 'other' };
    const other = await fetch(url);
    assert.equal(other.status, 503);
    assert.deepEqual(await other.json(), { error: 'unknown' });

    approved = null;
    const denied = await fetch(url);
    assert.equal(denied.status, 403);
    await denied.body.cancel();

    if (body.status === 'pending') {
      console.log(`node forecast-worker/first-job/worker.mjs work-next --id ${body.id}`);
    } else {
      assert.equal(body.status, 'succeeded');
      assert.deepEqual(body.result, { trials: 1000000, stockouts: 64236, totalShortfall: 946868 });
      console.log(body.result);
    }
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

main(process.argv[2]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
