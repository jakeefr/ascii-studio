import type { Definition } from "../shared/catalog.js";
import type { Command, Project, PublicAsset } from "../shared/model.js";
import { applyCommands, selectStyleCommands } from "../shared/project.js";
import { connectedNodes, hasPreviewInput } from "../shared/source.js";

export type ExploreAction = "Inspire" | "Shuffle" | "Restyle";
export function isRender(asset: PublicAsset) {
  return (
    !!asset.renderedSource ||
    !!asset.derivations?.some((d) => d.task === "generate")
  );
}
function pick<T>(items: T[]) {
  return items[crypto.getRandomValues(new Uint32Array(1))[0] % items.length];
}

// Build against the last saved revision so rapid clicks advance independently.
// All parts of an action are committed together and take one undo to reverse.
export function exploreCommands(
  project: Project,
  action: ExploreAction,
  assets: PublicAsset[],
  styles: Definition[],
): Command[] {
  const commands: Command[] = [];
  const chain = connectedNodes(project);
  const source = chain.find((n) => n.type === "source");
  const style = chain.find((n) => n.type === "style");
  if (action !== "Restyle") {
    const photos = assets.filter(
      (a) =>
        a.role === "source" &&
        a.kind === "image" &&
        !isRender(a) &&
        a.id !== source?.assetId,
    );
    if (!photos.length)
      throw Error("Import another photo to try a different source.");
    const assetId = pick(photos).id;
    if (source) {
      commands.push({ type: "set-source", nodeId: source.id, assetId });
    } else if (chain.length === 1) {
      const output = chain[0],
        id = "source-" + crypto.randomUUID().slice(0, 8);
      commands.push(
        {
          type: "add-node",
          node: {
            id,
            type: "source",
            assetId,
            enabled: true,
            params: {},
            position: { x: output.position.x - 680, y: output.position.y },
          },
        },
        { type: "connect", source: id, target: project.outputId, port: "a" },
      );
    } else {
      throw Error("Connect a photo source in Flow to change the picture.");
    }
    project = applyCommands(project, commands, project.revision);
  }
  if (!hasPreviewInput(project))
    throw Error("Connect the missing inputs in Flow before changing the look.");
  if (action === "Shuffle") return commands;
  const choices = styles.filter((d) => d.id !== style?.mode);
  if (!choices.length) throw Error("No other styles are available.");
  const next =
    action === "Restyle"
      ? styles[
          (styles.findIndex((d) => d.id === style?.mode) + 1) % styles.length
        ]
      : pick(choices);
  const selection = selectStyleCommands(project, next.id);
  commands.push(...selection.commands);
  if (action === "Inspire") {
    const colors = ["warm", "cool", "sepia", "vintage", "fade"].filter(
      (c) => c !== style?.processing?.color?.preset,
    );
    commands.push({
      type: "set-processing-field",
      nodeId: selection.nodeId,
      group: "color",
      key: "preset",
      value: pick(colors),
    });
  }
  return commands;
}
