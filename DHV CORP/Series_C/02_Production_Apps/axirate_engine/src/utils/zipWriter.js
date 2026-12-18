'use strict';

const zlib = require('zlib');

// Precomputed CRC32 table
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function dosDateTime(date) {
  const d = date || new Date();
  const year = Math.max(1980, d.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  return { dosDate, dosTime };
}

/**
 * Builds a valid standard PKZIP 2.0 archive in memory.
 * @param {Array<{name: string, data: Buffer|string}>} files 
 * @returns {Buffer}
 */
function buildZip(files) {
  const parts = [];
  const cdEntries = [];
  let offset = 0;
  const { dosDate, dosTime } = dosDateTime();

  for (const f of files) {
    const rawName = f.name.replace(/\\/g, '/');
    const nameBuf = Buffer.from(rawName, 'utf8');
    const rawData = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'utf8');
    const compressed = zlib.deflateRawSync(rawData, { level: 6 });
    const crc = crc32(rawData);

    // Local file header (30 bytes + nameBuf.length)
    const lhdr = Buffer.alloc(30);
    lhdr.writeUInt32LE(0x04034b50, 0); // magic signature
    lhdr.writeUInt16LE(20, 4);         // version needed (2.0)
    lhdr.writeUInt16LE(0, 6);          // flags
    lhdr.writeUInt16LE(8, 8);          // compression (8 = deflate)
    lhdr.writeUInt16LE(dosTime, 10);   // mod time
    lhdr.writeUInt16LE(dosDate, 12);   // mod date
    lhdr.writeUInt32LE(crc, 14);       // crc32
    lhdr.writeUInt32LE(compressed.length, 18); // compressed size
    lhdr.writeUInt32LE(rawData.length, 22);    // uncompressed size
    lhdr.writeUInt16LE(nameBuf.length, 26);    // name length
    lhdr.writeUInt16LE(0, 28);                 // extra field length

    parts.push(lhdr, nameBuf, compressed);

    // Central directory header (46 bytes + nameBuf.length)
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);   // cd signature
    cd.writeUInt16LE(20, 4);           // version made by
    cd.writeUInt16LE(20, 6);           // version needed
    cd.writeUInt16LE(0, 8);            // flags
    cd.writeUInt16LE(8, 10);           // compression method
    cd.writeUInt16LE(dosTime, 12);     // mod time
    cd.writeUInt16LE(dosDate, 14);     // mod date
    cd.writeUInt32LE(crc, 16);         // crc32
    cd.writeUInt32LE(compressed.length, 20); // compressed size
    cd.writeUInt32LE(rawData.length, 24);    // uncompressed size
    cd.writeUInt16LE(nameBuf.length, 28);    // name length
    cd.writeUInt16LE(0, 30);           // extra field length
    cd.writeUInt16LE(0, 32);           // comment length
    cd.writeUInt16LE(0, 34);           // disk number
    cd.writeUInt16LE(0, 36);           // internal file attributes
    cd.writeUInt32LE(0, 38);           // external file attributes
    cd.writeUInt32LE(offset, 42);      // relative offset of local header

    cdEntries.push(cd, nameBuf);
    offset += 30 + nameBuf.length + compressed.length;
  }

  const cdOffset = offset;
  let cdSize = 0;
  for (const b of cdEntries) cdSize += b.length;

  // End of central directory record (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // eocd signature
  eocd.writeUInt16LE(0, 4);          // disk number
  eocd.writeUInt16LE(0, 6);          // cd start disk
  eocd.writeUInt16LE(files.length, 8); // entries on disk
  eocd.writeUInt16LE(files.length, 10); // total entries
  eocd.writeUInt32LE(cdSize, 12);    // central directory size
  eocd.writeUInt32LE(cdOffset, 16);  // offset of cd
  eocd.writeUInt16LE(0, 20);         // comment length

  return Buffer.concat([...parts, ...cdEntries, eocd]);
}

/**
 * Parses and extracts files from a zip buffer.
 * @param {Buffer} buffer 
 * @returns {Map<string, Buffer>}
 */
function readZip(buffer) {
  const result = new Map();
  // Find EOCD (0x06054b50) searching backward from end
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= 0; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('Invalid ZIP: EOCD not found');

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  let p = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (buffer.readUInt32LE(p) !== 0x02014b50) {
      throw new Error(`Corrupt ZIP: CD header signature mismatch at ${p}`);
    }
    const method = buffer.readUInt16LE(p + 10);
    const compSize = buffer.readUInt32LE(p + 20);
    const uncompSize = buffer.readUInt32LE(p + 24);
    const nameLen = buffer.readUInt16LE(p + 28);
    const extraLen = buffer.readUInt16LE(p + 30);
    const commentLen = buffer.readUInt16LE(p + 32);
    const localHdrOffset = buffer.readUInt32LE(p + 42);

    const name = buffer.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + nameLen + extraLen + commentLen;

    // Read local header
    const lNameLen = buffer.readUInt16LE(localHdrOffset + 26);
    const lExtraLen = buffer.readUInt16LE(localHdrOffset + 28);
    const dataOffset = localHdrOffset + 30 + lNameLen + lExtraLen;
    const compData = buffer.slice(dataOffset, dataOffset + compSize);

    let fileData;
    if (method === 0) {
      fileData = compData;
    } else if (method === 8) {
      fileData = zlib.inflateRawSync(compData);
    } else {
      throw new Error(`Unsupported compression method: ${method}`);
    }
    result.set(name, fileData);
  }

  return result;
}

module.exports = {
  buildZip,
  readZip,
  crc32
};
