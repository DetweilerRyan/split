import { useState } from 'react';

/**
 * What `build` makes from `source`, made on the first render and kept, so it keeps one identity
 * while `source` does. It's built again only when `source` changes, such as a room's provider that
 * `useRetained` replaced because the cache dropped the one a render read before it committed.
 */
export function useBuiltFor<Source, Built>(
  source: Source,
  build: (source: Source) => Built,
): Built {
  const [built, setBuilt] = useState(() => ({ source, value: build(source) }));
  if (built.source === source) return built.value;
  // React's pattern for state that follows a prop: set it during render, and render again at once.
  const rebuilt = { source, value: build(source) };
  setBuilt(rebuilt);
  return rebuilt.value;
}
