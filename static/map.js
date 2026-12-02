const EcoRouteMap = (() => {
  const defaultCenter = [14.25, 121.15];
  let userMap;
  let hubMap;
  let requestMap;
  let pickupRouteMap;
  let pickupRouteLine;
  let pickupRouteRequestId = 0;
  let pickupRouteController;
  let pickupRouteKey;
  let pickupRouteResult;
  let residentPickupMap;
  let residentPickupLine;
  let residentPickupRouteRequestId = 0;
  let residentPickupRouteController;
  let residentPickupRouteKey;
  let residentPickupRouteResult;
  let userPin;
  let adminPin;
  let requestLocationMarker;
  let userHubMarkers = [];
  let adminHubMarkers = [];
  let requestHubMarkers = [];
  let pickupRouteMarkers = [];
  let residentPickupMarkers = [];
  const logoUrl = new URL("ecoroute-logo.png", document.currentScript.src).href;
  const hubIcon = L.icon({
    iconUrl: logoUrl,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -17],
    className: "hub-logo-marker",
  });
  const locationIcon = L.divIcon({
    className: "user-location-marker",
    html: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" aria-hidden="true"><path fill="#388e3c" d="M24 2C14.6 2 7 9.6 7 19c0 12.1 17 27 17 27s17-14.9 17-27C41 9.6 33.4 2 24 2z"/><circle cx="24" cy="19" r="6.5" fill="#fff"/></svg>',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -17],
  });

  function popupText(text) {
    return String(text).replace(/[&<>\'"]/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
    }[character]));
  }

  function createMap(elementId) {
    return L.map(elementId).setView(defaultCenter, 9);
  }

  function addTiles(map) {
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);
  }

  function addHubLabel(marker, name) {
    return marker.bindTooltip(popupText(name), {
      permanent: true,
      direction: "top",
      offset: [0, -20],
      className: "hub-location-tooltip",
    });
  }

  function moveTo(map, point, zoom, duration) {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      map.setView(point, zoom);
      return;
    }
    map.flyTo(point, zoom, { duration });
  }

  async function requestRoadPoints(points, signal) {
    const coordinates = points.map(([latitude, longitude]) => `${longitude},${latitude}`).join(";");
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false`,
      { signal },
    );
    if (!response.ok) {
      throw new Error(`Routing service returned ${response.status}`);
    }
    const result = await response.json();
    const roadPoints = result.routes?.[0]?.geometry?.coordinates;
    if (!Array.isArray(roadPoints) || roadPoints.length < 2
      || roadPoints.some((point) => !Array.isArray(point)
        || point.length < 2
        || !Number.isFinite(point[0])
        || !Number.isFinite(point[1])
        || point[0] < -180
        || point[0] > 180
        || point[1] < -90
        || point[1] > 90)) {
      throw new Error("Routing service returned no road geometry");
    }
    return roadPoints.map(([longitude, latitude]) => [latitude, longitude]);
  }

  function initUserMap(hubs, onPin) {
    if (!userMap) {
      userMap = createMap("userMap");
      addTiles(userMap);
      userMap.on("click", (event) => setUserPin(event.latlng.lat, event.latlng.lng, onPin));
    }
    userHubMarkers.forEach((marker) => marker.remove());
    userHubMarkers = hubs.map((hub) => {
      const marker = L.marker([hub.latitude, hub.longitude], { icon: hubIcon, title: hub.name })
        .addTo(userMap)
        .bindPopup(`Drop-off: ${popupText(hub.name)}`);
      addHubLabel(marker, hub.name);
      marker.on("click", () => setUserPin(hub.latitude, hub.longitude, onPin));
      return marker;
    });
  }

  function setUserPin(latitude, longitude, onPin) {
    const point = [latitude, longitude];
    if (!userPin) {
      userPin = L.marker(point, { draggable: true, icon: locationIcon, title: "Pinned location" })
        .addTo(userMap)
        .bindPopup("Your pinned location")
        .openPopup();
      userPin.on("dragend", (event) => {
        const position = event.target.getLatLng();
        setUserPin(position.lat, position.lng, onPin);
      });
    } else {
      userPin.setLatLng(point);
    }
    moveTo(userMap, point, Math.max(userMap.getZoom(), 14), 0.6);
    onPin(latitude, longitude);
  }

  function centerUserMap() {
    if (!userPin) return false;
    moveTo(userMap, userPin.getLatLng(), 16, 0.6);
    userPin.openPopup();
    return true;
  }

  function clearUserPin() {
    if (!userPin) return;
    userPin.remove();
    userPin = null;
  }

  function initAdminMap(hubs, onPin) {
    if (!hubMap) {
      hubMap = createMap("hubMap");
      addTiles(hubMap);
      hubMap.on("click", (event) => setAdminPin(event.latlng.lat, event.latlng.lng, onPin));
    }
    if (adminPin) adminPin.remove();
    adminPin = null;
    adminHubMarkers.forEach((marker) => marker.remove());
    adminHubMarkers = hubs.map((hub) => {
      const marker = L.marker([hub.latitude, hub.longitude], { icon: hubIcon, title: hub.name })
        .addTo(hubMap)
        .bindPopup(popupText(hub.name));
      addHubLabel(marker, hub.name);
      return marker;
    });
  }

  function showRequestLocation(latitude, longitude, label, hubs) {
    if (!requestMap) {
      requestMap = createMap("requestLocationMap");
      addTiles(requestMap);
    }

    requestHubMarkers.forEach((marker) => marker.remove());
    requestHubMarkers = hubs.map((hub) => {
      const marker = L.marker([hub.latitude, hub.longitude], {
      icon: hubIcon,
      title: hub.name,
      }).addTo(requestMap).bindPopup(`Drop-off: ${popupText(hub.name)}`);
      addHubLabel(marker, hub.name);
      return marker;
    });

    const point = [latitude, longitude];
    if (!requestLocationMarker) {
      requestLocationMarker = L.marker(point, {
        icon: locationIcon,
        title: "E-waste request location",
      }).addTo(requestMap);
    } else {
      requestLocationMarker.setLatLng(point);
    }
    requestLocationMarker.bindPopup(popupText(label)).openPopup();
    requestMap.invalidateSize({ pan: false });
    moveTo(requestMap, point, 15, 0.5);
  }

  function initPickupRouteMap() {
    if (pickupRouteMap) return;
    pickupRouteMap = createMap("pickupRouteMap");
    addTiles(pickupRouteMap);
  }

  async function showPickupRoute(route, hubs) {
    const startHub = hubs.find((hub) => hub.name === route.starting_hub);
    if (!startHub) {
      pickupRouteRequestId += 1;
      if (pickupRouteController) pickupRouteController.abort();
      initPickupRouteMap();
      pickupRouteMarkers.forEach((marker) => marker.remove());
      pickupRouteMarkers = [];
      if (pickupRouteLine) pickupRouteLine.remove();
      pickupRouteLine = null;
      pickupRouteKey = null;
      pickupRouteResult = { source: "none", message: "Starting hub unavailable." };
      return pickupRouteResult;
    }

    const start = [startHub.latitude, startHub.longitude];
    const stops = route.stops;
    const points = [start, ...stops.map((stop) => [stop.latitude, stop.longitude])];
    const routeKey = JSON.stringify({
      startingHub: route.starting_hub,
      startingPoint: start,
      stops: stops.map((stop) => [
        stop.latitude,
        stop.longitude,
        stop.queue_position,
        stop.request_number,
        stop.item,
        stop.name,
        stop.hazard,
        stop.eta_minutes,
      ]),
    });
    if (routeKey === pickupRouteKey) return pickupRouteResult;

    const requestId = ++pickupRouteRequestId;
    if (pickupRouteController) pickupRouteController.abort();
    initPickupRouteMap();
    pickupRouteKey = routeKey;
    pickupRouteResult = { source: "pending", message: "Loading road-following route." };
    pickupRouteMarkers.forEach((marker) => marker.remove());
    pickupRouteMarkers = [];
    pickupRouteMarkers.push(
      L.marker(start, { icon: hubIcon, title: startHub.name })
        .addTo(pickupRouteMap)
        .bindPopup(`Start: ${popupText(startHub.name)}`),
    );
    stops.forEach((stop) => {
      const point = [stop.latitude, stop.longitude];
      const icon = L.divIcon({
        className: "pickup-route-marker",
        html: `<span class="pickup-route-number">${stop.queue_position}</span>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      const marker = L.marker(point, {
        icon,
        title: `Stop ${stop.queue_position}: ${stop.request_number || stop.item}`,
      }).addTo(pickupRouteMap);
      marker.bindPopup(
        `${stop.queue_position}. ${popupText(stop.request_number || stop.item)}`
        + `<br>${popupText(stop.name)} · Hazard ${stop.hazard}/5`
        + `<br>ETA ~${stop.eta_minutes} min`,
      );
      pickupRouteMarkers.push(marker);
    });

    pickupRouteMap.invalidateSize({ pan: false });
    if (points.length > 1) {
      pickupRouteMap.fitBounds(points, { padding: [24, 24], maxZoom: 12 });
    } else {
      moveTo(pickupRouteMap, start, 11, 0.5);
    }

    if (points.length < 2) {
      if (pickupRouteLine) pickupRouteLine.remove();
      pickupRouteLine = null;
      pickupRouteResult = { source: "none", message: "" };
      return pickupRouteResult;
    }

    if (points.length > 100) {
      if (pickupRouteLine) pickupRouteLine.remove();
      pickupRouteLine = L.polyline(points, {
        color: "#388e3c",
        weight: 4,
        opacity: 0.8,
        dashArray: "8 8",
      }).addTo(pickupRouteMap);
      pickupRouteResult = {
        source: "straight-line",
        message: "Road routing supports up to 100 route points; showing straight-line segments.",
      };
      return pickupRouteResult;
    }

    const controller = new AbortController();
    pickupRouteController = controller;
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      if (requestId !== pickupRouteRequestId) return { source: "stale", message: "" };
      const leafletRoadPoints = await requestRoadPoints(points, controller.signal);
      if (requestId !== pickupRouteRequestId) return { source: "stale", message: "" };
      if (pickupRouteLine) pickupRouteLine.remove();
      pickupRouteLine = L.polyline(
        leafletRoadPoints,
        { color: "#388e3c", weight: 5, opacity: 0.9 },
      ).addTo(pickupRouteMap);
      pickupRouteMap.fitBounds(leafletRoadPoints, { padding: [24, 24], maxZoom: 12 });
      pickupRouteResult = { source: "road", message: "Road-following route shown." };
      return pickupRouteResult;
    } catch (error) {
      if (requestId !== pickupRouteRequestId) return { source: "stale", message: "" };
      if (pickupRouteLine) pickupRouteLine.remove();
      pickupRouteLine = L.polyline(points, {
        color: "#388e3c",
        weight: 4,
        opacity: 0.8,
        dashArray: "8 8",
      }).addTo(pickupRouteMap);
      pickupRouteResult = {
        source: "straight-line",
        message: "Road routing is unavailable; showing straight-line segments.",
      };
      return pickupRouteResult;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function showResidentPickupRoute(route, hubs) {
    if (!residentPickupMap) {
      residentPickupMap = createMap("userPickupRouteMap");
      addTiles(residentPickupMap);
    }

    const startHub = hubs.find((hub) => hub.name === route.starting_hub);
    if (!startHub) {
      residentPickupRouteRequestId += 1;
      if (residentPickupRouteController) residentPickupRouteController.abort();
      residentPickupMarkers.forEach((marker) => marker.remove());
      residentPickupMarkers = [];
      if (residentPickupLine) residentPickupLine.remove();
      residentPickupLine = null;
      residentPickupRouteKey = null;
      residentPickupRouteResult = {
        source: "none",
        message: "The active dispatch hub is unavailable.",
      };
      return residentPickupRouteResult;
    }
    const start = [startHub.latitude, startHub.longitude];
    const stops = route.stops.filter((stop) =>
      Number.isFinite(stop.latitude)
      && Number.isFinite(stop.longitude)
      && stop.latitude >= -90
      && stop.latitude <= 90
      && stop.longitude >= -180
      && stop.longitude <= 180)
      .sort((first, second) => first.queue_position - second.queue_position);
    const points = [start, ...stops.map((stop) => [stop.latitude, stop.longitude])];
    const routeKey = JSON.stringify({
      startingHub: route.starting_hub,
      startingPoint: start,
      stops: stops.map((stop) => [
        stop.latitude,
        stop.longitude,
        stop.queue_position,
        stop.eta_minutes,
      ]),
    });
    if (routeKey === residentPickupRouteKey) return residentPickupRouteResult;

    const requestId = ++residentPickupRouteRequestId;
    if (residentPickupRouteController) residentPickupRouteController.abort();
    residentPickupRouteKey = routeKey;
    residentPickupRouteResult = { source: "pending", message: "Loading road-following route." };
    residentPickupMarkers.forEach((marker) => marker.remove());
    residentPickupMarkers = [];
    residentPickupMarkers.push(
      L.marker(start, { icon: hubIcon, title: `Dispatch hub: ${startHub.name}` })
        .addTo(residentPickupMap)
        .bindPopup(`Dispatch hub: ${popupText(startHub.name)}`),
    );
    stops.forEach((stop) => {
      const point = [stop.latitude, stop.longitude];
      const icon = L.divIcon({
        className: "pickup-route-marker",
        html: `<span class="pickup-route-number">${stop.queue_position}</span>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      residentPickupMarkers.push(
        L.marker(point, {
          icon,
          title: `Your pickup · Stop ${stop.queue_position}`,
        }).addTo(residentPickupMap).bindPopup(
          `Your pickup · Stop ${stop.queue_position}`
          + `<br>ETA ~${stop.eta_minutes} min`,
        ),
      );
    });

    if (points.length > 1) {
      residentPickupMap.fitBounds(points, { padding: [24, 24], maxZoom: 12 });
    } else {
      moveTo(residentPickupMap, start, 11, 0.5);
    }
    residentPickupMap.invalidateSize({ pan: false });

    if (points.length < 2) {
      if (residentPickupLine) residentPickupLine.remove();
      residentPickupLine = null;
      residentPickupRouteResult = {
        source: "none",
        message: "No pickup from your account is on the current dispatch plan.",
      };
      return residentPickupRouteResult;
    }
    if (points.length > 100) {
      if (residentPickupLine) residentPickupLine.remove();
      residentPickupLine = L.polyline(points, {
        color: "#388e3c",
        weight: 4,
        opacity: 0.8,
        dashArray: "8 8",
      }).addTo(residentPickupMap);
      residentPickupRouteResult = {
        source: "straight-line",
        message: "Road routing supports up to 100 route points; showing straight-line segments.",
      };
      return residentPickupRouteResult;
    }

    const controller = new AbortController();
    residentPickupRouteController = controller;
    const timeout = window.setTimeout(() => controller.abort(), 8000);
    try {
      const roadPoints = await requestRoadPoints(points, controller.signal);
      if (requestId !== residentPickupRouteRequestId) return { source: "stale", message: "" };
      if (residentPickupLine) residentPickupLine.remove();
      residentPickupLine = L.polyline(
        roadPoints,
        { color: "#388e3c", weight: 5, opacity: 0.9 },
      ).addTo(residentPickupMap);
      residentPickupMap.fitBounds(roadPoints, { padding: [24, 24], maxZoom: 12 });
      residentPickupRouteResult = { source: "road", message: "Road directions to your pickups shown." };
      return residentPickupRouteResult;
    } catch (error) {
      if (requestId !== residentPickupRouteRequestId) return { source: "stale", message: "" };
      if (residentPickupLine) residentPickupLine.remove();
      residentPickupLine = L.polyline(points, {
        color: "#388e3c",
        weight: 4,
        opacity: 0.8,
        dashArray: "8 8",
      }).addTo(residentPickupMap);
      residentPickupRouteResult = {
        source: "straight-line",
        message: "Road routing is unavailable; showing straight-line segments.",
      };
      return residentPickupRouteResult;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  function setAdminPin(latitude, longitude, onPin) {
    const point = [latitude, longitude];
    if (!adminPin) {
      adminPin = L.marker(point, { draggable: true, icon: locationIcon, title: "New drop-off location" })
        .addTo(hubMap)
        .bindPopup("New drop-off location");
      adminPin.on("dragend", (event) => {
        const position = event.target.getLatLng();
        setAdminPin(position.lat, position.lng, onPin);
      });
    } else {
      adminPin.setLatLng(point);
    }
    moveTo(hubMap, point, Math.max(hubMap.getZoom(), 14), 0.6);
    onPin(latitude, longitude);
  }

  return {
    initUserMap,
    setUserPin,
    centerUserMap,
    clearUserPin,
    initAdminMap,
    showRequestLocation,
    initPickupRouteMap,
    showPickupRoute,
    showResidentPickupRoute,
    setAdminPin,
  };
})();
