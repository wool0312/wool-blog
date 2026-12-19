"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "";

export default function LoveMap({ footprints = [] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);

  // 缩放到能看到所有足迹点的全景视野
  function fitAll() {
    const map = mapRef.current;
    if (!map || footprints.length === 0) return;
    if (footprints.length === 1) {
      map.flyTo([footprints[0].lat, footprints[0].lng], 10, { duration: 0.9 });
    } else {
      const bounds = L.latLngBounds(footprints.map((f) => [f.lat, f.lng]));
      map.flyToBounds(bounds, { padding: [70, 70], maxZoom: 10, duration: 1.0 });
    }
  }

  useEffect(() => {
    if (!mapContainerRef.current || footprints.length === 0 || mapRef.current) return;

    const first = footprints[0];
    const map = L.map(mapContainerRef.current, {
      center: [first.lat, first.lng],
      zoom: 5,
      zoomControl: false,
      attributionControl: false,
    });

    // 1. Esri 极简浅灰底图（免 Key，全球含日本/中国）
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 16 }
    ).addTo(map);

    // 2. 叠加极简地名标注层
    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 16 }
    ).addTo(map);

    // 粉色虚线串联足迹
    if (footprints.length > 1) {
      const latlngs = footprints.map((f) => [f.lat, f.lng]);
      L.polyline(latlngs, {
        color: "#e11d48",
        weight: 2.5,
        dashArray: "6, 8",
        opacity: 0.75,
      }).addTo(map);
    }

    // 自定义爱心城市图钉
    markersRef.current = footprints.map((item, idx) => {
      const marker = L.marker([item.lat, item.lng], {
        icon: createPinIcon(idx === 0, item.city),
      }).addTo(map);

      marker.on("click", () => setActiveIndex(idx));
      return marker;
    });

    // 初次进入先展示全景航线
    if (footprints.length > 1) {
      const bounds = L.latLngBounds(footprints.map((f) => [f.lat, f.lng]));
      map.fitBounds(bounds, { padding: [70, 70], maxZoom: 10 });
    }

    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      markersRef.current = [];
    };
  }, [footprints]);

  // 切换选中地点时更新高亮并飞过去
  useEffect(() => {
    const map = mapRef.current;
    const active = footprints[activeIndex];
    if (!map || !active) return;

    markersRef.current.forEach((marker, idx) => {
      marker.setIcon(createPinIcon(idx === activeIndex, footprints[idx].city));
    });

    map.flyTo([active.lat, active.lng], 10, { duration: 1.0 });
  }, [activeIndex, footprints]);

  const active = footprints[activeIndex];
  if (!active) return null;

  return (
    <div style={{ width: "100%", maxWidth: "820px", display: "flex", flexDirection: "column", gap: "12px" }}>
      {/* 给底图加一层柔和的暖奶油滤镜，融进整体粉色氛围 */}
      <style>{`
        .love-map-box .leaflet-tile-pane {
          filter: sepia(14%) hue-rotate(315deg) saturate(115%) brightness(102%);
        }
      `}</style>

      {/* 大尺寸沉浸式地图容器 */}
      <div
        className="love-map-box"
        style={{
          position: "relative",
          width: "100%",
          height: "58vh",
          minHeight: "380px",
          maxHeight: "540px",
          borderRadius: "20px",
          overflow: "hidden",
          boxShadow: "0 16px 40px rgba(159, 18, 57, 0.14)",
          border: "3px solid rgba(255, 255, 255, 0.9)",
        }}
      >
        <div ref={mapContainerRef} style={{ width: "100%", height: "100%" }} />

        {/* 左上角：悬浮城市切换 + 全景按钮 */}
        <div
          style={{
            position: "absolute",
            top: "14px",
            left: "14px",
            right: "14px",
            zIndex: 1000,
            display: "flex",
            gap: "8px",
            overflowX: "auto",
            pointerEvents: "auto",
          }}
        >
          <button
            type="button"
            onClick={fitAll}
            style={{
              flexShrink: 0,
              padding: "6px 12px",
              borderRadius: "999px",
              border: "1px solid rgba(254, 205, 211, 0.9)",
              background: "rgba(255, 255, 255, 0.92)",
              backdropFilter: "blur(8px)",
              color: "#881337",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
            }}
          >
            🌏 全景
          </button>

          {footprints.map((item, idx) => {
            const selected = idx === activeIndex;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveIndex(idx)}
                style={{
                  flexShrink: 0,
                  padding: "6px 14px",
                  borderRadius: "999px",
                  border: selected ? "1px solid #e11d48" : "1px solid rgba(254, 205, 211, 0.9)",
                  background: selected ? "#e11d48" : "rgba(255, 255, 255, 0.92)",
                  backdropFilter: "blur(8px)",
                  color: selected ? "#ffffff" : "#9f1239",
                  fontSize: "12px",
                  fontWeight: 600,
                  cursor: "pointer",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
                }}
              >
                ♥ {item.city}
              </button>
            );
          })}
        </div>

        {/* 底部：悬浮毛玻璃图文回忆卡片 */}
        <div
          style={{
            position: "absolute",
            bottom: "14px",
            left: "14px",
            right: "14px",
            maxWidth: "420px",
            zIndex: 1000,
            background: "rgba(255, 255, 255, 0.9)",
            backdropFilter: "blur(12px)",
            borderRadius: "16px",
            padding: "12px 14px",
            boxShadow: "0 8px 24px rgba(159, 18, 57, 0.14)",
            border: "1px solid rgba(255, 255, 255, 0.8)",
            display: "flex",
            gap: "12px",
            alignItems: "center",
            textAlign: "left",
          }}
        >
          {active.photo && (
            <img
              src={`${API}/api/love/media/${encodeURIComponent(active.photo)}`}
              alt={active.place}
              style={{
                width: "76px",
                height: "76px",
                borderRadius: "10px",
                objectFit: "cover",
                flexShrink: 0,
                background: "#fce7f3",
              }}
            />
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: "12px", color: "#e11d48", fontWeight: 700 }}>
              {active.date} · {active.city}
            </div>
            <div style={{ fontSize: "15px", fontWeight: 700, color: "#4c0519", marginTop: "2px" }}>
              {active.place}
            </div>
            <p style={{ margin: "4px 0 0", fontSize: "13px", lineHeight: 1.5, color: "#6b7280" }}>
              {active.note}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function createPinIcon(isActive, label) {
  return L.divIcon({
    className: "",
    html: `
      <div style="
        width:max-content;
        display:flex;align-items:center;gap:4px;
        padding:5px 11px;border-radius:999px;
        background:${isActive ? "#e11d48" : "#ffffff"};
        color:${isActive ? "#ffffff" : "#9f1239"};
        border:2px solid #e11d48;
        font-size:12px;font-weight:700;white-space:nowrap;
        box-shadow:0 4px 12px rgba(225,29,72,0.3);
        transform:translate(-50%,-50%);
      ">
        ♥ ${label}
      </div>
    `,
    iconSize: [0, 0],
  });
}