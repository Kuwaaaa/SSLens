import type { ImageAnnotationObject } from "@lumen/schema";

export function AnnotationArtwork({ objects, ratio }: { objects: ImageAnnotationObject[]; ratio: number }) {
  const height = 1000 / ratio;
  return <>{objects.map((object) => <g key={object.id} transform={`translate(${object.x * 1000} ${object.y * height}) rotate(${object.rotation})`}>
    {object.type === "stroke" ? <polyline points={object.points.map((point) => `${point.x * 1000},${point.y * height}`).join(" ")} fill="none" stroke={object.color} strokeWidth={object.width * 1000} strokeLinecap="round" strokeLinejoin="round" /> : <text fill={object.color} fontSize={object.fontSize * 1000} fontFamily="system-ui, sans-serif" stroke="#ffffff" strokeWidth="2" paintOrder="stroke" strokeLinejoin="round">{object.text.split("\n").map((line, index) => <tspan key={index} x="0" dy={index ? "1.25em" : "0"}>{line}</tspan>)}</text>}
  </g>)}</>;
}
