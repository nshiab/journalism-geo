import { expect, test, vi } from "vite-plus/test";
import { deepStrictEqual as assertEquals } from "node:assert/strict";
import { copyFile, mkdtemp, open, rename, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import getGeoTiffDetails from "../../src/geo/getGeoTiffDetails.ts";
import getGeoTiffValues from "../../src/geo/getGeoTiffValues.ts";

vi.mock("node:fs/promises", { spy: true });

async function expectClosedFiles() {
  const results = vi.mocked(open).mock.results.map((result): unknown => result.value);
  const handles = await Promise.all(results);
  expect(handles.length).toBeGreaterThan(0);
  for (const handle of handles) expect(handle).toHaveProperty("fd", -1);
  vi.mocked(open).mockClear();
}

test("should return the detailed information from a geoTiff", async () => {
  const geoTiffDetails = await getGeoTiffDetails("test/data/MAT.tif");
  const { image, ...details } = geoTiffDetails;
  assertEquals(image.getWidth(), geoTiffDetails.pixelWidth);
  assertEquals(details, {
    bbox: [-179.187500033, 14.431998000000007, -52.604166666, 83.223664685],
    pixelWidth: 3038,
    pixelHeight: 1651,
    bboxWidth: 126.583333367,
    bboxHeight: 68.791666685,
  });
});

test("closes file handles after reading metadata and concurrent raster windows", async () => {
  vi.mocked(open).mockClear();
  const details = await getGeoTiffDetails("test/data/MAT.tif");
  await expectClosedFiles();

  const results = await Promise.all([
    getGeoTiffValues(45.5, -73.57, details),
    getGeoTiffValues(45.5, -73.57, details),
  ]);
  expect(results.map((values) => values[0])).toEqual([6.5, 6.5]);
  await expectClosedFiles();
});

test("closes file handles when TIFF parsing fails", async () => {
  const directory = await mkdtemp(join(tmpdir(), "journalism-geotiff-"));
  try {
    const path = join(directory, "invalid.tif");
    await writeFile(path, "Not a TIFF file");
    vi.mocked(open).mockClear();
    await expect(getGeoTiffDetails(path)).rejects.toThrow("Invalid byte order value");
    await expectClosedFiles();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects lazy reads after the source is replaced", async () => {
  const directory = await mkdtemp(join(tmpdir(), "journalism-geotiff-"));
  try {
    const path = join(directory, "source.tif");
    const replacement = join(directory, "replacement.tif");
    await copyFile("test/data/MAT.tif", path);
    await copyFile("test/data/MAT.tif", replacement);
    const details = await getGeoTiffDetails(path);
    await rename(replacement, path);

    vi.mocked(open).mockClear();
    await expect(getGeoTiffValues(45.5, -73.57, details)).rejects.toThrow("GeoTIFF source changed");
    await expectClosedFiles();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("rejects lazy reads after the source is modified in place", async () => {
  const directory = await mkdtemp(join(tmpdir(), "journalism-geotiff-"));
  try {
    const path = join(directory, "source.tif");
    await copyFile("test/data/MAT.tif", path);
    const details = await getGeoTiffDetails(path);
    await writeFile(path, "X", { flag: "r+" });
    await utimes(path, 0, 0);

    vi.mocked(open).mockClear();
    await expect(getGeoTiffValues(45.5, -73.57, details)).rejects.toThrow("GeoTIFF source changed");
    await expectClosedFiles();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
