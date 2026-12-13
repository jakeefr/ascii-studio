import { ImageOff } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";

// One observer for the catalog and layout libraries, with a small prefetch margin.
const callbacks = new WeakMap<Element, () => void>();
const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      callbacks.get(entry.target)?.();
      observer.unobserve(entry.target);
      callbacks.delete(entry.target);
    }
  },
  { rootMargin: "100px" },
);

export const Thumbnail = memo(function Thumbnail({
  src,
  alt = "",
}: {
  src: string;
  alt?: string;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState<string>();
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    callbacks.set(el, () => setVisible(true));
    observer.observe(el);
    return () => {
      observer.unobserve(el);
      callbacks.delete(el);
    };
  }, []);
  if (failed === src)
    return (
      <span className="thumbnail-missing" title="Preview unavailable">
        <ImageOff size={16} aria-hidden />
      </span>
    );
  return (
    <img
      onError={() => setFailed(src)}
      ref={ref}
      src={visible ? src : undefined}
      alt={alt}
      decoding="async"
      loading="lazy"
    />
  );
});
