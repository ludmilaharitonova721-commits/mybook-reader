# My Book Reader — Publications API (Cloudflare)

This is a separate backend for the My Book Reader publications section. It does not reuse the Mirror-info project, its Worker, or its D1 database.

## Security model

- Public readers can only list and read published articles.
- Drafts and write operations require an owner session.
- The owner password and signing secret are Cloudflare Worker secrets; neither belongs in GitHub or browser code.
- Session tokens are signed by the Worker and expire after 8 hours.
- Article HTML is sanitized again on the server before it is stored.
- CORS is restricted to the GitHub Pages origin configured below.

## 1. Create a dedicated D1 database

In Cloudflare Dashboard, open **Workers & Pages → D1 SQL Database → Create database**.
Name it `my-book-reader-publications`. Do not select or reuse the Mirror-info database.

Copy the new database ID into `wrangler.toml`, replacing `REPLACE_WITH_NEW_D1_DATABASE_ID`.

## 2. Install and authenticate Wrangler

Install Node.js 20 or newer, then from this folder run:

```sh
npm install
npx wrangler login
```

## 3. Apply the schema

```sh
npm run db:migrate:remote
```

## 4. Set private secrets

Choose a long, unique owner password and a separate random signing secret (at least 32 random characters). Set them as Worker secrets:

```sh
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put AUTH_SECRET
```

The CLI prompts for each value. Do not paste either value into source files, GitHub commits, screenshots, or chat messages.

## 5. Deploy

```sh
npm run deploy
```

The Worker URL will look like `https://my-book-reader-publications.<your-subdomain>.workers.dev`.
Open `/health`; it should return `{"ok":true,"service":"my-book-reader-publications-api"}`.

## 6. Configure the frontend

After deployment, configure the frontend API base URL to the Worker URL. The publications page must use these endpoints:

- `GET /api/publications` — published article list
- `GET /api/publications/:id` — one published article (increments view count)
- `POST /api/admin/login` with `{"password":"..."}` — returns an 8-hour owner token
- `GET /api/admin/publications` with `Authorization: Bearer <token>` — owner list including drafts
- `POST /api/admin/publications` — create article
- `PUT /api/admin/publications/:id` — update article
- `DELETE /api/admin/publications/:id` — delete article

Article JSON uses camelCase fields: `title`, `excerpt`, `content` (HTML), `category`, `coverUrl`, `author`, `published`.

The API is not live merely because these files are in GitHub. It becomes live only after the separate D1 database, secrets, migration, and Worker deployment have been completed. The frontend also needs its API integration before the editor can publish to the shared service.
