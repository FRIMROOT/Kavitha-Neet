"use client";

import React, { useMemo } from "react";
import katex from "katex";
import { sanitizeDisplayText } from "@/lib/security/sanitize";

interface MathSegment {
  type: "text" | "inline" | "display";
  content: string;
}

function splitMathSegments(input: string): MathSegment[] {
  const clean = sanitizeDisplayText(input);
  const segments: MathSegment[] = [];
  const regex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(clean)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: "text", content: clean.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith("$$")) {
      segments.push({ type: "display", content: token.slice(2, -2).trim() });
    } else {
      segments.push({ type: "inline", content: token.slice(1, -1).trim() });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < clean.length) {
    segments.push({ type: "text", content: clean.slice(lastIndex) });
  }
  return segments;
}

export function MathText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const segments = useMemo(() => splitMathSegments(text), [text]);

  return (
    <span className={className}>
      {segments.map((seg, idx) => {
        if (seg.type === "text") {
          return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
        }
        const html = katex.renderToString(seg.content, {
          displayMode: seg.type === "display",
          throwOnError: false,
          strict: false,
          trust: false,
        });
        return (
          <span
            key={idx}
            className={seg.type === "display" ? "block my-2 overflow-x-auto" : "inline-block align-middle mx-0.5"}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}
