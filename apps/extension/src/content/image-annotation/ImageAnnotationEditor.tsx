import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { validateImageAnnotation, type AnnotationPoint, type ImageAnnotation, type ImageAnnotationObject, type ImageIdentity } from "@lumen/schema";
import { AnnotationArtwork } from "./AnnotationArtwork";
import { clamp, commitObjects, hitObject, normalizeRotation, objectBounds, redoObjects, undoObjects, type AnnotationHistory } from "./annotation-model";

interface Props {
  image: ImageIdentity;
  onCancel: () => void;
  onPublish: (annotation: ImageAnnotation, body: string, anonymous: boolean) => Promise<void>;
}
type Gesture = { pointerId: number; kind: "draw" | "move" | "rotate"; start: AnnotationPoint; before: ImageAnnotationObject[]; object: ImageAnnotationObject; angle?: number };

export function ImageAnnotationEditor({ image, onCancel, onPublish }: Props) {
  const [history, setHistory] = useState<AnnotationHistory>({ past: [], present: [], future: [] });
  const [tool, setTool] = useState<"draw" | "select" | "text">("draw");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [color, setColor] = useState(() => {
    const host = typeof document === "undefined" || typeof document.getElementById !== "function" ? null : document.getElementById("lumen-root");
    const primary = host && typeof getComputedStyle === "function" ? getComputedStyle(host).getPropertyValue("--lumen-color-primary").trim() : "";
    return /^#[a-fA-F0-9]{6}$/.test(primary) ? primary : "#317ea6";
  });
  const [body, setBody] = useState("");
  const [anonymous, setAnonymous] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const canvas = useRef<SVGSVGElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const ratio = image.naturalWidth / image.naturalHeight;
  const objects = history.present;
  const selected = objects.find((object) => object.id === selectedId);
  const bounds = selected ? objectBounds(selected, ratio) : null;
  const stateRef = useRef({ busy, dirty: false, onCancel });
  stateRef.current = { busy, dirty: objects.length > 0 || body.trim().length > 0, onCancel };
  function cancel() {
    const state = stateRef.current;
    if (!state.busy && (!state.dirty || window.confirm("Discard this image Lens draft?"))) state.onCancel();
  }
  useEffect(() => {
    const priorFocus = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); cancel(); }
      if (event.key === "Tab") {
        const items = [...(dialog.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex='0']") ?? [])];
        const focused = dialog.current?.getRootNode() instanceof ShadowRoot ? (dialog.current.getRootNode() as ShadowRoot).activeElement : document.activeElement;
        const index = items.indexOf(focused as HTMLElement);
        if ((event.shiftKey && index <= 0) || (!event.shiftKey && index === items.length - 1)) { event.preventDefault(); (event.shiftKey ? items.at(-1) : items[0])?.focus(); }
      }
    };
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("keydown", key, true); priorFocus?.focus(); };
  }, []);

  function commit(next: ImageAnnotationObject[]) { setHistory((current) => commitObjects(current, next)); }
  function updateSelected(patch: Partial<ImageAnnotationObject>) {
    commit(objects.map((object) => object.id === selectedId ? { ...object, ...patch } as ImageAnnotationObject : object));
  }
  function point(event: ReactPointerEvent): AnnotationPoint {
    const rect = canvas.current!.getBoundingClientRect();
    return { x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) };
  }
  function angle(p: AnnotationPoint, object: ImageAnnotationObject) { return Math.atan2((p.y - object.y) / ratio, p.x - object.x) * 180 / Math.PI; }
  function begin(event: ReactPointerEvent<SVGSVGElement>) {
    if (busy || event.button !== 0 || gesture.current) return;
    event.preventDefault();
    const p = point(event);
    const rotate = (event.target as Element).getAttribute("data-rotate") === "true";
    if (rotate && selected) {
      gesture.current = { pointerId: event.pointerId, kind: "rotate", start: p, before: objects, object: selected, angle: angle(p, selected) };
    } else if (tool === "draw") {
      if (objects.length >= 100) { setError("This Lens can contain up to 100 objects."); return; }
      const object: ImageAnnotationObject = { id: crypto.randomUUID(), type: "stroke", x: p.x, y: p.y, rotation: 0, color, width: 0.004, points: [{ x: 0, y: 0 }] };
      gesture.current = { pointerId: event.pointerId, kind: "draw", start: p, before: objects, object };
      setSelectedId(null);
      setHistory((current) => ({ ...current, present: [...objects, object] }));
    } else if (tool === "text") {
      if (objects.length >= 100) { setError("This Lens can contain up to 100 objects."); return; }
      const object: ImageAnnotationObject = { id: crypto.randomUUID(), type: "text", text: "Text", x: p.x, y: p.y, rotation: 0, color, fontSize: 0.04 };
      commit([...objects, object]); setSelectedId(object.id); setTool("select");
      return;
    } else {
      const object = hitObject(objects, p, ratio);
      setSelectedId(object?.id ?? null);
      if (!object) return;
      gesture.current = { pointerId: event.pointerId, kind: "move", start: p, before: objects, object };
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: ReactPointerEvent<SVGSVGElement>) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const p = point(event);
    let object = current.object;
    if (current.kind === "draw" && object.type === "stroke") {
      const last = object.points.at(-1)!;
      const next = { x: p.x - object.x, y: p.y - object.y };
      if (Math.hypot(next.x - last.x, (next.y - last.y) / ratio) < 0.001 || object.points.length >= 2000) return;
      object = { ...object, points: [...object.points, next] };
      current.object = object;
    } else if (current.kind === "move") {
      object = { ...object, x: clamp(object.x + p.x - current.start.x), y: clamp(object.y + p.y - current.start.y) };
    } else if (current.kind === "rotate") {
      object = { ...object, rotation: normalizeRotation(object.rotation + angle(p, object) - current.angle!) };
    }
    setHistory((state) => ({ ...state, present: current.kind === "draw" ? [...current.before, object] : current.before.map((item) => item.id === object.id ? object : item) }));
  }
  function finish(event: ReactPointerEvent<SVGSVGElement>, cancelled = false) {
    const current = gesture.current;
    if (!current || current.pointerId !== event.pointerId) return;
    gesture.current = null;
    const empty = current.kind === "draw" && current.object.type === "stroke" && current.object.points.length < 2;
    setHistory((state) => cancelled || empty ? { ...state, present: current.before } : commitObjects({ ...state, present: current.before }, state.present));
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  async function publish() {
    if (busy) return;
    const annotation = validateImageAnnotation({ version: 1, objects });
    if (!annotation || !body.trim()) { setError("Add a drawing or text and a message before publishing. Limit: 20,000 points and 5,000 annotation characters."); return; }
    setBusy(true); setError(null);
    try { await onPublish(annotation, body.trim(), anonymous); }
    catch (err) { setError(err instanceof Error ? err.message : "Could not publish. Your draft is still here."); setBusy(false); }
  }
  return <div className="image-editor-backdrop" data-lumen-overlay="">
    <div ref={dialog} className="image-editor" role="dialog" aria-modal="true" aria-label="Create image Lens">
      <header><div><span className="image-annotation-eyebrow">LUMEN / IMAGE</span><strong>Leave your mark.</strong><small>Draw or place text. Your message stays with the image.</small></div><button className="image-annotation-dismiss" type="button" onClick={cancel} disabled={busy} aria-label="Close image editor">Close</button></header>
      <div className="image-editor-toolbar" role="toolbar" aria-label="Annotation tools">
        {(["draw", "select", "text"] as const).map((name) => <button key={name} type="button" aria-pressed={tool === name} onClick={() => setTool(name)} disabled={busy}>{name === "draw" ? "Draw" : name === "select" ? "Move / rotate" : "Place text"}</button>)}
        <label>Color <input type="color" aria-label="Annotation color" value={selected?.color ?? color} disabled={busy} onChange={(e) => { setColor(e.target.value); if (selected) updateSelected({ color: e.target.value }); }} /></label>
        <button type="button" disabled={busy || !history.past.length} onClick={() => { setHistory(undoObjects); setSelectedId(null); }}>Undo</button>
        <button type="button" disabled={busy || !history.future.length} onClick={() => { setHistory(redoObjects); setSelectedId(null); }}>Redo</button>
      </div>
      <div className="image-editor-workspace">
        <div className="image-editor-stage"><div className="image-editor-canvas" style={{ aspectRatio: `${ratio}`, width: `min(100%, ${ratio * 52}vh)` }}>
          <img src={image.src} alt={image.alt || "Image being annotated"} draggable={false} />
          <svg ref={canvas} viewBox={`0 0 1000 ${1000 / ratio}`} preserveAspectRatio="none" className={`image-editor-svg tool-${tool}`} aria-label="Annotation canvas" onPointerDown={begin} onPointerMove={move} onPointerUp={(e) => finish(e)} onPointerCancel={(e) => finish(e, true)} onLostPointerCapture={(e) => finish(e, true)}>
            <AnnotationArtwork objects={objects} ratio={ratio} />
            {selected && bounds && <g transform={`translate(${selected.x * 1000} ${selected.y * 1000 / ratio}) rotate(${selected.rotation})`}>
              <rect className="image-object-selection" x={bounds.x * 1000 - 8} y={bounds.y * 1000 / ratio - 8} width={Math.max(12, bounds.width * 1000) + 16} height={Math.max(12, bounds.height * 1000 / ratio) + 16} />
              <line className="image-object-selection" x1={bounds.x * 1000 + bounds.width * 500} x2={bounds.x * 1000 + bounds.width * 500} y1={bounds.y * 1000 / ratio - 8} y2={bounds.y * 1000 / ratio - 36} />
              <circle data-rotate="true" className="image-object-rotation" cx={bounds.x * 1000 + bounds.width * 500} cy={bounds.y * 1000 / ratio - 36} r="12" />
            </g>}
          </svg>
        </div></div>
        <aside className="image-editor-inspector"><div className="image-inspector-heading"><span>Objects</span><span>{objects.length}</span></div>
          <small>{tool === "draw" ? "Drag to draw a stroke." : tool === "text" ? "Click the image to place text." : "Select an object and drag it. Use the round handle to rotate."}</small>
          <div className="image-object-list" aria-label="Annotation objects">{objects.map((object, index) => <button type="button" key={object.id} disabled={busy} aria-pressed={object.id === selectedId} onClick={() => { setSelectedId(object.id); setTool("select"); }}>{object.type === "text" ? object.text.slice(0, 35) || "Empty text" : `Stroke ${index + 1}`}</button>)}</div>
          {!objects.length && <p className="image-objects-empty">A stroke or a few words.<br />Start anywhere on the image.</p>}
          {selected && <fieldset disabled={busy}><legend>Selected object</legend>
            {selected.type === "text" && <label>Text<textarea aria-label="Annotation text" value={selected.text} maxLength={500} onChange={(e) => updateSelected({ text: e.target.value })} /></label>}
            <label>Rotation<input type="range" min="-180" max="180" step="1" value={selected.rotation} aria-label="Object rotation" onChange={(e) => updateSelected({ rotation: Number(e.target.value) })} /><output>{Math.round(selected.rotation)} deg</output></label>
            <label>{selected.type === "text" ? "Text size" : "Stroke width"}<input type="range" min={selected.type === "text" ? 0.01 : 0.001} max={selected.type === "text" ? 0.15 : 0.05} step="0.001" value={selected.type === "text" ? selected.fontSize : selected.width} aria-label="Object size" onChange={(e) => updateSelected(selected.type === "text" ? { fontSize: Number(e.target.value) } : { width: Number(e.target.value) })} /></label>
            <div className="image-object-nudge">{([["Left", -0.01, 0], ["Up", 0, -0.01], ["Down", 0, 0.01], ["Right", 0.01, 0]] as const).map(([label, dx, dy]) => <button key={label} type="button" onClick={() => updateSelected({ x: clamp(selected.x + dx), y: clamp(selected.y + dy) })}>{label}</button>)}</div>
            <button type="button" onClick={() => { commit(objects.filter((object) => object.id !== selectedId)); setSelectedId(null); }}>Delete object</button>
          </fieldset>}
        </aside>
      </div>
      <footer><label className="image-message-label"><span>Your message</span><textarea aria-label="Lens message" placeholder="Leave a message about your annotation..." maxLength={4096} value={body} disabled={busy} onChange={(e) => setBody(e.target.value)} /></label>
        <div className="image-editor-publish"><label><input type="checkbox" checked={anonymous} disabled={busy} onChange={(e) => setAnonymous(e.target.checked)} /> Anonymous</label><small>Published annotations cannot be edited.</small><button type="button" disabled={busy || !objects.length || !body.trim()} onClick={() => void publish()}>{busy ? "Publishing..." : "Publish Lens"}<span className="image-action-arrow" aria-hidden="true">{"\u2197"}</span></button></div>
        {error && <p role="alert" className="image-annotation-error">{error}</p>}
      </footer>
    </div>
  </div>;
}
