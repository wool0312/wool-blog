"use client";

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const API = process.env.NEXT_PUBLIC_API_BASE_URL || "";

function loveMediaUrl(filepath) {
  return `${API}/api/love/media/${filepath.split("/").map(encodeURIComponent).join("/")}`;
}

// ==========================================
// ✈️ 飞行与运镜节奏配置（直接改这里微调手感）
// ==========================================
const FLIGHT_CONFIG = {
  frameMs: 650,        // 第 1 步：镜头框住整条航线的时长（毫秒）
  flyMs: 2600,         // 第 2 步：纸飞机慢飞时长（想更慢就改大，如 3200）
  landZoomMs: 850,     // 第 3 步：抵达后镜头温柔推进的时长
  tourIntervalMs: 6500 // 「重温这一年」每站总间隔（需大于前三项之和）
};

// 缩放层级达到该值时，展开视野内未选中城市的文字胶囊；低于该值时收起为小圆点防重叠
const LABEL_ZOOM_THRESHOLD = 6.5;

// 判断是否为大本营（天津或标记了 is_home: true）
function isHomeCity(item) {
  return Boolean(item?.is_home || item?.city === "天津");
}

// 判断是否为云端连线 / 赛博约会节点
function isRemoteStop(item) {
  return Boolean(item?.is_remote || item?.remote_link);
}

// 获取站点在地图上的显示坐标（云端节点自动落在双城贝塞尔弧线的最高中点）
function getStopLatLng(item) {
  if (item?.remote_link?.from && item?.remote_link?.to) {
    const mid = evalBezierAt(
      [item.remote_link.from.lat, item.remote_link.from.lng],
      [item.remote_link.to.lat, item.remote_link.to.lng],
      0.5
    );
    return [mid.lat, mid.lng];
  }
  return [item.lat, item.lng];
}

// 计算二次贝塞尔控制点（自动向屏幕上方优雅拱起）
function getBezierControl(from, to) {
  const [lat1, lng1] = from;
  const [lat2, lng2] = to;
  const dLat = lat2 - lat1;
  const dLng = lng2 - lng1;
  const dist = Math.hypot(dLat, dLng);
  if (dist < 0.0001) return [(lat1 + lat2) / 2, (lng1 + lng2) / 2];

  const perpLat = Math.abs(dLng);
  const perpLng = dLng >= 0 ? -dLat : dLat;
  const len = Math.hypot(perpLat, perpLng) || 1;
  const curveHeight = Math.min(dist * 0.22, 6);

  return [
    (lat1 + lat2) / 2 + (perpLat / len) * curveHeight,
    (lng1 + lng2) / 2 + (perpLng / len) * curveHeight,
  ];
}

// 采样整条贝塞尔弧线（用于静态航线 & 计算完整可见边界）
function buildBezierArc(from, to, steps = 44) {
  const [lat1, lng1] = from;
  const [lat2, lng2] = to;
  const [ctrlLat, ctrlLng] = getBezierControl(from, to);
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([
      u * u * lat1 + 2 * u * t * ctrlLat + t * t * lat2,
      u * u * lng1 + 2 * u * t * ctrlLng + t * t * lng2,
    ]);
  }
  return pts;
}

// 计算某时刻 t (0~1) 的坐标与纸飞机机头朝向角度
function evalBezierAt(from, to, t) {
  const [lat1, lng1] = from;
  const [lat2, lng2] = to;
  const [ctrlLat, ctrlLng] = getBezierControl(from, to);
  const u = 1 - t;

  const lat = u * u * lat1 + 2 * u * t * ctrlLat + t * t * lat2;
  const lng = u * u * lng1 + 2 * u * t * ctrlLng + t * t * lng2;

  const tLat = 2 * u * (ctrlLat - lat1) + 2 * t * (lat2 - ctrlLat);
  const tLng = 2 * u * (ctrlLng - lng1) + 2 * t * (lng2 - ctrlLng);
  const cosLat = Math.cos((lat * Math.PI) / 180);
  const angle = (Math.atan2(-tLat, tLng * cosLat) * 180) / Math.PI;

  return { lat, lng, angle };
}

function easeInOutSine(t) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

export default function LoveMap({ footprints = [] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeTrip, setActiveTrip] = useState("ALL");
  const [activePhotoGroup, setActivePhotoGroup] = useState(null);
  const [focusTick, setFocusTick] = useState(0);
  const [isTouring, setIsTouring] = useState(false);
  const [modalPhotoIdx, setModalPhotoIdx] = useState(null);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showFlipHint, setShowFlipHint] = useState(true);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const polylinesRef = useRef([]);
  const remoteOverlaysRef = useRef([]);
  const isFirstRenderRef = useRef(true);
  const prevIndexRef = useRef(0);
  const activeIndexRef = useRef(0);
  const activeTripRef = useRef("ALL");
  const skipNextFlightRef = useRef(false);

  // 运镜与纸飞机动画清理句柄
  const planeRafRef = useRef(null);
  const planeMarkerRef = useRef(null);
  const trailLineRef = useRef(null);
  const takeoffTimerRef = useRef(null);
  const trailFadeTimerRef = useRef(null);

  // 拍立得珠光与微倾控制句柄（直接更新 CSS 变量，锁死 60fps）
  const polaroidCardRef = useRef(null);
  const photoStripRef = useRef(null);

  // 提取所有不重复的旅程篇章（按出现顺序）
  const trips = [];
  footprints.forEach((f) => {
    if (f.trip && !trips.includes(f.trip)) trips.push(f.trip);
  });

  const visibleIndices = footprints
    .map((f, idx) => ({ f, idx }))
    .filter(({ f }) => activeTrip === "ALL" || f.trip === activeTrip)
    .map(({ idx }) => idx);

  const active = footprints[activeIndex];
  const photos = active?.photos || [];

  // 提取当前城市的子相册分组（仅在某城市存在 2 个及以上 group 时显示切换胶囊）
  const photoGroups = [];
  photos.forEach((p) => {
    if (p.group && !photoGroups.includes(p.group)) photoGroups.push(p.group);
  });
  const currentPhotoGroup =
    photoGroups.length > 1
      ? activePhotoGroup && photoGroups.includes(activePhotoGroup)
        ? activePhotoGroup
        : photoGroups[0]
      : null;
  const displayedPhotos = currentPhotoGroup
    ? photos.filter((p) => p.group === currentPhotoGroup)
    : photos;
  const modalPhoto = modalPhotoIdx !== null ? displayedPhotos[modalPhotoIdx] : null;

  // 切换城市时重置子相册分组与照片滚动条位置
  useEffect(() => {
    setActivePhotoGroup(null);
    setModalPhotoIdx(null);
    photoStripRef.current?.scrollTo({ left: 0 });
  }, [activeIndex]);

  function syncMapStyles(zoomOverride) {
    const map = mapRef.current;
    if (!map) return;
    const zoom = zoomOverride ?? map.getZoom();
    const curIdx = activeIndexRef.current;
    const curTrip = activeTripRef.current;

    markersRef.current.forEach((marker, idx) => {
      const item = footprints[idx];
      if (!item) return;
      const isActive = idx === curIdx;
      const inTrip = curTrip === "ALL" || item.trip === curTrip;
      const showLabel = isActive || (inTrip && zoom >= LABEL_ZOOM_THRESHOLD);
      const muted = !inTrip && !isActive;

      marker.setIcon(
        createPinIcon(isActive, item.city, isHomeCity(item), showLabel, muted, isRemoteStop(item))
      );
      marker.setZIndexOffset(isActive ? 800 : muted ? -100 : showLabel ? 200 : 100);
    });

    polylinesRef.current.forEach(({ line, fromIdx, toIdx }) => {
      if (curTrip === "ALL") {
        line.setStyle({ opacity: 0.25, weight: 1.8 });
      } else {
        const bothInTrip =
          footprints[fromIdx]?.trip === curTrip && footprints[toIdx]?.trip === curTrip;
        line.setStyle({
          opacity: bothInTrip ? 0.45 : 0.07,
          weight: bothInTrip ? 2.2 : 1.4,
        });
      }
    });

    remoteOverlaysRef.current.forEach(({ idx, line, fromMarker, toMarker, fromName, toName }) => {
      const item = footprints[idx];
      const isFocused = idx === curIdx || (curTrip !== "ALL" && item?.trip === curTrip);
      const inAll = curTrip === "ALL";
      line.setStyle({
        opacity: isFocused ? 0.78 : inAll ? 0.24 : 0.06,
        weight: isFocused ? 2.6 : 1.6,
      });
      fromMarker.setIcon(createRemoteEndpointIcon(fromName, isFocused, !isFocused && !inAll));
      toMarker.setIcon(createRemoteEndpointIcon(toName, isFocused, !isFocused && !inAll));
      fromMarker.setZIndexOffset(isFocused ? 500 : -50);
      toMarker.setZIndexOffset(isFocused ? 500 : -50);
    });
  }

  function updatePolaroidSheen(nx, ny) {
    const el = polaroidCardRef.current;
    if (!el) return;
    const cx = Math.max(-1, Math.min(1, nx));
    const cy = Math.max(-1, Math.min(1, ny));
    el.style.setProperty("--sheen-x", `${50 + cx * 48}%`);
    el.style.setProperty("--sheen-y", `${50 + cy * 48}%`);
    el.style.setProperty("--tilt-x", `${(-cy * 5).toFixed(2)}deg`);
    el.style.setProperty("--tilt-y", `${(cx * 6).toFixed(2)}deg`);
    el.style.setProperty("--sheen-opacity", "0.2");
  }

  function resetPolaroidSheen() {
    const el = polaroidCardRef.current;
    if (!el) return;
    el.style.setProperty("--sheen-x", "50%");
    el.style.setProperty("--sheen-y", "50%");
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--sheen-opacity", "0");
  }

  // 翻到背面时立刻重置珠光与微倾，避免背面隐藏层在 iOS Safari 触发合成重绘闪现
  useEffect(() => {
    if (isFlipped) {
      resetPolaroidSheen();
    }
  }, [isFlipped]);

  // 弹窗打开且在正面时，被动监听手机陀螺仪轻微倾斜
  useEffect(() => {
    if (modalPhotoIdx === null || isFlipped) return;

    function handleOrientation(e) {
      if (e.gamma === null || e.beta === null) return;
      const nx = e.gamma / 25;
      const ny = (e.beta - 45) / 25;
      updatePolaroidSheen(nx, ny);
    }

    window.addEventListener("deviceorientation", handleOrientation);
    return () => {
      window.removeEventListener("deviceorientation", handleOrientation);
      resetPolaroidSheen();
    };
  }, [modalPhotoIdx, isFlipped]);

  function clearFlightAnimation() {
    if (takeoffTimerRef.current) {
      clearTimeout(takeoffTimerRef.current);
      takeoffTimerRef.current = null;
    }
    if (planeRafRef.current) {
      cancelAnimationFrame(planeRafRef.current);
      planeRafRef.current = null;
    }
    if (trailFadeTimerRef.current) {
      clearTimeout(trailFadeTimerRef.current);
      trailFadeTimerRef.current = null;
    }
    if (planeMarkerRef.current) {
      planeMarkerRef.current.remove();
      planeMarkerRef.current = null;
    }
    if (trailLineRef.current) {
      trailLineRef.current.remove();
      trailLineRef.current = null;
    }
  }

  // 一键全景（回到全部篇章视角）
  function fitAll() {
    selectTrip("ALL");
  }

  // 切换旅程篇章并自动框选对应区域
  function selectTrip(tripName) {
    setIsTouring(false);
    clearFlightAnimation();
    activeTripRef.current = tripName;
    setActiveTrip(tripName);

    const targetIndices = footprints
      .map((f, idx) => ({ f, idx }))
      .filter(({ f }) => tripName === "ALL" || f.trip === tripName)
      .map(({ idx }) => idx);

    if (targetIndices.length > 0 && !targetIndices.includes(activeIndexRef.current)) {
      skipNextFlightRef.current = true;
      prevIndexRef.current = targetIndices[0];
      activeIndexRef.current = targetIndices[0];
      setActiveIndex(targetIndices[0]);
    }

    const map = mapRef.current;
    if (!map || targetIndices.length === 0) return;
    map.stop();

    const topPad = trips.length > 0 ? 96 : 68;
    const bottomPad = Math.min(185, Math.round(map.getSize().y * 0.4));

    const boundPts = [];
    targetIndices.forEach((i) => {
      const f = footprints[i];
      boundPts.push(getStopLatLng(f));
      if (f.remote_link?.from && f.remote_link?.to) {
        boundPts.push([f.remote_link.from.lat, f.remote_link.from.lng]);
        boundPts.push([f.remote_link.to.lat, f.remote_link.to.lng]);
      }
    });

    if (boundPts.length === 1) {
      map.flyTo(boundPts[0], 9, { duration: 0.9 });
    } else {
      const bounds = L.latLngBounds(boundPts);
      map.flyToBounds(bounds, {
        paddingTopLeft: [44, topPad],
        paddingBottomRight: [44, bottomPad],
        maxZoom: tripName === "ALL" ? 7 : 8.5,
        duration: 0.9,
      });
    }
    syncMapStyles();
  }

  // 切换地点（手动点击时自动停止漫游；若点了其他篇章的点位，自动切回全部视角）
  function selectCity(idx) {
    setIsTouring(false);
    const targetTrip = footprints[idx]?.trip;
    if (activeTripRef.current !== "ALL" && targetTrip !== activeTripRef.current) {
      activeTripRef.current = "ALL";
      setActiveTrip("ALL");
    }
    activeIndexRef.current = idx;
    setActiveIndex(idx);
    setFocusTick((t) => t + 1);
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
      zoomSnap: 0.25, // 支持细腻的小数缩放层级，运镜更柔和
      zoomControl: false,
      attributionControl: false,
      zoomAnimation: true,
      fadeAnimation: true,
      markerZoomAnimation: true,
    });

    const tileOpts = {
      maxZoom: 16,
      keepBuffer: 8,
      updateWhenZooming: false,
      updateWhenIdle: false,
    };

    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
      tileOpts
    ).addTo(map);

    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
      tileOpts
    ).addTo(map);

    // 静态航线：仅串联真实旅行城市（跳过云端连线节点，避免红色航线绕道中点）
    polylinesRef.current = [];
    const physicalIndices = footprints
      .map((f, idx) => ({ f, idx }))
      .filter(({ f }) => !isRemoteStop(f))
      .map(({ idx }) => idx);
    for (let k = 0; k < physicalIndices.length - 1; k++) {
      const fromIdx = physicalIndices[k];
      const toIdx = physicalIndices[k + 1];
      const arcPoints = buildBezierArc(
        [footprints[fromIdx].lat, footprints[fromIdx].lng],
        [footprints[toIdx].lat, footprints[toIdx].lng]
      );
      const line = L.polyline(arcPoints, {
        color: "#e11d48",
        weight: 1.8,
        dashArray: "5, 8",
        opacity: 0.25,
      }).addTo(map);
      polylinesRef.current.push({ line, fromIdx, toIdx });
    }

    // 云端双城连线：专属紫色虚线弧线 + 两座家乡端点标
    remoteOverlaysRef.current = [];
    footprints.forEach((item, idx) => {
      if (!item.remote_link?.from || !item.remote_link?.to) return;
      const { from, to } = item.remote_link;
      const arcPts = buildBezierArc([from.lat, from.lng], [to.lat, to.lng], 44);
      const line = L.polyline(arcPts, {
        color: "#8b5cf6",
        weight: 2,
        dashArray: "4, 7",
        opacity: 0.24,
      }).addTo(map);
      const fromMarker = L.marker([from.lat, from.lng], {
        icon: createRemoteEndpointIcon(from.name, false, false),
      }).addTo(map);
      const toMarker = L.marker([to.lat, to.lng], {
        icon: createRemoteEndpointIcon(to.name, false, false),
      }).addTo(map);
      fromMarker.on("click", () => selectCity(idx));
      toMarker.on("click", () => selectCity(idx));
      remoteOverlaysRef.current.push({
        idx,
        line,
        fromMarker,
        toMarker,
        fromName: from.name,
        toName: to.name,
      });
    });

    markersRef.current = footprints.map((item, idx) => {
      const [lat, lng] = getStopLatLng(item);
      const marker = L.marker([lat, lng], {
        icon: createPinIcon(idx === 0, item.city, isHomeCity(item), idx === 0, false, isRemoteStop(item)),
        zIndexOffset: idx === 0 ? 800 : 100,
      }).addTo(map);

      marker.on("click", () => selectCity(idx));
      return marker;
    });

    mapRef.current = map;

    if (footprints.length > 1) {
      const hasTrips = footprints.some((f) => Boolean(f.trip));
      const bottomPad = Math.min(185, Math.round(map.getSize().y * 0.4));
      const allPts = [];
      footprints.forEach((f) => {
        allPts.push(getStopLatLng(f));
        if (f.remote_link?.from && f.remote_link?.to) {
          allPts.push([f.remote_link.from.lat, f.remote_link.from.lng]);
          allPts.push([f.remote_link.to.lat, f.remote_link.to.lng]);
        }
      });
      const bounds = L.latLngBounds(allPts);
      map.fitBounds(bounds, {
        paddingTopLeft: [44, hasTrips ? 96 : 68],
        paddingBottomRight: [44, bottomPad],
        maxZoom: 7,
      });
    }

    // 根据初始缩放层级和后续缩放变化，自动切换圆点/文字胶囊
    syncMapStyles(map.getZoom());
    const handleZoomEnd = () => syncMapStyles(map.getZoom());
    map.on("zoomend", handleZoomEnd);

    return () => {
      map.off("zoomend", handleZoomEnd);
      clearFlightAnimation();
      map.stop();
      map.remove();
      mapRef.current = null;
      markersRef.current = [];
      polylinesRef.current = [];
      remoteOverlaysRef.current = [];
      isFirstRenderRef.current = true;
      prevIndexRef.current = 0;
      activeIndexRef.current = 0;
      activeTripRef.current = "ALL";
    };
  }, [footprints]);

  // 选中地点变化时：三段式电影运镜（框选整条弧线 -> 纸飞机慢飞 -> 抵达轻推）
  useEffect(() => {
    activeIndexRef.current = activeIndex;
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      prevIndexRef.current = activeIndex;
      return;
    }

    const map = mapRef.current;
    if (!map || !active) return;

    // 切换篇章时已通过 flyToBounds 聚焦，跳过单城飞行动画
    if (skipNextFlightRef.current) {
      skipNextFlightRef.current = false;
      prevIndexRef.current = activeIndex;
      syncMapStyles();
      return;
    }

    const prevIdx = prevIndexRef.current;
    const prev = footprints[prevIdx];
    prevIndexRef.current = activeIndex;

    // 更新图钉高亮状态
    syncMapStyles();

    clearFlightAnimation();
    map.stop();

    // 若选中的是云端双城连线节点，温柔框选两座家乡与整条紫色连线
    if (active.remote_link?.from && active.remote_link?.to) {
      const { from, to } = active.remote_link;
      const arcPts = buildBezierArc([from.lat, from.lng], [to.lat, to.lng], 32);
      const bottomPad = Math.min(190, Math.round(map.getSize().y * 0.42));
      map.flyToBounds(L.latLngBounds(arcPts), {
        paddingTopLeft: [48, 96],
        paddingBottomRight: [48, bottomPad],
        maxZoom: 7.5,
        duration: 1.0,
      });
      return;
    }

    // 如果点的是当前所在城市，仅温柔居中
    if (!prev || prevIdx === activeIndex || isRemoteStop(prev)) {
      map.flyTo(getStopLatLng(active), Math.max(map.getZoom(), 7.5), {
        duration: 0.9,
        easeLinearity: 0.35,
      });
      return;
    }

    const from = [prev.lat, prev.lng];
    const to = [active.lat, active.lng];
    const arcPoints = buildBezierArc(from, to, 40);
    const arcBounds = L.latLngBounds(arcPoints);
    const bottomPad = Math.min(190, Math.round(map.getSize().y * 0.42));

    // 第 1 步：把整条贝塞尔弧线稳稳框进底部卡片上方的安全区
    map.flyToBounds(arcBounds, {
      paddingTopLeft: [44, 72],
      paddingBottomRight: [44, bottomPad],
      maxZoom: 8.5,
      duration: FLIGHT_CONFIG.frameMs / 1000,
    });

    // 先把纸飞机停在起点待命，让视觉焦点第一时间锁住它
    const startState = evalBezierAt(from, to, 0);
    const trailLine = L.polyline([from], {
      color: "#f43f5e",
      weight: 3,
      opacity: 0.88,
      lineCap: "round",
    }).addTo(map);
    trailLineRef.current = trailLine;

    const planeMarker = L.marker([startState.lat, startState.lng], {
      icon: createPlaneIcon(startState.angle),
      interactive: false,
      zIndexOffset: 900,
    }).addTo(map);
    planeMarkerRef.current = planeMarker;

    // 第 2 步：镜头稳住后，纸飞机慢速起飞（全程无缩放干扰，60fps 丝滑可见）
    takeoffTimerRef.current = setTimeout(() => {
      takeoffTimerRef.current = null;
      if (!mapRef.current) return;

      const duration = FLIGHT_CONFIG.flyMs;
      const startTime = performance.now();
      const trailPts = [from];

      function step(now) {
        if (!mapRef.current) return;
        const rawT = Math.min((now - startTime) / duration, 1);
        const easedT = easeInOutSine(rawT);
        const { lat, lng, angle } = evalBezierAt(from, to, easedT);

        planeMarker.setLatLng([lat, lng]);

        const inner = planeMarker.getElement()?.querySelector(".love-plane-inner");
        if (inner) {
          // 飞行中段微微放大 14%，营造升空巡航的立体感
          const altitudeScale = 1 + Math.sin(Math.PI * easedT) * 0.14;
          inner.style.transform = `translate(-50%, -50%) rotate(${angle}deg) scale(${altitudeScale})`;
        }

        trailPts.push([lat, lng]);
        trailLine.setLatLngs(trailPts);

        if (rawT < 1) {
          planeRafRef.current = requestAnimationFrame(step);
        } else {
          planeRafRef.current = null;

          // 第 3 步：抵达后纸飞机柔和消散，同时镜头轻轻向前推进 1.5 级
          if (inner) {
            inner.style.transition = "opacity 0.6s ease, transform 0.6s ease";
            inner.style.opacity = "0";
            inner.style.transform = `translate(-50%, -50%) rotate(${angle}deg) scale(0.75)`;
          }
          trailLine.setStyle({ opacity: 0.25 });

          const currentZoom = mapRef.current.getZoom();
          const landZoom = Math.min(Math.max(currentZoom + 1.5, 6.5), 9.5);
          mapRef.current.flyTo([active.lat, active.lng], landZoom, {
            duration: FLIGHT_CONFIG.landZoomMs / 1000,
            easeLinearity: 0.35,
          });

          trailFadeTimerRef.current = setTimeout(() => {
            clearFlightAnimation();
          }, 700);
        }
      }

      planeRafRef.current = requestAnimationFrame(step);
    }, FLIGHT_CONFIG.frameMs);
  }, [activeIndex, focusTick, footprints, active]);

  // 自动漫游模式（按当前选中的篇章顺序巡游）
  useEffect(() => {
    if (!isTouring || visibleIndices.length <= 1) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => {
        const pos = visibleIndices.indexOf(prev);
        const nextIdx = visibleIndices[(pos + 1) % visibleIndices.length];
        activeIndexRef.current = nextIdx;
        return nextIdx;
      });
    }, FLIGHT_CONFIG.tourIntervalMs);
    return () => clearInterval(timer);
  }, [isTouring, activeTrip, footprints.length]);

  if (!active) return null;

  return (
    <div style={{ width: "100%", maxWidth: "820px", display: "flex", flexDirection: "column", gap: "12px" }}>
      <style>{`
        .love-map-box .leaflet-container {
          background: #f6ecee !important;
        }
        .love-hide-scroll {
          scrollbar-width: none;
          -ms-overflow-style: none;
        }
        .love-hide-scroll::-webkit-scrollbar {
          display: none;
        }
        .love-map-box .leaflet-tile-pane {
          opacity: 0.9;
        }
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
        /* 拍立得 3D 微倾容器 */
        .polaroid-tilt-shell {
          width: 100%;
          height: 100%;
          transform-style: preserve-3d;
          transition: transform 0.22s ease-out;
          transform: rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
        }
        /* 覆膜相纸珠光层（跟随手指 / 鼠标 / 陀螺仪） */
        .polaroid-sheen {
          position: absolute;
          inset: 0;
          border-radius: 8px;
          pointer-events: none;
          z-index: 3;
          opacity: var(--sheen-opacity, 0);
          transition: opacity 0.35s ease;
          background:
            radial-gradient(
              circle 190px at var(--sheen-x, 50%) var(--sheen-y, 50%),
              rgba(255, 255, 255, 0.52) 0%,
              rgba(255, 240, 245, 0.22) 38%,
              rgba(255, 255, 255, 0) 72%
            ),
            linear-gradient(
              118deg,
              transparent 30%,
              rgba(255, 255, 255, 0.28) 48%,
              rgba(255, 228, 236, 0.14) 54%,
              transparent 70%
            );
          mix-blend-mode: soft-light;
        }
        /* 显影完成时的自动斜向扫光 */
        @keyframes polaroidAutoSweep {
          0% {
            transform: translateX(-140%) skewX(-22deg);
            opacity: 0;
          }
          20% {
            opacity: 0.75;
          }
          80% {
            opacity: 0.55;
          }
          100% {
            transform: translateX(170%) skewX(-22deg);
            opacity: 0;
          }
        }
        .polaroid-auto-sweep {
          position: absolute;
          inset: 0;
          border-radius: 8px;
          overflow: hidden;
          pointer-events: none;
          z-index: 4;
        }
        .polaroid-auto-sweep::after {
          content: "";
          position: absolute;
          top: -10%;
          left: 0;
          width: 48%;
          height: 120%;
          background: linear-gradient(
            90deg,
            transparent 0%,
            rgba(255, 255, 255, 0.48) 50%,
            transparent 100%
          );
          animation: polaroidAutoSweep 1.35s cubic-bezier(0.22, 1, 0.36, 1) 0.55s 1 both;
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

        {/* 顶部控制栏：第 1 行全景/漫游/旅程篇章，第 2 行当前篇章城市 */}
        <div
          style={{
            position: "absolute",
            top: "12px",
            left: "12px",
            right: "12px",
            zIndex: 1000,
            display: "flex",
            flexDirection: "column",
            gap: "6px",
          }}
        >
          <div
            className="love-hide-scroll"
            style={{ display: "flex", gap: "6px", overflowX: "auto", paddingBottom: "1px" }}
          >
            <button type="button" onClick={fitAll} style={tripPillStyle(activeTrip === "ALL" && !isTouring)}>
              🌏 全景
            </button>

            {visibleIndices.length > 1 && (
              <button
                type="button"
                onClick={() => setIsTouring((t) => !t)}
                style={tripPillStyle(isTouring)}
              >
                {isTouring ? "⏸ 暂停" : "▶ 重温"}
              </button>
            )}

            {trips.map((tripName) => (
              <button
                key={tripName}
                type="button"
                onClick={() => selectTrip(tripName)}
                style={tripPillStyle(activeTrip === tripName)}
              >
                {tripName}
              </button>
            ))}
          </div>

          <div
            className="love-hide-scroll"
            style={{ display: "flex", gap: "6px", overflowX: "auto", paddingBottom: "2px" }}
          >
            {visibleIndices.map((idx) => {
              const item = footprints[idx];
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => selectCity(idx)}
                  style={pillStyle(idx === activeIndex && !isTouring)}
                >
                  {isRemoteStop(item) ? "📱" : isHomeCity(item) ? "🏠" : "♥"} {item.city}
                </button>
              );
            })}
          </div>
        </div>

        {/* 底部：悬浮毛玻璃卡片 */}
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

          {photoGroups.length > 1 && (
            <div
              className="love-hide-scroll"
              style={{ display: "flex", gap: "6px", overflowX: "auto", marginBottom: "8px", paddingBottom: "1px" }}
            >
              {photoGroups.map((g) => {
                const count = photos.filter((p) => p.group === g).length;
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      setActivePhotoGroup(g);
                      setModalPhotoIdx(null);
                      photoStripRef.current?.scrollTo({ left: 0, behavior: "smooth" });
                    }}
                    style={photoGroupPillStyle(g === currentPhotoGroup)}
                  >
                    {g} · {count}
                  </button>
                );
              })}
            </div>
          )}

          {displayedPhotos.length > 0 && (
            <div
              ref={photoStripRef}
              style={{ display: "flex", gap: "10px", overflowX: "auto", paddingBottom: "2px" }}
            >
              {displayedPhotos.map((p, pIdx) => (
                <button
                  key={p.filename || pIdx}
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
                    src={loveMediaUrl(p.filename)}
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

      {/* 全屏拍立得放大弹窗 */}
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
              if (!isFlipped) {
                resetPolaroidSheen();
              }
              setIsFlipped((f) => !f);
            }}
            onPointerMove={(e) => {
              if (isFlipped) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
              const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
              updatePolaroidSheen(nx, ny);
            }}
            onPointerLeave={resetPolaroidSheen}
            onPointerCancel={resetPolaroidSheen}
            style={{
              width: "300px",
              height: "390px",
              perspective: "1000px",
              cursor: "pointer",
              touchAction: "none",
            }}
          >
            <div ref={polaroidCardRef} className="polaroid-tilt-shell">
              <div
                key={modalPhoto.filename}
                className={showFlipHint ? "polaroid-flip-hint" : ""}
                style={{
                  width: "100%",
                  height: "100%",
                  transformStyle: "preserve-3d",
                }}
              >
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
                  {/* 正面：显影拍立得 + 覆膜相纸珠光 */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      transform: "rotateY(0deg) translateZ(1px)",
                      backfaceVisibility: "hidden",
                      WebkitBackfaceVisibility: "hidden",
                      opacity: isFlipped ? 0 : 1,
                      visibility: isFlipped ? "hidden" : "visible",
                      pointerEvents: isFlipped ? "none" : "auto",
                      transition: isFlipped
                        ? "opacity 0s linear 0.18s, visibility 0s linear 0.18s"
                        : "opacity 0s linear 0.12s, visibility 0s linear 0.12s",
                      background: "#ffffff",
                      borderRadius: "8px",
                      padding: "14px 14px 22px",
                      boxShadow: "0 20px 50px rgba(0, 0, 0, 0.35)",
                      display: "flex",
                      flexDirection: "column",
                      boxSizing: "border-box",
                      overflow: "hidden",
                    }}
                  >
                    {!isFlipped && (
                      <>
                        <div key={`sweep-${modalPhoto.filename}`} className="polaroid-auto-sweep" />
                        <div className="polaroid-sheen" />
                      </>
                    )}

                    <div style={{ flex: 1, borderRadius: "4px", overflow: "hidden", background: "#fce7f3" }}>
                      <img
                        key={modalPhoto.filename}
                        className="polaroid-develop"
                        src={loveMediaUrl(modalPhoto.filename)}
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

                  {/* 背面：独白 + 圆形城市邮戳 */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      backfaceVisibility: "hidden",
                      WebkitBackfaceVisibility: "hidden",
                      transform: "rotateY(180deg) translateZ(1px)",
                      pointerEvents: isFlipped ? "auto" : "none",
                      background: "#fffafb",
                      border: "1px solid #fecdd3",
                      borderRadius: "8px",
                      padding: "24px 22px",
                      boxShadow: "0 20px 50px rgba(0, 0, 0, 0.35)",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      boxSizing: "border-box",
                      textAlign: "left",
                      overflow: "hidden",
                    }}
                  >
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
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            style={{ marginTop: "20px", display: "flex", gap: "18px", alignItems: "center" }}
          >
            {displayedPhotos.length > 1 && (
              <button
                type="button"
                aria-label="上一张"
                onClick={() => {
                  setIsFlipped(false);
                  setModalPhotoIdx((modalPhotoIdx - 1 + displayedPhotos.length) % displayedPhotos.length);
                }}
                style={modalBtnStyle}
              >
                ←
              </button>
            )}
            <button
              type="button"
              aria-label="关闭"
              onClick={() => setModalPhotoIdx(null)}
              style={modalBtnStyle}
            >
              ✕
            </button>
            {displayedPhotos.length > 1 && (
              <button
                type="button"
                aria-label="下一张"
                onClick={() => {
                  setIsFlipped(false);
                  setModalPhotoIdx((modalPhotoIdx + 1) % displayedPhotos.length);
                }}
                style={modalBtnStyle}
              >
                →
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function photoGroupPillStyle(selected) {
  return {
    flexShrink: 0,
    padding: "3px 9px",
    borderRadius: "999px",
    border: selected ? "1px solid #e11d48" : "1px solid #fecdd3",
    background: selected ? "#ffe4e6" : "rgba(255, 255, 255, 0.85)",
    color: selected ? "#9f1239" : "#6b7280",
    fontSize: "11px",
    fontWeight: selected ? 700 : 500,
    cursor: "pointer",
  };
}

function tripPillStyle(selected) {
  return {
    flexShrink: 0,
    padding: "5px 11px",
    borderRadius: "999px",
    border: selected ? "1px solid #9f1239" : "1px solid rgba(254, 205, 211, 0.85)",
    background: selected ? "#9f1239" : "rgba(255, 241, 242, 0.92)",
    backdropFilter: "blur(8px)",
    color: selected ? "#ffffff" : "#881337",
    fontSize: "11px",
    fontWeight: 700,
    cursor: "pointer",
    boxShadow: "0 2px 6px rgba(0,0,0,0.06)",
  };
}

function pillStyle(selected) {
  return {
    flexShrink: 0,
    padding: "5px 11px",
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
  width: "42px",
  height: "42px",
  padding: 0,
  borderRadius: "50%",
  border: "1px solid rgba(255,255,255,0.35)",
  background: "rgba(255,255,255,0.16)",
  color: "#ffffff",
  fontSize: "16px",
  lineHeight: 1,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  cursor: "pointer",
  backdropFilter: "blur(6px)",
};

function createRemoteEndpointIcon(name, showLabel = false, muted = false) {
  if (!showLabel) {
    const size = muted ? 6 : 8;
    const bg = muted ? "rgba(139, 92, 246, 0.25)" : "rgba(139, 92, 246, 0.72)";
    return L.divIcon({
      className: "",
      html: `
        <div style="
          width:20px;height:20px;
          display:flex;align-items:center;justify-content:center;
          transform:translate(-50%,-50%);
          cursor:pointer;
        ">
          <div style="
            width:${size}px;height:${size}px;
            border-radius:50%;
            background:${bg};
            border:1.5px solid #ffffff;
          "></div>
        </div>
      `,
      iconSize: [0, 0],
    });
  }

  return L.divIcon({
    className: "",
    html: `
      <div style="
        width:max-content;
        display:flex;align-items:center;gap:4px;
        padding:4px 9px;border-radius:999px;
        background:#f5f3ff;
        color:#5b21b6;
        border:1.5px solid #8b5cf6;
        font-size:11px;font-weight:700;white-space:nowrap;
        box-shadow:0 3px 10px rgba(139, 92, 246, 0.28);
        transform:translate(-50%,-50%);
      ">
        📍 ${name}
      </div>
    `,
    iconSize: [0, 0],
  });
}

function createPinIcon(isActive, label, isHome = false, showLabel = true, muted = false, isRemote = false) {
  // 仅显示小圆点（全景防重叠 / 非当前篇章淡化）
  if (!showLabel) {
    const size = muted ? 7 : isHome || isRemote ? 13 : 11;
    const bg = muted
      ? isRemote
        ? "rgba(139, 92, 246, 0.32)"
        : "rgba(225, 29, 72, 0.35)"
      : isRemote
      ? "#8b5cf6"
      : isHome
      ? "#f59e0b"
      : "#e11d48";
    const ring = muted ? "1.5px solid rgba(255,255,255,0.65)" : "2.5px solid #ffffff";
    const shadow = muted
      ? "none"
      : isRemote
      ? "0 2px 10px rgba(139, 92, 246, 0.55)"
      : isHome
      ? "0 2px 8px rgba(245, 158, 11, 0.55)"
      : "0 2px 8px rgba(225, 29, 72, 0.45)";

    return L.divIcon({
      className: "",
      html: `
        <div style="
          width:26px;height:26px;
          display:flex;align-items:center;justify-content:center;
          transform:translate(-50%,-50%);
          cursor:pointer;
        ">
          <div style="
            width:${size}px;height:${size}px;
            border-radius:50%;
            background:${bg};
            border:${ring};
            box-shadow:${shadow};
            transition:transform 0.2s ease;
          "></div>
        </div>
      `,
      iconSize: [0, 0],
    });
  }

  const icon = isRemote ? "📱" : isHome ? "🏠" : "♥";
  const bg = isActive
    ? isRemote
      ? "#7c3aed"
      : "#e11d48"
    : isRemote
    ? "#f5f3ff"
    : isHome
    ? "#fffbeb"
    : "#ffffff";
  const color = isActive
    ? "#ffffff"
    : isRemote
    ? "#5b21b6"
    : isHome
    ? "#92400e"
    : "#9f1239";
  const borderColor = isRemote ? "#8b5cf6" : isHome ? "#f59e0b" : "#e11d48";
  const shadow = isRemote
    ? "0 4px 14px rgba(124, 58, 237, 0.35)"
    : isHome
    ? "0 4px 12px rgba(245, 158, 11, 0.32)"
    : "0 4px 12px rgba(225, 29, 72, 0.3)";

  return L.divIcon({
    className: "",
    html: `
      <div style="
        width:max-content;
        display:flex;align-items:center;gap:4px;
        padding:5px 11px;border-radius:999px;
        background:${bg};
        color:${color};
        border:2px solid ${borderColor};
        font-size:12px;font-weight:700;white-space:nowrap;
        box-shadow:${shadow};
        transform:translate(-50%,-50%);
      ">
        ${icon} ${label}
      </div>
    `,
    iconSize: [0, 0],
  });
}

function createPlaneIcon(angleDeg = 0) {
  return L.divIcon({
    className: "",
    html: `
      <div
        class="love-plane-inner"
        style="
          width:30px;height:30px;
          display:flex;align-items:center;justify-content:center;
          transform:translate(-50%,-50%) rotate(${angleDeg}deg);
          filter:drop-shadow(0 5px 8px rgba(225,29,72,0.38));
          will-change:transform,opacity;
        "
      >
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
          <path d="M22 12L3 4L6.8 12L3 20L22 12Z" fill="#ffffff" stroke="#e11d48" stroke-width="1.6" stroke-linejoin="round" />
          <path d="M6.8 12H22" stroke="#fda4af" stroke-width="1.2" stroke-linecap="round" />
        </svg>
      </div>
    `,
    iconSize: [0, 0],
  });
}