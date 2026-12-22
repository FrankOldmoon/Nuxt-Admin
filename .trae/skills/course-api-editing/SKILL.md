---
name: course-api-editing
description: 通过 HTTP API 让管理员（admin）或课程编辑者（course_editor）编辑在线课程：登录获取会话 Cookie、读写 doc_categories / doc_docs / doc_sections、新增与更新章节正文（Tiptap JSON）、调整章节树与排序、发布课程与设置访客可见性、校验结果。适用于用 curl / 脚本 / Agent 维护课程目录与章节内容。
---

# 通过 API 编辑课程

本 skill 说明如何用 HTTP API 编辑站点课程内容。课程数据存放在三张表：`doc_categories`（分类）、`doc_docs`（课程/文档）、`doc_sections`（章节）。管理员与「课程编辑者」通过通用 Dashboard CRUD API 及 doc 模块专用接口完成编辑。

> 本文件同时通过 `GET /skill` 公开访问（`text/markdown`）。

## 1. 角色与权限

| 角色 | 能力 |
| --- | --- |
| `admin` | 权限 `*`，可编辑所有表并分配角色 |
| `course_editor` | 课程编辑者：`docCategories` / `docDocs` / `docSections` 的 `read/create/update/delete`（同时兼容 `doc_docs` / `doc_sections` 下划线命名权限），以及 `files:read`、`files:create` |
| `course_teacher` | 仅能读取课程表（`*:read`） |

- 管理员分配课程编辑者角色（仅 admin 可调用）：

```http
POST /api/igclass/admin/users/role
Content-Type: application/json

{ "userId": 2, "role": "course_editor" }
```

`role` 只能是 `course_teacher`、`course_editor`、`user`。

## 2. 认证与会话

Dashboard API **只认可 `session` Cookie**，不支持 Bearer Token。

```bash
BASE="http://localhost:3102"   # 本地默认端口（.env 的 NUXT_PORT）；线上换成实际域名

curl -sS -c /tmp/course-cookies.txt \
  -H 'Content-Type: application/json' \
  -X POST "$BASE/api/auth/login" \
  -d '{"identifier":"admin","password":"<密码>"}'
```

- 登录成功后 `session` Cookie 写入 cookie jar，后续请求加 `-b /tmp/course-cookies.txt`。
- 开发环境默认账号 `admin` / `Admin@123`（生产由 `SEED_ADMIN_PASSWORD` 指定）。
- 若开启了验证码（`security.captchaEnabled`），登录还需传 `captchaId`、`captchaText`。
- 登录失败有 IP+账号限流（15 分钟 5 次），账号连续失败会临时锁定。
- 非 GET 请求若带 `Origin` 头，必须与站点 Origin 一致；curl / 服务端脚本**不要发 `Origin` 头**即可通过 CSRF 校验。
- 检查当前登录身份：`GET /api/auth/me`。

### 写操作幂等与乐观锁（可选）

- `Idempotency-Key: <UUID>`：安全的创建/更新重试；相同 key 配不同请求体会返回 409。
- `x-expected-updated-at: <上次 GET 的 updatedAt>`：乐观锁，记录已被别人改过时拒绝写入。

## 3. 数据模型

### doc_categories（API 表名 `docCategories`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number | 主键（只读） |
| `name` | string | 分类名（必填） |
| `slug` | string | URL 标识，唯一（必填） |
| `description` | string \| null | 描述 |
| `icon` | string \| null | Iconify 图标类，如 `i-lucide-book-open` |
| `sortOrder` | number | 排序 |
| `isActive` | boolean | 是否在站点显示 |

### doc_docs（API 表名 `docDocs`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number | 主键（只读） |
| `title` | string | 课程/文档标题（必填） |
| `slug` | string | 唯一标识（必填） |
| `excerpt` | string \| null | 简介 |
| `icon` | string \| null | 图标 |
| `categoryId` | number \| null | 所属分类 id |
| `sortOrder` | number | 排序 |
| `isActive` | boolean | 是否启用 |
| `status` | `draft` \| `published` \| `archived` | 只有 `published` 且 `isActive=true` 才公开可见 |
| `publishedAt` | datetime \| null | 发布时间 |

### doc_sections（API 表名 `docSections`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | number | 主键（只读） |
| `docId` | number | 所属文档 id（必填） |
| `parentId` | number \| null | 父章节 id，`null` 为顶层；最多 3 层 |
| `title` | string | 章节标题（必填） |
| `content` | object \| null | 正文，Tiptap JSON（jsonb，**直接传对象，不要传字符串**） |
| `sortOrder` | number | 同层排序（越小越前） |
| `isActive` | boolean | 是否显示 |
| `isPublic` | boolean | `false` 时后端不向非编辑者下发正文 |
| `versions` | array | 历史版本快照（更新 `title`/`content` 时自动记录，最多 50 份，只读） |

## 4. 通用 Dashboard CRUD API

表名在 URL 中必须用 **camelCase**：`docCategories`、`docDocs`、`docSections`。

| 操作 | 方法与路径 |
| --- | --- |
| 列表 | `GET /api/dashboard/data/{table}` |
| 详情 | `GET /api/dashboard/data/{table}/{id}` |
| 新建 | `POST /api/dashboard/data/{table}` |
| 更新（可只传部分字段） | `PUT /api/dashboard/data/{table}/{id}` |
| 批量删除/恢复 | `POST /api/dashboard/data/{table}/batch` |
| 表元数据（字段/必填） | `GET /api/dashboard/meta/{table}` |

### 列表查询参数

`GET /api/dashboard/data/docSections?page=1&pageSize=50&docId=44&sort=sortOrder&order=asc`

- `page`、`pageSize`
- `search`：在表配置的可搜索字段中模糊搜索
- `sort`、`order`（`asc`/`desc`）
- `trashed=true`：查看已软删除记录
- 任意字段精确过滤：如 `docId=44`、`parentId=2353`、`isActive=true`
- `conditions`：高级条件 JSON，如：
  `conditions=[{"field":"title","op":"contains","logic":"AND","value":"Sets"}]`
  常用 `op`：`eq`、`neq`、`contains`、`notContains`、`startsWith`、`endsWith`、`gt`、`gte`、`lt`、`lte`、`between`、`isNull`、`isNotNull`、`isEmpty`、`isNotEmpty`。

响应：

```json
{ "items": [ { "id": 2355, "docId": 44, "title": "C1.2 · Sets", "...": "..." } ],
  "pagination": { "page": 1, "pageSize": 50, "total": 123, "totalPages": 3 } }
```

详情/新建/更新响应形如 `{ "item": { ... } }`。

### 批量操作

```http
POST /api/dashboard/data/docSections/batch
Content-Type: application/json

{ "action": "soft-delete", "ids": [2361] }
```

`action` 可为 `soft-delete`、`restore`、`permanent-delete`。
注意：doc 三张表开启了软删除，**删除课程/章节不会直接删除数据**。

## 5. 课程编辑常用操作

### 5.1 查看课程与章节树

```bash
# 全部分类 / 全部文档（含草稿）
curl -sS -b /tmp/course-cookies.txt "$BASE/api/dashboard/data/docCategories?pageSize=500"
curl -sS -b /tmp/course-cookies.txt "$BASE/api/dashboard/data/docDocs?pageSize=500"

# 某文档的章节（例如 IGCSE 0580：docId=44）
curl -sS -b /tmp/course-cookies.txt \
  "$BASE/api/dashboard/data/docSections?docId=44&pageSize=500&sort=sortOrder&order=asc"

# 读取单个章节（含 content，改写前必须先取备份）
curl -sS -b /tmp/course-cookies.txt "$BASE/api/dashboard/data/docSections/2355"
```

### 5.2 新建章节

```http
POST /api/dashboard/data/docSections
Content-Type: application/json

{
  "docId": 44,
  "parentId": 2353,
  "title": "C1.2 · Sets",
  "content": { "type": "doc", "content": [ { "type": "paragraph", "content": [ { "type": "text", "text": "Hello" } ] } ] },
  "sortOrder": 20,
  "isActive": true,
  "isPublic": true
}
```

返回的 `item.id` 即新章节 id。

### 5.3 更新章节标题与正文

```http
PUT /api/dashboard/data/docSections/2355
Content-Type: application/json

{ "title": "C1.2 · Sets", "content": { "type": "doc", "content": [ ... ] } }
```

- 允许只传要改的字段（`title`、`content`、`parentId`、`sortOrder`、`isActive`、`isPublic`）。
- 更新会覆盖 `content` 整段内容；先 GET 备份，避免误删。
- 自动记录历史版本到 `versions` 字段（最多 50 份）。

### 5.4 新建/发布课程文档

1. 新建文档：

```http
POST /api/dashboard/data/docDocs
Content-Type: application/json

{
  "title": "IGCSE 0580 · Mathematics",
  "slug": "igcse-0580",
  "excerpt": "...",
  "categoryId": 10,
  "sortOrder": 1,
  "isActive": true,
  "status": "published",
  "publishedAt": "2026-12-22T00:00:00.000Z"
}
```

2. 若是首次创建、尚无章节，补建首个章节：

```http
POST /api/doc/docs/44/ensure-first-section
```

3. 发布/调整分类或文档后，重建站点头部导航：

```http
POST /api/doc/sync-nav
```

### 5.5 调整章节顺序与层级

章节拖拽排序使用专用接口（一次提交整棵树）：

```http
POST /api/doc/docs/sections/reorder
Content-Type: application/json

{
  "docId": 44,
  "nodes": [
    { "id": 2353, "parentId": null, "sortOrder": 10 },
    { "id": 2354, "parentId": 2353, "sortOrder": 10 },
    { "id": 2355, "parentId": 2353, "sortOrder": 20 }
  ]
}
```

- `nodes` 必须包含该文档所有待调整的活动章节。
- 每个节点带目标 `parentId`（`null` 为顶层）与同层 `sortOrder`（1..n）。
- 深度最多 3 层，超过会被压平到顶层；不会删除任何章节。
- 权限要求：角色拥有 `doc_sections:update` / `docSections:update` 或 `*`。

## 6. 章节正文 content（Tiptap JSON）

`content` 是 Tiptap 文档对象，顶层形如：

```json
{
  "type": "doc",
  "content": [
    {
      "type": "heading",
      "attrs": { "level": 2 },
      "content": [ { "type": "text", "text": "1 · Key idea" } ]
    },
    {
      "type": "paragraph",
      "content": [ { "type": "text", "text": "正文内容" } ]
    }
  ]
}
```

常见节点：

- `paragraph`、`heading`（`attrs.level` 1–6）
- `bulletList` / `orderedList` + `listItem`
- `blockquote`、`codeBlock`、`horizontalRule`、`table`
- `image`（`attrs.src` / `alt` / `title`）
- `htmlBlock`（`attrs.html`，用于 HTML 图解/内联 JS 互动块，沙箱渲染）
- `mathInline` / `mathBlock`（`attrs.latex`，KaTeX）
- `igcseQuestion`（`attrs.code`，如 `0580-m25-32-q20@(b)(i)`，内嵌真题）
- `vue`（`attrs.type: "mindmap"` 等交互节点）

相关资源：

- Markdown → Tiptap 转换函数：`modules/igclass/server/courseSeeds/markdownToTiptap.ts` 的 `markdownToTiptap(markdown)`。
- 各学科的章节写作规范见 `.trae/skills/` 下对应 skill（如 `igcse-0580-math-tutorial-writing`、`gesp-python-tutorial-writing`）。
- 禁止通过课程编辑接口修改题库表 `igclass_items`（题目数据由题库流程维护）。

## 7. 公开只读接口（用于校验）

编辑后可用这些接口确认前台效果（无需登录）：

| 接口 | 说明 |
| --- | --- |
| `GET /api/doc/groups` | 活跃分类 → 已发布文档列表 |
| `GET /api/doc/doc/:docId` | 某文档的章节大纲（仅活跃章节） |
| `GET /api/doc/doc/:docId/:sectionId` | 章节详情（文档必须是 `published`；私有章节对非编辑者返回正文为 `null`） |

阅读页 URL：`/doc/:docId/:sectionId`，例如 `/doc/44/2355`。

## 8. 完整示例：登录 → 备份 → 更新章节 → 校验

```bash
set -euo pipefail
BASE="http://localhost:3102"
COOKIE="/tmp/course-cookies.txt"

# 1) 登录（管理员或课程编辑者账号）
curl -sS -c "$COOKIE" -H 'Content-Type: application/json' \
  -X POST "$BASE/api/auth/login" \
  -d '{"identifier":"admin","password":"Admin@123"}' > /dev/null

# 2) 查看当前身份与权限
curl -sS -b "$COOKIE" "$BASE/api/auth/me"

# 3) 找到目标章节（示例：IGCSE 0580 docId=44 下 C1.2 Sets，sectionId=2355）
curl -sS -b "$COOKIE" "$BASE/api/dashboard/data/docSections/2355" > /tmp/section-backup.json

# 4) 用新 Tiptap 内容组装请求体并更新（只改需要的字段）
python3 - <<'PY'
import json
new_content = {
  "type": "doc",
  "content": [
    {"type": "heading", "attrs": {"level": 2},
     "content": [{"type": "text", "text": "1 · Sets"}]},
    {"type": "paragraph",
     "content": [{"type": "text", "text": "Updated by API."}]}
  ]
}
with open('/tmp/section-payload.json', 'w', encoding='utf-8') as f:
    json.dump({"title": "C1.2 · Sets", "content": new_content}, f, ensure_ascii=False)
PY

curl -sS -b "$COOKIE" -H 'Content-Type: application/json' \
  -X PUT "$BASE/api/dashboard/data/docSections/2355" \
  --data-binary @/tmp/section-payload.json

# 5) 回读校验
curl -sS -b "$COOKIE" "$BASE/api/dashboard/data/docSections/2355"
curl -sS "$BASE/api/doc/doc/44/2355"
```

## 9. 注意事项与排错

- **先备份再改写**：覆盖 `content` 前先 GET 原值保存到临时文件；只改目标章节，不要重播/重建整门课程。
- **课程不显示**：检查 `doc_docs.status = 'published'`、`doc_docs.isActive = true`、`doc_categories.isActive = true`、章节 `isActive = true`；修改分类/文档后调用 `POST /api/doc/sync-nav`。
- **403**：账号角色无对应权限（需 `admin` 或 `course_editor`），或跨域携带了不匹配的 `Origin`。
- **401**：未登录或 Cookie 过期；重新登录。
- **404 Unknown table**：URL 表名必须用 camelCase（`docSections`），不能写 `doc_sections`。
- **409**：唯一约束冲突（如 slug 重复，错误码 `DUPLICATE_RECORD`）或外键不存在（`RELATED_RECORD`）；幂等键冲突（`IDEMPOTENCY_KEY_REUSED`）。
- **乐观锁冲突**：使用 `x-expected-updated-at` 时若记录已被其他编辑者修改，重新 GET 后再改。
- **contents 是对象不是字符串**：不要把 `content` 序列化成字符串塞进 JSON；`null` 表示空正文。
