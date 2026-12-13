import { randomUUID } from "node:crypto";
import type { ServerResponse } from "node:http";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { idSchema } from "../shared/model.js";
import {
  workspacePatchSchema,
  type WorkspaceRequest,
} from "../shared/workspace.js";

const response = z
  .object({
    requestId: z.string().uuid(),
    state: workspacePatchSchema
      .extend({
        revision: z.number().int().nonnegative(),
        playing: z.boolean(),
      })
      .optional(),
    error: z.string().max(500).optional(),
  })
  .strict();

type Workspace = {
  projectId: string;
  socket: ServerResponse;
  pending?: { id: string; finish: (result: z.infer<typeof response>) => void };
};

export function registerWorkspaces(app: FastifyInstance) {
  const editors = new Map<string, Workspace>();
  app.get("/api/workspaces", async () =>
    Array.from(editors, ([workspaceId, { projectId }]) => ({
      workspaceId,
      projectId,
    })),
  );
  app.post("/api/workspaces/:id", async (req) => {
    const workspaceId = z
      .object({ id: z.string().uuid() })
      .parse(req.params).id;
    const { projectId, patch } = z
      .object({ projectId: idSchema, patch: workspacePatchSchema })
      .strict()
      .parse(req.body);
    const editor = editors.get(workspaceId);
    if (!editor || editor.projectId !== projectId)
      throw Error(
        "That editor has closed or switched projects. List workspaces again.",
      );
    if (editor.pending)
      throw Error(
        "An editor request is already in progress. Retry after it completes.",
      );
    const requestId = randomUUID();
    const request: WorkspaceRequest = {
      workspaceId,
      requestId,
      projectId,
      patch,
    };
    const { promise, resolve } =
      Promise.withResolvers<z.infer<typeof response>>();
    editor.pending = { id: requestId, finish: resolve };
    const timer = setTimeout(
      () =>
        resolve({
          requestId,
          error:
            "The editor did not confirm the request. Check the workspace before retrying.",
        }),
      5000,
    );
    try {
      editor.socket.write(
        "event: workspace\ndata: " + JSON.stringify(request) + "\n\n",
      );
      const result = await promise;
      if (result.error || !result.state)
        throw Error(result.error || "The editor did not report its state.");
      return { workspaceId, projectId, ...result.state };
    } finally {
      clearTimeout(timer);
      editor.pending = undefined;
    }
  });
  app.post("/api/workspaces/:id/reply", async (req) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
    const message = response.parse(req.body);
    const pending = editors.get(id)?.pending;
    if (pending?.id === message.requestId) pending.finish(message);
    return { received: pending?.id === message.requestId };
  });
  return (projectId: string, socket: ServerResponse) => {
    const id = randomUUID(),
      editor: Workspace = { projectId, socket };
    editors.set(id, editor);
    socket.once("close", () => {
      editors.delete(id);
      editor.pending?.finish({
        requestId: editor.pending.id,
        error: "The editor disconnected before confirming the request.",
      });
    });
  };
}
