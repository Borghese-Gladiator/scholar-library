## setup
```sh
npm ci
```

## start
```sh
npm run build && FOLIO_DATA_DIR=memory:// npx vite preview --port {port} --strictPort
```
url: http://localhost:{port}
ready: /api/me

## test
```sh
npx vitest run --reporter=junit --outputFile={report} {tests}
```

## checks
```sh
npx tsc --noEmit
npx vitest run tests
```
