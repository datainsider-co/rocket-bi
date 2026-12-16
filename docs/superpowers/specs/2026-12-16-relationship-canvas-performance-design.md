# web-v2: sơ đồ Relationship chạy được với warehouse lớn

Ngày: 2026-12-16 · Trạng thái: đã duyệt, sửa mục 5 của Cách làm sau khi duyệt

## Bối cảnh và lý do

Trang `/data-warehouse/relationship` của web-v2 làm máy Mac M1 freeze và crash với dữ liệu thật, và đã hơi lag với 100
bảng của `docker/seed-relationships.mjs`. Mục đích (cách hiểu của người viết, đã nêu và không bị sửa): người có warehouse
lớn dùng được trang này mà không treo máy.

Nguyên nhân, đã đo:

1. **Kéo một bảng thì mọi bảng render lại** ở mỗi nhịp chuột, vì `toTableNodes` tạo object mới cho tất cả các node.
2. **Zoom thì mọi đường nối render lại**, vì số % zoom nằm ở component cha của canvas.
3. **Mọi bảng đều nằm trong DOM**, kể cả ngoài màn hình. Bảng thu gọn vẫn hiện mọi cột có "id" trong tên.
4. **Lúc mở trang, React Flow phải vẽ hết mọi bảng để đo** kích thước và vị trí từng cột.

Cái quyết định độ nặng là tổng số dòng cột đang hiện, không chỉ số bảng. Không có rò rỉ bộ nhớ, và cây database bên trái
không phải nguyên nhân.

Chưa tái hiện được cú crash trên M1. Đã tái hiện được freeze trên máy Linux với 500 bảng × khoảng 60 dòng.

## Mục tiêu

Đo bằng cùng kịch bản 500 bảng × khoảng 60 dòng, bản dev. Cột "Bản thử" là cả 4 phần, vá tạm trong trình duyệt đo:

| | Hiện tại | Bản thử | Phải đạt |
|---|---|---|---|
| Mở trang, đứng lâu nhất một mạch | 5,3 s | 0,3 s | ≤ 0,5 s |
| Kéo bảng ở 100%, khung hình chậm (p95) | 2,9 s | 17 ms | ≤ 50 ms |
| Zoom, p95 | 267 ms | 50–67 ms | ≤ 70 ms |
| Sau Fit content: kéo bảng, p95 | 3,3 s | 17 ms | ≤ 50 ms |
| Sau Fit content: pan, p95 | 400 ms | 33 ms | ≤ 50 ms |
| Số phần tử trên trang sau Fit content | 196.308 | 6.678 | ≤ 10.000 |

Với 100 bảng của seed, kéo bảng ở 100% phải mượt trên bản dev (p95 khoảng 17 ms; hiện tại 133 ms).

## Không làm

- Viết lại bằng canvas / WebGL, hoặc chỉ mở một phần sơ đồ (xem Các cách đã cân nhắc).
- Đổi quy tắc cột nào hiện khi thu gọn. Cách này nhận cả "paid", "valid", nhưng là hành vi của v1.
- Tự sắp xếp bảng, minimap, tìm bảng trên sơ đồ.
- Cây database, API, server, v1.

## Điều phải tránh

- **Save làm mất bảng hoặc đường nối nằm ngoài màn hình.** Save phải lấy từ state, không từ thứ đang được vẽ.
- Đường nối lệch dòng cột, hoặc biến mất khi một đầu nằm ngoài màn hình hay khi zoom xa.
- Mở trang, pan hoặc zoom làm nút Save sáng lên khi chưa sửa gì.
- Zoom xa rồi zoom gần mà không nối được cột chưa nối (bản thử đầu tiên bị lỗi này).

## Người dùng thấy gì

**Zoom từ 40% trở lên**: như hiện nay.

**Zoom dưới 40%**, gồm cả sau Fit content với sơ đồ lớn: mỗi bảng là một khung cùng vị trí và cùng kích thước, chỉ có tên
bảng, chữ to hơn để đọc được từ xa. Đường nối giữ nguyên chỗ. Vẫn kéo được bảng và bấm được đường nối để xoá; muốn nối cột
hoặc mở menu của bảng thì zoom lại gần.

```
   >= 40%                        < 40%
   rel_stress
   +------------------+          +------------------+
   | sales_order    : |          | sales_order      |
   +------------------+          |                  |
   | account_id       |----      |                  |----
   | customer_id      |----      |                  |----
   +------------------+          +------------------+
```

Một thay đổi nhỏ khác: Ctrl+F của trình duyệt không còn tìm ra bảng ngoài màn hình.

Cửa sổ Relationship trong dashboard dùng chung canvas nên được hưởng y như vậy.

## Các cách đã cân nhắc

| Cách | Được | Mất | Kết luận |
|---|---|---|---|
| A. Chỉ render lại thứ thay đổi | Sửa nhỏ | Gần 200.000 phần tử vẫn nằm trên trang; mở trang vẫn đứng 5 s | Không đủ |
| **B. A + chỉ vẽ trong màn hình + thu gọn khi zoom xa + tính sẵn kích thước** | Đạt mọi mục tiêu ở trên, giữ React Flow | Zoom xa không nối được cột | **Đã chọn (2026-12-16)** |
| C. Viết lại bằng canvas / WebGL | Chịu được hàng nghìn bảng | Làm lại kéo, nối, menu; v1 dùng canvas mà còn chậm hơn | Chưa cần |
| D. Chỉ mở một phần sơ đồ | Dễ đọc với sơ đồ lớn | Tính năng mới; phải sửa Save để giữ bảng đang ẩn | Để sau, thêm lên trên B được |

## Cách làm

Tất cả nằm trong `web-v2/src/shared/relationship/`.

1. **Giữ nguyên object của bảng không đổi.** `toTableNodes` trả lại đúng node cũ khi vị trí, đường nối và trạng thái mở
   rộng của bảng đó không đổi. Kéo một bảng chỉ render lại bảng đó và các đường nối của nó.
2. **Canvas không render lại khi chỉ số % zoom đổi.** Bọc `RelationshipCanvas` trong `memo` và giữ ổn định các props của nó.
3. **Chỉ vẽ trong màn hình**: bật `onlyRenderVisibleElements` của React Flow.
4. **Tính sẵn kích thước**: hàm thuần nhận danh sách cột đang hiện, trả về `measured` (rộng 209, cao 38 × (số dòng + 2))
   và `handles` (một ô 209 × 38 cho mỗi dòng), gắn vào node. Phải là `measured` chứ không phải `initialWidth`, vì Fit
   content chờ mọi node có `measured`.
5. **Thu gọn khi zoom xa**: mỗi bảng tự đọc mức zoom (`useZoomedOut`, `zoom < 0.4`) và chỉ vẽ khung có tên. View thu gọn
   vẫn phải đặt `Handle` trong suốt, không nối được, ở dòng của các cột **đã nối**: React Flow đọc handle từ trang khi bảng
   vừa hiện ra, thiếu handle thì đường nối biến mất. Khi qua mốc 40%, mọi node phải là object **mới**: lúc đó React Flow
   lấy lại đủ `handles` tính sẵn ở mục 4, nên zoom gần lại thì cột chưa nối vẫn nối được.

   *Sửa ngày 2026-12-17.* Hai cách làm trước đó đều khiến cú bấm Fit content đứng nhiều giây với 500 bảng:
   - Một loại node thứ hai (bản được duyệt): React Flow đo lại từng bảng một khi loại đổi.
   - Đưa trạng thái thu gọn vào node (loại node hoặc `data`): nó tới React Flow chậm hơn mức zoom một lượt render, nên mọi
     bảng vừa hiện ra bị vẽ đầy đủ cột rồi bỏ ngay.

Người làm tự quyết: tên file và hàm, nơi giữ cache, cách chia sẻ ngưỡng zoom, màu và cỡ chữ của khung thu gọn (theo màu tiêu
đề bảng hiện có).

## Ràng buộc

- Theo `web-v2/AGENTS.md` và skill `react-clean-code`: hàm thuần, view thuần, test nằm cạnh code, không thêm thư viện.
- Chiều rộng và chiều cao dòng đang nằm ở CSS. Giờ code cũng cần chúng, nên chỉ được khai báo **một chỗ** cho cả hai.
- Làm trên nhánh mới tách từ `main`: các file này giống hệt nhau ở `main` và `feat/haonn/semantic-metrics-web`.
- Nhánh `feat/haonn/v1-look-app-wide` đang sửa `useRelationshipEditActions.ts`, `GlobalRelationshipEditor.tsx`,
  `useTableDrop.ts` và `RelationshipPage.test.tsx`. Việc này không sửa ba file đầu; test mới đặt ở file khác khi có thể.
- Commit không có `Co-Authored-By`.

## Kiểm tra

- **Unit**: node không đổi giữ nguyên object khi bảng khác di chuyển; node đổi khi đường nối của nó hoặc trạng thái mở rộng
  đổi; kích thước và vị trí dòng đúng khi thu gọn, mở rộng và không có cột nào.
- **Component**: Save gửi đủ bảng và đường nối khi có bảng ngoài màn hình; mở trang không làm Save sáng; dưới 40% chỉ có tên
  bảng, và về lại 40% thì đủ cột. jsdom không có layout nên React Flow coi canvas là 500 × 500; test cũ nào có bảng nằm
  ngoài khung đó phải chỉnh fixture, không nới lỏng kiểm tra.
- **Trình duyệt**: chụp trước và sau ở 100% và sau Fit content, đường nối phải trùng; thử kéo, nối cột (cả
  sau khi Fit content rồi về 100%), xoá đường nối, mở rộng, xoá bảng, thả bảng từ cây, Discard; thử cả cửa sổ trong
  dashboard ở chế độ xem và sửa.
- **Hiệu năng**: chạy lại đúng kịch bản ở mục Mục tiêu, cả bản dev và production.
- `typecheck`, `lint`, `test:run`, `build`.
- **Trên M1**: chỉ người có máy và dữ liệu thật kiểm được. Đây mới là bằng chứng cuối cùng là hết crash.
- Cập nhật phần Relationship trong `web-v2/docs/DATA_WAREHOUSE.md`.
