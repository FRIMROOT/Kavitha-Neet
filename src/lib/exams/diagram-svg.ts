import { Fragment, isValidElement, type ReactNode } from "react";
import { DiagramGraphic } from "@/components/diagrams/diagram-renderer";
import type { DiagramSpec } from "@/types/domain";

const TAGS = new Set(["svg", "g", "circle", "ellipse", "line", "path", "polygon", "polyline", "rect", "text"]);
const ATTRIBUTES = new Set([
  "viewBox", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry",
  "d", "points", "width", "height", "fill", "stroke", "transform",
]);
const ATTRIBUTE_NAMES: Record<string, string> = {
  fontFamily: "font-family",
  fontSize: "font-size",
  fontWeight: "font-weight",
  strokeDasharray: "stroke-dasharray",
  strokeLinecap: "stroke-linecap",
  strokeLinejoin: "stroke-linejoin",
  strokeWidth: "stroke-width",
  textAnchor: "text-anchor",
};

function escapeXml(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function serialize(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return escapeXml(String(node));
  if (Array.isArray(node)) return node.map(serialize).join("");
  if (!isValidElement<{ children?: ReactNode }>(node)) return "";
  if (node.type === Fragment) return serialize(node.props.children);
  if (typeof node.type !== "string" || !TAGS.has(node.type)) throw new Error("Unexpected element in question diagram.");

  const attributes = Object.entries(node.props).flatMap(([name, value]) => {
    if (typeof value !== "string" && typeof value !== "number") return [];
    const attribute = ATTRIBUTES.has(name) ? name : ATTRIBUTE_NAMES[name];
    return attribute ? [' ' + attribute + '="' + escapeXml(String(value)) + '"'] : [];
  });
  if (node.type === "svg") {
    attributes.push(' xmlns="http://www.w3.org/2000/svg" color="#161616" font-family="sans-serif"');
  }
  return "<" + node.type + attributes.join("") + ">" + serialize(node.props.children) + "</" + node.type + ">";
}

export function printableDiagramSvg(spec: DiagramSpec): string {
  return serialize(DiagramGraphic({ spec }));
}
