# Intake walk (phone width, fake data)

Nothing here touches the live site: emulators, a fake project, and every email caught in an outbox.

```
npx firebase emulators:start --only firestore,auth --project demo-counseling-partners
node test/e2e/api-server.mjs
API_PROXY=http://127.0.0.1:3999 VITE_EMULATORS=1 npx vite --port 5199 --host 127.0.0.1
PLAYWRIGHT=<folder with node_modules/playwright-core> SHOTS=<folder> node test/e2e/walk.mjs
```
