import type { ProjectDocument } from "./types";

const empty: ProjectDocument["paragraphs"] = [];

// The project response carries revision-matched lines for every included file.
// Preserve array identity so opening a document never triggers a second render.
export function useSourceLines(paper?: ProjectDocument) {
  return paper?.paragraphs ?? empty;
}
