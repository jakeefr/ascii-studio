import { useState, type ComponentProps } from "react";
import { ImageOff, Unplug } from "lucide-react";
import type { Project } from "../shared/model.js";
import type { StudioState } from "./state.js";

export function PreviewImage({
  src,
  alt = "",
  fallback = "Preview unavailable",
  ...props
}: ComponentProps<"img"> & { fallback?: string }) {
  const [failed, setFailed] = useState<string>();
  if (!src || src === failed)
    return (
      <span className="preview-fallback">
        <ImageOff size={19} aria-hidden />
        {fallback}
      </span>
    );
  return <img {...props} src={src} alt={alt} onError={() => setFailed(src)} />;
}

// Historical artwork is explicitly labeled, never used as live output or exported.
export function DisconnectedPreview({
  project,
  studio,
  large = false,
}: {
  project: Project;
  studio?: StudioState;
  large?: boolean;
}) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <span className={"disconnected-preview" + (large ? " large" : "")}>
      {!failed && (
        <img
          src={`/api/projects/${project.id}/preview?lastConnected=true&width=${large ? 1080 : 320}&v=${project.revision}`}
          alt=""
          loading="lazy"
          onLoad={() => setReady(true)}
          onError={() => setFailed(true)}
        />
      )}
      <span className="disconnected-label">
        <Unplug size={large ? 22 : 15} aria-hidden />
        <span>{ready ? "Last connected preview" : "Output disconnected"}</span>
        {large && (
          <small>
            Connect a source in Flow
            {ready
              ? " or restore the version shown."
              : " to preview your artwork."}
          </small>
        )}
        {studio && ready && (
          <button
            type="button"
            className="nodrag"
            disabled={!!studio.pending}
            onClick={(e) => {
              e.stopPropagation();
              void studio.history("restore-connected");
            }}
          >
            Restore last connected version
          </button>
        )}
      </span>
    </span>
  );
}
