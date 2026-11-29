import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { ListPulls } from "../application/list-pulls.js";

const Params = z.object({ repoId: z.string().uuid() });

export function pullsRoutes(app: FastifyInstance, deps: { listPulls: ListPulls }) {
  app.get("/repos/:repoId/pulls", async (req) => {
    const { repoId } = Params.parse(req.params);
    return deps.listPulls.execute({ workspaceId: req.workspaceId, repoId });
  });
}
