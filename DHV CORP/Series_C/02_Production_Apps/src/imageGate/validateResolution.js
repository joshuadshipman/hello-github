'use strict';

const fs = require('fs');

const MIN_DIMENSION_PX = 7680;

class ResolutionError extends Error {
  constructor(message, width, height) {
    super(message);
    this.name = 'ResolutionError';
    this.width = width;
    this.height = height;
  }
}

/**
 * Reads only the header bytes of a PNG or JPEG file to recover its
 * pixel dimensions, without decoding or loading the full image into memory.
 */
function readImageDimensions(imagePath) {
  const fd = fs.openSync(imagePath, 'r');
  try {
    const head = Buffer.alloc(65536);
    const bytesRead = fs.readSync(fd, head, 0, head.length, 0);
    const buf = head.subarray(0, bytesRead);

    // PNG: 8-byte signature, then IHDR chunk: length(4) type(4) width(4) height(4)
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buf.length >= 24 && buf.subarray(0, 8).equals(pngSig) && buf.toString('ascii', 12, 16) === 'IHDR') {
      const width = buf.readUInt32BE(16);
      const height = buf.readUInt32BE(20);
      return { width, height, format: 'png' };
    }

    // JPEG: 0xFFD8 marker, then scan segments for a Start-Of-Frame (SOFn) marker.
    if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      let offset = 2;
      while (offset + 9 < buf.length) {
        if (buf[offset] !== 0xff) {
          offset += 1;
          continue;
        }
        const marker = buf[offset + 1];
        const isSOF = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
        if (isSOF) {
          const height = buf.readUInt16BE(offset + 5);
          const width = buf.readUInt16BE(offset + 7);
          return { width, height, format: 'jpeg' };
        }
        if (marker === 0xd8 || marker === 0xd9) {
          offset += 2;
          continue;
        }
        const segmentLength = buf.readUInt16BE(offset + 2);
        offset += 2 + segmentLength;
      }
      throw new Error(`Could not locate a JPEG SOF marker within the first ${buf.length} bytes of ${imagePath}`);
    }

    throw new Error(`Unrecognized image format (not PNG or JPEG): ${imagePath}`);
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Validates that an image meets the 8K masters floor: width or height
 * must be >= 7680px. Throws ResolutionError otherwise.
 */
function validateResolution(imagePath) {
  const { width, height, format } = readImageDimensions(imagePath);
  if (width < MIN_DIMENSION_PX && height < MIN_DIMENSION_PX) {
    throw new ResolutionError(
      `${imagePath} is ${width}x${height} (${format}); requires width or height >= ${MIN_DIMENSION_PX}px`,
      width,
      height
    );
  }
  return { width, height, format };
}

module.exports = { validateResolution, readImageDimensions, ResolutionError, MIN_DIMENSION_PX };
