export interface GraphNode {
  id: string;
  kind: "symbol" | "caller" | "indirect" | "endpoint" | "cron";
  label: string;
  title: string;
  x: number;
  y: number;
  width: number;
  href?: string | null;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  weak: boolean;
}

export interface GraphLayout {
  nodes: GraphNode[];
  edges: GraphEdge[];
  height: number;
  hiddenCallers: number;
}
