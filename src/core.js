export const FIELD_ALIASES = {
  imageFile: ['ten file anh', 'file anh', 'anh', 'image', 'image file', 'image_file', 'filename', 'file name'],
  productName: ['ten san pham', 'san pham', 'product', 'product name', 'product_name', 'ten sp'],
  code: ['ma san pham', 'ma sp', 'code', 'sku', 'product code', 'product_code'],
  size: ['kich thuoc', 'size', 'dimensions', 'dimension'],
  material: ['chat lieu', 'material', 'description', 'mo ta'],
  price: ['gia', 'price', 'gia ban', 'sale price', 'don gia']
};

export function normalizeText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

export function baseName(name) {
  return String(name || '').replace(/^.*[\\/]/, '').toLowerCase().trim();
}

export function stem(name) {
  return baseName(name).replace(/\.[^.]+$/, '');
}

export function safeFileName(value, fallback = 'image') {
  const clean = String(value || fallback).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '-').replace(/\s+/g, '-')
    .replace(/-+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
  return clean || fallback;
}

export function formatPrice(value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(value);
  }
  const text = String(value).trim().replace(/\s*(vnd|vnđ|đ)$/i, '').trim();
  if (!text) return '';
  if (/^\d+$/.test(text)) return new Intl.NumberFormat('vi-VN').format(Number(text));
  return text;
}

export function mapHeaders(headers) {
  const map = {};
  headers.forEach((header, index) => {
    const normalized = normalizeText(header);
    for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
      if (!map[field] && aliases.includes(normalized)) {
        map[field] = { index, header };
        break;
      }
    }
  });
  return map;
}

export function rowsFromMatrix(matrix) {
  if (!Array.isArray(matrix) || !matrix.length) return { records: [], headerMap: {}, errors: ['File không có dữ liệu'] };
  const headerIndex = matrix.findIndex(row => Array.isArray(row) && row.some(cell => String(cell ?? '').trim()));
  if (headerIndex < 0) return { records: [], headerMap: {}, errors: ['File không có dữ liệu'] };
  const headers = matrix[headerIndex].map(v => String(v ?? '').trim());
  const headerMap = mapHeaders(headers);
  const errors = [];
  if (!headerMap.price) errors.push('Thiếu cột Giá');
  if (!headerMap.imageFile && !headerMap.code) errors.push('Cần cột Tên file ảnh hoặc Mã sản phẩm');
  const records = matrix.slice(headerIndex + 1).map((row, i) => {
    const get = field => headerMap[field] ? row[headerMap[field].index] : '';
    return {
      id: `row-${headerIndex + i + 2}`,
      excelRow: headerIndex + i + 2,
      imageFile: String(get('imageFile') ?? '').trim(),
      productName: String(get('productName') ?? '').trim(),
      code: String(get('code') ?? '').trim(),
      size: String(get('size') ?? '').trim(),
      material: String(get('material') ?? '').trim(),
      price: formatPrice(get('price')),
      image: null,
      imageTransform: null
    };
  }).filter(record => ['imageFile', 'productName', 'code', 'size', 'material', 'price'].some(key => record[key]));
  return { records, headerMap, errors };
}

export function matchRecordsToImages(records, images) {
  const byName = new Map();
  const byStem = new Map();
  images.forEach(image => {
    byName.set(baseName(image.name), image);
    const key = stem(image.name);
    if (!byStem.has(key)) byStem.set(key, []);
    byStem.get(key).push(image);
  });
  return records.map(record => {
    const wanted = baseName(record.imageFile);
    let image = wanted ? byName.get(wanted) : null;
    if (!image && wanted) {
      const candidates = byStem.get(stem(wanted)) || [];
      if (candidates.length === 1) image = candidates[0];
    }
    if (!image && record.code) {
      const key = normalizeText(record.code).replace(/\s+/g, '');
      const candidates = images.filter(item => normalizeText(stem(item.name)).replace(/\s+/g, '') === key);
      if (candidates.length === 1) image = candidates[0];
    }
    return { ...record, image: image || null };
  });
}

export function validateRecord(record) {
  const issues = [];
  if (!record.image) issues.push('Thiếu ảnh');
  if (!String(record.price || '').trim()) issues.push('Thiếu giá');
  return { ready: issues.length === 0, issues };
}

export function uniqueOutputNames(records, extension = 'png') {
  const counts = new Map();
  return records.map((record, index) => {
    const base = safeFileName(record.code || record.productName || `image-${index + 1}`);
    const count = (counts.get(base) || 0) + 1;
    counts.set(base, count);
    return `${base}${count > 1 ? `-${count}` : ''}.${extension}`;
  });
}
