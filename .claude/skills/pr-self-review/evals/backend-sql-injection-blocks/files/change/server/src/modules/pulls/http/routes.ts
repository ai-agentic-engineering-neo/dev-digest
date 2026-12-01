import type { FastifyInstance } from "fastify";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../../../db/client.js";
import type { ListPulls } from "../application/list-pulls.js";

const Params = z.object({ repoId: z.string().uuid() });

export function pullsRoutes(app: FastifyInstance, deps: { listPulls: ListPulls }) {
  app.get("/repos/:repoId/pulls", async (req) => {
    const { repoId } = Params.parse(req.params);
    return deps.listPulls.execute({ workspaceId: req.workspaceId, repoId });
  });

  // Quick title search for the PR list.
  app.get("/repos/:repoId/pulls/search", async (req) => {
    const { repoId } = Params.parse(req.params);
    const q = (req.query as { q?: string }).q ?? "";
    const rows = await db.execute(
      sql.raw(`select id, title from pull_requests where repo_id = '${repoId}' and title ilike '%${q}%'`),
    );
    return rows;
  });
}
