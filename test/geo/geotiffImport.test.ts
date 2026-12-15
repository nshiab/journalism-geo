import { expect, test, vi } from "vite-plus/test";
import { distance, getClosest, getGeoTiffDetails } from "../../src/index.ts";

const geotiff = vi.hoisted(() => ({ loaded: false }));
vi.mock(import("geotiff"), (original) => {
  geotiff.loaded = true;
  return original();
});

test("loads geotiff only when opening a raster", async () => {
  distance(0, 0, 1, 1);
  getClosest(
    0,
    0,
    [{ lon: 1, lat: 1 }],
    (point) => point.lon,
    (point) => point.lat,
  );
  expect(geotiff.loaded).toBe(false);

  await getGeoTiffDetails("test/data/MAT.tif");
  expect(geotiff.loaded).toBe(true);
});
