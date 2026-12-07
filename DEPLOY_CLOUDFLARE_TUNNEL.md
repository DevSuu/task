# TaskFlow — Docker publish (IP LAN, domain, Cloudflare Tunnel)

Stack production gồm **`app`** (Next.js), **`web`** (Nginx :80 → `app:3000`), **`db`**. Tunnel Zero Trust nên trỏ vào **Nginx trên máy host** (mặc định cổng **8080**), không cần trỏ thẳng vào Next.

### Publish qua IP LAN (không tunnel)
- Trực tiếp Next: `http://<IP_LAN>:3005` (mặc định `APP_PUBLISH_PORT=3005`)
- Qua Nginx: `http://<IP_LAN>:8080` (mặc định `EDGE_PUBLISH_PORT=8080`)

Trong `.env`:

- `NEXTAUTH_URL` = đúng URL trình duyệt (scheme + host + port)
- `NEXTAUTH_SECRET=...`

```powershell
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
```

---

### Public qua `task.i4t.pro.vn` (Docker + Cloudflare Zero Trust Tunnel)

#### 1) DNS (zone `i4t.pro.vn`)
- Bản ghi **Tunnel** (hoặc CNAME tới `*.cfargotunnel.com`) cho subdomain **`task`** (full: `task.i4t.pro.vn`), tunnel đúng (vd. `n8n-server`).

#### 2) Public Hostname (Zero Trust → Tunnels → tunnel → Public Hostname)

| Field | Giá trị |
|--------|---------|
| **Subdomain** | `task` |
| **Domain** | `i4t.pro.vn` → `task.i4t.pro.vn` |
| **Path** | `^/.*` |
| **Type** | **HTTP** |
| **URL** | **`http://host.docker.internal:8080`** — khi `cloudflared` chạy trên **Windows** cùng máy **Docker Desktop**, và compose publish Nginx `EDGE_PUBLISH_PORT=8080` (mặc định). |

**Khác môi trường:**

| `cloudflared` ở đâu | URL trong Public Hostname |
|---------------------|---------------------------|
| Windows (cùng Docker Desktop) | `http://host.docker.internal:8080` |
| Cùng docker compose với project | `http://web:80` (service `web`) |
| Chỉ có app, bỏ Nginx | `http://app:3000` (không khuyến nghị sau proxy) |

#### 3) `.env` production
- `NEXTAUTH_SECRET=...`
- `NEXTAUTH_URL=https://task.i4t.pro.vn`
- `EDGE_PUBLISH_PORT=8080` — khớp cổng trong URL tunnel tới host
- `APP_PUBLISH_PORT=3005` — tùy chọn, truy cập trực tiếp Next (debug / LAN)
- Trong container app đã bật `AUTH_TRUST_HOST=true` (trong `docker-compose.prod.yml`) để NextAuth dùng host/HTTPS đúng sau Cloudflare + Nginx.

#### 4) Start

```powershell
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
```

#### 5) Kiểm tra nhanh trên máy host
- `Invoke-WebRequest http://127.0.0.1:8080 -UseBasicParsing` — phải có HTML (qua Nginx).
- `docker compose -f docker-compose.prod.yml logs -f web app`

#### 6) Lỗi Cloudflare 1016 / không resolve
- **1016**: tunnel không connected hoặc DNS Tunnel/CNAME `task` không khớp tunnel; kiểm tra tunnel **Healthy**.
- **IP không resolve**: subdomain chưa có record DNS; `nslookup task.i4t.pro.vn 1.1.1.1`.
