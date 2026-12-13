import { useState, useEffect, useRef, useMemo, lazy, Suspense } from "react";
import {
  Search,
  Star,
  ArrowUpRight,
  Layers2,
  BookmarkPlus,
  PanelLeftClose,
  X,
} from "lucide-react";
import type { StudioState } from "./state.js";
import type { GraphNode, Project } from "../shared/model.js";
import type { Definition, Params } from "../shared/catalog.js";
import { REFERENCE_PRESENTATION } from "../shared/reference-presentation.js";
import { GLASS_VARIANTS } from "../shared/glass-variants.js";
import { api } from "./api.js";

import { sourceForNode, hasPreviewInput } from "../shared/source.js";
import { Thumbnail } from "./Thumbnail.js";
const GenerationPanel = lazy(async () => ({
  default: (await import("./GenerationPanel.js")).GenerationPanel,
}));
type Entry = Definition & { key: string; variant?: string };
export function StylesRail({
  s,
  selected,
  onSelect,
  onAddEffect,
  flow = false,
  onRecipes,
  compact = false,
  onExpand,
  onCollapse,
}: {
  s: StudioState;
  selected?: GraphNode;
  onSelect: (mode: string, params?: Params) => void;
  onAddEffect: (mode: string) => void;
  flow?: boolean;
  onRecipes: () => void;
  compact?: boolean;
  onExpand?: () => void;
  onCollapse: () => void;
}) {
  const [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [kind, setKind] = useState<"styles" | "effects" | "generative">("styles"),
    [view, setView] = useState("Explore"),
    [suggestions, setSuggestions] = useState<string[]>([]),
    hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined),
    p = s.project,
    current =
      selected?.type === "style"
        ? selected
        : p?.nodes.find((n) => n.type === "style");
  const connected = !!p && hasPreviewInput(p);
  const sourceNode = p ? sourceForNode(p, p.outputId) : undefined;
  const source = sourceNode
    ? sourceNode.id +
      ":" +
      (sourceNode.assetId ||
        JSON.stringify(sourceNode.shape || sourceNode.params))
    : "";
  useEffect(() => {
    setKind("styles");
    setCategory("");
    setView("Explore");
    s.setHoverStyle(undefined);
  }, [flow]);
  useEffect(() => {
    if (compact && kind === "generative") setKind("styles");
  }, [compact, kind]);
  useEffect(() => {
    if (!p || !connected) {
      setSuggestions([]);
      return;
    }
    let alive = true;
    api<{ suggestions: { id: string }[] }>(`/projects/${p.id}/suggestions`)
      .then((result) => {
        if (alive) setSuggestions(result.suggestions.map((s) => s.id));
      })
      .catch(() => {
        if (alive) setSuggestions([]);
      });
    return () => {
      alive = false;
    };
  }, [p?.id, source, connected]);
  useEffect(
    () => () => {
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
      s.setHoverStyle(undefined);
    },
    [],
  );
  const all = useMemo<Entry[]>(
    () =>
      kind === "effects"
        ? s.catalog.effects.map((d) => ({ ...d, key: d.id }))
        : REFERENCE_PRESENTATION.flatMap<Entry>((record) => {
            const d = s.catalog.styles.find((s) => s.id === record.id);
            if (!d) return [];
            return d.id === "liquidglass"
              ? GLASS_VARIANTS.map((variant) => ({
                  ...d,
                  name: variant.name,
                  category: "Glass",
                  key: d.id + ":" + variant.id,
                  variant: variant.id,
                }))
              : [
                  {
                    ...d,
                    name: record.name,
                    category: record.category,
                    key: d.id,
                  },
                ];
          }),
    [kind, s.catalog],
  );
  const categories = Array.from(new Set(all.map((d) => d.category)));
  const entries = all.filter(
    (d) =>
      (!category || category === d.category) &&
      (!query ||
        `${d.name} ${d.category} ${d.description}`
          .toLowerCase()
          .includes(query.toLowerCase())) &&
      (view !== "Favorites" || s.favorites.includes(d.key)),
  );
  const preview = (d: Entry, width: number) =>
    `/api/projects/${p?.id}/preview?width=${width}&style=${encodeURIComponent(d.id)}${d.variant ? `&variant=${d.variant}` : ""}&v=${encodeURIComponent(source || "")}`;
  const hover = (d: Entry) => {
    if (
      kind !== "styles" ||
      flow ||
      !connected ||
      !matchMedia("(hover: hover)").matches
    )
      return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(
      () => s.setHoverStyle({ mode: d.id, variant: d.variant }),
      180,
    );
  };
  const stopHover = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    s.setHoverStyle(undefined);
  };
  const choose = (d: Entry) => {
    stopHover();
    kind === "styles"
      ? onSelect(d.id, d.variant ? { glassVariant: d.variant } : {})
      : onAddEffect(d.id);
  };
  const tile = (d: Entry) => (
    <div
      key={d.key}
      className={
        "style-tile " +
        (current?.mode === d.id &&
        (!d.variant || current.params.glassVariant === d.variant)
          ? "selected"
          : "")
      }
      onMouseEnter={() => hover(d)}
      onMouseLeave={stopHover}
    >
      <button
        className="style-choice"
        aria-label={d.name}
        aria-pressed={
          kind === "styles"
            ? current?.mode === d.id &&
              (!d.variant || current.params.glassVariant === d.variant)
            : undefined
        }
        title={d.description}
        onClick={() => choose(d)}
      >
        {kind === "styles" && connected ? (
          <Thumbnail src={preview(d, 192)} />
        ) : (
          <div className={"effect-sample effect-" + d.id}>
            <span>{d.name.slice(0, 1)}</span>
          </div>
        )}
        <span>{d.name}</span>
      </button>
      {kind === "styles" && (
        <button
          className={"favorite " + (s.favorites.includes(d.key) ? "on" : "")}
          aria-label={`Favorite ${d.name}`}
          aria-pressed={s.favorites.includes(d.key)}
          onClick={() => s.toggleFavorite(d.key)}
        >
          <Star
            size={11}
            fill={s.favorites.includes(d.key) ? "currentColor" : "none"}
          />
        </button>
      )}
    </div>
  );
  const suggested =
    !query && !category && view === "Explore" && kind === "styles"
      ? suggestions
      : [];
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (suggested.includes(entry.id)) continue;
    const items = groups.get(entry.category);
    if (items) items.push(entry);
    else groups.set(entry.category, [entry]);
  }
  if (!connected && !flow && !compact)
    return (
      <aside className="style-rail">
        <div className="rail-title">
          Styles
          <button
            className="icon-button"
            onClick={onCollapse}
            aria-label="Collapse styles"
          >
            <PanelLeftClose size={16} />
          </button>
        </div>
        <p className="empty-note">
          Connect an image or shape to the output in Flow to preview styles.
        </p>
      </aside>
    );
  if (compact)
    return (
      <aside className="compact-style-rail" aria-label="Compact styles">
        <button
          className="compact-expand"
          onClick={onExpand}
          aria-label="Expand styles"
          title="Expand styles"
        >
          <Layers2 size={16} />
        </button>
        <div className="compact-scroll">
          {all.map((d) => (
            <button
              key={d.key}
              title={d.name}
              aria-label={d.name}
              className={
                current?.mode === d.id &&
                (!d.variant || current.params.glassVariant === d.variant)
                  ? "selected"
                  : ""
              }
              onClick={() => choose(d)}
              onMouseEnter={() => hover(d)}
              onMouseLeave={stopHover}
            >
              {kind === "effects" || !connected ? (
                d.name.slice(0, 2)
              ) : (
                <Thumbnail src={preview(d, 92)} />
              )}
            </button>
          ))}
        </div>
      </aside>
    );
  return (
    <aside className="style-rail">
      <div className="rail-title">
        <span>{kind === "effects" ? "Effects" : "Styles"}</span>
        {kind !== "generative" && (
          <span className="subtle-count">{entries.length}</span>
        )}
        <button
          className="icon-button"
          onClick={onCollapse}
          aria-label="Collapse styles"
          title="Collapse styles"
        >
          <PanelLeftClose size={16} />
        </button>
      </div>
      <div className="rail-switch" role="group" aria-label="Catalog">
        <button
          aria-pressed={kind === "styles"}
          className={kind === "styles" ? "active" : ""}
          onClick={() => {
            setCategory("");
            setKind("styles");
          }}
        >
          {flow ? "Styles" : "Realtime"}
        </button>
        {flow ? (
          <button
            aria-pressed={kind === "effects"}
            className={kind === "effects" ? "active" : ""}
            onClick={() => {
              setCategory("");
              setView("Explore");
              setKind("effects");
            }}
          >
            Effects
          </button>
        ) : (
          <button
            aria-pressed={kind === "generative"}
            className={kind === "generative" ? "active" : ""}
            onClick={() => {
              stopHover();
              setKind("generative");
            }}
          >
            Generative
          </button>
        )}
      </div>
      {kind === "generative" ? (
        <Suspense fallback={<p className="empty-note">Loading styles…</p>}>
          <GenerationPanel s={s} />
        </Suspense>
      ) : (
        <>
          <div className="search-field">
            <Search size={14} />
            <input
              aria-label="Search styles"
              placeholder={
                kind === "effects" ? "Search effects" : "Search styles"
              }
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (view === "Recipes") setView("Explore");
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setQuery("");
                  e.currentTarget.blur();
                }
              }}
            />
            {query ? (
              <button onClick={() => setQuery("")} aria-label="Clear search">
                <X size={14} />
              </button>
            ) : (
              <kbd>/</kbd>
            )}
          </div>
          <div className="rail-views">
            {(kind === "effects"
              ? ["Explore"]
              : ["Explore", "Favorites", "Recipes"]
            ).map((v) => (
              <button
                key={v}
                aria-pressed={view === v}
                className={view === v ? "active" : ""}
                onClick={() => {
                  stopHover();
                  setCategory("");
                  setQuery("");
                  setView(v);
                }}
              >
                {v}
              </button>
            ))}
          </div>
          <div
            className="catalog-scroll"
            key={JSON.stringify([view, kind, category, query])}
          >
            {view === "Recipes" ? (
              <div className="rail-recipes">
                <button className="save-recipe" onClick={onRecipes}>
                  <BookmarkPlus size={14} /> Save current recipe
                </button>
                {s.presets.map((preset) => (
                  <button
                    key={preset.id}
                    onClick={() =>
                      api<Project>(`/projects/${p!.id}/recipe`, {
                        recipe: preset.recipe,
                        revision: p!.revision,
                      })
                        .then((p) => s.accept(p))
                        .catch((e) => s.notice(e.message))
                    }
                  >
                    <strong>{preset.name}</strong>
                    <small>Apply to this source</small>
                    <ArrowUpRight size={12} />
                  </button>
                ))}
                {!s.presets.length && (
                  <p className="empty-note">
                    Save a look to reuse its settings with any picture.
                  </p>
                )}
              </div>
            ) : (
              <>
                <div className="category-picker">
                  <select
                    aria-label="Filter by category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    <option value="">All categories</option>
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </div>
                {!!suggested.length && (
                  <section className="style-category">
                    <h3>Suggested for this image</h3>
                    <div className="style-grid suggestions-grid">
                      {suggested
                        .map((id) => all.find((d) => d.id === id))
                        .filter((d): d is Entry => !!d)
                        .map(tile)}
                    </div>
                  </section>
                )}
                {Array.from(groups, ([name, items]) => (
                  <section className="style-category" key={name}>
                    <h3>
                      {name} <span>{items.length}</span>
                    </h3>
                    <div className="style-grid">{items.map(tile)}</div>
                  </section>
                ))}
                {!entries.length && (
                  <p className="empty-note">
                    {view === "Favorites"
                      ? "Star a look to keep it here."
                      : "No matching looks. Try another word."}
                  </p>
                )}
              </>
            )}
          </div>
        </>
      )}
    </aside>
  );
}
