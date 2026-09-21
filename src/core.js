export const FIELD_ALIASES = {
  imageFile: ['ten file anh', 'file anh', 'anh', 'image', 'image file', 'image_file', 'filename', 'file name'],
  imageFile2: ['ten file anh 2', 'file anh 2', 'anh 2', 'image 2', 'image file 2', 'image_2'],
  imageFile3: ['ten file anh 3', 'file anh 3', 'anh 3', 'image 3', 'image file 3', 'image_3'],
  imageFile4: ['ten file anh 4', 'file anh 4', 'anh 4', 'image 4', 'image file 4', 'image_4'],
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
      imageFile2: String(get('imageFile2') ?? '').trim(),
      imageFile3: String(get('imageFile3') ?? '').trim(),
      imageFile4: String(get('imageFile4') ?? '').trim(),
      productName: String(get('productName') ?? '').trim(),
      code: String(get('code') ?? '').trim(),
      size: String(get('size') ?? '').trim(),
      material: String(get('material') ?? '').trim(),
      price: formatPrice(get('price')),
      image: null,
      images: [],
      imageTransforms: [],
      layoutId: 'single'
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
  const findImage = (fileName, code = '') => {
    const wanted = baseName(fileName);
    let image = wanted ? byName.get(wanted) : null;
    if (!image && wanted) {
      const candidates = byStem.get(stem(wanted)) || [];
      if (candidates.length === 1) image = candidates[0];
    }
    if (!image && code) {
      const key = normalizeText(code).replace(/\s+/g, '');
      const candidates = images.filter(item => normalizeText(stem(item.name)).replace(/\s+/g, '') === key);
      if (candidates.length === 1) image = candidates[0];
    }
    return image || null;
  };
  return records.map(record => {
    const requested = [record.imageFile, record.imageFile2, record.imageFile3, record.imageFile4];
    const matched = requested.map((name, index) => findImage(name, index === 0 ? record.code : '')).filter(Boolean);
    const existing = Array.isArray(record.images) ? record.images.filter(item => images.includes(item)) : [];
    const recordImages = matched.length ? matched : existing;
    const primary = recordImages[0] || findImage(record.imageFile, record.code);
    return { ...record, image: primary || null, images: recordImages.length ? recordImages.slice(0, 4) : (primary ? [primary] : []) };
  });
}

export function validateRecord(record) {
  const issues = [];
  if (!(record.images?.length || record.image)) issues.push('Thiếu ảnh');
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
