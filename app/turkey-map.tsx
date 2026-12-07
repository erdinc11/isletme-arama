"use client";

import { MapPin } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent } from "react";

type Feature = { name: string; region: string; center: number[]; rings: number[][][] };
const width = 710;
const height = 309;
const markers = [
  { name: "İstanbul", x: 122.3, y: 56.3, label: true },
  { name: "İzmir", x: 55.8, y: 179.6, label: true },
  { name: "Ankara", x: 264.8, y: 108.3, label: true },
  { name: "Antalya", x: 186.4, y: 252.5, label: true },
  { name: "Samsun", x: 391.7, y: 43.4, label: false },
  { name: "Trabzon", x: 515.9, y: 57.0, label: true },
  { name: "Gaziantep", x: 430.1, y: 243.8, label: true },
  { name: "Van", x: 649.7, y: 175.8, label: false },
];

export default function TurkeyMap({ province, region, onSelect }: {
  province: string; region: string; onSelect: (name: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const paths = useRef<Array<{ feature: Feature; path: Path2D }>>([]);
  const [features, setFeatures] = useState<Feature[]>([]);
  const [hover, setHover] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/turkiye-map.json", { signal: controller.signal })
      .then((response) => response.ok ? response.json() as Promise<Feature[]> : [])
      .then(setFeatures)
      .catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    paths.current = features.map((feature) => {
      const path = new Path2D();
      for (const ring of feature.rings) {
        path.moveTo(ring[0][0], ring[0][1]);
        for (const [x, y] of ring.slice(1)) path.lineTo(x, y);
        path.closePath();
      }
      return { feature, path };
    });
  }, [features]);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const draw = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      element.width = Math.round(width * scale);
      element.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      const fill = context.createLinearGradient(60, 30, 520, 260);
      fill.addColorStop(0, "#2b5141");
      fill.addColorStop(1, "#16352f");
      for (const { feature, path } of paths.current) {
        const selected = province === feature.name || hover === feature.name;
        const active = region && !province && region === feature.region;
        context.fillStyle = selected ? "#5b874b" : active ? "#416a40" : fill;
        context.strokeStyle = selected ? "#b8ee78" : "#548365";
        context.lineWidth = selected ? 1.5 : .77;
        context.fill(path, "evenodd");
        context.stroke(path);
      }
    };
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [features, hover, province, region]);

  function atPoint(event: PointerEvent<HTMLCanvasElement>) {
    const element = canvas.current;
    const box = element?.getBoundingClientRect();
    const ctx = element?.getContext("2d");
    if (!element || !ctx || !box || !box.width || !box.height) return;
    const x = (event.clientX - box.left) / box.width * element.width;
    const y = (event.clientY - box.top) / box.height * element.height;
    return paths.current.find(({ path }) => ctx.isPointInPath(path, x, y, "evenodd"))?.feature.name;
  }

  const selectedFeature = features.find(({ name }) => name === province);
  const allMarkers = selectedFeature && !markers.some(({ name }) => name === province)
    ? [...markers, { name: province, x: selectedFeature.center[0], y: selectedFeature.center[1], label: true }] : markers;

  return (
    <div className="map-art" aria-label="Türkiye il seçici">
      <div className="map-grid" aria-hidden="true" />
      <div className="map-compass" aria-hidden="true"><span>K</span><i /></div>
      <div className="map-stage">
        <canvas
          ref={canvas}
          className={hover ? "over-province" : undefined}
          aria-hidden="true"
          onPointerMove={(event) => setHover(atPoint(event) ?? "")}
          onPointerLeave={() => setHover("")}
          onPointerUp={(event) => { const name = atPoint(event); if (name) onSelect(name); }}
        />
        {allMarkers.map(({ name, x, y, label }) => (
          <button
            key={name}
            type="button"
            style={{ left: `${x / width * 100}%`, top: `${y / height * 100}%` }}
            className={`map-marker${label ? " mapped-label" : ""}${province === name ? " selected" : ""}`}
            aria-label={`${name} ilini seç`}
            title={name}
            onPointerEnter={() => setHover(name)}
            onPointerLeave={() => setHover("")}
            onClick={() => onSelect(name)}
          >
            <span className="map-halo" /><span className="map-dot" /><span className="map-city">{name}</span>
          </button>
        ))}
      </div>
      <span className="map-caption"><MapPin size={13} /> {hover || province || region || "Türkiye"}</span>
      <a className="map-credit" href="https://www.geoboundaries.org/" target="_blank" rel="noreferrer">© geoBoundaries</a>
    </div>
  );
}
