import type { DiagramSpec } from "@/types/domain";

const SCHEMATIC_TYPES = new Set<DiagramSpec["type"]>([
  "molecular_structure", "cell_structure", "biological_cycle", "experimental_setup", "reaction_pathway",
]);
const SUPPORTED_DIAGRAM_TYPES: ReadonlySet<DiagramSpec["type"]> = new Set([
  "parallel_resistor",
  "series_resistor",
  "capacitor_circuit",
  "ray_optics",
  "force_diagram",
  "vector_diagram",
  "pulley_system",
  "motion_graph",
  "thermodynamic_graph",
  "wave_diagram",
  "projectile_motion",
  "molecular_structure",
  "energy_diagram",
  "kinetics_graph",
  "cell_structure",
  "genetics_cross",
  "biological_cycle",
  "population_graph",
  ...SCHEMATIC_TYPES,
]);

export function validateDiagramSpec(spec: DiagramSpec | undefined): {
  valid: boolean;
  reason?: string;
} {
  if (!spec) return { valid: true };
  if (!SUPPORTED_DIAGRAM_TYPES.has(spec.type)) {
    return { valid: false, reason: `Unsupported diagram template type: ${spec.type}` };
  }

  if (
    (spec.type === "parallel_resistor" ||
      spec.type === "series_resistor" ||
      spec.type === "capacitor_circuit") &&
    (!spec.components || spec.components.length < 2)
  ) {
    return { valid: false, reason: `${spec.type} requires at least 2 circuit components.` };
  }

  if (
    (spec.type === "motion_graph" ||
      spec.type === "thermodynamic_graph" ||
      spec.type === "kinetics_graph" ||
      spec.type === "energy_diagram" ||
      spec.type === "population_graph") &&
    (!spec.points || spec.points.length < 2)
  ) {
    return { valid: false, reason: `${spec.type} requires at least 2 plotted data points.` };
  }

  if (spec.type === "capacitor_circuit" && spec.components?.length !== 2) {
    return { valid: false, reason: "The parallel capacitor diagram requires two components." };
  }

  if ((spec.type === "force_diagram" || spec.type === "vector_diagram") &&
      (!spec.components?.length || spec.components.some(({ magnitude, angleDeg, label }) =>
        magnitude === undefined || magnitude <= 0 || angleDeg === undefined || !label?.trim(),
      ))) {
    return { valid: false, reason: "Force and vector diagrams require each vector's label, positive magnitude and angle." };
  }

  if (SCHEMATIC_TYPES.has(spec.type)) {
    const points = spec.points ?? [];
    const links = spec.links ?? [];
    const positions = new Set(points.map(({ x, y }) => x + "," + y));
    if (points.length < 2 || positions.size !== points.length || links.length === 0 ||
        points.some(({ x, y, label }) => x < 0 || x > 100 || y < 0 || y > 100 || !label?.trim()) ||
        links.some(({ from, to }) => !points[from] || !points[to] || from === to)) {
      return { valid: false, reason: "Schematics require distinct labeled points in 0–100 coordinates and valid links." };
    }
  }

  return { valid: true };
}
