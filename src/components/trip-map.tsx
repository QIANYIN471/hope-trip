"use client";

// 輕量互動地圖：OpenStreetMap 圖磚（免金鑰）自製 slippy map，
// 不加新套件。支援拖曳、縮放、編號圖釘、虛線連接、點圖釘回呼。
import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, LocateFixed, Map as MapIcon, MapPin, Minus, Navigation, Plus } from "lucide-react";

export type MapSpot = {
  id: string;
  name: string;
  time?: string;
  address?: string;
  latitude: number;
  longitude: number;
};

const TILE = 256;
function project(lat: number, lng: number, zoom: number) {
  const size = TILE * 2 ** zoom;
  const clamped = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clamped * Math.PI) / 180;
  return {
    x: ((lng + 180) / 360) * size,
    y: ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * size,
  };
}
function unproject(x: number, y: number, zoom: number) {
  const size = TILE * 2 ** zoom;
  const lng = (x / size) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI;
  return { lat, lng };
}
function tileUrl(zoom: number, x: number, y: number) {
  const max = 2 ** zoom;
  const wrappedX = ((x % max) + max) % max;
  return `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${y}.png`;
}
function fitView(spots: MapSpot[], width: number, height: number) {
  if (!spots.length) return { lat: 23.7, lng: 121, zoom: 7 };
  if (spots.length === 1) return { lat: spots[0].latitude, lng: spots[0].longitude, zoom: 14 };
  const pts = spots.map(s => project(s.latitude, s.longitude, 0));
  const spanX = Math.max(...pts.map(p => p.x)) - Math.min(...pts.map(p => p.x));
  const spanY = Math.max(...pts.map(p => p.y)) - Math.min(...pts.map(p => p.y));
  const zoomX = spanX > 0 ? Math.log2(Math.max(120, width - 110) / spanX) : 16;
  const zoomY = spanY > 0 ? Math.log2(Math.max(120, height - 110) / spanY) : 16;
  const zoom = Math.max(3, Math.min(16, Math.floor(Math.min(zoomX, zoomY))));
  const center = unproject(
    (Math.max(...pts.map(p => p.x)) + Math.min(...pts.map(p => p.x))) / 2 * 2 ** zoom,
    (Math.max(...pts.map(p => p.y)) + Math.min(...pts.map(p => p.y))) / 2 * 2 ** zoom,
    zoom,
  );
  return { ...center, zoom };
}
export function googleRouteUrl(spots: MapSpot[]) {
  if (!spots.length) return "https://www.google.com/maps";
  if (spots.length === 1) return `https://www.google.com/maps/search/?api=1&query=${spots[0].latitude},${spots[0].longitude}`;
  const origin = `${spots[0].latitude},${spots[0].longitude}`;
  const destination = `${spots[spots.length - 1].latitude},${spots[spots.length - 1].longitude}`;
  const waypoints = spots.slice(1, -1).map(s => `${s.latitude},${s.longitude}`).join("|");
  return `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${destination}${waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : ""}`;
}

export function ItineraryMap({ title, spots, missingCount, activeId, focus, onSelect }: {
  title: string;
  spots: MapSpot[];
  missingCount: number;
  activeId: string | null;
  focus: { id: string; nonce: number } | null;
  onSelect: (id: string) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 720, height: 340 });
  const [collapsed, setCollapsed] = useState(false);
  const [view, setView] = useState(() => fitView(spots, 720, 340));
  const [tilesOk, setTilesOk] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);
  const errorCount = useRef(0);
  const dragRef = useRef<{ x: number; y: number; lat: number; lng: number } | null>(null);
  const spotsKey = spots.map(s => `${s.id}:${s.latitude},${s.longitude}`).join("|");

  useEffect(() => {
    const el = boxRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) setSize({ width: rect.width, height: rect.height || 340 });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [collapsed]);

  // 景點集合改變（換天／新增）時重新縮放到全部圖釘；
  // 點行程卡片時地圖飛到該景點。用 render 期間調整狀態，避免 effect 連鎖渲染。
  const [prevSpotsKey, setPrevSpotsKey] = useState(spotsKey);
  if (spotsKey !== prevSpotsKey) {
    setPrevSpotsKey(spotsKey);
    setView(fitView(spots, size.width, size.height));
  }
  const [prevFocusNonce, setPrevFocusNonce] = useState<number | null>(null);
  if (focus && focus.nonce !== prevFocusNonce) {
    setPrevFocusNonce(focus.nonce);
    const spot = spots.find(s => s.id === focus.id);
    if (spot) setView(v => ({ lat: spot.latitude, lng: spot.longitude, zoom: Math.max(v.zoom, 13) }));
  }

  const centerPx = project(view.lat, view.lng, view.zoom);
  const topLeft = { x: centerPx.x - size.width / 2, y: centerPx.y - size.height / 2 };
  const tileX0 = Math.floor(topLeft.x / TILE);
  const tileY0 = Math.floor(topLeft.y / TILE);
  const tileX1 = Math.floor((topLeft.x + size.width) / TILE);
  const tileY1 = Math.floor((topLeft.y + size.height) / TILE);
  const maxTile = 2 ** view.zoom;
  const tiles: { key: string; left: number; top: number; src: string }[] = [];
  for (let tx = tileX0; tx <= tileX1; tx += 1) {
    for (let ty = tileY0; ty <= tileY1; ty += 1) {
      if (ty < 0 || ty >= maxTile) continue;
      tiles.push({ key: `${view.zoom}-${tx}-${ty}`, left: tx * TILE - topLeft.x, top: ty * TILE - topLeft.y, src: tileUrl(view.zoom, tx, ty) });
    }
  }
  const spotPx = spots.map(spot => {
    const p = project(spot.latitude, spot.longitude, view.zoom);
    return { spot, x: p.x - topLeft.x, y: p.y - topLeft.y };
  });
  const active = spots.find(s => s.id === activeId) ?? null;

  return (
    <section className="itinerary-map-card" aria-label={`${title}地圖`}>
      <div className="itinerary-map-head">
        <b><MapIcon size={16}/> {title}</b>
        <span className="itinerary-map-actions">
          <a href={googleRouteUrl(spots)} target="_blank" rel="noopener noreferrer"><Navigation size={14}/> Google Maps 路線</a>
          <button type="button" onClick={() => setCollapsed(c => !c)} aria-expanded={!collapsed}>
            {collapsed ? <>展開地圖 <ChevronDown size={14}/></> : <>收合 <ChevronUp size={14}/></>}
          </button>
        </span>
      </div>
      {!collapsed && (
        spots.length === 0 ? (
          <div className="itinerary-map-empty">
            <MapPin size={28}/>
            <b>這天的景點還沒有座標</b>
            <span>新增或編輯景點時，在地址欄選一個地點建議，地圖就會出現圖釘。</span>
          </div>
        ) : (
          <div
            ref={boxRef}
            className="itinerary-map"
            role="application"
            aria-label="行程地圖，可拖曳移動，點編號圖釘查看景點"
            onPointerDown={e => {
              if ((e.target as HTMLElement).closest("button, a")) return;
              dragRef.current = { x: e.clientX, y: e.clientY, lat: view.lat, lng: view.lng };
              (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            }}
            onPointerMove={e => {
              const drag = dragRef.current;
              if (!drag) return;
              const start = project(drag.lat, drag.lng, view.zoom);
              const next = unproject(start.x - (e.clientX - drag.x), start.y - (e.clientY - drag.y), view.zoom);
              setView(v => ({ ...v, lat: Math.max(-85, Math.min(85, next.lat)), lng: next.lng }));
            }}
            onPointerUp={() => { dragRef.current = null; }}
            onPointerCancel={() => { dragRef.current = null; }}
          >
            {tiles.map(tile => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={tile.key} src={tile.src} alt="" draggable={false} className="itinerary-map-tile"
                style={{ left: tile.left, top: tile.top }}
                onLoad={() => setTilesOk(true)}
                onError={() => { errorCount.current += 1; if (errorCount.current >= 4) setTilesFailed(true); }}/>
            ))}
            {spotPx.length > 1 && (
              <svg className="itinerary-map-line" width={size.width} height={size.height} aria-hidden="true">
                <polyline points={spotPx.map(p => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#e08a4c" strokeWidth="3" strokeDasharray="7 6" strokeLinecap="round"/>
              </svg>
            )}
            {spotPx.map(({ spot, x, y }, index) => (
              <button key={spot.id} type="button"
                className={`itinerary-map-pin${spot.id === activeId ? " active" : ""}`}
                style={{ left: x, top: y }}
                title={`${index + 1}. ${spot.name}`}
                aria-label={`景點 ${index + 1}：${spot.name}`}
                onClick={() => onSelect(spot.id)}>
                <span>{index + 1}</span>
              </button>
            ))}
            <div className="itinerary-map-controls">
              <button type="button" aria-label="放大地圖" onClick={() => setView(v => ({ ...v, zoom: Math.min(18, v.zoom + 1) }))}><Plus size={16}/></button>
              <button type="button" aria-label="縮小地圖" onClick={() => setView(v => ({ ...v, zoom: Math.max(3, v.zoom - 1) }))}><Minus size={16}/></button>
              <button type="button" aria-label="顯示全部景點" title="顯示全部景點" onClick={() => setView(fitView(spots, size.width, size.height))}><LocateFixed size={16}/></button>
            </div>
            {active && (
              <div className="itinerary-map-popup">
                <b>{active.name}</b>
                <span>{[active.time, active.address].filter(Boolean).join(" · ")}</span>
                <a href={`https://www.google.com/maps/search/?api=1&query=${active.latitude},${active.longitude}`} target="_blank" rel="noopener noreferrer">
                  <Navigation size={13}/> Google Maps 導航
                </a>
              </div>
            )}
            {tilesFailed && !tilesOk && (
              <div className="itinerary-map-fallback" role="alert">
                <b>地圖載入失敗，可能是網路不穩</b>
                <a href={googleRouteUrl(spots)} target="_blank" rel="noopener noreferrer">改用 Google Maps 開啟整天路線</a>
              </div>
            )}
            <span className="itinerary-map-attribution">© OpenStreetMap contributors</span>
          </div>
        )
      )}
      {!collapsed && (
        <p className="itinerary-map-note">
          虛線是景點順序的直線示意，不是實際道路路線；實際導航請點景點的 Google Maps 連結。
          {missingCount > 0 && ` 有 ${missingCount} 個景點還沒定位，編輯時選地點建議就會出現在地圖上。`}
        </p>
      )}
    </section>
  );
}

// 聊天位置縮圖：OSM 圖磚拼貼，圖釘在正中間，點開 Google Maps。
export function LocationThumb({ latitude, longitude }: { latitude: number; longitude: number }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const errorCount = useRef(0);
  const zoom = 15;
  const width = 260;
  const height = 150;
  const center = project(latitude, longitude, zoom);
  const topLeft = { x: center.x - width / 2, y: center.y - height / 2 };
  const tiles: { key: string; left: number; top: number; src: string }[] = [];
  for (let tx = Math.floor(topLeft.x / TILE); tx <= Math.floor((topLeft.x + width) / TILE); tx += 1) {
    for (let ty = Math.floor(topLeft.y / TILE); ty <= Math.floor((topLeft.y + height) / TILE); ty += 1) {
      if (ty < 0 || ty >= 2 ** zoom) continue;
      tiles.push({ key: `${tx}-${ty}`, left: tx * TILE - topLeft.x, top: ty * TILE - topLeft.y, src: tileUrl(zoom, tx, ty) });
    }
  }
  const href = `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
  if (failed && !loaded) {
    return (
      <a className="chat-location" href={href} target="_blank" rel="noopener noreferrer">
        <span className="chat-location-title"><MapPin size={15}/> 目前位置</span>
        <span>地圖縮圖載入失敗，點開 Google Maps 查看</span>
      </a>
    );
  }
  return (
    <a className="chat-location-thumb" href={href} target="_blank" rel="noopener noreferrer" aria-label="目前位置，點開 Google Maps 查看">
      <span className="chat-location-map">
        {tiles.map(tile => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={tile.key} src={tile.src} alt="" draggable={false} className="itinerary-map-tile"
            style={{ left: tile.left, top: tile.top }}
            onLoad={() => setLoaded(true)}
            onError={() => { errorCount.current += 1; if (errorCount.current >= 4) setFailed(true); }}/>
        ))}
        <span className="chat-location-pin"><MapPin size={26}/></span>
        <span className="itinerary-map-attribution">© OpenStreetMap</span>
      </span>
      <span className="chat-location-caption"><MapPin size={14}/> 目前位置 · 點開 Google Maps</span>
    </a>
  );
}
