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
  return (
    <img
      ref={ref}
      src={visible ? src : undefined}
      alt={alt}
      decoding="async"
      loading="lazy"
    />
  );
});
