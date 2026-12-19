import { highlightParts } from "../../shared/filters";

export function Highlight({ text, query }: { text: string; query: string }) {
  return highlightParts(text, query).map((part, index) =>
    part.hit ? (
      <mark key={index} className="search-hit">
        {part.text}
      </mark>
    ) : (
      part.text
    ),
  );
}
