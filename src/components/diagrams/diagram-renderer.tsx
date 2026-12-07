import React from "react";
import type { DiagramSpec } from "@/types/domain";

function ResistorZigzag({ x, y, width = 56 }: { x: number; y: number; width?: number }) {
  const step = width / 6;
  const pts = [
    `${x},${y}`,
    `${x + step * 0.5},${y - 7}`,
    `${x + step * 1.5},${y + 7}`,
    `${x + step * 2.5},${y - 7}`,
    `${x + step * 3.5},${y + 7}`,
    `${x + step * 4.5},${y - 7}`,
    `${x + step * 5.5},${y + 7}`,
    `${x + width},${y}`,
  ].join(" ");
  return <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />;
}

function CoordinateGraph({ spec }: { spec: DiagramSpec }) {
  const pts = spec.points ?? [
    { x: 0, y: 0 },
    { x: 5, y: 10 },
  ];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(0, ...xs);
  const maxX = Math.max(...xs, minX + 1);
  const minY = Math.min(0, ...ys);
  const maxY = Math.max(...ys, minY + 1);

  const mapX = (x: number) => 48 + ((x - minX) / (maxX - minX)) * 220;
  const mapY = (y: number) => 155 - ((y - minY) / (maxY - minY)) * 120;
  const poly = pts.map((p) => `${mapX(p.x).toFixed(1)},${mapY(p.y).toFixed(1)}`).join(" ");

  return (
    <svg viewBox="0 0 300 185" className="w-full max-w-[320px] text-current" role="img" aria-label={spec.title || "Scientific Graph"}>
      <line x1={mapX(0)} y1="25" x2={mapX(0)} y2="155" stroke="currentColor" strokeWidth="1.8" />
      <line x1="48" y1={mapY(0)} x2="278" y2={mapY(0)} stroke="currentColor" strokeWidth="1.8" />
      {[minX, maxX].map((value) => (
        <g key={value}>
          <line x1={mapX(value)} y1={mapY(0) - 3} x2={mapX(value)} y2={mapY(0) + 3} stroke="currentColor" />
          <text x={mapX(value)} y={mapY(0) + 13} textAnchor="middle" fontSize="9" fill="currentColor">{Number(value.toPrecision(3))}</text>
        </g>
      ))}
      {[minY, maxY].filter((value) => value !== 0).map((value) => (
        <g key={value}>
          <line x1={mapX(0) - 3} y1={mapY(value)} x2={mapX(0) + 3} y2={mapY(value)} stroke="currentColor" />
          <text x={mapX(0) - 5} y={mapY(value) + 3} textAnchor="end" fontSize="9" fill="currentColor">{Number(value.toPrecision(3))}</text>
        </g>
      ))}
      <polyline points={poly} fill="none" stroke="#6C44D9" strokeWidth="2.5" />
      {pts.map((p, i) => (
        <g key={i}>
          <circle cx={mapX(p.x)} cy={mapY(p.y)} r="3.5" fill="#6C44D9" />
          {p.label && (
            <text x={mapX(p.x) + 5} y={mapY(p.y) - 6} fontSize="10" fill="currentColor">
              {p.label}
            </text>
          )}
        </g>
      ))}
      <text x="160" y="181" textAnchor="middle" fontSize="11" fill="currentColor">
        {spec.axes?.xLabel || "x"}
      </text>
      <text x="18" y="90" textAnchor="middle" fontSize="11" fill="currentColor" transform="rotate(-90 18 90)">
        {spec.axes?.yLabel || "y"}
      </text>
    </svg>
  );
}

function Schematic({ spec }: { spec: DiagramSpec }) {
  const points = (spec.points ?? []).map(({ x, y, label }) => ({ x: 28 + 264 * x / 100, y: 24 + 132 * y / 100, label }));
  const molecular = spec.type === "molecular_structure";
  return (
    <svg viewBox="0 0 320 180" className="w-full max-w-[360px]" role="img" aria-label={spec.title || "Scientific schematic"}>
      {spec.links?.map((link, index) => {
        const start = points[link.from];
        const end = points[link.to];
        if (!start || !end || start === end) return null;
        const length = Math.hypot(end.x - start.x, end.y - start.y);
        if (!length) return null;
        const dx = (end.x - start.x) / length;
        const dy = (end.y - start.y) / length;
        const padding = Math.min(12, length / 4);
        const x1 = start.x + padding * dx;
        const y1 = start.y + padding * dy;
        const x2 = end.x - padding * dx;
        const y2 = end.y - padding * dy;
        const offsets = link.style === "triple" ? [-3, 0, 3] : link.style === "double" ? [-2, 2] : [0];
        const arrow = [
          [x2, y2], [x2 - 8 * dx - 4 * dy, y2 - 8 * dy + 4 * dx], [x2 - 8 * dx + 4 * dy, y2 - 8 * dy - 4 * dx],
        ].map((point) => point.join(",")).join(" ");
        return (
          <g key={index}>
            {offsets.map((offset) => (
              <line key={offset} x1={x1 - offset * dy} y1={y1 + offset * dx} x2={x2 - offset * dy} y2={y2 + offset * dx}
                stroke="currentColor" strokeWidth="1.6" />
            ))}
            {link.style === "arrow" && <polygon points={arrow} fill="currentColor" />}
            {link.label && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 8} textAnchor="middle" fontSize="10" fill="currentColor">{link.label}</text>}
          </g>
        );
      })}
      {points.map(({ x, y, label }, index) => (
        <g key={index}>
          {!molecular && <circle cx={x} cy={y} r="4" fill="#6C44D9" />}
          <text x={x} y={molecular ? y + 4 : y - 8} textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">{label}</text>
        </g>
      ))}
    </svg>
  );
}

function VectorGraphic({ spec }: { spec: DiagramSpec }) {
  const vectors = spec.components ?? [];
  const largest = Math.max(1, ...vectors.map(({ magnitude }) => magnitude ?? 0));
  return (
    <svg viewBox="0 0 300 200" className="w-full max-w-[320px]" role="img" aria-label={spec.title || "Vector diagram"}>
      <line x1="20" y1="100" x2="280" y2="100" stroke="currentColor" strokeDasharray="4 3" />
      <line x1="150" y1="16" x2="150" y2="184" stroke="currentColor" strokeDasharray="4 3" />
      {vectors.map(({ magnitude = 0, angleDeg = 0, label, unit }, index) => {
        const angle = angleDeg * Math.PI / 180;
        const dx = Math.cos(angle);
        const dy = -Math.sin(angle);
        const length = 62 * magnitude / largest;
        const x = 150 + length * dx;
        const y = 100 + length * dy;
        const arrow = [[x, y], [x - 8 * dx - 4 * dy, y - 8 * dy + 4 * dx], [x - 8 * dx + 4 * dy, y - 8 * dy - 4 * dx]]
          .map((point) => point.join(",")).join(" ");
        return (
          <g key={index}>
            <line x1="150" y1="100" x2={x} y2={y} stroke="#6C44D9" strokeWidth="2" />
            <polygon points={arrow} fill="#6C44D9" />
            <text x={x + 14 * dx} y={y + 13 * dy + 4} textAnchor={dx > 0.1 ? "start" : dx < -0.1 ? "end" : "middle"} fontSize="10" fill="currentColor">
              {[label, String(magnitude), unit].filter(Boolean).join(" ")}
            </text>
          </g>
        );
      })}
      <circle cx="150" cy="100" r="3" fill="currentColor" />
    </svg>
  );
}

export function DiagramGraphic({ spec }: { spec: DiagramSpec }) {
    switch (spec.type) {
      case "parallel_resistor": {
        const comps = spec.components?.length
          ? spec.components
          : [{ resistance: 6, unit: "Ω" }, { resistance: 3, unit: "Ω" }];
        const tA = spec.terminals?.[0] || "A";
        const tB = spec.terminals?.[1] || "B";
        const height = Math.max(130, 50 + comps.length * 42);
        const midY = height / 2;
        return (
          <svg viewBox={`0 0 300 ${height}`} className="w-full max-w-[310px]" role="img" aria-label={spec.title || "Parallel Resistor Network"}>
            <line x1="25" y1={midY} x2="75" y2={midY} stroke="currentColor" strokeWidth="2" />
            <line x1="225" y1={midY} x2="275" y2={midY} stroke="currentColor" strokeWidth="2" />
            <circle cx="25" cy={midY} r="3.5" fill="currentColor" />
            <circle cx="275" cy={midY} r="3.5" fill="currentColor" />
            <text x="14" y={midY + 4} fontSize="12" fontWeight="bold" fill="currentColor">{tA}</text>
            <text x="282" y={midY + 4} fontSize="12" fontWeight="bold" fill="currentColor">{tB}</text>
            {comps.map((c, idx) => {
              const y = 32 + idx * 42;
              const label = `${c.resistance ?? c.value ?? "R"}${c.unit === "ohm" ? "Ω" : c.unit ?? "Ω"}`;
              return (
                <g key={idx}>
                  <line x1="75" y1={midY} x2="75" y2={y} stroke="currentColor" strokeWidth="2" />
                  <line x1="225" y1={midY} x2="225" y2={y} stroke="currentColor" strokeWidth="2" />
                  <line x1="75" y1={y} x2="122" y2={y} stroke="currentColor" strokeWidth="2" />
                  {ResistorZigzag({ x: 122, y })}
                  <line x1="178" y1={y} x2="225" y2={y} stroke="currentColor" strokeWidth="2" />
                  <text x="150" y={y - 12} textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">
                    {c.label ? `${c.label} = ${label}` : label}
                  </text>
                </g>
              );
            })}
          </svg>
        );
      }

      case "series_resistor": {
        const comps = spec.components?.length
          ? spec.components
          : [{ resistance: 4, unit: "Ω" }, { resistance: 8, unit: "Ω" }];
        const terminalX = 60 + 80 * comps.length;
        return (
          <svg viewBox={"0 0 " + (terminalX + 34) + " 90"} className="w-full max-w-[320px]" role="img" aria-label={spec.title || "Series Resistor Circuit"}>
            <line x1="20" y1="50" x2="60" y2="50" stroke="currentColor" strokeWidth="2" />
            <circle cx="20" cy="50" r="3.5" fill="currentColor" />
            <text x="20" y="69" textAnchor="middle" fontSize="12" fontWeight="bold" fill="currentColor">{spec.terminals?.[0] || "A"}</text>
            {comps.map((c, idx) => {
              const startX = 60 + idx * 80;
              const label = `${c.resistance ?? c.value ?? "R"}${c.unit === "ohm" ? "Ω" : c.unit ?? "Ω"}`;
              return (
                <g key={idx}>
                  {ResistorZigzag({ x: startX, y: 50 })}
                  <line x1={startX + 56} y1={50} x2={startX + 80} y2={50} stroke="currentColor" strokeWidth="2" />
                  <text x={startX + 28} y={30} textAnchor="middle" fontSize="11" fontWeight="600" fill="currentColor">{label}</text>
                </g>
              );
            })}
            <circle cx={terminalX} cy="50" r="3.5" fill="currentColor" />
            <text x={terminalX} y="69" textAnchor="middle" fontSize="12" fontWeight="bold" fill="currentColor">{spec.terminals?.[1] || "B"}</text>
          </svg>
        );
      }

      case "capacitor_circuit": {
        const comps = spec.components?.length
          ? spec.components
          : [{ capacitance: 4, unit: "µF" }, { capacitance: 6, unit: "µF" }];
        return (
          <svg viewBox="0 0 300 120" className="w-full max-w-[300px]" role="img" aria-label={spec.title || "Capacitor Network"}>
            <line x1="20" y1="60" x2="80" y2="60" stroke="currentColor" strokeWidth="2" />
            <line x1="220" y1="60" x2="280" y2="60" stroke="currentColor" strokeWidth="2" />
            {comps.slice(0, 2).map((c, idx) => {
              const y = idx === 0 ? 35 : 85;
              const label = `${c.capacitance ?? c.value ?? "C"} ${c.unit || "µF"}`;
              return (
                <g key={idx}>
                  <line x1="80" y1="60" x2="80" y2={y} stroke="currentColor" strokeWidth="2" />
                  <line x1="220" y1="60" x2="220" y2={y} stroke="currentColor" strokeWidth="2" />
                  <line x1="80" y1={y} x2="144" y2={y} stroke="currentColor" strokeWidth="2" />
                  <line x1="144" y1={y - 12} x2="144" y2={y + 12} stroke="currentColor" strokeWidth="2.5" />
                  <line x1="156" y1={y - 12} x2="156" y2={y + 12} stroke="currentColor" strokeWidth="2.5" />
                  <line x1="156" y1={y} x2="220" y2={y} stroke="currentColor" strokeWidth="2" />
                  <text x="150" y={y - 16} textAnchor="middle" fontSize="10" fontWeight="600" fill="currentColor">{label}</text>
                </g>
              );
            })}
          </svg>
        );
      }

      case "pulley_system": {
        const m1 = spec.components?.[0]?.value ?? "m₁";
        const m2 = spec.components?.[1]?.value ?? "m₂";
        return (
          <svg viewBox="0 0 240 180" className="w-full max-w-[240px]" role="img" aria-label={spec.title || "Atwood Pulley System"}>
            <line x1="60" y1="15" x2="180" y2="15" stroke="currentColor" strokeWidth="3" />
            <line x1="120" y1="15" x2="120" y2="48" stroke="currentColor" strokeWidth="2" />
            <circle cx="120" cy="54" r="22" fill="none" stroke="currentColor" strokeWidth="2.5" />
            <circle cx="120" cy="54" r="3" fill="currentColor" />
            <line x1="98" y1="54" x2="98" y2="115" stroke="currentColor" strokeWidth="1.8" />
            <line x1="142" y1="54" x2="142" y2="132" stroke="currentColor" strokeWidth="1.8" />
            <rect x="82" y="115" width="32" height="28" rx="4" fill="none" stroke="#6C44D9" strokeWidth="2" />
            <rect x="126" y="132" width="32" height="28" rx="4" fill="none" stroke="#6C44D9" strokeWidth="2" />
            <text x="98" y="133" textAnchor="middle" fontSize="11" fontWeight="bold" fill="currentColor">{String(m1)}</text>
            <text x="142" y="150" textAnchor="middle" fontSize="11" fontWeight="bold" fill="currentColor">{String(m2)}</text>
          </svg>
        );
      }

      case "ray_optics":
        return (
          <svg viewBox="0 0 300 140" className="w-full max-w-[310px]" role="img" aria-label={spec.title || "Ray Optics Lens Diagram"}>
            <line x1="15" y1="70" x2="285" y2="70" stroke="currentColor" strokeWidth="1.2" strokeDasharray="4 3" />
            <path d="M150 20 Q168 70 150 120 Q132 70 150 20 Z" fill="rgba(108,68,217,0.12)" stroke="#6C44D9" strokeWidth="2" />
            <line x1="55" y1="70" x2="55" y2="40" stroke="currentColor" strokeWidth="2.5" />
            <polygon points="55,34 51,42 59,42" fill="currentColor" />
            <line x1="55" y1="40" x2="150" y2="40" stroke="#6C44D9" strokeWidth="1.8" />
            <line x1="150" y1="40" x2="255.56" y2="103.33" stroke="#6C44D9" strokeWidth="1.8" />
            <line x1="55" y1="40" x2="255.56" y2="103.33" stroke="currentColor" strokeWidth="1.4" />
            <line x1="255.56" y1="70" x2="255.56" y2="100" stroke="currentColor" strokeWidth="2" />
            <polygon points="255.56,104 251.56,96 259.56,96" fill="currentColor" />
            <text x="100" y="84" textAnchor="middle" fontSize="10" fill="currentColor">F</text>
            <circle cx="100" cy="70" r="2.5" fill="currentColor" />
            <text x="55" y="86" textAnchor="middle" fontSize="10" fill="currentColor">Object</text>
            <text x="200" y="84" textAnchor="middle" fontSize="10" fill="currentColor">F</text>
            <circle cx="200" cy="70" r="2.5" fill="currentColor" />
          </svg>
        );

      case "force_diagram":
      case "vector_diagram":
      case "projectile_motion":
        if (spec.type !== "projectile_motion" && spec.components?.some(({ magnitude }) => magnitude !== undefined)) return VectorGraphic({ spec });
        return (
          <svg viewBox="0 0 280 160" className="w-full max-w-[290px]" role="img" aria-label={spec.title || "Mechanics Vector Diagram"}>
            <line x1="30" y1="135" x2="255" y2="135" stroke="currentColor" strokeWidth="1.8" />
            <line x1="30" y1="135" x2="30" y2="20" stroke="currentColor" strokeWidth="1.8" />
            {spec.type === "projectile_motion" ? (
              <path d="M30 135 Q140 15 245 135" fill="none" stroke="#6C44D9" strokeWidth="2.4" strokeDasharray="5 3" />
            ) : (
              <>
                <line x1="30" y1="135" x2="165" y2="50" stroke="#6C44D9" strokeWidth="2.5" />
                <polygon points="170,47 160,49 165,56" fill="#6C44D9" />
              </>
            )}
            {(spec.annotations ?? ["θ", "v₀"]).slice(0, 3).map((a, idx) => (
              <text key={idx} x={70 + idx * 60} y={115 - idx * 25} fontSize="11" fill="currentColor">{a}</text>
            ))}
          </svg>
        );

      case "wave_diagram":
        return (
          <svg viewBox="0 0 300 120" className="w-full max-w-[300px]" role="img" aria-label={spec.title || "Wave Diagram"}>
            <line x1="20" y1="60" x2="285" y2="60" stroke="currentColor" strokeWidth="1.3" />
            <path d="M20 60 Q55 15 90 60 T160 60 T230 60 T285 60" fill="none" stroke="#6C44D9" strokeWidth="2.4" />
            <text x="90" y="105" textAnchor="middle" fontSize="10" fill="currentColor">λ</text>
          </svg>
        );

      case "motion_graph":
      case "thermodynamic_graph":
      case "kinetics_graph":
      case "population_graph":
      case "energy_diagram":
        return CoordinateGraph({ spec });

      case "genetics_cross":
        return (
          <svg viewBox="0 0 220 160" className="w-full max-w-[230px]" role="img" aria-label={spec.title || "Punnett Square"}>
            <rect x="60" y="40" width="120" height="100" fill="none" stroke="currentColor" strokeWidth="2" />
            <line x1="120" y1="40" x2="120" y2="140" stroke="currentColor" strokeWidth="1.5" />
            <line x1="60" y1="90" x2="180" y2="90" stroke="currentColor" strokeWidth="1.5" />
            {(spec.annotations ?? ["T", "t", "T", "t"]).slice(0, 4).map((g, i) => (
              <text
                key={i}
                x={i < 2 ? 90 + i * 60 : 40}
                y={i < 2 ? 28 : 70 + (i - 2) * 50}
                textAnchor="middle"
                fontSize="12"
                fontWeight="bold"
                fill="#6C44D9"
              >
                {g}
              </text>
            ))}
          </svg>
        );

      case "cell_structure":
      case "biological_cycle":
      case "molecular_structure":
      case "experimental_setup":
      case "reaction_pathway":
        if (spec.points?.length && spec.links?.length) return Schematic({ spec });
        // Retain the legacy schematic for question snapshots created before links were supported.
      default:
        return (
          <svg viewBox="0 0 280 150" className="w-full max-w-[280px]" role="img" aria-label={spec.title || "Scientific Schematic"}>
            <ellipse cx="140" cy="75" rx="105" ry="52" fill="rgba(108,68,217,0.08)" stroke="#6C44D9" strokeWidth="2" />
            <circle cx="140" cy="75" r="24" fill="rgba(150,113,246,0.18)" stroke="currentColor" strokeWidth="1.8" />
            {(spec.annotations ?? [spec.type.replace(/_/g, " ")]).slice(0, 3).map((label, i) => (
              <text key={i} x="140" y={34 + i * 44} textAnchor="middle" fontSize="11" fill="currentColor">
                {label}
              </text>
            ))}
          </svg>
        );
    }
}

export function DiagramRenderer({ spec, inline }: { spec?: DiagramSpec; inline?: boolean }) {
  if (!spec) return null;

  if (inline) {
    return (
      <span className="flex flex-col items-start">
        {spec.title && <span className="text-xs font-semibold">{spec.title}</span>}
        <DiagramGraphic spec={spec} />
        {spec.caption && <span className="text-xs text-muted">{spec.caption}</span>}
      </span>
    );
  }

  return (
    <figure className="my-3 rounded-[16px] border border-border bg-secondary/20 p-3 flex flex-col items-center">
      {spec.title && <p className="text-xs font-semibold mb-1.5 text-center">{spec.title}</p>}
      <DiagramGraphic spec={spec} />
      {spec.caption && <figcaption className="text-[11px] text-muted mt-1.5 text-center">{spec.caption}</figcaption>}
    </figure>
  );
}
