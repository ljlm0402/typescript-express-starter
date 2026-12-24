import { createHash } from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Routes } from '@interfaces/routes.interface';
import {
  readJobResult,
  readJobStatusChecked,
  requestJobChecked,
} from '../../forecast-worker/first-job/client.mjs';

type Plan = { owner: string; revision: string; stock: number };

// The host authorizes this action and loads the approved plan from its own records.
export function forecastRoute(loadPlan: (req: Request) => Promise<Plan | null>): Routes {
  const router = Router();

  router.route('/').post(handle).get(handle);

  async function handle(req: Request, res: Response) {
    res.set('Cache-Control', 'private, no-store');
    const plan = await loadPlan(req);
    if (!plan) return res.sendStatus(403);

    const { owner, revision, stock } = plan;
    if (!owner || !revision || !Number.isInteger(stock) || stock < 0 || stock > 10_000) {
      return res.sendStatus(422);
    }

    const id = createHash('sha256')
      .update(JSON.stringify(['forecast', owner, revision]))
      .digest('hex');
    const input = Buffer.from(JSON.stringify({ seed: 2026, stock, trials: 1_000_000 }));
    const save = req.method === 'POST';
    const reply = save ? await requestJobChecked(id, input) : await readJobStatusChecked(id, input);
    if (!reply.ok) {
      return res.status(reply.outcome === 'conflict' ? 409 : 503).json({ error: reply.outcome });
    }

    const { receipt } = reply;
    const { status } = receipt;
    if (save) {
      return res
        .location(req.baseUrl)
        .status(status === 'pending' ? 202 : 200)
        .json({ id, status });
    }
    if (receipt.status === 'pending') return res.json({ id, status });
    const result = await readJobResult(receipt);
    if (!result.ok) return res.status(503).json({ error: result.outcome });
    return res.json({ id, status, result: result.value });
  }

  return { path: '/forecast', router };
}
