import { describe, expect, it } from 'vitest';
import { formatPrice, mapHeaders, matchRecordsToImages, rowsFromMatrix, safeFileName, uniqueOutputNames, validateRecord } from './core.js';

describe('Excel mapping', () => {
  it('maps Vietnamese headers without accents', () => {
    const map = mapHeaders(['Tên file ảnh', 'Mã SP', 'Tên sản phẩm', 'Kích thước', 'Chất liệu', 'Giá bán']);
    expect(Object.keys(map)).toEqual(expect.arrayContaining(['imageFile', 'code', 'productName', 'size', 'material', 'price']));
  });

  it('keeps real data rows and formats numeric prices', () => {
    const result = rowsFromMatrix([['Mã sản phẩm', 'Giá'], ['A01', 15700000], ['', '']]);
    expect(result.errors).toEqual([]);
    expect(result.records).toHaveLength(1);
    expect(result.records[0].price).toBe('15.700.000');
  });

  it('reports missing required columns', () => {
    const result = rowsFromMatrix([['Tên sản phẩm'], ['Sofa A']]);
    expect(result.errors).toHaveLength(2);
  });
});

describe('Image matching and export names', () => {
  const images = [{ name: 'A01.jpg' }, { name: 'sofa-b.png' }];
  it('matches exact file and code fallback', () => {
    const records = matchRecordsToImages([
      { imageFile: 'sofa-b.png', code: 'B' },
      { imageFile: '', code: 'A01' }
    ], images);
    expect(records[0].image.name).toBe('sofa-b.png');
    expect(records[1].image.name).toBe('A01.jpg');
  });

  it('matches up to four images in spreadsheet order', () => {
    const gallery = [{ name: 'A-1.jpg' }, { name: 'A-2.jpg' }, { name: 'A-3.jpg' }, { name: 'A-4.jpg' }];
    const [record] = matchRecordsToImages([{ imageFile: 'A-1.jpg', imageFile2: 'A-2.jpg', imageFile3: 'A-3.jpg', imageFile4: 'A-4.jpg', code: 'A' }], gallery);
    expect(record.images.map(image => image.name)).toEqual(['A-1.jpg', 'A-2.jpg', 'A-3.jpg', 'A-4.jpg']);
  });

  it('validates missing image and price', () => {
    expect(validateRecord({ image: null, price: '' }).issues).toEqual(['Thiếu ảnh', 'Thiếu giá']);
  });

  it('sanitizes and deduplicates names', () => {
    expect(safeFileName('SOFA/A:01')).toBe('SOFA-A-01');
    expect(uniqueOutputNames([{ code: 'A01' }, { code: 'A01' }])).toEqual(['A01.png', 'A01-2.png']);
  });
});

describe('Price formatting', () => {
  it.each([[1500000, '1.500.000'], ['1500000', '1.500.000'], ['15.700.000 VNĐ', '15.700.000']])('formats %s', (input, expected) => {
    expect(formatPrice(input)).toBe(expected);
  });
});
