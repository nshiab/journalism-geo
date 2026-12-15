import type { BigIntStats } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import type { GeoTIFF } from "geotiff";

export default async function openGeoTiff(path: string): Promise<GeoTIFF> {
  const absolutePath = await realpath(path);
  const original = await stat(absolutePath, { bigint: true });

  function checkSource(current: BigIntStats) {
    if (
      current.dev !== original.dev ||
      current.ino !== original.ino ||
      current.size !== original.size ||
      current.mtimeNs !== original.mtimeNs ||
      current.ctimeNs !== original.ctimeNs
    ) {
      throw new Error(`GeoTIFF source changed after it was opened: ${absolutePath}`);
    }
  }

  const { GeoTIFF } = await import("geotiff");
  return GeoTIFF.fromSource({
    fileSize: Number(original.size),
    async fetch(slices, signal) {
      signal?.throwIfAborted();
      const file = await open(absolutePath, "r");
      try {
        checkSource(await file.stat({ bigint: true }));
        const ranges: ArrayBuffer[] = [];
        for (const { offset, length } of slices) {
          const bytes = new Uint8Array(length);
          let filled = 0;
          while (filled < length) {
            signal?.throwIfAborted();
            const { bytesRead } = await file.read(bytes, filled, length - filled, offset + filled);
            // GeoTIFF may request a header range past EOF. Match its file source's zero padding.
            if (bytesRead === 0) break;
            filled += bytesRead;
          }
          ranges.push(bytes.buffer);
        }
        checkSource(await file.stat({ bigint: true }));
        return ranges;
      } finally {
        await file.close();
      }
    },
    async fetchSlice(slice, signal) {
      const [data] = await this.fetch([slice], signal);
      return { ...slice, data };
    },
    async close() {
      // Each fetch already closes its own handle.
    },
  });
}
