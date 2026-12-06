# Publish npm + live site

## 1) npm package

Requires an npm account and login on this machine:

```bash
npm login
npm run pack:check
npm publish --access public
```

Verify:

```bash
npm view metaintent version
npx metaintent help
```

## 2) Live website (static frontend)

Static UI in `frontend/` is optimized for install-first:
- Offline API → hero CTA becomes **Install npm**
- Copy buttons on install commands
- Deferred JS + lazy logo shatter
- Unused heavy assets kept under `docs/screenshots/` (not shipped in the site root)

Demo chat still needs a running API (`npm run local` or hosted Node with `PRIMARY_LLM_BACKEND=nim`).

### Vercel (recommended)

```bash
npx vercel --yes
```

Point the project root at this repo; `vercel.json` serves `frontend/`.

Optional: set a hosted API in `frontend/config.js`:

```js
window.METAINTENT_BASE = 'https://your-api.example.com';
```

### GitHub Pages

Settings → Pages → Deploy from branch, or:

```bash
npx gh-pages -d frontend -b gh-pages
```

Site URL example: `https://hammaduddin561.github.io/MetaIntent/`

## 3) After both are live

1. Confirm [npmjs.com/package/metaintent](https://www.npmjs.com/package/metaintent)
2. Confirm site **Install** section commands work
3. Update `homepage` in `package.json` to the live site URL if different from GitHub
