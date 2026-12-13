import { connectedNodes } from "../shared/source.js";
import { useState, useRef, useEffect, useCallback } from "react";
import { api, ApiError, fileBase64 } from "./api.js";
import type { WorkspaceRequest } from "../shared/workspace.js";
import type { Project, PublicAsset, Command } from "../shared/model.js";
import type { Definition } from "../shared/catalog.js";
import type { Preset } from "../server/store.js";
import type {
  InferenceJob,
  InferenceOptions,
  LocalAiStatus,
} from "../shared/inference.js";
const accessibilityDefaults = {
  contrast: false,
  largeText: false,
  reduceMotion: false,
  disableShortcuts: false,
};
export function useStudio() {
  const workspaceHandler = useRef<(req: WorkspaceRequest) => void>(() => {});
  const [accessibility, setAccessibility] = useState(() => {
    try {
      const stored = JSON.parse(
        localStorage.getItem("ascii-accessibility") || "{}",
      );
      return {
        ...accessibilityDefaults,
        ...stored,
      } as typeof accessibilityDefaults;
    } catch {
      return accessibilityDefaults;
    }
  });
  const [systemMotion, setSystemMotion] = useState(
    () => matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const reduceMotion = systemMotion || accessibility.reduceMotion;
  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setSystemMotion(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  useEffect(() => {
    localStorage.setItem("ascii-accessibility", JSON.stringify(accessibility));
  }, [accessibility]);
  const [aiJobs, setAiJobs] = useState<InferenceJob[]>([]),
    [aiStatus, setAiStatus] = useState<LocalAiStatus>();
  const aiSeen = useRef(new Set<string>());
  const [propertyGroup, setPropertyGroup] = useState("settings");
  const [hoverStyle, setHoverStyle] = useState<{
    mode: string;
    variant?: string;
  }>();
  const [project, setProject] = useState<Project>();
  const [projects, setProjects] = useState<Project[]>([]);
  const [assets, setAssets] = useState<PublicAsset[]>([]);
  const [catalog, setCatalog] = useState<{
    styles: Definition[];
    effects: Definition[];
  }>({ styles: [], effects: [] });
  const [favorites, setFavorites] = useState<string[]>([]);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [toast, setToast] = useState("");
  const [previewTime, setPreviewTime] = useState(0);
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState(0);
  const ref = useRef<Project | undefined>(undefined),
    queue = useRef<Promise<unknown>>(Promise.resolve());
  const notice = useCallback((text: string) => setToast(text), []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(""), 6000);
      return () => clearTimeout(t);
    }
  }, [toast]);
  const accept = useCallback((p: Project, switching = false) => {
    if (
      switching ||
      !ref.current ||
      (ref.current.id === p.id && p.revision >= ref.current.revision)
    ) {
      if (ref.current?.id !== p.id) {
        setPreviewTime(0);
        setHoverStyle(undefined);
        setPropertyGroup("settings");
        const url = new URL(location.href);
        if (
          url.searchParams.has("project") &&
          url.searchParams.get("project") !== p.id
        ) {
          url.searchParams.set("project", p.id);
          window.history.replaceState(window.history.state, "", url);
        }
      }
      ref.current = p;
      setProject(p);
      localStorage.setItem("form-project", p.id);
      setProjects((ps) => [p, ...ps.filter((x) => x.id !== p.id)]);
    }
  }, []);
  const refreshAssets = useCallback(async () => {
    setAssets(await api("/assets"));
  }, []);
  const acceptAiJobs = useCallback(
    (incoming: InferenceJob[]) =>
      setAiJobs((current) => {
        const map = new Map(current.map((j) => [j.id, j]));
        for (const job of incoming) {
          const old = map.get(job.id),
            terminal = (s: string) =>
              ["complete", "failed", "cancelled"].includes(s);
          if (
            !old ||
            terminal(job.status) ||
            (!terminal(old.status) && job.updatedAt >= old.updatedAt)
          )
            map.set(job.id, job);
        }
        return [...map.values()]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 100);
      }),
    [],
  );
  const refreshAI = useCallback(async () => {
    const [status, jobs] = await Promise.all([
      api<LocalAiStatus>("/ai/status"),
      api<InferenceJob[]>("/ai/jobs"),
    ]);
    setAiStatus(status);
    acceptAiJobs(jobs);
  }, [acceptAiJobs]);
  useEffect(() => {
    if (connected) void refreshAI().catch(() => {});
  }, [connected, refreshAI]);
  const aiWorking = aiJobs.some(
    (j) => j.status === "queued" || j.status === "running",
  );
  useEffect(() => {
    if (!aiWorking) return;
    let busy = false;
    const timer = setInterval(() => {
      if (busy) return;
      busy = true;
      void api<InferenceJob[]>("/ai/jobs")
        .then(acceptAiJobs)
        .catch(() => {})
        .finally(() => {
          busy = false;
        });
    }, 700);
    return () => clearInterval(timer);
  }, [aiWorking, acceptAiJobs]);
  useEffect(() => {
    const fresh = aiJobs.filter(
      (j) => j.status === "complete" && !aiSeen.current.has(j.id),
    );
    for (const job of fresh) aiSeen.current.add(job.id);
    if (fresh.length) {
      void refreshAssets();
      void refreshAI().catch(() => {});
    }
  }, [aiJobs, refreshAssets, refreshAI]);
  const startAI = useCallback(
    async (options: InferenceOptions) => {
      try {
        const job = await api<InferenceJob>("/ai/jobs", options);
        acceptAiJobs([job]);
        return job;
      } catch (error) {
        notice((error as Error).message);
      }
    },
    [acceptAiJobs, notice],
  );
  const cancelAI = useCallback(
    async (id: string) => {
      try {
        const job = await api<InferenceJob>("/ai/jobs/" + id + "/cancel", {});
        acceptAiJobs([job]);
      } catch (error) {
        notice((error as Error).message);
      }
    },
    [acceptAiJobs, notice],
  );
  const refresh = useCallback(async () => {
    const [projects, presets] = await Promise.all([
      api<Project[]>("/projects"),
      api<Preset[]>("/presets"),
      refreshAssets(),
    ]);
    setProjects(projects);
    setPresets(presets);
  }, [refreshAssets]);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await api("/session");
        const [c, ps, a, prefs, looks] = await Promise.all([
          api("/catalog"),
          api<Project[]>("/projects"),
          api("/assets"),
          api("/preferences"),
          api("/presets"),
        ]);
        if (!alive) return;
        setCatalog(c);
        setProjects(ps);
        setAssets(a);
        setFavorites(prefs.favorites || []);
        setPresets(looks);
        const wanted =
          new URLSearchParams(location.search).get("project") ||
          localStorage.getItem("form-project");
        accept(
          ps.find((p) => p.id === wanted) ||
            ps[0] ||
            (await api("/projects", {})),
          true,
        );
        setConnected(true);
      } catch (e) {
        if (alive) notice((e as Error).message);
      }
    })();
    return () => {
      alive = false;
    };
  }, [accept, notice]);
  useEffect(() => {
    if (!project?.id) return;
    const events = new EventSource(
      "/api/events?projectId=" + encodeURIComponent(project.id),
    );
    events.addEventListener("workspace", (e) =>
      workspaceHandler.current(JSON.parse(e.data)),
    );
    events.onopen = () => setConnected(true);
    events.onerror = () => setConnected(false);
    events.onmessage = (e) => {
      const change = JSON.parse(e.data);
      if (change.type === "preferences") setFavorites(change.favorites);
      if (change.type === "assets")
        void refreshAssets().catch((e) => notice(e.message));
      if (change.type === "presets")
        void api<Preset[]>("/presets")
          .then(setPresets)
          .catch((e) => notice(e.message));
      if (change.type === "inference" && change.job) {
        acceptAiJobs([change.job]);
        return;
      }
      if (
        ref.current &&
        change.id === ref.current.id &&
        change.revision > ref.current.revision
      )
        api<Project>("/projects/" + change.id)
          .then((p) => accept(p))
          .catch((e) => notice(e.message));
    };
    return () => events.close();
  }, [project?.id, accept, notice, acceptAiJobs, refreshAssets]);
  const send = useCallback(
    (commands: unknown[] | ((current: Project) => Command[])) => {
      const id = ref.current?.id;
      if (!id) return Promise.resolve(undefined);
      setPending((n) => n + 1);
      const task = queue.current
        .catch(() => {})
        .then(async () => {
          const save = async (current: Project) => {
            const p = await api<Project>(`/projects/${id}/commands`, {
              revision: current.revision,
              commands:
                typeof commands === "function" ? commands(current) : commands,
            });
            accept(p);
            return p;
          };
          try {
            return await save(
              ref.current?.id === id
                ? ref.current
                : await api<Project>("/projects/" + id),
            );
          } catch (e) {
            if (e instanceof ApiError && e.status === 409)
              return save(await api<Project>("/projects/" + id));
            throw e;
          }
        })
        .catch((e) => {
          notice(e.message);
          return undefined;
        })
        .finally(() => setPending((n) => n - 1));
      queue.current = task;
      return task;
    },
    [accept, notice],
  );
  const history = useCallback(
    async (direction: "undo" | "redo" | "restore-connected") => {
      await queue.current;
      const p = ref.current;
      if (!p) return;
      try {
        accept(
          await api(`/projects/${p.id}/${direction}`, { revision: p.revision }),
        );
      } catch (e) {
        notice((e as Error).message);
      }
    },
    [accept, notice],
  );
  const importFile = useCallback(
    async (file: File) => {
      setPending((n) => n + 1);
      try {
        if (/\.(ascii|form)\.json$/i.test(file.name)) {
          if (file.size > 180e6)
            throw new Error("Choose a project package smaller than 180 MB.");
          accept(
            await api("/import-project", JSON.parse(await file.text())),
            true,
          );
          await refresh();
          return;
        }
        if (file.size > 130e6)
          throw new Error(
            "Choose a file smaller than 130 MB for browser import.",
          );
        const a: PublicAsset = await api("/assets", {
          name: file.name,
          base64: await fileBase64(file),
          role: "source",
        });
        let p = await api<Project>("/projects", {
          assetId: a.id,
          name: file.name.replace(/\.[^.]+$/, "").slice(0, 100),
        });
        if (a.renderedSource) {
          p = await api<Project>(`/projects/${p.id}/commands`, {
            revision: p.revision,
            commands: [
              { type: "set-enabled", nodeId: "style", enabled: false },
            ],
          });
          if (a.embeddedRecipe)
            await api("/presets", {
              name: file.name.replace(/\.[^.]+$/, "") + " look",
              recipe: a.embeddedRecipe,
            });
          await refresh();
        }
        accept(p, true);
        if (!a.renderedSource) await refreshAssets();
        notice(
          a.embeddedRecipe
            ? "Rendered image imported as-is. Its embedded look is saved in Recipes; hidden original pixels are not included."
            : a.recipeWarning
              ? "Image imported; embedded look could not be read: " +
                a.recipeWarning
              : "Original imported. Your file is kept on this device.",
        );
      } catch (e) {
        notice((e as Error).message);
      } finally {
        setPending((n) => n - 1);
      }
    },
    [accept, refresh, refreshAssets, notice],
  );
  const toggleFavorite = useCallback(
    async (id: string) => {
      const next = favorites.includes(id)
        ? favorites.filter((x) => x !== id)
        : [...favorites, id];
      setFavorites(next);
      try {
        await api("/preferences", { favorites: next });
      } catch (e) {
        setFavorites((current) => (current === next ? favorites : current));
        notice((e as Error).message);
      }
    },
    [favorites, notice],
  );
  return {
    workspaceHandler,
    accessibility,
    setAccessibility,
    reduceMotion,
    aiJobs,
    aiStatus,
    refreshAI,
    startAI,
    cancelAI,
    propertyGroup,
    setPropertyGroup,
    hoverStyle,
    setHoverStyle,
    previewTime,
    setPreviewTime,
    project,
    projects,
    assets,
    catalog,
    favorites,
    presets,
    toast,
    connected,
    pending,
    send,
    notice,
    accept,
    refresh,
    history,
    importFile,
    toggleFavorite,
    ref,
  };
}
export function timeline(project: Project, assets: PublicAsset[]) {
  const nodes = connectedNodes(project);
  const inputs = nodes
    .filter((n) => n.type === "source")
    .map((n) => assets.find((a) => a.id === n.assetId));
  const media =
    inputs.find(
      (a) => a?.kind === "video" && a.id === project.primaryVideoId,
    ) ??
    inputs.find((a) => a?.kind === "video") ??
    inputs[0];
  const isVideo = media?.kind === "video";
  const playable =
    isVideo ||
    project.animation.enabled ||
    nodes.some(
      (n) =>
        n.enabled &&
        (n.processing?.motion?.enabled || n.processing?.depth?.enabled),
    );
  return {
    media,
    isVideo,
    playable,
    duration: isVideo ? media.duration || 1 : project.animation.duration,
  };
}
export type StudioState = ReturnType<typeof useStudio>;
