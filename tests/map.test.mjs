import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const mapScript = await readFile(new URL("../static/map.js", import.meta.url), "utf8");

function createMapModule() {
  let routingRequests = 0;
  let activePolylines = 0;
  const makeLayer = () => ({
    addTo() { return this; },
    bindPopup() { return this; },
    on() { return this; },
    remove() {
      if (this.isPolyline) activePolylines -= 1;
      return this;
    },
  });
  const map = {
    setView() { return this; },
    on() { return this; },
    invalidateSize() { return this; },
    fitBounds() { return this; },
  };
  const context = vm.createContext({
    AbortController,
    URL,
    document: { currentScript: { src: "https://example.test/static/map.js" } },
    window: { setTimeout, clearTimeout },
    fetch: async () => {
      routingRequests += 1;
      return Response.json({
        routes: [{ geometry: { coordinates: [[121, 14], [121.1, 14.1]] } }],
      });
    },
    L: {
      icon: (options) => options,
      divIcon: (options) => options,
      map: () => map,
      tileLayer: () => makeLayer(),
      marker: () => makeLayer(),
      polyline: () => {
        activePolylines += 1;
        return { ...makeLayer(), isPolyline: true };
      },
    },
  });
  vm.runInContext(mapScript, context);

  return {
    mapModule: vm.runInContext("EcoRouteMap", context),
    get routingRequests() { return routingRequests; },
    get activePolylines() { return activePolylines; },
  };
}

const hubs = [{ name: "Hub", latitude: 14, longitude: 121 }];
const stop = {
  latitude: 14.1,
  longitude: 121.1,
  queue_position: 1,
  request_number: "REQ-1",
  item: "Laptop",
  name: "Resident",
  hazard: 2,
  eta_minutes: 10,
};

test("reloading an unchanged resident route reuses its road line", async () => {
  const module = createMapModule();
  const route = { starting_hub: "Hub", stops: [stop] };

  assert.equal((await module.mapModule.showResidentPickupRoute(route, hubs)).source, "road");
  assert.equal((await module.mapModule.showResidentPickupRoute(route, hubs)).source, "road");
  assert.equal(module.routingRequests, 1);
  assert.equal(module.activePolylines, 1);

  const movedHub = [{ ...hubs[0], latitude: 14.01 }];
  assert.equal((await module.mapModule.showResidentPickupRoute(route, movedHub)).source, "road");
  assert.equal(module.routingRequests, 2);
  assert.equal(module.activePolylines, 1);
});

test("reloading an unchanged admin route reuses its road line", async () => {
  const module = createMapModule();
  const route = { starting_hub: "Hub", stops: [stop] };

  assert.equal((await module.mapModule.showPickupRoute(route, hubs)).source, "road");
  assert.equal((await module.mapModule.showPickupRoute(route, hubs)).source, "road");
  assert.equal(module.routingRequests, 1);
  assert.equal(module.activePolylines, 1);

  const movedHub = [{ ...hubs[0], latitude: 14.01 }];
  assert.equal((await module.mapModule.showPickupRoute(route, movedHub)).source, "road");
  assert.equal(module.routingRequests, 2);
  assert.equal(module.activePolylines, 1);
});
