import React, { useEffect, useRef, useState } from "react";
import { Button } from "./material.js";
type Position = { x: number; y: number };
function ActionIcon({ name }: { name: "add" | "order" | "reset" | "close" }) {
  const paths = {
    add: "M12 5v14M5 12h14",
    close: "m6 6 12 12M6 18 18 6",
    order: "M9 5H5v16h14V5h-4M9 3h6v4H9zM8 12h8M8 16h6",
    reset: "M4 10a8 8 0 1 1 1 8M4 4v6h6",
  };
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
const viewport = () => ({
  width: window.visualViewport?.width ?? window.innerWidth,
  height: window.visualViewport?.height ?? window.innerHeight,
  left: window.visualViewport?.offsetLeft ?? 0,
  top: window.visualViewport?.offsetTop ?? 0,
});
const key = "playita.inventory.actions.position";
export function clampActionPosition(
  p: Position,
  width: number,
  height: number,
): Position {
  return {
    x: Math.max(12, Math.min(p.x, Math.max(12, width - 68))),
    y: Math.max(
      Math.min(84, Math.max(12, height - 164)),
      Math.min(p.y, Math.max(12, height - 164)),
    ),
  };
}
export function InventoryActions({
  onNew,
  onOrder,
  hidden,
}: {
  onNew: () => void;
  onOrder: () => void;
  hidden: boolean;
}) {
  const [preferred, setPreferred] = useState<Position | null>(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(key) || "null");
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y))
        return saved;
    } catch {}
    return null;
  });
  const [screen, setScreen] = useState(viewport);
  const [open, setOpen] = useState(false);
  const position = clampActionPosition(
    preferred ?? { x: screen.width - 76, y: screen.height - 180 },
    screen.width,
    screen.height,
  );
  const menuWidth = Math.min(240, screen.width - 24);
  const spaceAbove = Math.max(0, position.y - 24);
  const spaceBelow = Math.max(0, screen.height - position.y - 80);
  const above = spaceAbove >= spaceBelow;
  const root = useRef<HTMLDivElement>(null),
    drag = useRef<{
      id: number;
      x: number;
      y: number;
      start: Position;
      moved: boolean;
    } | null>(null),
    suppressClick = useRef(false);
  useEffect(() => {
    const resize = () => setScreen(viewport());
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("scroll", resize);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("scroll", resize);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    try {
      if (preferred)
        window.localStorage.setItem(key, JSON.stringify(preferred));
      else window.localStorage.removeItem(key);
    } catch {}
  }, [preferred]);
  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);
  if (hidden) return null;
  return (
    <div
      ref={root}
      className="inventory-floating-actions"
      style={{ left: position.x + screen.left, top: position.y + screen.top }}
    >
      {open && (
        <div
          className="inventory-action-menu"
          role="group"
          aria-label="Opciones de inventario"
          style={{
            width: menuWidth,
            left:
              Math.max(
                12,
                Math.min(position.x, screen.width - menuWidth - 12),
              ) - position.x,
            maxHeight: above ? spaceAbove : spaceBelow,
            ...(above ? { bottom: 68 } : { top: 68 }),
          }}
        >
          <Button
            onClick={() => {
              setOpen(false);
              onNew();
            }}
          >
            <ActionIcon name="add" />
            <span>Nuevo producto</span>
          </Button>
          <Button
            tone="secondary"
            onClick={() => {
              setOpen(false);
              onOrder();
            }}
          >
            <ActionIcon name="order" />
            <span>Preparar pedido</span>
          </Button>
          <Button
            onClick={() => {
              drag.current = null;
              suppressClick.current = false;
              setPreferred(null);
              setOpen(false);
            }}
          >
            <ActionIcon name="reset" />
            <span>Restablecer posición</span>
          </Button>
        </div>
      )}
      <Button
        className="inventory-fab"
        aria-label="Acciones de inventario"
        aria-expanded={open}
        title="Toca para abrir; arrastra para mover"
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          suppressClick.current = false;
          drag.current = {
            id: e.pointerId,
            x: e.clientX,
            y: e.clientY,
            start: position,
            moved: false,
          };
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const dx = e.clientX - d.x,
            dy = e.clientY - d.y;
          if (Math.hypot(dx, dy) > 6) d.moved = true;
          if (d.moved) {
            setOpen(false);
            setPreferred(
              clampActionPosition(
                { x: d.start.x + dx, y: d.start.y + dy },
                screen.width,
                screen.height,
              ),
            );
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          if (d?.id !== e.pointerId) return;
          suppressClick.current = !!d?.moved;
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          if (drag.current) {
            suppressClick.current = drag.current.moved;
            drag.current = null;
          }
        }}
        onPointerCancel={() => {
          drag.current = null;
          suppressClick.current = true;
        }}
        onClick={() => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          setOpen((o) => !o);
        }}
      >
        <ActionIcon name={open ? "close" : "add"} />
      </Button>
    </div>
  );
}
