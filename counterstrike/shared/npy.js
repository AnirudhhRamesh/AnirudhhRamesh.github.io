// Read packed NumPy records, including fixed-size inventory fields, without converting to JSON.
export function readRecords(buffer, requiredFields = []) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  if (bytes[0] !== 147 || new TextDecoder().decode(bytes.slice(1, 6)) !== 'NUMPY') throw new Error('Expected a NumPy .npy file.');
  const version = bytes[6];
  if (![1, 2, 3].includes(version)) throw new Error('Unsupported NumPy version.');
  const prefix = version === 1 ? 10 : 12;
  const length = version === 1 ? view.getUint16(8, true) : view.getUint32(8, true);
  const header = new TextDecoder().decode(bytes.slice(prefix, prefix + length));
  if (!/'fortran_order'\s*:\s*False/.test(header)) throw new Error('Expected C-order records.');
  const shape = header.match(/'shape'\s*:\s*\(\s*(\d+)\s*,\s*\)/);
  const description = header.match(/'descr'\s*:\s*\[([^\]]*)\]/);
  if (!shape || !description) throw new Error('Expected a one-dimensional structured array.');
  const fields = [];
  let stride = 0;
  const remaining = description[1].replace(/\(\s*'([a-z_]+)'\s*,\s*'([<|>])([uf])(\d+)'\s*(?:,\s*\(\s*(\d+)\s*,\s*\))?\s*\)/g, (_, name, endian, kind, size, arrayLength) => {
    size = Number(size);
    if ((kind === 'u' && ![1, 2, 4].includes(size)) || (kind === 'f' && ![4, 8].includes(size))) throw new Error('Unsupported field type.');
    if (fields.some(field => field.name === name)) throw new Error('Duplicate field.');
    const length = arrayLength === undefined ? null : Number(arrayLength);
    fields.push({name, endian, kind, size, length, offset: stride});
    stride += size * (length ?? 1);
    return '';
  });
  if (remaining.replace(/[\s,]/g, '') || !fields.length) throw new Error('Unsupported NumPy record layout.');
  for (const name of requiredFields) {
    if (!fields.some(field => field.name === name)) throw new Error(`Missing field: ${name}`);
  }
  const count = Number(shape[1]);
  const start = prefix + length;
  if (start + count * stride !== buffer.byteLength || count < 1) throw new Error('NumPy data length does not match its header.');
  return {
    count, fields, stride,
    frame(index) {
      if (!Number.isInteger(index) || index < 0 || index >= count) throw new Error('Record frame is out of range.');
      return Object.fromEntries(fields.map(field => {
        const at = start + index * stride + field.offset;
        const method = field.kind === 'f' ? `getFloat${field.size * 8}` : `getUint${field.size * 8}`;
        const read = index => view[method](at + index * field.size, field.endian !== '>');
        return [field.name, field.length === null ? read(0) : Array.from({length: field.length}, (_, index) => read(index))];
      }));
    },
  };
}
