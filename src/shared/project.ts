import {
  baseAnimation,
  baseCrop,
  baseText,
  BLEND_MODES,
  commandSchema,
  projectSchema,
  type Project,
  type Command,
  type GraphNode,
} from "./model.js";
import { styleById, effectById, validateParams } from "./catalog.js";
import { processingSchema } from "./processing.js";
import { baseShape } from "./shapes.js";
import { GLYPH_STYLE_IDS, LEGACY_GLYPH_KEYS } from "./glyph-presets.js";
import { connectedNodes } from "./source.js";
export function selectStyleCommands(
  p: Project,
  mode: string,
  params: Record<string, string | number | boolean> = {},
  selectedId?: string,
): { nodeId: string; commands: Command[] } {
  const d = styleById(mode),
    existing =
      p.nodes.find((n) => n.id === selectedId && n.type === "style") ||
      connectedNodes(p).find((n) => n.type === "style");
  let id = existing?.id;
  const commands: Command[] = [];
  if (!id) {
    const incoming = p.edges.find((e) => e.target === p.outputId);
    if (!incoming)
      throw Error("Connect an input to this output before choosing a style");
    id = "style-" + crypto.randomUUID().slice(0, 8);
    const output = p.nodes.find((n) => n.id === p.outputId)!;
    commands.push(
      {
        type: "add-node",
        node: {
          id,
          type: "style",
          mode,
          params: { ...d.defaults },
          enabled: true,
          position: { x: output.position.x - 340, y: output.position.y + 280 },
        },
      },
      { type: "connect", source: incoming.source, target: id, port: "a" },
      { type: "connect", source: id, target: p.outputId, port: "a" },
    );
  } else
    commands.push(
      { type: "set-style", nodeId: id, mode },
      { type: "set-enabled", nodeId: id, enabled: true },
    );
  for (const [key, value] of Object.entries(params))
    commands.push({ type: "set-param", nodeId: id, key, value });
  return { nodeId: id, commands };
}
export function createProject(
  assetId?: string,
  name = "Untitled study",
): Project {
  const now = new Date().toISOString();
  return projectSchema.parse({
    schema: "ascii-studio/v1",
    id: crypto.randomUUID(),
    name,
    revision: 0,
    createdAt: now,
    updatedAt: now,
    nodes: [
      {
        id: "source",
        type: "source",
        assetId,
        enabled: true,
        params: {},
        position: { x: 0, y: 90 },
      },
      {
        id: "style",
        type: "style",
        mode: "characters",
        enabled: true,
        params: { ...styleById("characters").defaults },
        position: { x: 340, y: 30 },
      },
      {
        id: "output",
        type: "output",
        enabled: true,
        params: {},
        position: { x: 680, y: 90 },
      },
    ],
    edges: [
      { id: "source-style", source: "source", target: "style", port: "a" },
      { id: "style-output", source: "style", target: "output", port: "a" },
    ],
    outputId: "output",
    width: 1440,
    height: 1080,
    crop: baseCrop,
    text: baseText,
    composition: "none",
    animation: baseAnimation,
  });
}
function getNode(p: Project, id: string): GraphNode {
  const n = p.nodes.find((n) => n.id === id);
  if (!n) throw new Error(`Node ${id} does not exist`);
  return n;
}
export function validateGraph(
  p: Project,
  render = false,
  targetId = p.outputId,
): void {
  projectSchema.parse(p);
  if (
    new Set(p.nodes.map((n) => n.id)).size !== p.nodes.length ||
    new Set(p.edges.map((e) => e.id)).size !== p.edges.length
  )
    throw new Error("Duplicate graph identifiers");
  if (getNode(p, p.outputId).type !== "output")
    throw new Error("Active output must be an output node");
  for (const n of p.nodes) {
    if (n.type === "style") validateParams(styleById(n.mode!), n.params);
    else if (n.type === "effect") validateParams(effectById(n.mode!), n.params);
    else if (n.type === "blend") {
      if (n.mode && !BLEND_MODES.some((mode) => mode === n.mode))
        throw new Error("Invalid blend mode");
      if (
        Object.keys(n.params).some((k) => k !== "opacity") ||
        (n.params.opacity !== undefined &&
          (typeof n.params.opacity !== "number" ||
            n.params.opacity < 0 ||
            n.params.opacity > 100))
      )
        throw new Error("Invalid blend opacity");
    } else if (n.type === "source") {
      if (
        Object.keys(n.params).some(
          (k) => !["color1", "color2", "angle"].includes(k),
        )
      )
        throw new Error("Unknown source parameter");
      for (const k of ["color1", "color2"])
        if (
          n.params[k] !== undefined &&
          !/^#[\da-f]{6}$/i.test(String(n.params[k]))
        )
          throw new Error("Invalid gradient colour");
      if (n.mode && n.mode !== "gradient")
        throw new Error("Unknown source mode");
      if (
        n.params.angle !== undefined &&
        (typeof n.params.angle !== "number" ||
          n.params.angle < 0 ||
          n.params.angle > 360)
      )
        throw new Error("Gradient angle must be 0–360 degrees");
    } else if (Object.keys(n.params).length)
      throw new Error(`Node ${n.type} does not accept parameters`);
    const ins = p.edges.filter((e) => e.target === n.id);
    if (n.text && n.type !== "text")
      throw new Error("Text settings require a text node");
    if (n.output && n.type !== "output")
      throw new Error("Canvas settings require an output node");
    if (n.shape && n.type !== "shape")
      throw new Error("Geometry requires a shape node");
    if (ins.length > (n.type === "source" ? 0 : n.type === "blend" ? 2 : 1))
      throw new Error(`Too many inputs on ${n.id}`);
    if (new Set(ins.map((e) => e.port)).size !== ins.length)
      throw new Error("Input port already connected");
  }
  for (const e of p.edges) {
    getNode(p, e.target);
    if (getNode(p, e.source).type === "output")
      throw new Error("Output nodes cannot feed other nodes");
    if (e.port === "b" && getNode(p, e.target).type !== "blend")
      throw new Error("Only blend nodes have a second input");
  }
  const done = new Set<string>(),
    active = new Set<string>();
  const visit = (id: string, strict: boolean) => {
    if (active.has(id)) throw new Error("Graph cycle detected");
    if (done.has(id)) return;
    active.add(id);
    const n = getNode(p, id),
      ins = p.edges.filter((e) => e.target === id);
    if (strict) {
      if (!n.enabled && ["source", "output"].includes(n.type))
        throw new Error(`Disabled ${n.type}`);
      if (
        n.type !== "source" &&
        n.type !== "shape" &&
        ins.length !== (n.type === "blend" ? 2 : 1)
      )
        throw new Error(`Connect the required input on ${n.id}`);
      if (n.type === "source" && !n.assetId && n.mode !== "gradient")
        throw new Error("Import a source image or video first");
    }
    for (const e of ins) visit(e.source, strict);
    active.delete(id);
    done.add(id);
  };
  if (render) visit(targetId, true);
  else for (const n of p.nodes) visit(n.id, false);
}
export function applyCommands(
  project: Project,
  rawCommands: Command[] | unknown[],
  revision: number,
): Project {
  if (revision !== project.revision)
    throw new Error(
      `Revision conflict: expected ${project.revision}, received ${revision}. Read the project and retry.`,
    );
  if (
    !Array.isArray(rawCommands) ||
    rawCommands.length < 1 ||
    rawCommands.length > 100
  )
    throw new Error("Supply 1–100 commands");
  const p = structuredClone(project);
  const commands = rawCommands.map((c) => commandSchema.parse(c));
  for (const c of commands) {
    switch (c.type) {
      case "rename":
        p.name = c.name;
        break;
      case "set-blend": {
        const n = getNode(p, c.nodeId);
        if (n.type !== "blend") throw new Error("Select a blend node");
        n.mode = c.mode;
        break;
      }
      case "set-style": {
        const n = c.nodeId
          ? getNode(p, c.nodeId)
          : p.nodes.find((n) => n.type === "style");
        if (!n || n.type !== "style") throw new Error("Select a style node");
        const d = styleById(c.mode);
        n.mode = d.id;
        n.params = { ...d.defaults };
        break;
      }
      case "set-param": {
        const n = getNode(p, c.nodeId);
        const next = { ...n.params, [c.key]: c.value };
        if (
          n.type === "style" &&
          GLYPH_STYLE_IDS.includes(n.mode!) &&
          n.params.renderVersion === "reference"
        ) {
          const alias = LEGACY_GLYPH_KEYS[c.key];
          if (alias && (alias !== "customChars" || n.mode === "characters"))
            next[alias] = c.value;
          if (
            n.mode === "characters" &&
            (c.key === "customChars" || c.key === "chars")
          )
            next.charPreset = "custom";
        }
        n.params =
          n.type === "style"
            ? validateParams(styleById(n.mode!), next)
            : n.type === "effect"
              ? validateParams(effectById(n.mode!), next)
              : next;
        break;
      }
      case "set-source":
      case "set-source-gradient": {
        const n = c.nodeId
          ? getNode(p, c.nodeId)
          : p.nodes.find((n) => n.type === "source");
        if (!n || n.type !== "source") throw new Error("Select a source node");
        const old = n.assetId;
        if (c.type === "set-source-gradient") {
          delete n.assetId;
          n.mode = "gradient";
        } else {
          n.assetId = c.assetId;
          n.mode = undefined;
        }
        const changed = new Set([n.id]);
        let added = true;
        while (added) {
          added = false;
          for (const edge of p.edges)
            if (changed.has(edge.source) && !changed.has(edge.target)) {
              changed.add(edge.target);
              added = true;
            }
        }
        for (const descendant of p.nodes) {
          const depth = descendant.processing?.depth;
          if (
            depth &&
            changed.has(descendant.id) &&
            depth.sourceAssetId === old
          )
            depth.enabled = false;
        }
        if (
          p.primaryVideoId === old &&
          !p.nodes.some((other) => other.assetId === old)
        )
          delete p.primaryVideoId;
        break;
      }
      case "set-manual": {
        const n = getNode(p, c.nodeId);
        if (n.type !== "style")
          throw new Error("Manual geometry belongs to a style node");
        n.manual = structuredClone(c.manual);
        break;
      }
      case "edit-manual-region":
      case "remove-manual-region": {
        const n = getNode(p, c.nodeId);
        if (n.type !== "style" || !n.manual)
          throw Error("Choose a manual style region");
        const regions = n.manual.regions,
          index = c.regionId
            ? regions.findIndex((r) => r.id === c.regionId)
            : (c.index ?? -1),
          old = regions[index];
        if (!old) throw Error("Manual region no longer exists");
        if (
          !c.regionId &&
          (!c.expected ||
            Object.entries(c.expected).some(
              ([key, value]) => old[key as keyof typeof old] !== value,
            ))
        )
          throw Error(
            "Manual region changed; read the current region and retry",
          );
        if (c.type === "remove-manual-region") regions.splice(index, 1);
        else
          regions[index] = {
            ...c.region,
            id: old.id || c.region.id || crypto.randomUUID(),
          };
        break;
      }
      case "append-stroke":
      case "append-region": {
        const n = getNode(p, c.nodeId);
        if (c.target === "manual") {
          if (n.type !== "style")
            throw new Error("Manual marks belong to a style node");
          n.manual ||= { regions: [], strokes: [] };
          if (c.type === "append-stroke")
            n.manual.strokes.push(structuredClone(c.stroke));
          else {
            const { x, y, w, h } = c.region;
            n.manual.regions.push({
              x,
              y,
              w,
              h,
              ...(c.region.id ? { id: c.region.id } : {}),
            });
          }
        } else {
          n.processing = processingSchema.parse({
            ...n.processing,
            mask: { ...n.processing?.mask, enabled: true },
          });
          if (c.type === "append-stroke")
            n.processing.mask!.strokes.push(structuredClone(c.stroke));
          else
            n.processing.mask!.shapes.push({
              ...c.region,
              kind: c.region.kind || "rectangle",
            });
        }
        break;
      }
      case "add-light":
      case "edit-light": {
        const n = getNode(p, c.nodeId);
        n.processing = processingSchema.parse({
          ...n.processing,
          lights: { ...n.processing?.lights, enabled: true },
        });
        const lights = n.processing.lights!.items;
        if (c.type === "add-light")
          lights.push({
            ...c.point,
            radius: 0.3,
            intensity: 0.8,
            color: "#ffffff",
          });
        else {
          if (!lights[c.index]) throw new Error("Light does not exist");
          lights[c.index] = { ...lights[c.index], ...c.patch };
        }
        break;
      }
      case "set-processing": {
        const n = getNode(p, c.nodeId);
        n.processing = { ...n.processing, ...structuredClone(c.settings) };
        break;
      }
      case "set-processing-field": {
        const n = getNode(p, c.nodeId);
        n.processing = processingSchema.parse({
          ...n.processing,
          [c.group]: { ...n.processing?.[c.group], [c.key]: c.value },
        });
        break;
      }
      case "add-node": {
        const n = structuredClone(c.node);
        if (n.type === "style")
          n.params = validateParams(styleById(n.mode!), n.params);
        if (n.type === "effect")
          n.params = validateParams(effectById(n.mode!), n.params);
        p.nodes.push(n);
        break;
      }
      case "remove-node":
        p.nodes = p.nodes.filter((n) => n.id !== c.nodeId);
        p.edges = p.edges.filter(
          (e) => e.source !== c.nodeId && e.target !== c.nodeId,
        );
        break;
      case "connect":
        p.edges = p.edges.filter(
          (e) => !(e.target === c.target && e.port === c.port),
        );
        p.edges.push({
          id: crypto.randomUUID(),
          source: c.source,
          target: c.target,
          port: c.port,
        });
        break;
      case "disconnect":
        p.edges = p.edges.filter((e) => e.id !== c.edgeId);
        break;
      case "set-enabled":
        getNode(p, c.nodeId).enabled = c.enabled;
        break;
      case "move-node":
        getNode(p, c.nodeId).position = c.position;
        break;
      case "set-output":
        if (c.nodeId) p.outputId = c.nodeId;
        {
          const output = getNode(p, p.outputId);
          if (output.output) {
            if (c.width) output.output.width = c.width;
            if (c.height) output.output.height = c.height;
          } else {
            if (c.width) p.width = c.width;
            if (c.height) p.height = c.height;
          }
        }
        break;
      case "set-crop":
        p.crop = c.crop;
        break;
      case "set-text":
        p.text = {
          ...p.text,
          ...c.text,
          ...(c.text.shadow
            ? { shadow: { ...p.text.shadow, ...c.text.shadow } }
            : {}),
        };
        break;
      case "set-shape": {
        const node = getNode(p, c.nodeId);
        if (node.type !== "shape") throw new Error("Choose a shape node");
        node.shape = { ...baseShape, ...node.shape, ...c.shape };
        break;
      }
      case "set-node-text": {
        const node = getNode(p, c.nodeId);
        if (node.type !== "text") throw new Error("Choose a text node");
        node.text = {
          ...(node.text || p.text),
          ...c.text,
          ...(c.text.shadow
            ? { shadow: { ...(node.text || p.text).shadow, ...c.text.shadow } }
            : {}),
        };
        break;
      }
      case "set-output-settings": {
        const node = getNode(p, c.nodeId);
        if (node.type !== "output") throw new Error("Choose an output node");
        node.output = {
          ...(node.output || { width: p.width, height: p.height }),
          ...c.settings,
        };
        break;
      }
      case "set-animation":
        p.animation = { ...p.animation, ...c.animation };
        break;
      case "set-composition":
        p.composition = c.composition;
        break;
      case "set-visualization":
        p.visualization = { layoutId: c.layoutId };
        break;
      case "set-primary-video":
        p.primaryVideoId = c.assetId;
        break;
    }
  }
  validateGraph(p);
  p.revision = project.revision + 1;
  p.updatedAt = new Date().toISOString();
  return p;
}
export function encodeRecipe(p: Project): string {
  const {
    nodes,
    edges,
    outputId,
    crop,
    text,
    composition,
    animation,
    visualization,
  } = p;
  const payload = {
    schema: "ascii-studio/recipe-v1",
    nodes: nodes.map(({ assetId, ...n }) => n),
    edges,
    outputId,
    crop,
    text,
    composition,
    animation,
    ...(visualization ? { visualization } : {}),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return (
    "ascii:v1:" +
    btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "")
  );
}
export function decodeRecipe(
  code: string,
): Pick<
  Project,
  | "nodes"
  | "edges"
  | "outputId"
  | "crop"
  | "text"
  | "composition"
  | "animation"
  | "visualization"
> {
  const prefix = /^(ascii|form):v1:/.exec(code)?.[0];
  if (code.length > 100000 || !prefix)
    throw new Error("Use an ASCII Studio v1 recipe");
  const b = atob(
    code.slice(prefix.length).replace(/-/g, "+").replace(/_/g, "/"),
  );
  const data = JSON.parse(
    new TextDecoder().decode(Uint8Array.from(b, (c) => c.charCodeAt(0))),
  );
  if (
    !["ascii-studio/recipe-v1", "form-studio/recipe-v1"].includes(data.schema)
  )
    throw new Error("Unsupported recipe version");
  const p = projectSchema.parse({
    ...createProject(),
    ...data,
    schema: "ascii-studio/v1",
  });
  validateGraph(p);
  const {
    nodes,
    edges,
    outputId,
    crop,
    text,
    composition,
    animation,
    visualization,
  } = p;
  return {
    nodes: nodes.map(({ assetId, ...n }) => n),
    edges,
    outputId,
    crop,
    text,
    composition,
    animation,
    ...(visualization ? { visualization } : {}),
  };
}
