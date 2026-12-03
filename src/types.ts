export interface Chunk {
  id: string;
  kind: "book" | "paper";
  title: string;
  url: string;
  section: string;
  text: string;
}

export interface SearchHit {
  id: string;
  section: string;
  score: number;
  method: "vector" | "bm25";
}
