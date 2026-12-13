import { useState } from "react";
import type { StudioState } from "./state.js";
import type { GraphNode } from "../shared/model.js";
import { sourceForNode } from "../shared/source.js";
export function DepthJobControls({
  s,
  node,
}: {
  s: StudioState;
  node: GraphNode;
}) {
  const sourceNode = sourceForNode(s.project!, node.id),
    source = s.assets.find((a) => a.id === sourceNode?.assetId),
    [selected, setSelected] = useState<string>(),
    job =
      s.aiJobs.find((j) => j.id === selected) ||
      s.aiJobs.find(
        (j) =>
          j.task === "depth" &&
          j.options.task === "depth" &&
          j.options.assetId === source?.id,
      ),
    busy = job && (job.status === "queued" || job.status === "running");
  const start = async () => {
    if (!source) return;
    const next = await s.startAI(
      s.aiStatus?.depth
        ? { task: "depth", assetId: source.id }
        : { task: "prepare", kind: "depth" },
    );
    if (next) setSelected(next.id);
  };
  const valid =
    job?.options.task === "depth" && job.options.assetId === source?.id;
  return (
    <div className="depth-job-controls">
      <p className="fine-print">
        {source
          ? `Depth source: ${source.name}`
          : "Connect an image source to estimate depth."}
      </p>
      <button
        className="soft-button"
        onClick={start}
        disabled={!source || source.kind !== "image" || !!busy}
      >
        {busy
          ? "Working locally…"
          : s.aiStatus?.depth
            ? "Estimate depth"
            : "Prepare depth model"}
      </button>
      {job && (
        <>
          <div className="inference-progress">
            <span>{job.phase}</span>
            <output>{Math.round(job.progress * 100)}%</output>
          </div>
          {busy && (
            <>
              <progress value={job.progress} max="1" />
              <button className="reset-link" onClick={() => s.cancelAI(job.id)}>
                Cancel depth job
              </button>
            </>
          )}
          {job.error && (
            <p className="fine-print" role="alert">
              {job.error}
            </p>
          )}
          {job.status === "complete" && job.result?.assetId && (
            <>
              <img
                className="depth-map-preview"
                alt="Actual estimated depth map"
                src={job.result.url}
              />
              <button
                className="soft-button"
                disabled={!valid}
                onClick={() =>
                  s.send([
                    {
                      type: "set-processing",
                      nodeId: node.id,
                      settings: {
                        depth: {
                          ...node.processing?.depth,
                          enabled: true,
                          assetId: job.result!.assetId,
                          sourceHash: job.sourceHash,
                          sourceAssetId:
                            job.options.task === "depth"
                              ? job.options.assetId
                              : undefined,
                        },
                      },
                    },
                  ])
                }
              >
                Apply depth map
              </button>
              {!valid && (
                <p className="fine-print">
                  The source changed. Estimate depth for the current image.
                </p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
