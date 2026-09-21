# MT Price Studio

Ứng dụng web chạy cục bộ để ghép dữ liệu Excel với ảnh sản phẩm, chỉnh một mẫu thông tin/giá và xuất toàn bộ ảnh thành ZIP.

## Chạy project

Yêu cầu Node.js 20.19 trở lên.

```bash
npm install
npm run dev
```

Build production và kiểm tra:

```bash
npm test
npm run build
npm run preview
```

## Luồng sử dụng

1. Bấm **Tải Excel mẫu** hoặc chuẩn bị file `.xlsx`, `.xls`, `.csv`.
2. Chọn Excel rồi chọn toàn bộ ảnh sản phẩm.
3. Ứng dụng ghép ảnh theo `Tên file ảnh`; nếu cột này trống sẽ ghép theo `Mã sản phẩm`.
4. Chọn từng sản phẩm để kiểm tra. Có thể sửa dữ liệu, kéo ảnh và kéo khối thông tin trực tiếp trên canvas.
5. Chỉnh font, màu, kích thước và nền của mẫu rồi bấm **Xuất ZIP**.

## Cột Excel hỗ trợ

| Cột | Bắt buộc | Ghi chú |
| --- | --- | --- |
| Tên file ảnh | Có điều kiện | Có thể bỏ nếu tên ảnh trùng mã sản phẩm |
| Mã sản phẩm | Có điều kiện | Dùng làm khóa dự phòng và tên file xuất |
| Tên sản phẩm | Không | Hiển thị trong khối thông tin |
| Kích thước | Không | Hiển thị trong khối thông tin |
| Chất liệu | Không | Hiển thị trong khối thông tin |
| Giá | Có | Chấp nhận số Excel hoặc chuỗi đã định dạng |

## Công nghệ

- Vite 8 và ES modules
- Fabric.js 7.4
- SheetJS CE 0.20.3 từ nguồn phân phối chính thức
- fflate 0.8 cho ZIP
- Vitest cho kiểm thử logic ánh xạ dữ liệu

Dữ liệu và ảnh chỉ được xử lý trong trình duyệt. Thiết kế mẫu được lưu vào `localStorage` của máy.
