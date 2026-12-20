"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "";

export default function LoveMap({ footprints = [] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isTouring, setIsTouring] = useState(false);
  const [modalPhotoIdx, setModalPhotoIdx] = useState(null); // null 表示未打开拍立得弹窗
  const [isFlipped, setIsFlipped] = useState(false);
  const [showFlipHint, setShowFlipHint] = useState(true);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const isFirstRenderRef = useRef(true);

  const active = footprints[activeIndex];
  const photos = active?.photos || [];
  const modalPhoto = modalPhotoIdx !== null ? photos[modalPhotoIdx] : null;

  // 一键全景
  function fitAll() {
    setIsTouring(false);
    const map = mapRef.current;
    if (!map || footprints.length === 0) return;
    map.stop();
    if (footprints.length === 1) {
      map.flyTo([footprints[0].lat, footprints[0].lng], 10, { duration: 0.9 });
    } else {
      const bounds = L.latLngBounds(footprints.map((f) => [f.lat, f.lng]));
      map.flyToBounds(bounds, { padding: [70, 70], maxZoom: 10, duration: 1.0 });
    }
  }

  // 切换地点（手动点击时自动停止漫游）
  function selectCity(idx) {
    setIsTouring(false);
    setActiveIndex(idx);
  }

  // 打开某张照片的拍立得弹窗
  function openPolaroid(idx) {
    setIsTouring(false);
    setIsFlipped(false);
    setModalPhotoIdx(idx);
  }

  // 初始化地图
  useEffect(() => {
    if (!mapContainerRef.current || footprints.length === 0 || mapRef.current) return;

    const first = footprints[0];
    const map = L.map(mapContainerRef.current, {
      center: [first.lat, first.lng],
      zoom: 5,
      zoomControl: false,
      attributionControl: false,
    });

    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 16 }
    ).addTo(map);

    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      { maxZoom: 16 }
    ).addTo(map);

    if (footprints.length > 1) {
      const latlngs = footprints.map((f) => [f.lat, f.lng]);
      L.polyline(latlngs, {
        color: "#e11d48",
        weight: 2.5,
        dashArray: "6, 8",
        opacity: 0.75,
      }).addTo(map);
    }

    markersRef.current = footprints.map((item, idx) => {
      const marker = L.marker([item.lat, item.lng], {
        icon: createPinIcon(idx === 0, item.city),
      }).addTo(map);

      marker.on("click", () => selectCity(idx));
      return marker;
    });

    if (footprints.length > 1) {
      const bounds = L.latLngBounds(footprints.map((f) => [f.lat, f.lng]));
      map.fitBounds(bounds, { padding: [70, 70], maxZoom: 10 });
    }

    mapRef.current = map;

    return () => {
      map.stop();
      map.remove();
      mapRef.current = null;
      markersRef.current = [];
      isFirstRenderRef.current = true;
    };
  }, [footprints]);

  // 选中地点变化时：更新图钉高亮并飞过去（跳过首次挂载，避免与 fitBounds 冲突）
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    const map = mapRef.current;
    if (!map || !active) return;

    markersRef.current.forEach((marker, idx) => {
      marker.setIcon(createPinIcon(idx === activeIndex, footprints[idx].city));
    });

    map.stop();
    map.flyTo([active.lat, active.lng], 10, { duration: 1.1 });
  }, [activeIndex, footprints, active]);

  // 小彩蛋 2：自动漫游模式（每 4 秒飞往下一座城市）
  useEffect(() => {
    if (!isTouring || footprints.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % footprints.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [isTouring, footprints.length]);

  if (!active) return null;

  return (
    <div style={{ width: "100%", maxWidth: "820px", display: "flex", flexDirection: "column", gap: "12px" }}>
      <style>{`
        .love-map-box .leaflet-tile-pane {
          filter: sepia(14%) hue-rotate(315deg) saturate(115%) brightness(102%);
        }
        /* 小彩蛋 1：拍立得显影动效 */
        @keyframes polaroidDevelop {
          0% {
            filter: brightness(1.7) contrast(0.55) saturate(0.15) blur(7px);
            opacity: 0.75;
          }
          100% {
            filter: brightness(1) contrast(1) saturate(1) blur(0);
            opacity: 1;
          }
        }
        .polaroid-develop {
          animation: polaroidDevelop 1.25s cubic-bezier(0.22, 1, 0.36, 1) forwards;
        }
        /* 显影收尾时的微晃暗示动效 */
        @keyframes polaroidFlipHint {
          0%, 100% {
            transform: rotateY(0deg);
          }
          35% {
            transform: rotateY(22deg);
          }
          65% {
            transform: rotateY(-7deg);
          }
          85% {
            transform: rotateY(3deg);
          }
        }
        .polaroid-flip-hint {
          animation: polaroidFlipHint 0.9s cubic-bezier(0.22, 1, 0.36, 1) 1.05s 1;
        }
      `}</style>

      {/* 大尺寸沉浸式地图容器 */}
      <div
        className="love-map-box"
        style={{
          position: "relative",
          width: "100%",
          height: "62vh",
          minHeight: "420px",
          maxHeight: "580px",
          borderRadius: "20px",
          overflow: "hidden",
          boxShadow: "0 16px 40px rgba(159, 18, 57, 0.14)",
          border: "3px solid rgba(255, 255, 255, 0.9)",
        }}
      >
        <div ref={mapContainerRef} style={{ width: "100%", height: "100%" }} />

        {/* 左上角：全景 + 自动漫游 + 城市胶囊 */}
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
            paddingBottom: "2px",
          }}
        >
          <button type="button" onClick={fitAll} style={pillStyle(false)}>
            🌏 全景
          </button>

          {footprints.length > 1 && (
            <button
              type="button"
              onClick={() => setIsTouring((t) => !t)}
              style={pillStyle(isTouring)}
            >
              {isTouring ? "⏸ 暂停漫游" : "▶ 重温这一年"}
            </button>
          )}

          {footprints.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => selectCity(idx)}
              style={pillStyle(idx === activeIndex && !isTouring)}
            >
              ♥ {item.city}
            </button>
          ))}
        </div>

        {/* 底部：悬浮毛玻璃卡片（地点简介 + 一排迷你拍立得缩略图） */}
        <div
          style={{
            position: "absolute",
            bottom: "14px",
            left: "14px",
            right: "14px",
            maxWidth: "460px",
            zIndex: 1000,
            background: "rgba(255, 255, 255, 0.92)",
            backdropFilter: "blur(12px)",
            borderRadius: "16px",
            padding: "14px",
            boxShadow: "0 8px 24px rgba(159, 18, 57, 0.15)",
            border: "1px solid rgba(255, 255, 255, 0.85)",
            textAlign: "left",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontSize: "15px", fontWeight: 700, color: "#4c0519" }}>
              {active.city} · {active.place}
            </span>
            <span style={{ fontSize: "12px", color: "#e11d48", fontWeight: 600 }}>
              {active.date}
            </span>
          </div>
          <p style={{ margin: "4px 0 10px", fontSize: "13px", lineHeight: 1.5, color: "#6b7280" }}>
            {active.summary}
          </p>

          {/* 迷你拍立得缩略图条 */}
          {photos.length > 0 && (
            <div style={{ display: "flex", gap: "10px", overflowX: "auto", paddingBottom: "2px" }}>
              {photos.map((p, pIdx) => (
                <button
                  key={pIdx}
                  type="button"
                  onClick={() => openPolaroid(pIdx)}
                  style={{
                    flexShrink: 0,
                    padding: "4px 4px 10px",
                    background: "#ffffff",
                    border: "1px solid #fecdd3",
                    borderRadius: "6px",
                    boxShadow: "0 3px 8px rgba(159, 18, 57, 0.1)",
                    cursor: "pointer",
                  }}
                >
                  <img
                    src={`${API}/api/love/media/${encodeURIComponent(p.filename)}`}
                    alt={p.caption}
                    style={{
                      width: "64px",
                      height: "64px",
                      objectFit: "cover",
                      borderRadius: "3px",
                      display: "block",
                      background: "#fce7f3",
                    }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 全屏拍立得放大弹窗（带显影动效 + 微晃暗示 + 3D 翻转 + 城市邮戳） */}
      {modalPhoto && (
        <div
          onClick={() => setModalPhotoIdx(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 2000,
            background: "rgba(38, 6, 18, 0.72)",
            backdropFilter: "blur(6px)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px",
          }}
        >
          <div
            onClick={(e) => {
              e.stopPropagation();
              setShowFlipHint(false);
              setIsFlipped((f) => !f);
            }}
            style={{
              width: "300px",
              height: "390px",
              perspective: "1000px",
              cursor: "pointer",
            }}
          >
            {/* 微晃暗示层：独立于翻转层，互不冲突 */}
            <div
              key={modalPhoto.filename}
              className={showFlipHint ? "polaroid-flip-hint" : ""}
              style={{
                width: "100%",
                height: "100%",
                transformStyle: "preserve-3d",
              }}
            >
              {/* 3D 翻转层 */}
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  height: "100%",
                  transition: "transform 0.65s cubic-bezier(0.22, 1, 0.36, 1)",
                  transformStyle: "preserve-3d",
                  transform: isFlipped ? "rotateY(180deg)" : "rotateY(0deg)",
                }}
              >
                {/* 正面：显影拍立得 */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    background: "#ffffff",
                    borderRadius: "8px",
                    padding: "14px 14px 22px",
                    boxShadow: "0 20px 50px rgba(0, 0, 0, 0.35)",
                    display: "flex",
                    flexDirection: "column",
                    boxSizing: "border-box",
                  }}
                >
                  <div style={{ flex: 1, borderRadius: "4px", overflow: "hidden", background: "#fce7f3" }}>
                    <img
                      key={modalPhoto.filename}
                      className="polaroid-develop"
                      src={`${API}/api/love/media/${encodeURIComponent(modalPhoto.filename)}`}
                      alt={modalPhoto.caption}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  </div>
                  <div style={{ marginTop: "14px", textAlign: "left" }}>
                    <div style={{ fontSize: "15px", fontWeight: 700, color: "#4c0519" }}>
                      {modalPhoto.caption}
                    </div>
                    <div
                      style={{
                        marginTop: "4px",
                        fontSize: "12px",
                        color: "#9f1239",
                        opacity: 0.75,
                      }}
                    >
                      {modalPhoto.date} · {active.city}
                    </div>
                  </div>
                </div>

                {/* 背面：独白 + 小彩蛋 3：城市邮戳 */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    backfaceVisibility: "hidden",
                    WebkitBackfaceVisibility: "hidden",
                    transform: "rotateY(180deg)",
                    background: "#fffafb",
                    border: "1px solid #fecdd3",
                    borderRadius: "8px",
                    padding: "24px 22px",
                    boxShadow: "0 20px 50px rgba(0, 0, 0, 0.35)",
                    display: "flex",
                    flexDirection: "column",
                    boxSizing: "border-box",
                    textAlign: "left",
                    overflow: "hidden",
                  }}
                >
                  {/* 右上角圆形城市邮戳 */}
                  <div
                    style={{
                      position: "absolute",
                      top: "16px",
                      right: "16px",
                      width: "74px",
                      height: "74px",
                      borderRadius: "50%",
                      border: "2px dashed rgba(225, 29, 72, 0.45)",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      transform: "rotate(-14deg)",
                      color: "rgba(225, 29, 72, 0.65)",
                      fontSize: "10px",
                      fontWeight: 700,
                      letterSpacing: "0.06em",
                      pointerEvents: "none",
                    }}
                  >
                    <span>★</span>
                    <span>{active.city_en || active.city}</span>
                    <span style={{ fontSize: "9px", fontWeight: 500 }}>{modalPhoto.date}</span>
                  </div>

                  <div style={{ paddingRight: "64px" }}>
                    <p style={{ margin: 0, fontSize: "12px", color: "#e11d48", fontWeight: 700 }}>
                      {active.city} · {active.place}
                    </p>
                    <h4 style={{ margin: "6px 0 0", fontSize: "16px", color: "#4c0519" }}>
                      {modalPhoto.caption}
                    </h4>
                  </div>

                  <p style={{ lineHeight: 1.9, fontSize: "15px", color: "#4c0519", margin: "auto 0" }}>
                    {modalPhoto.note}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 底部切换上一张 / 下一张 / 关闭 */}
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ marginTop: "18px", display: "flex", gap: "12px", alignItems: "center" }}
          >
            {photos.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setIsFlipped(false);
                  setModalPhotoIdx((modalPhotoIdx - 1 + photos.length) % photos.length);
                }}
                style={modalBtnStyle}
              >
                ← 上一张
              </button>
            )}
            <button type="button" onClick={() => setModalPhotoIdx(null)} style={modalBtnStyle}>
              关闭 ✕
            </button>
            {photos.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setIsFlipped(false);
                  setModalPhotoIdx((modalPhotoIdx + 1) % photos.length);
                }}
                style={modalBtnStyle}
              >
                下一张 →
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function pillStyle(selected) {
  return {
    flexShrink: 0,
    padding: "6px 13px",
    borderRadius: "999px",
    border: selected ? "1px solid #e11d48" : "1px solid rgba(254, 205, 211, 0.9)",
    background: selected ? "#e11d48" : "rgba(255, 255, 255, 0.92)",
    backdropFilter: "blur(8px)",
    color: selected ? "#ffffff" : "#9f1239",
    fontSize: "12px",
    fontWeight: 600,
    cursor: "pointer",
    boxShadow: "0 2px 8px rgba(0,0,0,0.08)",
  };
}

const modalBtnStyle = {
  padding: "8px 16px",
  borderRadius: "999px",
  border: "1px solid rgba(255,255,255,0.35)",
  background: "rgba(255,255,255,0.16)",
  color: "#ffffff",
  fontSize: "13px",
  fontWeight: 600,
  cursor: "pointer",
  backdropFilter: "blur(6px)",
};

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