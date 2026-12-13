import { useEffect, useRef, useState } from "react";
export function DraftText({
  value,
  onCommit,
}: {
  value: string;
  onCommit: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value),
    [conflict, setConflict] = useState(false),
    base = useRef(value),
    dirty = useRef(false);
  useEffect(() => {
    if (value !== base.current) {
      if (dirty.current) setConflict(true);
      else {
        base.current = value;
        setDraft(value);
        setConflict(false);
      }
    }
  }, [value]);
  function commit() {
    if (!dirty.current) return;
    if (conflict || value !== base.current) {
      setConflict(true);
      return;
    }
    dirty.current = false;
    base.current = draft;
    onCommit(draft);
  }
  return (
    <>
      <textarea
        aria-label="Text content"
        value={draft}
        onChange={(e) => {
          dirty.current = true;
          setDraft(e.target.value);
        }}
        onBlur={commit}
      />
      {conflict && (
        <div className="error-box" role="status">
          <p>
            Text changed in chat while you were typing. Choose which version to
            keep.
          </p>
          <button
            className="soft-button"
            onClick={() => {
              dirty.current = false;
              base.current = value;
              setDraft(value);
              setConflict(false);
            }}
          >
            Use chat text
          </button>
          <button
            className="soft-button"
            onClick={() => {
              dirty.current = false;
              base.current = draft;
              setConflict(false);
              onCommit(draft);
            }}
          >
            Use my draft
          </button>
        </div>
      )}
    </>
  );
}
