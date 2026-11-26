# next-app

A Next.js 14 App Router app that renders `<Nora>` from the packed package, the
way a real app would get it: no source aliases, no JSX compiled for it.

```bash
# from the repo root
npm pack
cd fixtures/next-app
npm install
npm install ../../vite-plugin-nora-*.tgz --no-save
npm run build && npm start   # or: npm run dev
```

Open http://localhost:5197. nora is the round button in the bottom-right
corner; ⌘K opens it.

`app/globals.css` carries the kind of global resets Tailwind's preflight
applies, on purpose: nora's bar lives in the host page's DOM, so this is what
checks that a typical app's CSS doesn't restyle it.
