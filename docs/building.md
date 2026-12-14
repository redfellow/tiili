# Building tiili from source

Needs Node.js and Rust (via rustup), plus the [platform prerequisites](packaging.md#prerequisites).

```sh
npm ci
npm run tauri dev     # run the app
npm test              # unit tests
npm run bundle        # installers for this OS, under src-tauri/target/**/bundle/
```

Signing, notarisation, icons and releases are covered in [`packaging.md`](packaging.md).


### Browser shell preview

Run `npm run dev:browser` and open the **Private shell preview** URL printed in the terminal. The URL uses Vite's actual listening address and port, including a port selected with `-- --port 5173`.

Its fragment carries a per-run shell credential. Keep this URL private: anyone with it can run commands as your user while the preview is running. The server never includes the credential in public HTML or JavaScript. The browser removes it from the address bar and keeps it in that tab's session storage for reloads; after restarting the dev server, use its new private URL. A plain preview URL has no shell access. The bridge accepts only loopback binds and is excluded from packaged releases.
