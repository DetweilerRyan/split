import { useState } from 'react';

/**
 * What `build` makes from `source`, kept while `source` stays the same and built again when it
 * changes. useBuiltFor.readme.md beside it says what it guarantees, how to use it, and the rules
 * for callers.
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
