import { createServer } from 'vite'

const server = await createServer({
  ssr: { noExternal: ['jsencrypt'] },
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  logLevel: 'silent',
})
try {
  await server.ssrLoadModule('/scripts/test-fallback.mjs')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  await server.close()
}
